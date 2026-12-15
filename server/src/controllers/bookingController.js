import { z } from 'zod';
import Booking from '../models/Booking.js';
import Vehicle from '../models/Vehicle.js';
import InspectionLog from '../models/InspectionLog.js';
import PaymentTransaction from '../models/PaymentTransaction.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { createBooking, cancelBooking, expirePendingHolds } from '../services/bookingService.js';
import { refundPayment } from '../services/paymentService.js';
import { computeLateRisk } from '../services/lateRiskService.js';
import { suggestSettlement } from '../services/settlementService.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
export const createSchema = z.object({
  vehicleId: objectId,
  startAt: z.coerce.date(),
  endAt: z.coerce.date(),
  insuranceTier: z.enum(['Basic', 'Standard', 'Zero-Deductible']).default('Basic'),
  estimatedKm: z.number().min(0).max(20000).default(0),
  origin: z.string().max(200).optional(),
  destination: z.string().max(200).optional(),
  notes: z.string().max(500).optional(),
});
export const listSchema = z.object({
  status: z.enum(['pending', 'confirmed', 'active', 'completed', 'cancelled', 'expired']).optional(),
  vehicleId: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const isStaff = (u) => ['admin', 'inspector'].includes(u.role);

async function loadAccessible(req) {
  const b = await Booking.findById(req.params.id)
    .populate('vehicle', 'plateNumber make model fuelType category imageUrl hourlyRate dailyRate includedKmPerDay extraKmRate odometerKm')
    .populate('customer', 'name email phone kyc.status')
    .populate('branch', 'name code city');
  if (!b) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  if (!isStaff(req.user) && String(b.customer._id) !== String(req.user._id)) throw new AppError('Forbidden', 403, 'FORBIDDEN');
  return b;
}

export const create = asyncHandler(async (req, res) => {
  const { vehicleId, startAt, endAt, insuranceTier, estimatedKm, origin, destination, notes } = req.body;
  const { booking, evWarning } = await createBooking({
    customerId: req.user._id, vehicleId, startAt, endAt, insuranceTier, estimatedKm, pickup: { origin, destination }, notes,
  });
  res.status(201).json({ booking, evWarning, holdMinutes: 15 });
});

export const list = asyncHandler(async (req, res) => {
  await expirePendingHolds();
  const q = {};
  if (!isStaff(req.user)) q.customer = req.user._id;
  if (req.query.status) q.status = req.query.status;
  if (req.query.vehicleId) q.vehicle = req.query.vehicleId;
  const bookings = await Booking.find(q)
    .populate('vehicle', 'plateNumber make model fuelType imageUrl')
    .populate('customer', 'name email')
    .sort({ startAt: -1 })
    .limit(req.query.limit);
  res.json({ bookings });
});

export const getOne = asyncHandler(async (req, res) => res.json({ booking: await loadAccessible(req) }));

export const cancel = asyncHandler(async (req, res) => {
  const booking = await cancelBooking(req.params.id, { actor: req.user });
  let refund = null;
  if (booking.paymentStatus === 'paid') {
    const paid = await PaymentTransaction.findOne({ booking: booking._id, kind: 'payment', status: 'captured' });
    if (paid) refund = await refundPayment(booking, paid.amountPaise, 'Cancelled before pickup');
  }
  res.json({ booking, refund });
});

/** Staff: hand the keys over. Requires paid booking, valid KYC and a pickup inspection. */
export const start = asyncHandler(async (req, res) => {
  const b = await Booking.findById(req.params.id).populate('customer');
  if (!b) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  if (b.status !== 'confirmed') throw new AppError(`Booking is ${b.status}, expected confirmed`, 409, 'INVALID_STATE');
  if (b.paymentStatus !== 'paid') throw new AppError('Payment not completed', 402, 'PAYMENT_REQUIRED');
  if (!b.customer.kycIsValidOn(b.endAt)) throw new AppError('Renter KYC is not verified or has expired', 403, 'KYC_REQUIRED');
  const pickup = await InspectionLog.exists({ booking: b._id, type: 'pickup' });
  if (!pickup) throw new AppError('Complete the 360° pickup inspection first', 409, 'INSPECTION_REQUIRED');
  b.status = 'active';
  b.actualPickupAt = new Date();
  await b.save();
  res.json({ booking: b });
});

/** Staff: close the trip after the return inspection and get deduction suggestions. */
export const complete = asyncHandler(async (req, res) => {
  const b = await Booking.findById(req.params.id);
  if (!b) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  if (b.status !== 'active') throw new AppError(`Booking is ${b.status}, expected active`, 409, 'INVALID_STATE');
  const [pickup, ret] = await Promise.all([
    InspectionLog.findOne({ booking: b._id, type: 'pickup' }),
    InspectionLog.findOne({ booking: b._id, type: 'return' }),
  ]);
  if (!ret) throw new AppError('Complete the return inspection first', 409, 'INSPECTION_REQUIRED');

  const vehicle = await Vehicle.findById(b.vehicle);
  b.status = 'completed';
  b.actualReturnAt = new Date();
  b.lateRisk = { level: 'none', checkedAt: new Date() };
  await b.save();

  vehicle.odometerKm = Math.max(vehicle.odometerKm, ret.odometerKm);
  if (vehicle.fuelType === 'EV' && ret.batteryPercent != null) vehicle.currentChargePercent = ret.batteryPercent;
  await vehicle.save();

  res.json({ booking: b, settlementSuggestion: suggestSettlement({ booking: b, vehicle, pickup, ret, returnedAt: b.actualReturnAt }) });
});

export const lateRisk = asyncHandler(async (_req, res) => res.json({ alerts: await computeLateRisk() }));
