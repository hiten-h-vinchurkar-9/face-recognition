// store.js
// User records + face embeddings.
//
//  - On Vercel (BLOB_READ_WRITE_TOKEN present): stored as a single JSON object
//    in Vercel Blob at "db/users.json".
//  - Locally: stored in ./data/users.json.
//
// NOTE: all functions are ASYNC (Blob access is async), so callers must await.
//
// IMPORTANT LIMITATION: a JSON object in Blob is a convenient stand-in for a
// database, but it is NOT a real one. It rewrites the whole file on every
// registration and has no locking, so simultaneous writes can race and Blob
// reads are only eventually consistent. It's fine for a demo / low volume.
// For production, replace this file with Vercel Postgres or Vercel KV — only
// readAll / findByEmail / add need to keep the same signatures.

const fs = require('fs');
const path = require('path');

const USE_BLOB = !!process.env.BLOB_READ_WRITE_TOKEN;
const DATA_FILE = path.join(__dirname, '..', 'data', 'users.json');
const BLOB_KEY = 'db/users.json';

// ---------------------- Vercel Blob implementation ----------------------
let _blob;
async function blob() {
  if (!_blob) _blob = await import('@vercel/blob');
  return _blob;
}

async function readAllBlob() {
  const { list } = await blob();
  const { blobs } = await list({ prefix: BLOB_KEY });
  if (!blobs || blobs.length === 0) return [];
  // Newest wins if more than one version exists.
  blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  const res = await fetch(blobs[0].url, { cache: 'no-store' });
  if (!res.ok) return [];
  return await res.json();
}

async function writeAllBlob(users) {
  const { put, list, del } = await blob();
  // Write a fresh versioned object, then prune older versions. Using a random
  // suffix avoids differences in overwrite behaviour across @vercel/blob versions.
  await put(BLOB_KEY, JSON.stringify(users, null, 2), {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: true,
    cacheControlMaxAge: 0,
  });
  const { blobs } = await list({ prefix: BLOB_KEY });
  if (blobs && blobs.length > 1) {
    blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
    const stale = blobs.slice(1).map((b) => b.url);
    if (stale.length) await del(stale);
  }
}

// ---------------------- Local file implementation ----------------------
function ensureLocal() {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, '[]');
}
function readAllLocal() {
  ensureLocal();
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8') || '[]');
}
function writeAllLocal(users) {
  ensureLocal();
  fs.writeFileSync(DATA_FILE, JSON.stringify(users, null, 2));
}

// ---------------------------- Public API ----------------------------
async function readAll() {
  return USE_BLOB ? readAllBlob() : readAllLocal();
}

async function writeAll(users) {
  return USE_BLOB ? writeAllBlob(users) : writeAllLocal(users);
}

async function findByEmail(email) {
  const users = await readAll();
  return users.find((u) => u.email.toLowerCase() === String(email).toLowerCase());
}

async function add(user) {
  const users = await readAll();
  users.push(user);
  await writeAll(users);
  return user;
}

module.exports = { readAll, writeAll, findByEmail, add };
