// server.js
// Express API for face-based registration and login.
//
//   POST /register   multipart: name, email, mobile, photo   -> stores user + embedding
//   POST /login      multipart: photo                        -> matches against stored embeddings
//   GET  /health     health check
//
// Storage is pluggable (see src/store.js and src/imageStore.js): it uses
// Vercel Blob when running on Vercel, and the local filesystem for local dev.
// This is why it works on Vercel's read-only serverless filesystem.
//
// SECURITY: functional demo, not production-hardened. Add HTTPS, a real DB,
// auth tokens/sessions, rate limiting, and LIVENESS / anti-spoofing detection
// before real use (a face login with no liveness check can be fooled by a photo).

require('dotenv').config();

const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');

const faceService = require('./src/faceService');
const imageStore = require('./src/imageStore');
const store = require('./src/store');

const PORT = process.env.PORT || 3000;
const MATCH_THRESHOLD = parseFloat(process.env.MATCH_THRESHOLD || '0.5');
const MODELS_PATH = path.join(__dirname, 'models');

// Keep uploaded files in memory (no disk write) -> works on read-only FS.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }, // 8 MB
});

const app = express();
app.use(cors());
app.use(express.json());

// Euclidean distance between two embeddings (smaller = more similar).
function euclidean(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

app.get('/health', async (req, res) => {
  try {
    const users = await store.readAll();
    res.json({ status: 'ok', users: users.length, threshold: MATCH_THRESHOLD });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ---------------- REGISTER ----------------
app.post('/register', upload.single('photo'), async (req, res) => {
  try {
    await faceService.loadModels(MODELS_PATH); // idempotent; pays cold-start cost once

    const { name, email, mobile } = req.body;
    if (!name || !email || !mobile) {
      return res.json({ success: false, message: 'name, email and mobile are required' });
    }
    if (!req.file) {
      return res.json({ success: false, message: 'photo is required' });
    }
    if (await store.findByEmail(email)) {
      return res.json({ success: false, message: 'This email is already registered' });
    }

    const descriptors = await faceService.getAllDescriptors(req.file.buffer);
    if (descriptors.length === 0) {
      return res.json({ success: false, message: 'No face detected in the photo. Please try again.' });
    }
    if (descriptors.length > 1) {
      return res.json({ success: false, message: 'Multiple faces detected. Please capture only your face.' });
    }

    const id = crypto.randomUUID();
    const photoRef = await imageStore.saveImage(req.file.buffer, id); // Blob URL or local filename

    const user = {
      id,
      name,
      email,
      mobile,
      photo: photoRef,
      descriptor: descriptors[0], // 128 numbers
      createdAt: new Date().toISOString(),
    };
    await store.add(user);

    return res.json({
      success: true,
      message: 'Registration successful',
      user: { id, name, email, mobile },
    });
  } catch (err) {
    console.error('register error:', err);
    return res.status(500).json({ success: false, message: 'Server error: ' + err.message });
  }
});

// ---------------- LOGIN ----------------
app.post('/login', upload.single('photo'), async (req, res) => {
  try {
    await faceService.loadModels(MODELS_PATH);

    if (!req.file) {
      return res.json({ success: false, message: 'photo is required' });
    }

    const descriptors = await faceService.getAllDescriptors(req.file.buffer);
    if (descriptors.length === 0) {
      return res.json({ success: false, message: 'No face detected. Please try again.' });
    }

    const probe = descriptors[0];
    const users = await store.readAll();
    if (users.length === 0) {
      return res.json({ success: false, message: 'No registered users yet' });
    }

    let best = null;
    for (const u of users) {
      const dist = euclidean(probe, u.descriptor);
      if (!best || dist < best.dist) best = { user: u, dist };
    }

    if (best && best.dist <= MATCH_THRESHOLD) {
      const u = best.user;
      return res.json({
        success: true,
        message: 'Login successful',
        distance: Number(best.dist.toFixed(4)),
        user: { id: u.id, name: u.name, email: u.email, mobile: u.mobile },
      });
    }

    return res.json({
      success: false,
      message: 'No matching face found',
      distance: best ? Number(best.dist.toFixed(4)) : null,
    });
  } catch (err) {
    console.error('login error:', err);
    return res.status(500).json({ success: false, message: 'Server error: ' + err.message });
  }
});

// Export the app so Vercel's @vercel/node runtime can serve it.
module.exports = app;

// Only start a long-running server when run directly (local dev), not on Vercel.
if (require.main === module) {
  (async () => {
    console.log('Loading face-api models from', MODELS_PATH, '...');
    await faceService.loadModels(MODELS_PATH);
    console.log('Models loaded. Match threshold =', MATCH_THRESHOLD);
    app.listen(PORT, () => {
      console.log(`Face auth server running on http://localhost:${PORT}`);
      console.log('Android emulator should call this at http://10.0.2.2:' + PORT);
    });
  })().catch((e) => {
    console.error('Failed to start server:', e);
    process.exit(1);
  });
}
