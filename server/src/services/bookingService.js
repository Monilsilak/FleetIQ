import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import Vehicle from '../models/Vehicle.js';
import Branch from '../models/Branch.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';
import { computePricing } from './pricingService.js';

/**
 * Mongo filter matching bookings that currently occupy a vehicle in the window
 * [startAt, blockedUntil). Existing booking occupies [startAt, blockedUntil) too,
 * so the buffer is enforced on both sides of every booking.
 */
export function overlapFilter(startAt, blockedUntil, now = new Date()) {
  return {
    startAt: { $lt: blockedUntil },
    blockedUntil: { $gt: startAt },
    $or: [
      { status: { $in: ['confirmed', 'active'] } },
      { status: 'pending', holdExpiresAt: { $gt: now } },
    ],
  };
}

export function windowWithBuffer(startAt, endAt, bufferMinutes) {
  return { startAt, blockedUntil: new Date(endAt.getTime() + bufferMinutes * 60000) };
}

/** Expire stale pending holds so they stop blocking the calendar. */
export async function expirePendingHolds(now = new Date()) {
  const res = await Booking.updateMany(
    { status: 'pending', holdExpiresAt: { $lte: now } },
    { $set: { status: 'expired' } }
  );
  return res.modifiedCount;
}

/** Vehicles free for the whole requested window (+buffer) and free of compliance blockers. */
export async function findAvailableVehicles({ startAt, endAt, branchId, fuelType, category, bufferMinutes }) {
  const buffer = bufferMinutes ?? env.business.bufferMinutes;
  const { blockedUntil } = windowWithBuffer(startAt, endAt, buffer);

  const busyIds = await Booking.distinct('vehicle', overlapFilter(startAt, blockedUntil));
  const q = { _id: { $nin: busyIds }, status: 'available' };
  if (branchId) q.branch = branchId;
  if (fuelType) q.fuelType = fuelType;
  if (category) q.category = category;

  const vehicles = await Vehicle.find(q).populate('branch', 'name code city').lean(false);
  return vehicles.filter((v) => v.getBlockers(startAt, endAt).length === 0);
}

/**
 * Overlap-proof booking creation.
 * Inside one transaction we (1) bump a lock counter on the vehicle document, which
 * forces concurrent transactions on the same vehicle to conflict and retry, then
 * (2) re-check overlaps, and (3) insert. Requires a replica set (see docker-compose).
 */
export async function createBooking({ customerId, vehicleId, startAt, endAt, insuranceTier = 'Basic', estimatedKm = 0, pickup = {}, notes }) {
  startAt = new Date(startAt);
  endAt = new Date(endAt);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) throw new AppError('Invalid dates', 400, 'INVALID_DATES');
  if (endAt <= startAt) throw new AppError('endAt must be after startAt', 400, 'INVALID_DATES');
  if (startAt.getTime() < Date.now() - 5 * 60000) throw new AppError('startAt is in the past', 400, 'INVALID_DATES');

  const [customer, vehicle] = await Promise.all([User.findById(customerId), Vehicle.findById(vehicleId)]);
  if (!customer) throw new AppError('Customer not found', 404, 'NOT_FOUND');
  if (!vehicle) throw new AppError('Vehicle not found', 404, 'NOT_FOUND');

  // KYC gate: verified and not expired through the end of the trip.
  if (!customer.kycIsValidOn(endAt)) {
    throw new AppError('Verified, unexpired KYC is required before booking', 403, 'KYC_REQUIRED');
  }

  // Compliance watchdog gate.
  const blockers = vehicle.getBlockers(startAt, endAt);
  if (blockers.length) throw new AppError('Vehicle is not rentable', 409, 'VEHICLE_BLOCKED', { blockers });

  const branch = await Branch.findById(vehicle.branch).lean();
  const bufferMinutes = branch?.defaultBufferMinutes ?? env.business.bufferMinutes;
  const { blockedUntil } = windowWithBuffer(startAt, endAt, bufferMinutes);

  const pricing = computePricing({ vehicle, startAt, endAt, estimatedKm, insuranceTier });

  // EV range sanity check (soft: surfaced as a warning on the booking).
  let evWarning;
  if (vehicle.fuelType === 'EV' && estimatedKm > 0) {
    const usable = (vehicle.estimatedRangeKm || 0) * ((vehicle.currentChargePercent ?? 100) / 100);
    if (estimatedKm > usable * 1.0 && estimatedKm / Math.max(1, Math.ceil((endAt - startAt) / 86400000)) > usable) {
      evWarning = 'Estimated daily distance exceeds single-charge range; plan charging stops.';
    }
  }

  const session = await mongoose.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      // Serialise per vehicle.
      const locked = await Vehicle.findOneAndUpdate({ _id: vehicleId }, { $inc: { bookingLock: 1 } }, { session, new: true });
      if (!locked) throw new AppError('Vehicle not found', 404, 'NOT_FOUND');

      const conflict = await Booking.findOne({ vehicle: vehicleId, ...overlapFilter(startAt, blockedUntil) }, { _id: 1, startAt: 1, endAt: 1 }, { session }).lean();
      if (conflict) {
        throw new AppError('Vehicle already booked (or in turnaround buffer) for the requested window', 409, 'BOOKING_OVERLAP', {
          conflictStart: conflict.startAt,
          conflictEnd: conflict.endAt,
          bufferMinutes,
        });
      }

      const [doc] = await Booking.create(
        [
          {
            customer: customerId,
            vehicle: vehicleId,
            branch: vehicle.branch,
            startAt,
            endAt,
            bufferMinutes,
            blockedUntil,
            pickup,
            estimatedKm,
            insuranceTier,
            pricing,
            status: 'pending',
            holdExpiresAt: new Date(Date.now() + env.business.pendingHoldMinutes * 60000),
            notes,
          },
        ],
        { session }
      );
      created = doc;
    });
  } finally {
    await session.endSession();
  }

  return { booking: created, evWarning };
}

export async function cancelBooking(bookingId, { actor }) {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  const isStaff = actor.role === 'admin' || actor.role === 'inspector';
  if (!isStaff && String(booking.customer) !== String(actor._id)) throw new AppError('Forbidden', 403, 'FORBIDDEN');
  if (!['pending', 'confirmed'].includes(booking.status)) {
    throw new AppError(`Cannot cancel a ${booking.status} booking`, 409, 'INVALID_STATE');
  }
  booking.status = 'cancelled';
  await booking.save();
  return booking; // payment refund (if paid) is handled by the payment service in Phase 3
}
