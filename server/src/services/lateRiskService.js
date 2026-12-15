import Booking from '../models/Booking.js';
import { findAvailableVehicles } from './bookingService.js';

/**
 * Late-return risk for every active trip. A trip is risky when the vehicle will not be
 * ready (return + turnaround buffer) before the next back-to-back booking starts.
 */
export async function computeLateRisk(now = new Date()) {
  const active = await Booking.find({ status: 'active' }).populate('vehicle', 'plateNumber make model category fuelType branch').populate('customer', 'name phone');
  const out = [];

  for (const b of active) {
    const overdue = now > b.endAt;
    const minutesToReturn = Math.round((b.endAt - now) / 60000);
    const readyAt = new Date(Math.max(now.getTime(), b.endAt.getTime()) + b.bufferMinutes * 60000);

    const next = await Booking.findOne({
      vehicle: b.vehicle._id,
      _id: { $ne: b._id },
      startAt: { $gt: b.startAt },
      $or: [{ status: 'confirmed' }, { status: 'pending', holdExpiresAt: { $gt: now } }],
    }).sort({ startAt: 1 });

    const slackMin = next ? Math.round((next.startAt - readyAt) / 60000) : null;

    let level = 'none';
    if (overdue) level = 'overdue';
    else if (next && minutesToReturn <= 180) level = slackMin <= 0 ? 'high' : slackMin <= 60 ? 'watch' : 'none';

    let standby = null;
    if (next && level !== 'none' && (slackMin ?? 0) <= 60) {
      const opts = { startAt: next.startAt, endAt: next.endAt, branchId: b.vehicle.branch, bufferMinutes: next.bufferMinutes };
      let cands = await findAvailableVehicles({ ...opts, category: b.vehicle.category, fuelType: b.vehicle.fuelType });
      if (!cands.length) cands = await findAvailableVehicles({ ...opts, category: b.vehicle.category });
      if (!cands.length) cands = await findAvailableVehicles(opts);
      const c = cands.find((v) => String(v._id) !== String(b.vehicle._id));
      if (c) standby = { id: c._id, plateNumber: c.plateNumber, name: `${c.make} ${c.model}`, fuelType: c.fuelType, category: c.category };
    }

    b.lateRisk = { level, checkedAt: now, nextBookingId: next?._id, standbyVehicleId: standby?.id };
    await b.save();

    if (level !== 'none') {
      out.push({
        bookingId: b._id,
        reference: b.reference,
        level,
        vehicle: { id: b.vehicle._id, plateNumber: b.vehicle.plateNumber, name: `${b.vehicle.make} ${b.vehicle.model}` },
        customer: { name: b.customer?.name, phone: b.customer?.phone },
        dueAt: b.endAt,
        minutesToReturn,
        nextBooking: next ? { id: next._id, reference: next.reference, startsAt: next.startAt, slackMinutes: slackMin } : null,
        standbyVehicle: standby,
      });
    }
  }

  const rank = { overdue: 0, high: 1, watch: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
