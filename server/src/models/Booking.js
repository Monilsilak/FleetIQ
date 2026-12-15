import mongoose from 'mongoose';

const lineSchema = new mongoose.Schema(
  { label: String, amount: Number },
  { _id: false }
);

const pricingSchema = new mongoose.Schema(
  {
    currency: { type: String, default: 'INR' },
    hours: Number,
    billableDays: Number,
    includedKm: Number,
    extraKm: Number,
    baseAmount: Number,
    multiplier: { type: Number, default: 1 },
    multiplierReason: String,
    extraKmCharge: Number,
    insuranceCharge: Number,
    permitCharge: Number,
    subtotal: Number,
    taxAmount: Number,
    totalPayable: Number, // rental total (excl. deposit)
    securityDeposit: Number,
    grandTotal: Number, // totalPayable + securityDeposit (charged via Razorpay)
    lines: [lineSchema],
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    reference: { type: String, unique: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },

    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    bufferMinutes: { type: Number, default: 60, min: 0 },
    blockedUntil: { type: Date, required: true }, // endAt + buffer; used in overlap queries

    actualPickupAt: Date,
    actualReturnAt: Date,

    pickup: { origin: String, destination: String },
    estimatedKm: { type: Number, default: 0 },
    insuranceTier: { type: String, enum: ['Basic', 'Standard', 'Zero-Deductible'], default: 'Basic' },

    pricing: pricingSchema,

    status: {
      type: String,
      enum: ['pending', 'confirmed', 'active', 'completed', 'cancelled', 'expired'],
      default: 'pending',
      index: true,
    },
    holdExpiresAt: Date, // pending bookings hold the slot only until this time

    paymentStatus: {
      type: String,
      enum: ['unpaid', 'paid', 'partially_refunded', 'refunded', 'failed'],
      default: 'unpaid',
      index: true,
    },
    depositStatus: { type: String, enum: ['held', 'released', 'deducted'], default: 'held' },
    depositDeductedAmount: { type: Number, default: 0 },
    deductionReason: String,

    razorpayOrderId: { type: String, index: true, sparse: true },

    lateRisk: {
      level: { type: String, enum: ['none', 'watch', 'high', 'overdue'], default: 'none' },
      checkedAt: Date,
      nextBookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' },
      standbyVehicleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle' },
    },

    notes: String,
  },
  { timestamps: true }
);

// Hot path: overlap detection per vehicle.
bookingSchema.index({ vehicle: 1, status: 1, startAt: 1, blockedUntil: 1 });
// Challan lookup & customer history.
bookingSchema.index({ vehicle: 1, startAt: 1, endAt: 1 });
bookingSchema.index({ customer: 1, createdAt: -1 });
bookingSchema.index({ branch: 1, status: 1, startAt: 1 });

bookingSchema.pre('validate', function (next) {
  if (this.startAt && this.endAt && this.endAt <= this.startAt) {
    return next(new Error('endAt must be after startAt'));
  }
  if (this.endAt) {
    this.blockedUntil = new Date(this.endAt.getTime() + (this.bufferMinutes || 0) * 60000);
  }
  if (!this.reference) {
    this.reference = 'BK' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
  }
  next();
});

export const BLOCKING_STATUSES = ['pending', 'confirmed', 'active'];

export default mongoose.model('Booking', bookingSchema);
