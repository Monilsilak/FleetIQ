import mongoose from 'mongoose';

export const ANGLES = ['front', 'rear', 'left', 'right', 'interior', 'odometer'];

const photoSchema = new mongoose.Schema(
  {
    angle: { type: String, enum: ANGLES, required: true },
    url: { type: String, required: true },
    note: { type: String, maxlength: 300 },
    capturedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const damageSchema = new mongoose.Schema(
  {
    angle: { type: String, enum: ANGLES },
    description: { type: String, required: true, maxlength: 500 },
    severity: { type: String, enum: ['minor', 'moderate', 'major'], default: 'minor' },
    estimatedCost: { type: Number, default: 0 },
  },
  { _id: true }
);

const inspectionLogSchema = new mongoose.Schema(
  {
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true, index: true },
    type: { type: String, enum: ['pickup', 'return'], required: true },
    inspector: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    odometerKm: { type: Number, required: true, min: 0 },
    fuelPercent: { type: Number, min: 0, max: 100 }, // ICE
    batteryPercent: { type: Number, min: 0, max: 100 }, // EV

    photos: {
      type: [photoSchema],
      validate: {
        validator: (arr) => ANGLES.every((a) => arr.some((p) => p.angle === a)),
        message: `All angles required: ${ANGLES.join(', ')}`,
      },
    },
    damages: [damageSchema],
    renterAcknowledged: { type: Boolean, default: false },
    notes: String,
  },
  { timestamps: true }
);

// Exactly one pickup and one return inspection per booking.
inspectionLogSchema.index({ booking: 1, type: 1 }, { unique: true });

export default mongoose.model('InspectionLog', inspectionLogSchema);
