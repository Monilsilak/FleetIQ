import { Router } from 'express';
import { z } from 'zod';
import Vehicle from '../models/Vehicle.js';
import Booking from '../models/Booking.js';
import User from '../models/User.js';
import MaintenanceRecord from '../models/MaintenanceRecord.js';
import PaymentTransaction from '../models/PaymentTransaction.js';
import { authenticate, staffOnly, adminOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { getFleetAlerts, runWatchdog } from '../services/fleetHealthService.js';
import { computeLateRisk } from '../services/lateRiskService.js';

const r = Router();
r.use(authenticate, staffOnly);
const objectId = z.string().regex(/^[a-f\d]{24}$/i);

// ---------------- Alerts & watchdog ----------------
r.get('/alerts', asyncHandler(async (_req, res) => {
  await runWatchdog();
  const [alerts, lateRisk] = await Promise.all([getFleetAlerts(), computeLateRisk()]);
  res.json({ alerts, lateRisk });
}));
r.post('/watchdog/run', adminOnly, asyncHandler(async (_req, res) => res.json(await runWatchdog())));

// ---------------- Maintenance ----------------
const maintBody = z.object({
  vehicle: objectId,
  type: z.enum(['routine_service', 'tyre', 'brake', 'battery', 'repair', 'document_renewal', 'cleaning']),
  critical: z.boolean().default(false),
  scheduledFor: z.coerce.date(),
  vendor: z.string().max(100).optional(), notes: z.string().max(500).optional(), cost: z.number().min(0).optional(),
});
r.get('/maintenance', asyncHandler(async (req, res) => {
  const q = {};
  if (req.query.vehicle) q.vehicle = req.query.vehicle;
  if (req.query.status) q.status = req.query.status;
  res.json({ records: await MaintenanceRecord.find(q).populate('vehicle', 'plateNumber make model').sort({ scheduledFor: 1 }).limit(200) });
}));
r.post('/maintenance', validate({ body: maintBody }), asyncHandler(async (req, res) => {
  const rec = await MaintenanceRecord.create({ ...req.body, createdBy: req.user._id });
  await runWatchdog();
  res.status(201).json({ record: rec });
}));
r.post('/maintenance/:id/complete', validate({ body: z.object({
  odometerAtServiceKm: z.number().min(0).optional(), nextServiceKm: z.number().min(0).optional(),
  nextServiceDate: z.coerce.date().optional(), cost: z.number().min(0).optional(),
}) }), asyncHandler(async (req, res) => {
  const rec = await MaintenanceRecord.findById(req.params.id);
  if (!rec) throw new AppError('Record not found', 404, 'NOT_FOUND');
  if (rec.status === 'completed') throw new AppError('Already completed', 409, 'INVALID_STATE');
  Object.assign(rec, req.body, { status: 'completed', completedAt: new Date() });
  await rec.save();
  const upd = {};
  if (req.body.nextServiceKm != null) upd.nextServiceKm = req.body.nextServiceKm;
  if (req.body.nextServiceDate) upd.nextServiceDate = req.body.nextServiceDate;
  if (Object.keys(upd).length) await Vehicle.updateOne({ _id: rec.vehicle }, { $set: upd });
  await runWatchdog();
  res.json({ record: rec });
}));

// ---------------- Challan / toll timestamp matcher ----------------
r.get('/challan-lookup', validate({ query: z.object({ plate: z.string().min(4), timestamp: z.coerce.date() }) }), asyncHandler(async (req, res) => {
  const plate = req.query.plate.replace(/\s+/g, '').toUpperCase();
  const ts = req.query.timestamp;
  const vehicle = await Vehicle.findOne({ plateNumber: { $in: [plate, req.query.plate.toUpperCase()] } });
  if (!vehicle) throw new AppError('No vehicle with that plate number', 404, 'NOT_FOUND');

  // Prefer real handover/return times; fall back to the booked window.
  const candidates = await Booking.find({
    vehicle: vehicle._id, status: { $in: ['active', 'completed'] },
    startAt: { $lte: new Date(ts.getTime() + 24 * 3600000) }, blockedUntil: { $gte: new Date(ts.getTime() - 24 * 3600000) },
  }).populate('customer', 'name email phone kyc.documents');

  const matches = candidates.map((b) => {
    const from = b.actualPickupAt || b.startAt;
    const to = b.actualReturnAt || b.endAt;
    const inside = ts >= from && ts <= to;
    const inBuffer = !inside && ts > to && ts <= b.blockedUntil;
    return inside || inBuffer ? {
      confidence: inside ? 'exact' : 'buffer_window',
      note: inBuffer ? 'Violation falls in the post-return turnaround buffer; verify with staff/inspection log.' : undefined,
      bookingId: b._id, reference: b.reference, window: { from, to },
      renter: { id: b.customer._id, name: b.customer.name, email: b.customer.email, phone: b.customer.phone,
        licenseNumber: b.customer.kyc?.documents?.find((d) => d.type === 'driving_license')?.number },
    } : null;
  }).filter(Boolean);

  res.json({ vehicle: { id: vehicle._id, plateNumber: vehicle.plateNumber, name: `${vehicle.make} ${vehicle.model}` }, timestamp: ts, matches,
    result: matches.length ? 'matched' : 'no_active_booking' });
}));

// ---------------- Analytics ----------------
r.get('/analytics/overview', asyncHandler(async (_req, res) => {
  await runWatchdog();
  const now = new Date();
  const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
  const since30 = new Date(now.getTime() - 30 * 86400000);
  const since14 = new Date(now.getTime() - 14 * 86400000);

  const [totalVehicles, blocked, activeTrips, todayBookings, pendingKyc, alerts, revenue, daily, timeline] = await Promise.all([
    Vehicle.countDocuments({ status: { $ne: 'retired' } }),
    Vehicle.find({ status: { $ne: 'retired' } }).then((vs) => vs.filter((v) => v.getBlockers().length).length),
    Booking.countDocuments({ status: 'active' }),
    Booking.countDocuments({ startAt: { $gte: startOfDay, $lt: new Date(startOfDay.getTime() + 86400000) }, status: { $in: ['confirmed', 'active', 'completed'] } }),
    User.countDocuments({ 'kyc.status': 'pending' }),
    getFleetAlerts(),
    PaymentTransaction.aggregate([{ $match: { createdAt: { $gte: since30 }, status: { $in: ['captured', 'refunded', 'refund_pending'] } } },
      { $group: { _id: '$kind', total: { $sum: '$amountPaise' } } }]),
    PaymentTransaction.aggregate([{ $match: { kind: 'payment', status: 'captured', createdAt: { $gte: since14 } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, paise: { $sum: '$amountPaise' }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Booking.find({ status: { $in: ['confirmed', 'active'] }, blockedUntil: { $gte: now }, startAt: { $lte: new Date(now.getTime() + 48 * 3600000) } })
      .populate('vehicle', 'plateNumber make model').select('vehicle startAt endAt blockedUntil status reference').sort({ startAt: 1 }).limit(100),
  ]);

  const paid = revenue.find((x) => x._id === 'payment')?.total || 0;
  const refunded = revenue.find((x) => x._id === 'refund')?.total || 0;
  res.json({
    kpis: {
      totalVehicles, blockedVehicles: blocked, rentableVehicles: totalVehicles - blocked, activeTrips, todayBookings, pendingKyc,
      criticalAlerts: alerts.filter((a) => a.severity === 'critical').length, totalAlerts: alerts.length,
      netRevenue30dRupees: Math.round((paid - refunded)) / 100,
    },
    revenueByDay: daily.map((d) => ({ date: d._id, revenue: d.paise / 100, payments: d.count })),
    timeline,
  });
}));

export default r;
