import mongoose from 'mongoose';

const paymentTransactionSchema = new mongoose.Schema(
  {
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ['payment', 'refund'], required: true },

    amountPaise: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },

    razorpayOrderId: { type: String, index: true },
    razorpayPaymentId: { type: String, index: true, sparse: true },
    razorpayRefundId: { type: String },
    razorpaySignature: String,

    status: {
      type: String,
      enum: ['created', 'captured', 'failed', 'refund_pending', 'refunded'],
      default: 'created',
      index: true,
    },
    simulated: { type: Boolean, default: false },
    reason: String,
    failureReason: String,

    // Webhook idempotency: every processed Razorpay event id is stored here.
    processedEventIds: { type: [String], default: [] },
  },
  { timestamps: true }
);

// A payment id / refund id may only ever map to one transaction row.
paymentTransactionSchema.index({ razorpayPaymentId: 1, kind: 1 }, { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string' }, kind: 'payment' } });
paymentTransactionSchema.index({ razorpayRefundId: 1 }, { unique: true, partialFilterExpression: { razorpayRefundId: { $type: 'string' } } });

/** Global webhook event ledger: unique eventId => exactly-once processing. */
const webhookEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    event: String,
    receivedAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 },
  },
  { versionKey: false }
);

export const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema);
export default mongoose.model('PaymentTransaction', paymentTransactionSchema);
