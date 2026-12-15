const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const formatBytes = (n = 0) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Shrinks a phone photo to a web-friendly JPEG (max side `maxDim`) in the browser before upload.
 * A 6-photo inspection of 4-8 MB originals becomes ~1-2 MB total, so it uploads quickly on mobile
 * data and never hits server/proxy size limits. Also converts HEIC to JPEG on browsers that can decode it.
 */
export async function compressImage(file, { maxDim = 1600, quality = 0.82 } = {}) {
  const looksLikeImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
  if (!looksLikeImage) throw new Error('Please choose an image file (JPG, PNG or WEBP).');

  let bitmap;
  try {
    bitmap = await createImageBitmap(file); // applies EXIF orientation in modern browsers
  } catch {
    // Could not decode. Plain JPG/PNG/WEBP can still be uploaded as-is; anything else (e.g. HEIC on Chrome) cannot.
    if (OK_TYPES.includes(file.type)) return file;
    throw new Error('This photo format cannot be read by your browser. Please use a JPG or PNG photo.');
  }

  try {
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // flatten transparency (PNG/WEBP) onto white for JPEG
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) return file;
    if (file.type === 'image/jpeg' && scale === 1 && blob.size >= file.size) return file; // already small
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.jpg`, { type: 'image/jpeg' });
  } finally {
    bitmap.close?.();
  }
}
