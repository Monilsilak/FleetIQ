import { Router } from 'express';
import { z } from 'zod';
import Booking from '../models/Booking.js';
import Vehicle from '../models/Vehicle.js';
import InspectionLog, { ANGLES } from '../models/InspectionLog.js';
import { authenticate, staffOnly } from '../middleware/auth.js';
import { uploadFields, publicUrl } from '../middleware/upload.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { suggestSettlement } from '../services/settlementService.js';

const r = Router();
r.use(authenticate);

const bodySchema = z.object({
  bookingId: z.string().regex(/^[a-f\d]{24}$/i),
  type: z.enum(['pickup', 'return']),
  odometerKm: z.coerce.number().min(0),
  fuelPercent: z.coerce.number().min(0).max(100).optional(),
  batteryPercent: z.coerce.number().min(0).max(100).optional(),
  damages: z.string().optional(), // JSON array string (multipart)
  notes: z.string().max(1000).optional(),
});
const damageSchema = z.array(z.object({
  angle: z.enum(ANGLES).optional(), description: z.string().min(2).max(500),
  severity: z.enum(['minor', 'moderate', 'major']).default('minor'), estimatedCost: z.number().min(0).default(0),
}));

const fields = ANGLES.map((a) => ({ name: a, maxCount: 1 }));

/** Create a pickup/return inspection. All six angle photos are mandatory. */
r.post('/', staffOnly, ...uploadFields('inspections', fields), asyncHandler(async (req, res) => {
  const body = bodySchema.parse(req.body);
  const booking = await Booking.findById(body.bookingId);
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  const vehicle = await Vehicle.findById(booking.vehicle);
  if (await InspectionLog.exists({ booking: booking._id, type: body.type })) {
    throw new AppError(`A ${body.type} inspection is already recorded for this booking`, 409, 'ALREADY_EXISTS');
  }

  if (body.type === 'pickup') {
    if (booking.status !== 'confirmed' || booking.paymentStatus !== 'paid') throw new AppError('Pickup inspection requires a confirmed, paid booking', 409, 'INVALID_STATE');
  } else {
    if (booking.status !== 'active') throw new AppError('Return inspection requires an active trip', 409, 'INVALID_STATE');
    const pickup = await InspectionLog.findOne({ booking: booking._id, type: 'pickup' });
    if (!pickup) throw new AppError('No pickup inspection on record', 409, 'INVALID_STATE');
    if (body.odometerKm < pickup.odometerKm) throw new AppError('Return odometer cannot be lower than pickup odometer', 400, 'BAD_ODOMETER');
  }

  if (vehicle.fuelType === 'EV' ? body.batteryPercent == null : body.fuelPercent == null) {
    throw new AppError(vehicle.fuelType === 'EV' ? 'batteryPercent is required for EVs' : 'fuelPercent is required', 400, 'LEVEL_REQUIRED');
  }

  const missing = ANGLES.filter((a) => !req.files?.[a]?.[0]);
  if (missing.length) throw new AppError(`Missing photos: ${missing.join(', ')}`, 400, 'PHOTOS_REQUIRED');

  let damages = [];
  if (body.damages) {
    try { damages = damageSchema.parse(JSON.parse(body.damages)); } catch { throw new AppError('damages must be a valid JSON array', 400, 'BAD_DAMAGES'); }
  }

  const log = await InspectionLog.create({
    booking: booking._id, vehicle: booking.vehicle, type: body.type, inspector: req.user._id,
    odometerKm: body.odometerKm, fuelPercent: body.fuelPercent, batteryPercent: body.batteryPercent,
    photos: ANGLES.map((a) => ({ angle: a, url: publicUrl('inspections', req.files[a][0]) })),
    damages, notes: body.notes,
  });
  res.status(201).json({ inspection: log });
}));

/** Side-by-side payload: pickup vs return + computed deltas and deduction suggestion. */
r.get('/booking/:bookingId', asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.params.bookingId);
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  const staff = ['admin', 'inspector'].includes(req.user.role);
  if (!staff && String(booking.customer) !== String(req.user._id)) throw new AppError('Forbidden', 403, 'FORBIDDEN');

  const [pickup, ret, vehicle] = await Promise.all([
    InspectionLog.findOne({ booking: booking._id, type: 'pickup' }).populate('inspector', 'name'),
    InspectionLog.findOne({ booking: booking._id, type: 'return' }).populate('inspector', 'name'),
    Vehicle.findById(booking.vehicle),
  ]);
  const comparison = pickup && ret ? suggestSettlement({ booking, vehicle, pickup, ret, returnedAt: booking.actualReturnAt || new Date() }) : null;
  res.json({ pickup, return: ret, angles: ANGLES, comparison });
}));

r.post('/:id/acknowledge', asyncHandler(async (req, res) => {
  const log = await InspectionLog.findById(req.params.id);
  if (!log) throw new AppError('Inspection not found', 404, 'NOT_FOUND');
  const booking = await Booking.findById(log.booking);
  if (String(booking.customer) !== String(req.user._id)) throw new AppError('Only the renter can acknowledge', 403, 'FORBIDDEN');
  log.renterAcknowledged = true;
  await log.save();
  res.json({ inspection: log });
}));

export default r;
