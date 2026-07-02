// imageStore.js
// Saves a registration photo. Uses Vercel Blob when BLOB_READ_WRITE_TOKEN is
// present (Vercel sets this automatically when a Blob store is attached to the
// project); otherwise writes to a local ./uploads folder for local dev.

const fs = require('fs');
const path = require('path');

const USE_BLOB = !!process.env.BLOB_READ_WRITE_TOKEN;
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

// Dynamic import keeps this file CommonJS-friendly whether @vercel/blob
// is shipped as ESM or CJS.
let _blob;
async function blob() {
  if (!_blob) _blob = await import('@vercel/blob');
  return _blob;
}

/**
 * Persist a JPEG buffer and return a reference to it:
 *  - on Vercel Blob: the public https URL of the stored image
 *  - locally: the filename inside ./uploads
 */
async function saveImage(buffer, filenameBase) {
  if (USE_BLOB) {
    const { put } = await blob();
    const res = await put(`faces/${filenameBase}.jpg`, buffer, {
      access: 'public',
      contentType: 'image/jpeg',
      addRandomSuffix: true,
    });
    return res.url;
  }

  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const filename = `${filenameBase}.jpg`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
  return filename;
}

module.exports = { saveImage };
