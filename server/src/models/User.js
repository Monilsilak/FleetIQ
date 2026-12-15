import mongoose from 'mongoose';

const kycDocSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['driving_license', 'id_proof'], required: true },
    number: { type: String, trim: true },
    fileUrl: { type: String, required: true },
    expiryDate: { type: Date },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const refreshTokenSchema = new mongoose.Schema(
  {
    jti: { type: String, required: true },
    tokenHash: { type: String, required: true },
    family: { type: String, required: true }, // rotation family, for reuse detection
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
    userAgent: String,
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['customer', 'inspector', 'admin'], default: 'customer', index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }, // for staff

    kyc: {
      status: { type: String, enum: ['none', 'pending', 'verified', 'rejected'], default: 'none', index: true },
      documents: [kycDocSchema],
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      reviewedAt: Date,
      rejectionReason: String,
    },

    refreshTokens: { type: [refreshTokenSchema], select: false, default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

/** KYC is usable only if verified and every document is unexpired. */
userSchema.methods.kycIsValidOn = function (date = new Date()) {
  if (this.kyc?.status !== 'verified') return false;
  const docs = this.kyc.documents || [];
  if (!docs.length) return false;
  return docs.every((d) => !d.expiryDate || d.expiryDate > date);
};

userSchema.methods.toSafeJSON = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    phone: this.phone,
    role: this.role,
    branch: this.branch,
    kycStatus: this.kyc?.status || 'none',
  };
};

export default mongoose.model('User', userSchema);
