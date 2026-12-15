import { INSURANCE_TIERS } from './pricingService.js';

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const GRACE_MIN = 15;

/** Suggest post-trip deductions from pickup vs return inspections (staff makes the final call). */
export function suggestSettlement({ booking, vehicle, pickup, ret, returnedAt = new Date() }) {
  const tripKm = Math.max(0, (ret?.odometerKm ?? 0) - (pickup?.odometerKm ?? 0));
  const includedKm = booking.pricing?.includedKm ?? (vehicle.includedKmPerDay ?? 200) * Math.max(1, Math.ceil((booking.endAt - booking.startAt) / 86400000));
  const extraKm = Math.max(0, tripKm - includedKm);
  const extraKmCharge = round2(Math.max(0, extraKm * (vehicle.extraKmRate ?? 10) - (booking.pricing?.extraKmCharge ?? 0)));

  const lateMs = returnedAt - booking.endAt - GRACE_MIN * 60000;
  const lateMinutes = Math.max(0, Math.round(lateMs / 60000));
  const lateFee = round2(Math.ceil(lateMinutes / 60) * (vehicle.hourlyRate ?? 0) * 1.5);

  const pickupKeys = new Set((pickup?.damages || []).map((d) => `${d.angle}|${d.description.toLowerCase()}`));
  const newDamages = (ret?.damages || []).filter((d) => !pickupKeys.has(`${d.angle}|${d.description.toLowerCase()}`));
  const damageCost = round2(newDamages.reduce((s, d) => s + (d.estimatedCost || 0), 0));

  const fuelDelta = pickup?.fuelPercent != null && ret?.fuelPercent != null ? ret.fuelPercent - pickup.fuelPercent : null;
  const batteryDelta = pickup?.batteryPercent != null && ret?.batteryPercent != null ? ret.batteryPercent - pickup.batteryPercent : null;

  const deposit = booking.pricing?.securityDeposit ?? 0;
  const suggested = Math.min(deposit, round2(extraKmCharge + lateFee + damageCost));
  void INSURANCE_TIERS;

  return { tripKm, includedKm, extraKm, extraKmCharge, lateMinutes, lateFee, newDamages, damageCost, fuelDelta, batteryDelta, securityDeposit: deposit, suggestedDeduction: suggested };
}
