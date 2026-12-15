import mongoose from 'mongoose';

const branchSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    address: { type: String, trim: true },
    city: { type: String, trim: true, index: true },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [0, 0] }, // [lng, lat]
    },
    openHour: { type: Number, default: 6, min: 0, max: 23 },
    closeHour: { type: Number, default: 22, min: 0, max: 23 },
    defaultBufferMinutes: { type: Number, default: 60, min: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

branchSchema.index({ location: '2dsphere' });

export default mongoose.model('Branch', branchSchema);
