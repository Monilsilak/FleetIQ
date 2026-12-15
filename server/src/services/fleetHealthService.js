import Vehicle from '../models/Vehicle.js';
import MaintenanceRecord from '../models/MaintenanceRecord.js';

const DAY = 86400000;

/** Recompute criticalMaintenanceOverdue for every vehicle (run on a timer + on demand). */
export async function runWatchdog(now = new Date()) {
  const overdueIds = await MaintenanceRecord.distinct('vehicle', {
    critical: true,
    status: { $in: ['scheduled', 'in_progress'] },
    scheduledFor: { $lte: now },
  });
  const [a, b] = await Promise.all([
    Vehicle.updateMany({ _id: { $in: overdueIds }, criticalMaintenanceOverdue: false }, { $set: { criticalMaintenanceOverdue: true } }),
    Vehicle.updateMany({ _id: { $nin: overdueIds }, criticalMaintenanceOverdue: true }, { $set: { criticalMaintenanceOverdue: false } }),
  ]);
  return { flagged: a.modifiedCount, cleared: b.modifiedCount };
}

/** All fleet alerts, sorted by severity. */
export async function getFleetAlerts(now = new Date(), { warnDays = 30 } = {}) {
  const vehicles = await Vehicle.find({ status: { $ne: 'retired' } }).populate('branch', 'name code');
  const alerts = [];
  const push = (v, type, severity, message, dueDate) =>
    alerts.push({ type, severity, vehicleId: v._id, plateNumber: v.plateNumber, vehicle: `${v.make} ${v.model}`, branch: v.branch?.code, message, dueDate });

  for (const v of vehicles) {
    for (const [field, label] of [['insuranceExpiry', 'Insurance'], ['pucExpiry', 'PUC'], ['permitExpiry', 'Permit']]) {
      const d = v[field];
      const days = Math.ceil((d - now) / DAY);
      if (days <= 0) push(v, `${field}_expired`, 'critical', `${label} expired ${Math.abs(days)} day(s) ago - bookings blocked`, d);
      else if (days <= warnDays) push(v, `${field}_expiring`, days <= 7 ? 'high' : 'medium', `${label} expires in ${days} day(s)`, d);
    }
    if (v.nextServiceKm != null) {
      const left = v.nextServiceKm - v.odometerKm;
      if (left <= 0) push(v, 'service_km_overdue', 'critical', `Service overdue by ${Math.abs(left)} km - bookings blocked`);
      else if (left <= 500) push(v, 'service_km_soon', 'medium', `Service due in ${left} km`);
    }
    if (v.nextServiceDate) {
      const days = Math.ceil((v.nextServiceDate - now) / DAY);
      if (days <= 0) push(v, 'service_date_overdue', 'critical', `Service date passed ${Math.abs(days)} day(s) ago - bookings blocked`, v.nextServiceDate);
      else if (days <= 14) push(v, 'service_date_soon', 'medium', `Service due in ${days} day(s)`, v.nextServiceDate);
    }
    if (v.criticalMaintenanceOverdue) push(v, 'maintenance_overdue', 'critical', 'Critical maintenance task overdue - bookings blocked');
  }

  const rank = { critical: 0, high: 1, medium: 2 };
  return alerts.sort((x, y) => rank[x.severity] - rank[y.severity]);
}
