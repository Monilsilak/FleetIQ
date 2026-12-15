import { v2 as cloudinaryLib } from 'cloudinary';
import path from 'path';
import { env, cloudinaryConfigured } from '../config/env.js';

/**
 * Cloud file storage (Cloudinary) with a local-disk fallback.
 *
 *  - vehicles / inspections: stored as normal public images; the DB keeps the https URL
 *    (with f_auto,q_auto so browsers get a small WebP/AVIF).
 *  - kyc: stored with Cloudinary type "authenticated" (not reachable without a signed URL).
 *    The DB keeps an opaque reference  cld://<resource_type>/<public_id>  and the backend
 *    streams the file only to the owner or to staff (see routes/kyc.js).
 *
 * When Cloudinary is not configured nothing here is used and files stay in UPLOAD_DIR.
 */

const FOLDER = 'fleetiq';
let client = cloudinaryLib;
let configured = false;

export const cloudEnabled = () => cloudinaryConfigured();

function ensureConfigured() {
  if (configured) return client;
  if (client === cloudinaryLib) {
    // CLOUDINARY_URL is picked up by the SDK itself; only configure explicitly for split variables.
    if (!env.cloudinary.url) {
      client.config({
        cloud_name: env.cloudinary.cloudName,
        api_key: env.cloudinary.apiKey,
        api_secret: env.cloudinary.apiSecret,
        secure: true,
      });
    } else {
      client.config({ secure: true });
    }
  }
  configured = true;
  return client;
}

/** Test hook: replace the Cloudinary SDK with a fake. */
export function _setCloudClient(fake) {
  client = fake || cloudinaryLib;
  configured = Boolean(fake);
}

const isPdf = (file) => file.mimetype === 'application/pdf';

/** Upload one multer-saved temp file. Returns { url, cloud } where `cloud` is what is needed to delete it later. */
export async function uploadToCloud(file, kind) {
  const c = ensureConfigured();
  const priv = kind === 'kyc';
  const resourceType = isPdf(file) ? 'raw' : 'image';
  const base = path.parse(file.filename).name; // random UUID chosen by multer
  // raw assets keep their extension inside the public_id; images do not
  const publicId = `${FOLDER}/${kind}/${base}${resourceType === 'raw' ? '.pdf' : ''}`;

  const res = await c.uploader.upload(file.path, {
    public_id: publicId,
    resource_type: resourceType,
    type: priv ? 'authenticated' : 'upload',
    overwrite: false,
    unique_filename: false,
  });

  const cloud = { publicId: res.public_id || publicId, resourceType, type: priv ? 'authenticated' : 'upload' };
  if (priv) return { url: `cld://${resourceType}/${cloud.publicId}`, cloud };

  const secure = res.secure_url || res.url;
  return { url: optimise(secure), cloud };
}

/** Insert automatic format/quality into a Cloudinary delivery URL. */
export function optimise(url) {
  if (typeof url !== 'string' || !/\/image\/upload\//.test(url)) return url;
  return url.replace('/image/upload/', '/image/upload/f_auto,q_auto/');
}

export async function destroyFromCloud({ publicId, resourceType = 'image', type = 'upload' }) {
  try {
    const c = ensureConfigured();
    await c.uploader.destroy(publicId, { resource_type: resourceType, type, invalidate: true });
  } catch (e) {
    console.error('[storage] could not delete', publicId, e.message);
  }
}

/** Parse a value stored in the DB. Returns null for local /uploads paths and unknown strings. */
export function parseCloudRef(value) {
  if (typeof value !== 'string') return null;

  let m = value.match(/^cld:\/\/(image|raw)\/(fleetiq\/kyc\/[^?#]+)$/);
  if (m) return { resourceType: m[1], publicId: m[2], type: 'authenticated' };

  m = value.match(/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/(?:.*\/)?(fleetiq\/(?:vehicles|inspections)\/[^/?#.]+)(?:\.[A-Za-z0-9]+)?(?:[?#].*)?$/);
  if (m) return { resourceType: 'image', publicId: m[1], type: 'upload' };
  return null;
}

/** Delete a stored file referenced by a DB value, if it is a Cloudinary one. Returns true when handled. */
export async function removeCloudByRef(value) {
  const ref = parseCloudRef(value);
  if (!ref) return false;
  await destroyFromCloud(ref);
  return true;
}

/** Signed delivery URL for a private asset. Only the backend uses it (it streams the bytes to an authorised user); it is never stored or sent to the browser. */
export function signedPrivateUrl(value) {
  const ref = parseCloudRef(value);
  if (!ref || ref.type !== 'authenticated') return null;
  const c = ensureConfigured();
  return c.url(ref.publicId, { resource_type: ref.resourceType, type: 'authenticated', sign_url: true, secure: true });
}
