import { env } from '../config/env.js';

export const INSURANCE_TIERS = {
  Basic: { perDay: 150, depositFactor: 1 },
  Standard: { perDay: 350, depositFactor: 0.75 },
  'Zero-Deductible': { perDay: 700, depositFactor: 0.4 },
};

const PERMIT_PER_DAY = 50;
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

function isWeekend(d) {
  const day = d.getDay(); // server local time; set TZ in deployment if needed
  return day === 0 || day === 6;
}

function isPeakSeason(d) {
  const m = d.getMonth(); // 0-based
  const day = d.getDate();
  return m === 9 || m === 10 || (m === 11 && day >= 20) || (m === 0 && day <= 2);
}

/**
 * Pure, deterministic pricing. Used by the simulator endpoint, booking creation
 * and Razorpay order creation, so totals can never come from the client.
 */
export function computePricing({ vehicle, startAt, endAt, estimatedKm = 0, insuranceTier = 'Basic', gstPercent = env.business.gstPercent }) {
  const tier = INSURANCE_TIERS[insuranceTier];
  if (!tier) throw new Error(`Unknown insurance tier: ${insuranceTier}`);

  const ms = endAt.getTime() - startAt.getTime();
  if (ms <= 0) throw new Error('endAt must be after startAt');

  const totalHours = Math.ceil(ms / 3600000);
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours - days * 24;
  const billableDays = Math.max(1, Math.ceil(totalHours / 24));

  // Remaining hours are billed hourly but never exceed a full day rate.
  const hourlyPart = Math.min(remHours * vehicle.hourlyRate, vehicle.dailyRate);
  const base = days * vehicle.dailyRate + hourlyPart;

  let multiplier = 1;
  const reasons = [];
  if (isWeekend(startAt) || isWeekend(endAt)) {
    multiplier *= 1.15;
    reasons.push('weekend');
  }
  if (isPeakSeason(startAt)) {
    multiplier *= 1.1;
    reasons.push('peak season');
  }
  multiplier = round2(Math.min(multiplier, 1.4));

  const baseAmount = round2(base * multiplier);

  const includedKm = (vehicle.includedKmPerDay ?? 200) * billableDays;
  const extraKm = Math.max(0, estimatedKm - includedKm);
  const extraKmCharge = round2(extraKm * (vehicle.extraKmRate ?? 10));

  const insuranceCharge = round2(tier.perDay * billableDays);
  const permitCharge = round2(PERMIT_PER_DAY * billableDays);

  const subtotal = round2(baseAmount + extraKmCharge + insuranceCharge + permitCharge);
  const taxAmount = round2((subtotal * gstPercent) / 100);
  const totalPayable = round2(subtotal + taxAmount);
  const securityDeposit = round2((vehicle.securityDeposit ?? 0) * tier.depositFactor);
  const grandTotal = round2(totalPayable + securityDeposit);

  return {
    currency: env.business.currency,
    hours: totalHours,
    billableDays,
    includedKm,
    extraKm,
    baseAmount,
    multiplier,
    multiplierReason: reasons.join(' + ') || 'standard',
    extraKmCharge,
    insuranceCharge,
    permitCharge,
    subtotal,
    taxAmount,
    totalPayable,
    securityDeposit,
    grandTotal,
    lines: [
      { label: `Base rental (${days}d ${remHours}h)`, amount: round2(base) },
      ...(multiplier !== 1 ? [{ label: `Demand multiplier x${multiplier} (${reasons.join(' + ')})`, amount: round2(baseAmount - base) }] : []),
      { label: `Extra km (${extraKm} km beyond ${includedKm} km included)`, amount: extraKmCharge },
      { label: `Insurance - ${insuranceTier}`, amount: insuranceCharge },
      { label: 'Permit / road fees', amount: permitCharge },
      { label: `GST (${gstPercent}%)`, amount: taxAmount },
      { label: 'Refundable security deposit', amount: securityDeposit },
    ],
  };
}

/** Rupees -> integer paise, as Razorpay requires. */
export const toPaise = (amountInRupees) => Math.round(amountInRupees * 100);
