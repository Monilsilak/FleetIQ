import mongoose from 'mongoose';

const maintenanceRecordSchema = new mongoose.Schema(
  {
    vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle', required: true, index: true },
    type: {
      type: String,
      enum: ['routine_service', 'tyre', 'brake', 'battery', 'repair', 'document_renewal', 'cleaning'],
      required: true,
    },
    critical: { type: Boolean, default: false },
    status: { type: String, enum: ['scheduled', 'in_progress', 'completed'], default: 'scheduled', index: true },
    scheduledFor: Date,
    completedAt: Date,
    odometerAtServiceKm: Number,
    nextServiceKm: Number,
    nextServiceDate: Date,
    cost: { type: Number, default: 0 },
    vendor: String,
    notes: String,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

maintenanceRecordSchema.index({ vehicle: 1, status: 1, scheduledFor: 1 });
maintenanceRecordSchema.index({ status: 1, critical: 1 });

export default mongoose.model('MaintenanceRecord', maintenanceRecordSchema);
