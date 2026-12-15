import { Router } from 'express';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { signedPrivateUrl } from '../services/storage.js';
import User from '../models/User.js';
import { authenticate, staffOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { uploadFields, publicUrl } from '../middleware/upload.js';
import { AppError, asyncHandler } from '../utils/AppError.js';

const r = Router();
r.use(authenticate);

const uploadBody = z.object({
  licenseNumber: z.string().min(5).max(30),
  licenseExpiry: z.coerce.date(),
  idNumber: z.string().min(4).max(30),
  idExpiry: z.coerce.date().optional(),
});

r.get('/me', asyncHandler(async (req, res) => res.json({ kyc: req.user.kyc })));

r.post('/upload', ...uploadFields('kyc', [{ name: 'license', maxCount: 1 }, { name: 'idProof', maxCount: 1 }]), validate({ body: uploadBody }), asyncHandler(async (req, res) => {
  const lic = req.files?.license?.[0];
  const idp = req.files?.idProof?.[0];
  if (!lic || !idp) throw new AppError("Both 'license' and 'idProof' files are required", 400, 'FILES_REQUIRED');
  const { licenseNumber, licenseExpiry, idNumber, idExpiry } = req.body;
  const now = new Date();
  if (licenseExpiry <= now) throw new AppError('Driving licence has expired', 400, 'LICENSE_EXPIRED');
  if (idExpiry && idExpiry <= now) throw new AppError('ID proof has expired', 400, 'ID_EXPIRED');
  if (req.user.kyc?.status === 'pending') throw new AppError('KYC is already under review', 409, 'KYC_PENDING');

  req.user.kyc = {
    status: 'pending',
    documents: [
      { type: 'driving_license', number: licenseNumber, fileUrl: publicUrl('kyc', lic), expiryDate: licenseExpiry },
      { type: 'id_proof', number: idNumber, fileUrl: publicUrl('kyc', idp), expiryDate: idExpiry },
    ],
  };
  await req.user.save();
  res.status(201).json({ kyc: req.user.kyc });
}));

r.get('/queue', staffOnly, asyncHandler(async (_req, res) => {
  const users = await User.find({ 'kyc.status': 'pending' }).select('name email phone kyc createdAt').sort({ updatedAt: 1 });
  res.json({ queue: users });
}));

/**
 * KYC documents are private. They are never served as public files: the owner or staff fetch them here
 * (with their access token) and the backend streams the bytes from Cloudinary or local disk.
 */
r.get('/:userId/documents/:docId/file', asyncHandler(async (req, res) => {
  const { userId, docId } = req.params;
  const isStaff = ['admin', 'inspector'].includes(req.user.role);
  if (!isStaff && String(req.user._id) !== userId) throw new AppError('Not allowed to view this document', 403, 'FORBIDDEN');
  if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(docId)) throw new AppError('Document not found', 404, 'NOT_FOUND');

  const user = await User.findById(userId).select('kyc');
  const doc = user?.kyc?.documents?.id(docId);
  if (!doc) throw new AppError('Document not found', 404, 'NOT_FOUND');

  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' });

  const signed = signedPrivateUrl(doc.fileUrl);
  if (signed) {
    const upstream = await fetch(signed);
    if (!upstream.ok || !upstream.body) throw new AppError('The document could not be retrieved from storage', 502, 'STORAGE_ERROR');
    res.set('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
    return Readable.fromWeb(upstream.body).pipe(res);
  }

  if (typeof doc.fileUrl === 'string' && doc.fileUrl.startsWith('/uploads/kyc/')) {
    const base = path.resolve(env.uploadDir, 'kyc');
    const target = path.resolve(base, path.basename(doc.fileUrl));
    if (target.startsWith(base + path.sep) && fs.existsSync(target)) return res.sendFile(target);
  }
  throw new AppError('The file for this document is missing', 404, 'FILE_MISSING');
}));

r.post('/:userId/review', staffOnly, validate({ body: z.object({ decision: z.enum(['verified', 'rejected']), reason: z.string().max(300).optional() }) }), asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.userId);
  if (!user || user.kyc?.status !== 'pending') throw new AppError('No pending KYC for this user', 404, 'NOT_FOUND');
  const { decision, reason } = req.body;
  if (decision === 'rejected' && !reason) throw new AppError('Rejection reason required', 400, 'REASON_REQUIRED');
  if (decision === 'verified') {
    const expired = user.kyc.documents.find((d) => d.expiryDate && d.expiryDate <= new Date());
    if (expired) throw new AppError(`Cannot verify: ${expired.type} has expired`, 400, 'DOC_EXPIRED');
  }
  user.kyc.status = decision;
  user.kyc.reviewedBy = req.user._id;
  user.kyc.reviewedAt = new Date();
  user.kyc.rejectionReason = decision === 'rejected' ? reason : undefined;
  await user.save();
  res.json({ userId: user._id, kycStatus: user.kyc.status });
}));

export default r;
