import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { cloudEnabled, uploadToCloud, destroyFromCloud, removeCloudByRef } from '../services/storage.js';

const MB = 1024 * 1024;
const MAX_FILE = 10 * MB;
const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const PDF_TYPES = { 'application/pdf': '.pdf' };

/** Upload areas. Each lives in its own sub-folder of UPLOAD_DIR and is served at /uploads/<kind>/... */
const KINDS = {
  kyc: { allowPdf: true },
  inspections: { allowPdf: false },
  vehicles: { allowPdf: false },
};

const root = () => path.resolve(env.uploadDir);
const unlinkQuiet = (p) => fs.promises.unlink(p).catch(() => {});

const multers = new Map();
function getMulter(kind) {
  if (multers.has(kind)) return multers.get(kind);
  const { allowPdf } = KINDS[kind];
  const allowed = allowPdf ? { ...IMAGE_TYPES, ...PDF_TYPES } : IMAGE_TYPES;
  const dir = path.join(root(), kind);
  fs.mkdirSync(dir, { recursive: true });

  const m = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, dir),
      filename: (_req, file, cb) => cb(null, crypto.randomUUID() + allowed[file.mimetype]),
    }),
    limits: { fileSize: MAX_FILE, files: 10 },
    fileFilter: (_req, file, cb) => {
      if (allowed[file.mimetype]) return cb(null, true);
      const heic = /hei[cf]/i.test(file.mimetype) || /\.hei[cf]$/i.test(file.originalname || '');
      return cb(
        new AppError(
          heic
            ? 'HEIC/HEIF photos are not supported. Pick the photo through the app (it converts to JPEG) or set the camera format to "Most Compatible".'
            : `Only JPG, PNG or WEBP images are allowed${allowPdf ? ' (or PDF)' : ''}`,
          415,
          'BAD_FILE'
        )
      );
    },
  });
  multers.set(kind, m);
  return m;
}

/** Every file multer stored for this request, whatever the upload shape (.single / .array / .fields). */
export function collectFiles(req) {
  if (req.file) return [req.file];
  if (Array.isArray(req.files)) return req.files;
  if (req.files && typeof req.files === 'object') return Object.values(req.files).flat();
  return [];
}

/** Remove files from wherever they ended up: the local temp file and/or the Cloudinary copy. */
export const removeFiles = (files) =>
  Promise.all(files.map((f) => Promise.all([unlinkQuiet(f.path), f.cloud ? destroyFromCloud(f.cloud) : null])));

/**
 * Deletes the files saved for a request unless it finishes successfully (status < 400).
 * Prevents orphaned uploads when validation fails, the booking state is wrong, the
 * plate is a duplicate, or the client disconnects mid-request.
 */
const autoCleanup = (req, res, next) => {
  res.on('close', () => {
    const ok = res.statusCode < 400 && res.writableFinished;
    if (!ok) removeFiles(collectFiles(req));
  });
  next();
};

/** Detect the real file type from its first bytes (the Content-Type header is client-controlled). */
function sniff(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length >= 5 && buf.toString('ascii', 0, 5) === '%PDF-') return 'pdf';
  return null;
}

const verifyMagic = (allowPdf) => async (req, _res, next) => {
  try {
    for (const f of collectFiles(req)) {
      const fh = await fs.promises.open(f.path, 'r');
      const buf = Buffer.alloc(12);
      try { await fh.read(buf, 0, 12, 0); } finally { await fh.close(); }
      const type = sniff(buf);
      if (!type || (type === 'pdf' && !allowPdf)) {
        throw new AppError(`"${f.originalname}" is not a valid ${allowPdf ? 'image or PDF' : 'image'} file`, 400, 'BAD_FILE');
      }
    }
    next();
  } catch (e) {
    next(e);
  }
};

/**
 * When Cloudinary is configured, push every verified temp file to it, remember the resulting URL on
 * `file.url` and delete the local temp copy. A no-op in local mode (files stay in UPLOAD_DIR).
 * Uploads run in parallel (a 6-photo inspection) and are all awaited so a failure can clean up the rest.
 */
const persistToCloud = (kind) => async (req, _res, next) => {
  if (!cloudEnabled()) return next();
  const files = collectFiles(req);
  const results = await Promise.allSettled(
    files.map(async (f) => {
      const { url, cloud } = await uploadToCloud(f, kind);
      f.url = url;
      f.cloud = cloud;
      await unlinkQuiet(f.path);
    })
  );
  const failed = results.find((r) => r.status === 'rejected');
  if (failed) {
    console.error('[storage] upload failed:', failed.reason?.message || failed.reason);
    return next(new AppError('Could not store the file right now. Please try again.', 502, 'STORAGE_ERROR'));
  }
  next();
};

/** Middleware chains. Use as: router.post('/', auth, ...uploadSingle('vehicles', 'image'), handler) */
export const uploadSingle = (kind, field) => [autoCleanup, getMulter(kind).single(field), verifyMagic(KINDS[kind].allowPdf), persistToCloud(kind)];
export const uploadFields = (kind, fields) => [autoCleanup, getMulter(kind).fields(fields), verifyMagic(KINDS[kind].allowPdf), persistToCloud(kind)];

/** The value stored in the database: a Cloudinary URL/reference in cloud mode, a /uploads path otherwise. */
export const publicUrl = (subdir, file) => file.url || `/uploads/${subdir}/${file.filename}`;

/** Delete a previously stored upload by its public URL. Ignores anything outside UPLOAD_DIR. */
export async function removeUploadedByUrl(url) {
  if (await removeCloudByRef(url)) return;
  if (typeof url !== 'string' || !url.startsWith('/uploads/')) return;
  const base = root();
  const target = path.resolve(base, url.slice('/uploads/'.length));
  if (!target.startsWith(base + path.sep)) return; // path traversal guard
  await unlinkQuiet(target);
}
