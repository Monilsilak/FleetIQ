import crypto from 'crypto';
import Razorpay from 'razorpay';
import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import Vehicle from '../models/Vehicle.js';
import PaymentTransaction, { WebhookEvent } from '../models/PaymentTransaction.js';
import { env, razorpaySimulated } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { computePricing, toPaise } from './pricingService.js';
import { overlapFilter } from './bookingService.js';

const razorpay = razorpaySimulated ? null : new Razorpay({ key_id: env.razorpay.keyId, key_secret: env.razorpay.keySecret });
export const isSimulated = () => razorpaySimulated;

const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');
function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
const simId = (prefix) => `${prefix}_SIM${crypto.randomBytes(7).toString('hex')}`;

/** Create a Razorpay order. Amount is ALWAYS recomputed on the server from the booking. */
export async function createOrder(booking, user) {
  if (booking.paymentStatus === 'paid') throw new AppError('Booking is already paid', 409, 'ALREADY_PAID');
  if (!['pending', 'expired'].includes(booking.status)) throw new AppError(`Cannot pay for a ${booking.status} booking`, 409, 'INVALID_STATE');
  if (booking.status === 'pending' && booking.holdExpiresAt && booking.holdExpiresAt < new Date()) {
    // Slot hold lapsed; payment can still proceed but confirmation re-checks availability.
  }

  const vehicle = await Vehicle.findById(booking.vehicle);
  const pricing = computePricing({
    vehicle,
    startAt: booking.startAt,
    endAt: booking.endAt,
    estimatedKm: booking.estimatedKm,
    insuranceTier: booking.insuranceTier,
  });
  const amountPaise = toPaise(pricing.grandTotal);
  const currency = env.business.currency;

  let orderId;
  if (razorpaySimulated) {
    orderId = simId('order');
  } else {
    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency,
      receipt: booking.reference,
      notes: { bookingId: String(booking._id), userId: String(user._id) },
    });
    orderId = order.id;
  }

  booking.pricing = { ...booking.pricing?.toObject?.(), ...pricing };
  booking.razorpayOrderId = orderId;
  await booking.save();

  await PaymentTransaction.create({
    booking: booking._id, user: user._id, kind: 'payment', amountPaise, currency,
    razorpayOrderId: orderId, status: 'created', simulated: razorpaySimulated,
  });

  return { orderId, amountPaise, currency, keyId: razorpaySimulated ? 'rzp_test_simulated' : env.razorpay.keyId, simulated: razorpaySimulated, bookingReference: booking.reference };
}

export function verifyCheckoutSignature({ orderId, paymentId, signature }) {
  if (razorpaySimulated) return signature === 'simulated_signature' && String(paymentId).startsWith('pay_SIM');
  return safeEqual(hmac(env.razorpay.keySecret, `${orderId}|${paymentId}`), signature);
}

/**
 * Idempotently mark an order as paid. Called by both /verify and the webhook,
 * so whichever arrives first wins and the other becomes a no-op.
 */
export async function markPaid({ orderId, paymentId, signature }) {
  const tx = await PaymentTransaction.findOneAndUpdate(
    { razorpayOrderId: orderId, kind: 'payment', status: 'created' },
    { $set: { status: 'captured', razorpayPaymentId: paymentId, razorpaySignature: signature } },
    { new: true }
  );
  if (!tx) {
    const existing = await PaymentTransaction.findOne({ razorpayOrderId: orderId, kind: 'payment' });
    if (!existing) throw new AppError('Unknown order', 404, 'ORDER_NOT_FOUND');
    return { booking: await Booking.findById(existing.booking), alreadyProcessed: true };
  }

  const booking = await Booking.findById(tx.booking);
  booking.paymentStatus = 'paid';
  booking.depositStatus = 'held';

  if (['pending', 'expired'].includes(booking.status)) {
    // Re-validate the slot: the hold may have lapsed while the customer was paying.
    const conflict = await Booking.findOne({
      _id: { $ne: booking._id }, vehicle: booking.vehicle, ...overlapFilter(booking.startAt, booking.blockedUntil),
    }).lean();
    if (conflict) {
      booking.status = 'cancelled';
      booking.notes = 'Auto-cancelled: slot was taken before payment completed; refund issued.';
      await booking.save();
      await refundPayment(booking, tx.amountPaise, 'Slot no longer available').catch((e) => console.error('[refund]', e.message));
      return { booking: await Booking.findById(booking._id), autoRefunded: true };
    }
    booking.status = 'confirmed';
    booking.holdExpiresAt = undefined;
  }
  await booking.save();
  return { booking };
}

export async function markFailed({ orderId, paymentId, reason }) {
  const tx = await PaymentTransaction.findOneAndUpdate(
    { razorpayOrderId: orderId, kind: 'payment', status: 'created' },
    { $set: { status: 'failed', razorpayPaymentId: paymentId, failureReason: reason } },
    { new: true }
  );
  if (tx) await Booking.updateOne({ _id: tx.booking, paymentStatus: 'unpaid' }, { $set: { paymentStatus: 'failed' } });
}

const refundedPaise = async (bookingId) => {
  const [r] = await PaymentTransaction.aggregate([
    { $match: { booking: new mongoose.Types.ObjectId(bookingId), kind: 'refund', status: { $in: ['refund_pending', 'refunded'] } } },
    { $group: { _id: null, total: { $sum: '$amountPaise' } } },
  ]);
  return r?.total || 0;
};

/** Full or partial refund against the captured payment. Never exceeds what was captured. */
export async function refundPayment(booking, amountPaise, reason) {
  const payment = await PaymentTransaction.findOne({ booking: booking._id, kind: 'payment', status: 'captured' });
  if (!payment) throw new AppError('No captured payment to refund', 409, 'NO_PAYMENT');
  const already = await refundedPaise(booking._id);
  const remaining = payment.amountPaise - already;
  if (amountPaise <= 0) throw new AppError('Refund amount must be positive', 400, 'BAD_AMOUNT');
  if (amountPaise > remaining) throw new AppError(`Refund exceeds remaining refundable amount (${remaining} paise)`, 409, 'REFUND_TOO_LARGE');

  let refundId;
  let status;
  if (razorpaySimulated) {
    refundId = simId('rfnd');
    status = 'refunded';
  } else {
    const r = await razorpay.payments.refund(payment.razorpayPaymentId, { amount: amountPaise, notes: { reason: reason || '', bookingId: String(booking._id) } });
    refundId = r.id;
    status = r.status === 'processed' ? 'refunded' : 'refund_pending';
  }

  await PaymentTransaction.create({
    booking: booking._id, user: payment.user, kind: 'refund', amountPaise, currency: payment.currency,
    razorpayOrderId: payment.razorpayOrderId, razorpayPaymentId: payment.razorpayPaymentId, razorpayRefundId: refundId,
    status, simulated: razorpaySimulated, reason,
  });

  booking.paymentStatus = already + amountPaise >= payment.amountPaise ? 'refunded' : 'partially_refunded';
  await booking.save();
  return { refundId, status, amountPaise };
}

/** Post-trip deposit settlement: deduct (damage/km/late) and refund the rest. */
export async function settleDeposit(booking, { deductionRupees = 0, reason }) {
  if (booking.status !== 'completed') throw new AppError('Deposit can only be settled after the trip is completed', 409, 'INVALID_STATE');
  if (booking.depositStatus !== 'held') throw new AppError('Deposit already settled', 409, 'ALREADY_SETTLED');
  if (booking.paymentStatus === 'unpaid' || booking.paymentStatus === 'failed') throw new AppError('Booking has no captured payment', 409, 'NO_PAYMENT');

  const deposit = booking.pricing?.securityDeposit ?? 0;
  if (deductionRupees < 0 || deductionRupees > deposit) throw new AppError(`Deduction must be between 0 and ${deposit}`, 400, 'BAD_AMOUNT');
  if (deductionRupees > 0 && !reason) throw new AppError('A reason is required when deducting from the deposit', 400, 'REASON_REQUIRED');

  const refundRupees = deposit - deductionRupees;
  let refund = null;
  if (refundRupees > 0) refund = await refundPayment(booking, toPaise(refundRupees), deductionRupees ? `Deposit refund after deduction: ${reason}` : 'Security deposit released');

  booking.depositStatus = deductionRupees > 0 ? 'deducted' : 'released';
  booking.depositDeductedAmount = deductionRupees;
  booking.deductionReason = reason;
  await booking.save();
  return { depositStatus: booking.depositStatus, deductionRupees, refundRupees, refund };
}

// ---------------- Webhook ----------------
export function verifyWebhookSignature(rawBody, signature) {
  if (!env.razorpay.webhookSecret) {
    // No secret configured => simulated mode only, never in production.
    return env.nodeEnv !== 'production' && signature === 'simulated_signature';
  }
  return safeEqual(hmac(env.razorpay.webhookSecret, rawBody), signature);
}

export async function handleWebhookEvent(eventId, body) {
  // Exactly-once ledger: duplicate event ids are acknowledged without reprocessing.
  try {
    await WebhookEvent.create({ eventId, event: body.event });
  } catch (e) {
    if (e.code === 11000) return { duplicate: true };
    throw e;
  }

  try {
    const pay = body.payload?.payment?.entity;
    const ord = body.payload?.order?.entity;
    switch (body.event) {
      case 'order.paid':
      case 'payment.captured':
        await markPaid({ orderId: pay?.order_id || ord?.id, paymentId: pay?.id, signature: 'webhook' });
        break;
      case 'payment.failed':
        await markFailed({ orderId: pay?.order_id, paymentId: pay?.id, reason: pay?.error_description });
        break;
      case 'refund.processed': {
        const ref = body.payload?.refund?.entity;
        if (ref?.id) await PaymentTransaction.updateOne({ razorpayRefundId: ref.id }, { $set: { status: 'refunded' } });
        break;
      }
      default:
        break; // ignore unhandled events
    }
  } catch (e) {
    if (e.code === 'ORDER_NOT_FOUND') return { ignored: 'unknown order' }; // not ours; don't make Razorpay retry forever
    // Let Razorpay retry: release the ledger slot so the retry is processed.
    await WebhookEvent.deleteOne({ eventId });
    throw e;
  }
  return { processed: true };
}
