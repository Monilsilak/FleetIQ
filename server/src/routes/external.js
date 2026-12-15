import { Router } from 'express';
import { z } from 'zod';
import Vehicle from '../models/Vehicle.js';
import Branch from '../models/Branch.js';
import { validate } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { getRouteDistance, getNearbyChargers, getRates, taxDefaults, evRangeCheck } from '../services/externalApis.js';

const r = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i);

r.get('/distance', validate({ query: z.object({ origin: z.string().min(2).max(200), destination: z.string().min(2).max(200) }) }),
  asyncHandler(async (req, res) => res.json(await getRouteDistance(req.query.origin, req.query.destination))));

r.get('/chargers', validate({ query: z.object({
  lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional(),
  branchId: objectId.optional(), radiusKm: z.coerce.number().min(1).max(100).default(25),
}) }), asyncHandler(async (req, res) => {
  let { lat, lng } = req.query;
  if ((lat == null || lng == null) && req.query.branchId) {
    const b = await Branch.findById(req.query.branchId).lean();
    if (b) [lng, lat] = b.location.coordinates;
  }
  if (lat == null || lng == null) throw new AppError('Provide lat & lng or branchId', 400, 'MISSING_COORDS');
  res.json(await getNearbyChargers(lat, lng, req.query.radiusKm));
}));

/** EV range check: distance (km) vs the vehicle's current charge, plus chargers near the branch. */
r.get('/range-check', validate({ query: z.object({ vehicleId: objectId, distanceKm: z.coerce.number().min(1), roundTrip: z.enum(['true', 'false']).default('false') }) }),
  asyncHandler(async (req, res) => {
    const v = await Vehicle.findById(req.query.vehicleId).populate('branch');
    if (!v) throw new AppError('Vehicle not found', 404, 'NOT_FOUND');
    if (v.fuelType !== 'EV') throw new AppError('Range check applies to EVs only', 400, 'NOT_EV');
    const check = evRangeCheck(v, req.query.distanceKm, { roundTrip: req.query.roundTrip === 'true' });
    const [lng, lat] = v.branch.location.coordinates;
    const chargers = check.withinRange ? null : await getNearbyChargers(lat, lng, 25);
    res.json({ ...check, connectorType: v.connectorType, chargers });
  }));

r.get('/fx', validate({ query: z.object({ base: z.string().length(3).default('INR') }) }),
  asyncHandler(async (req, res) => res.json({ ...(await getRates(req.query.base.toUpperCase())), tax: taxDefaults() })));

export default r;
