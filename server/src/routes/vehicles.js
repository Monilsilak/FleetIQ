import { Router } from 'express';
import { z } from 'zod';
import Vehicle from '../models/Vehicle.js';
import Branch from '../models/Branch.js';
import Booking from '../models/Booking.js';
import { authenticate, adminOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { blankToUndefined } from '../middleware/blankToUndefined.js';
import { uploadSingle, publicUrl, removeUploadedByUrl } from '../middleware/upload.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { findAvailableVehicles, overlapFilter, expirePendingHolds } from '../services/bookingService.js';
import { computePricing, INSURANCE_TIERS } from '../services/pricingService.js';
import { evRangeCheck } from '../services/externalApis.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const CATEGORIES = ['hatchback', 'sedan', 'suv', 'muv', 'bike', 'scooter', 'luxury'];
const FUELS = ['Petrol', 'Diesel', 'Hybrid', 'EV'];

const listQuery = z.object({
  branch: objectId.optional(),
  fuelType: z.enum(FUELS).optional(),
  category: z.enum(CATEGORIES).optional(),
  startAt: z.coerce.date().optional(),
  endAt: z.coerce.date().optional(),
  q: z.string().max(60).optional(),
});
const simulateBody = z.object({
  vehicleId: objectId,
  startAt: z.coerce.date(),
  endAt: z.coerce.date(),
  estimatedKm: z.number().min(0).max(20000).default(0),
  insuranceTier: z.enum(['Basic', 'Standard', 'Zero-Deductible']).default('Basic'),
  distanceKm: z.number().min(0).optional(), // optional EV range check input
});

// Accepts JSON or multipart/form-data (everything arrives as strings, hence z.coerce).
const vehicleBody = z.object({
  plateNumber: z.string().trim().min(4).max(15).transform((s) => s.toUpperCase().replace(/\s+/g, '')),
  make: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(60),
  year: z.coerce.number().int().min(1990).max(2100).optional(),
  category: z.enum(CATEGORIES).optional(),
  seats: z.coerce.number().int().min(1).max(20).optional(),
  imageUrl: z.string().url().optional(),
  removeImage: z.enum(['true', 'false']).optional(), // PATCH only: delete the current image
  branch: objectId,
  fuelType: z.enum(FUELS),
  batteryCapacityKwh: z.coerce.number().positive().optional(),
  currentChargePercent: z.coerce.number().min(0).max(100).optional(),
  estimatedRangeKm: z.coerce.number().positive().optional(),
  connectorType: z.enum(['CCS2', 'CHAdeMO', 'Type2', 'GB/T', 'Bharat AC-001']).optional(),
  hourlyRate: z.coerce.number().min(0),
  dailyRate: z.coerce.number().min(0),
  includedKmPerDay: z.coerce.number().min(0).optional(),
  extraKmRate: z.coerce.number().min(0).optional(),
  securityDeposit: z.coerce.number().min(0).optional(),
  odometerKm: z.coerce.number().min(0).optional(),
  insuranceExpiry: z.coerce.date(),
  pucExpiry: z.coerce.date(),
  permitExpiry: z.coerce.date(),
  nextServiceKm: z.coerce.number().min(0).optional(),
  nextServiceDate: z.coerce.date().optional(),
  status: z.enum(['available', 'maintenance', 'retired']).optional(),
});

const EV_FIELDS = ['batteryCapacityKwh', 'currentChargePercent', 'estimatedRangeKm', 'connectorType'];

const r = Router();

const present = (v) => ({ ...v.toObject(), bookingLock: undefined, blockers: v.getBlockers(), rentable: v.getBlockers().length === 0 });

r.get('/', validate({ query: listQuery }), asyncHandler(async (req, res) => {
  await expirePendingHolds();
  const { branch, fuelType, category, startAt, endAt, q } = req.query;
  let vehicles;
  if (startAt && endAt) {
    vehicles = await findAvailableVehicles({ startAt, endAt, branchId: branch, fuelType, category });
  } else {
    const filter = { status: { $ne: 'retired' } };
    if (branch) filter.branch = branch;
    if (fuelType) filter.fuelType = fuelType;
    if (category) filter.category = category;
    vehicles = await Vehicle.find(filter).populate('branch', 'name code city');
  }
  if (q) vehicles = vehicles.filter((v) => `${v.make} ${v.model} ${v.plateNumber}`.toLowerCase().includes(q.toLowerCase()));
  res.json({ vehicles: vehicles.map(present), windowChecked: !!(startAt && endAt) });
}));

r.get('/branches', asyncHandler(async (_req, res) => res.json({ branches: await Branch.find({ isActive: true }) })));

/** Admin: every vehicle including retired ones. Must be declared before '/:id'. */
r.get('/admin/list', authenticate, adminOnly, asyncHandler(async (_req, res) => {
  const vehicles = await Vehicle.find({}).populate('branch', 'name code city').sort({ createdAt: -1 });
  res.json({ vehicles: vehicles.map(present) });
}));

r.post('/simulate', validate({ body: simulateBody }), asyncHandler(async (req, res) => {
  const { vehicleId, startAt, endAt, estimatedKm, insuranceTier, distanceKm } = req.body;
  if (endAt <= startAt) throw new AppError('endAt must be after startAt', 400, 'INVALID_DATES');
  const vehicle = await Vehicle.findById(vehicleId);
  if (!vehicle) throw new AppError('Vehicle not found', 404, 'NOT_FOUND');
  const pricing = computePricing({ vehicle, startAt, endAt, estimatedKm, insuranceTier });
  res.json({
    pricing,
    insuranceTiers: Object.entries(INSURANCE_TIERS).map(([name, t]) => ({ name, perDay: t.perDay })),
    blockers: vehicle.getBlockers(startAt, endAt),
    evRange: vehicle.fuelType === 'EV' && (distanceKm ?? estimatedKm) ? evRangeCheck(vehicle, distanceKm ?? estimatedKm) : undefined,
  });
}));

r.get('/:id', asyncHandler(async (req, res) => {
  const v = await Vehicle.findById(req.params.id).populate('branch');
  if (!v) throw new AppError('Vehicle not found', 404, 'NOT_FOUND');
  res.json({ vehicle: present(v) });
}));

/** Busy windows for calendar/timeline UIs (customer-safe: no renter details). */
r.get('/:id/availability', validate({ query: z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }) }), asyncHandler(async (req, res) => {
  const from = req.query.from || new Date();
  const to = req.query.to || new Date(Date.now() + 14 * 86400000);
  const busy = await Booking.find({ vehicle: req.params.id, ...overlapFilter(from, to) }).select('startAt endAt blockedUntil status').sort({ startAt: 1 });
  res.json({ busy });
}));

// ---------------- Admin: add / edit vehicles (multipart, optional `image` file) ----------------
r.post(
  '/',
  authenticate,
  adminOnly,
  ...uploadSingle('vehicles', 'image'),
  blankToUndefined,
  validate({ body: vehicleBody }),
  asyncHandler(async (req, res) => {
    const { removeImage: _ignored, ...data } = req.body;
    if (!(await Branch.exists({ _id: data.branch }))) throw new AppError('Branch not found', 404, 'BRANCH_NOT_FOUND');
    if (data.fuelType !== 'EV') for (const f of EV_FIELDS) delete data[f];
    if (req.file) data.imageUrl = publicUrl('vehicles', req.file);
    const vehicle = await Vehicle.create(data);
    res.status(201).json({ vehicle });
  })
);

r.patch(
  '/:id',
  authenticate,
  adminOnly,
  ...uploadSingle('vehicles', 'image'),
  blankToUndefined,
  validate({ body: vehicleBody.partial() }),
  asyncHandler(async (req, res) => {
    const v = await Vehicle.findById(req.params.id);
    if (!v) throw new AppError('Vehicle not found', 404, 'NOT_FOUND');

    const { removeImage, ...data } = req.body;
    if (data.branch && !(await Branch.exists({ _id: data.branch }))) throw new AppError('Branch not found', 404, 'BRANCH_NOT_FOUND');

    // Do not retire a vehicle that still has upcoming or running trips.
    if (data.status === 'retired' && v.status !== 'retired') {
      const busy = await Booking.exists({ vehicle: v._id, ...overlapFilter(new Date(), new Date('2100-01-01')) });
      if (busy) throw new AppError('Vehicle has upcoming or active bookings. Cancel or complete them before retiring it.', 409, 'HAS_BOOKINGS');
    }

    const oldImage = v.imageUrl;
    v.set(data);
    if (req.file) v.imageUrl = publicUrl('vehicles', req.file);
    else if (removeImage === 'true') v.imageUrl = undefined;
    if (v.fuelType !== 'EV') for (const f of EV_FIELDS) v[f] = undefined;

    await v.save();
    if (oldImage && oldImage !== v.imageUrl) await removeUploadedByUrl(oldImage);
    res.json({ vehicle: present(await v.populate('branch', 'name code city')) });
  })
);

export default r;
