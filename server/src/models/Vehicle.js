import mongoose from 'mongoose';

const vehicleSchema = new mongoose.Schema(
  {
    plateNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
    make: { type: String, required: true, trim: true },
    model: { type: String, required: true, trim: true },
    year: { type: Number, min: 1990 },
    category: { type: String, enum: ['hatchback', 'sedan', 'suv', 'muv', 'bike', 'scooter', 'luxury'], default: 'sedan', index: true },
    seats: { type: Number, default: 5 },
    imageUrl: String,
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },

    fuelType: { type: String, enum: ['Petrol', 'Diesel', 'Hybrid', 'EV'], required: true, index: true },

    // EV-only fields
    batteryCapacityKwh: { type: Number, min: 0 },
    currentChargePercent: { type: Number, min: 0, max: 100 },
    estimatedRangeKm: { type: Number, min: 0 },
    connectorType: { type: String, enum: ['CCS2', 'CHAdeMO', 'Type2', 'GB/T', 'Bharat AC-001'] },

    // Pricing
    hourlyRate: { type: Number, required: true, min: 0 },
    dailyRate: { type: Number, required: true, min: 0 },
    includedKmPerDay: { type: Number, default: 200 },
    extraKmRate: { type: Number, default: 10 },
    securityDeposit: { type: Number, default: 5000 },

    // Fleet health / compliance
    odometerKm: { type: Number, default: 0, min: 0 },
    insuranceExpiry: { type: Date, required: true },
    pucExpiry: { type: Date, required: true },
    permitExpiry: { type: Date, required: true },
    nextServiceKm: { type: Number }, // service due by odometer
    nextServiceDate: { type: Date }, // service due by date
    criticalMaintenanceOverdue: { type: Boolean, default: false }, // set by watchdog

    status: { type: String, enum: ['available', 'maintenance', 'retired'], default: 'available', index: true },

    // Bumped inside booking transactions: serialises concurrent bookings per vehicle
    // (write-write conflict on this doc makes the 2nd transaction retry/fail).
    bookingLock: { type: Number, default: 0 },
  },
  { timestamps: true }
);

vehicleSchema.index({ branch: 1, status: 1, fuelType: 1 });
vehicleSchema.index({ insuranceExpiry: 1 });
vehicleSchema.index({ pucExpiry: 1 });
vehicleSchema.index({ permitExpiry: 1 });

vehicleSchema.pre('validate', function (next) {
  if (this.fuelType === 'EV') {
    if (this.batteryCapacityKwh == null || this.estimatedRangeKm == null || !this.connectorType) {
      const e = new Error('EV vehicles require battery capacity (kWh), range (km) and connector type');
      e.status = 400; // surface as a 400 instead of a generic 500
      e.code = 'EV_FIELDS_REQUIRED';
      return next(e);
    }
    if (this.currentChargePercent == null) this.currentChargePercent = 100;
  }
  next();
});

/** Returns list of compliance/maintenance blockers (empty array => rentable). */
vehicleSchema.methods.getBlockers = function (at = new Date(), endAt = at) {
  const blockers = [];
  if (this.status !== 'available') blockers.push(`vehicle_${this.status}`);
  if (this.insuranceExpiry <= endAt) blockers.push('insurance_expired');
  if (this.pucExpiry <= endAt) blockers.push('puc_expired');
  if (this.permitExpiry <= endAt) blockers.push('permit_expired');
  if (this.criticalMaintenanceOverdue) blockers.push('maintenance_overdue');
  if (this.nextServiceKm != null && this.odometerKm >= this.nextServiceKm) blockers.push('service_km_overdue');
  if (this.nextServiceDate && this.nextServiceDate <= at) blockers.push('service_date_overdue');
  return blockers;
};

export default mongoose.model('Vehicle', vehicleSchema);
