import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Branch from '../models/Branch.js';
import Vehicle from '../models/Vehicle.js';
import Booking from '../models/Booking.js';
import { authenticate, adminOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { blankToUndefined } from '../middleware/blankToUndefined.js';
import { AppError, asyncHandler } from '../utils/AppError.js';

const r = Router();
r.use(authenticate, adminOnly);

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// =====================================================================
// Branches
// =====================================================================
const branchBody = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(10).regex(/^[A-Za-z0-9_-]+$/, 'Letters, digits, - and _ only').transform((s) => s.toUpperCase()),
  address: z.string().trim().max(200).optional(),
  city: z.string().trim().max(80).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  openHour: z.coerce.number().int().min(0).max(23).optional(),
  closeHour: z.coerce.number().int().min(0).max(23).optional(),
  defaultBufferMinutes: z.coerce.number().int().min(0).max(1440).optional(),
  isActive: z.boolean().optional(),
});

function applyBranch(doc, { lat, lng, ...rest }) {
  doc.set(rest);
  if (lat !== undefined || lng !== undefined) {
    const [curLng, curLat] = doc.location?.coordinates || [0, 0];
    doc.location = { type: 'Point', coordinates: [lng ?? curLng, lat ?? curLat] };
  }
  if (doc.closeHour <= doc.openHour) throw new AppError('Closing hour must be after the opening hour', 400, 'BAD_HOURS');
}

const presentBranch = (b, counts = {}) => {
  const o = typeof b.toObject === 'function' ? b.toObject() : b;
  return { ...o, lat: o.location?.coordinates?.[1], lng: o.location?.coordinates?.[0], vehicleCount: counts.vehicles ?? 0, staffCount: counts.staff ?? 0 };
};

r.get('/branches', asyncHandler(async (_req, res) => {
  const [branches, vehicleCounts, staffCounts] = await Promise.all([
    Branch.find({}).sort({ name: 1 }),
    Vehicle.aggregate([{ $match: { status: { $ne: 'retired' } } }, { $group: { _id: '$branch', n: { $sum: 1 } } }]),
    User.aggregate([{ $match: { branch: { $ne: null }, role: { $in: ['admin', 'inspector'] } } }, { $group: { _id: '$branch', n: { $sum: 1 } } }]),
  ]);
  const vm = new Map(vehicleCounts.map((x) => [String(x._id), x.n]));
  const sm = new Map(staffCounts.map((x) => [String(x._id), x.n]));
  res.json({ branches: branches.map((b) => presentBranch(b, { vehicles: vm.get(String(b._id)), staff: sm.get(String(b._id)) })) });
}));

r.post('/branches', blankToUndefined, validate({ body: branchBody }), asyncHandler(async (req, res) => {
  const data = req.body;
  if (data.lat === undefined || data.lng === undefined) {
    throw new AppError('Latitude and longitude are required (they are used to find nearby EV chargers)', 400, 'COORDS_REQUIRED');
  }
  const branch = new Branch();
  applyBranch(branch, data);
  await branch.save(); // duplicate code => 409 via the error handler
  res.status(201).json({ branch: presentBranch(branch) });
}));

r.patch('/branches/:id', blankToUndefined, validate({ params: z.object({ id: objectId }), body: branchBody.partial() }), asyncHandler(async (req, res) => {
  const branch = await Branch.findById(req.params.id);
  if (!branch) throw new AppError('Branch not found', 404, 'NOT_FOUND');

  if (req.body.isActive === false && branch.isActive) {
    const vehicles = await Vehicle.countDocuments({ branch: branch._id, status: { $ne: 'retired' } });
    if (vehicles > 0) throw new AppError(`Move or retire this branch's ${vehicles} vehicle(s) before deactivating it`, 409, 'BRANCH_HAS_VEHICLES');
  }
  applyBranch(branch, req.body);
  await branch.save();
  res.json({ branch: presentBranch(branch) });
}));

r.delete('/branches/:id', validate({ params: z.object({ id: objectId }) }), asyncHandler(async (req, res) => {
  const branch = await Branch.findById(req.params.id);
  if (!branch) throw new AppError('Branch not found', 404, 'NOT_FOUND');
  const [vehicles, users, bookings] = await Promise.all([
    Vehicle.countDocuments({ branch: branch._id }),
    User.countDocuments({ branch: branch._id }),
    Booking.countDocuments({ branch: branch._id }),
  ]);
  if (vehicles || users || bookings) {
    throw new AppError(
      `Cannot delete: branch has ${vehicles} vehicle(s), ${users} user(s) and ${bookings} booking(s). Deactivate it instead.`,
      409,
      'BRANCH_IN_USE'
    );
  }
  await branch.deleteOne();
  res.json({ ok: true });
}));

// =====================================================================
// Users
// =====================================================================
const ROLES = ['customer', 'inspector', 'admin'];

const presentUser = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email,
  phone: u.phone,
  role: u.role,
  branch: u.branch ? { id: u.branch._id || u.branch, name: u.branch.name, code: u.branch.code } : null,
  isActive: u.isActive,
  kycStatus: u.kyc?.status || 'none',
  createdAt: u.createdAt,
});

const listQuery = z.object({
  role: z.enum(ROLES).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  q: z.string().trim().max(60).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

const createUserBody = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).max(20).optional(),
  password: z.string().min(8).max(128),
  role: z.enum(ROLES),
  branch: objectId.optional(),
});

const patchUserBody = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(7).max(20).optional(),
  role: z.enum(ROLES).optional(),
  branch: objectId.nullable().optional(), // null clears the branch
  isActive: z.boolean().optional(),
});

const revokeSessions = (id) => User.updateOne({ _id: id }, { $set: { refreshTokens: [] } });

async function assertNotLastAdmin(userId) {
  const others = await User.countDocuments({ role: 'admin', isActive: true, _id: { $ne: userId } });
  if (others === 0) throw new AppError('This is the only active admin. Create or promote another admin first.', 409, 'LAST_ADMIN');
}

r.get('/users', blankToUndefined, validate({ query: listQuery }), asyncHandler(async (req, res) => {
  const { role, status, q, limit } = req.query;
  const filter = {};
  if (role) filter.role = role;
  if (status) filter.isActive = status === 'active';
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }
  const users = await User.find(filter).populate('branch', 'name code').sort({ createdAt: -1 }).limit(limit);
  res.json({ users: users.map(presentUser) });
}));

r.post('/users', blankToUndefined, validate({ body: createUserBody }), asyncHandler(async (req, res) => {
  const { password, branch, ...rest } = req.body;
  if (branch && !(await Branch.exists({ _id: branch }))) throw new AppError('Branch not found', 404, 'BRANCH_NOT_FOUND');
  const user = await User.create({ ...rest, email: rest.email.toLowerCase(), branch, passwordHash: await bcrypt.hash(password, 10) });
  await user.populate('branch', 'name code');
  res.status(201).json({ user: presentUser(user) });
}));

r.patch('/users/:id', validate({ params: z.object({ id: objectId }), body: patchUserBody }), asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');
  const { name, phone, role, branch, isActive } = req.body;
  const self = String(user._id) === String(req.user._id);

  const demoting = role !== undefined && role !== user.role && user.role === 'admin';
  const deactivating = isActive === false && user.isActive;
  if (self && (demoting || deactivating)) {
    throw new AppError('You cannot remove your own admin access or deactivate your own account', 409, 'SELF_LOCKOUT');
  }
  if ((demoting || deactivating) && user.role === 'admin') await assertNotLastAdmin(user._id);

  if (branch && !(await Branch.exists({ _id: branch }))) throw new AppError('Branch not found', 404, 'BRANCH_NOT_FOUND');

  const roleChanged = role !== undefined && role !== user.role;
  if (name !== undefined) user.name = name;
  if (phone !== undefined) user.phone = phone;
  if (role !== undefined) user.role = role;
  if (branch !== undefined) user.branch = branch === null ? undefined : branch;
  if (isActive !== undefined) user.isActive = isActive;
  await user.save();

  // Sign the user out everywhere when their access changes.
  if (deactivating || roleChanged) await revokeSessions(user._id);

  await user.populate('branch', 'name code');
  res.json({ user: presentUser(user) });
}));

r.post('/users/:id/reset-password', validate({ params: z.object({ id: objectId }), body: z.object({ password: z.string().min(8).max(128) }) }), asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');
  user.passwordHash = await bcrypt.hash(req.body.password, 10);
  await user.save();
  await revokeSessions(user._id); // old sessions must not survive a password reset
  res.json({ ok: true });
}));

export default r;
