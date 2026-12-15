import { z } from 'zod';
import Booking from '../models/Booking.js';
import PaymentTransaction from '../models/PaymentTransaction.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import * as pay from '../services/paymentService.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
export const orderSchema = z.object({ bookingId: objectId });
export const verifySchema = z.object({
  bookingId: objectId,
  razorpay_order_id: z.string().min(5),
  razorpay_payment_id: z.string().min(5),
  razorpay_signature: z.string().min(5),
});
export const settleSchema = z.object({ bookingId: objectId, deductionAmount: z.number().min(0).default(0), reason: z.string().max(500).optional() });
export const refundSchema = z.object({ bookingId: objectId, amount: z.number().positive().optional(), reason: z.string().max(500).optional() });

async function ownBooking(req, id) {
  const booking = await Booking.findById(id);
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  const staff = ['admin', 'inspector'].includes(req.user.role);
  if (!staff && String(booking.customer) !== String(req.user._id)) throw new AppError('Forbidden', 403, 'FORBIDDEN');
  return booking;
}

export const createOrder = asyncHandler(async (req, res) => {
  const booking = await ownBooking(req, req.body.bookingId);
  res.status(201).json(await pay.createOrder(booking, req.user));
});

export const verifyPayment = asyncHandler(async (req, res) => {
  const { bookingId, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;
  const booking = await ownBooking(req, bookingId);
  if (booking.razorpayOrderId !== orderId) throw new AppError('Order does not belong to this booking', 400, 'ORDER_MISMATCH');
  if (!pay.verifyCheckoutSignature({ orderId, paymentId, signature })) throw new AppError('Payment signature verification failed', 400, 'BAD_SIGNATURE');
  const result = await pay.markPaid({ orderId, paymentId, signature });
  res.json({ verified: true, booking: result.booking, alreadyProcessed: !!result.alreadyProcessed, autoRefunded: !!result.autoRefunded });
});

/** Raw-body webhook. Mounted with express.raw() BEFORE express.json() in app.js. */
export const webhook = asyncHandler(async (req, res) => {
  const raw = req.body; // Buffer
  const signature = req.get('X-Razorpay-Signature');
  if (!Buffer.isBuffer(raw) || !pay.verifyWebhookSignature(raw, signature)) {
    return res.status(400).json({ error: { code: 'BAD_SIGNATURE', message: 'Invalid webhook signature' } });
  }
  const body = JSON.parse(raw.toString('utf8'));
  const eventId = req.get('X-Razorpay-Event-Id') || `${body.event}:${body.payload?.payment?.entity?.id || body.payload?.refund?.entity?.id || body.created_at}`;
  const result = await pay.handleWebhookEvent(eventId, body);
  res.json({ ok: true, ...result });
});

export const settleDeposit = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.body.bookingId);
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  res.json(await pay.settleDeposit(booking, { deductionRupees: req.body.deductionAmount, reason: req.body.reason }));
});

export const manualRefund = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.body.bookingId);
  if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
  const payment = await PaymentTransaction.findOne({ booking: booking._id, kind: 'payment', status: 'captured' });
  if (!payment) throw new AppError('No captured payment', 409, 'NO_PAYMENT');
  const amountPaise = req.body.amount ? Math.round(req.body.amount * 100) : payment.amountPaise;
  res.json(await pay.refundPayment(booking, amountPaise, req.body.reason || 'Manual refund'));
});

export const listForBooking = asyncHandler(async (req, res) => {
  await ownBooking(req, req.params.bookingId);
  res.json({ transactions: await PaymentTransaction.find({ booking: req.params.bookingId }).select('-processedEventIds -razorpaySignature').sort({ createdAt: 1 }) });
});

export const mode = (_req, res) => res.json({ simulated: pay.isSimulated() });
