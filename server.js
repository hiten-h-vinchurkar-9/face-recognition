// server.js
// Express API for face-based registration and login.
//
//   POST /register   multipart: name, email, mobile, photo   -> stores user + embedding
//   POST /login      multipart: photo                        -> matches against stored embeddings
//   GET  /health     health check
//
// NOTE (security): this is a functional demo, not production-hardened.
// Before shipping, add: HTTPS, real database, auth tokens/sessions,
// rate limiting, input validation, and LIVENESS / anti-spoofing detection
// (a face login with no liveness check can be fooled by a printed photo).

require('dotenv').config();

const express = require('express');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const faceService = require('./src/faceService');
const store = require('./src/store');

const PORT = process.env.PORT || 3000;
const MATCH_THRESHOLD = parseFloat(process.env.MATCH_THRESHOLD || '0.5');
const MODELS_PATH = path.join(__dirname, 'models');
const UPLOADS_DIR = path.join(__dirname, 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Save incoming photos to /uploads with a random name.
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) =>
    cb(null, `${Date.now()}_${crypto.randomBytes(6).toString('hex')}.jpg`),
});
const upload = multer({ storage, limits: { fileSize: 8 * 1024 * 1024 } }); // 8 MB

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

function safeUnlink(p) {
  fs.unlink(p, () => {});
}

app.get('/health', (req, res) => {
  res.json({ status: 'ok', users: store.readAll().length, threshold: MATCH_THRESHOLD });
});

// ---------------- REGISTER ----------------
app.post('/register', upload.single('photo'), async (req, res) => {
  try {
    const { name, email, mobile } = req.body;

    if (!name || !email || !mobile) {
      if (req.file) safeUnlink(req.file.path);
      return res.json({ success: false, message: 'name, email and mobile are required' });
    }
    if (!req.file) {
      return res.json({ success: false, message: 'photo is required' });
    }
    if (store.findByEmail(email)) {
      safeUnlink(req.file.path);
      return res.json({ success: false, message: 'This email is already registered' });
    }

    const buffer = fs.readFileSync(req.file.path);
    const descriptors = await faceService.getAllDescriptors(buffer);

    if (descriptors.length === 0) {
      safeUnlink(req.file.path);
      return res.json({ success: false, message: 'No face detected in the photo. Please try again.' });
    }
    if (descriptors.length > 1) {
      safeUnlink(req.file.path);
      return res.json({ success: false, message: 'Multiple faces detected. Please capture only your face.' });
    }

    const user = {
      id: crypto.randomUUID(),
      name,
      email,
      mobile,
      photo: path.basename(req.file.path),
      descriptor: descriptors[0], // 128 numbers
      createdAt: new Date().toISOString(),
    };
    store.add(user);

    return res.json({
      success: true,
      message: 'Registration successful',
      user: { id: user.id, name, email, mobile },
    });
  } catch (err) {
    console.error('register error:', err);
    if (req.file) safeUnlink(req.file.path);
    return res.status(500).json({ success: false, message: 'Server error: ' + err.message });
  }
});

// ---------------- LOGIN ----------------
app.post('/login', upload.single('photo'), async (req, res) => {
  try {
    if (!req.file) {
      return res.json({ success: false, message: 'photo is required' });
    }

    const buffer = fs.readFileSync(req.file.path);
    const descriptors = await faceService.getAllDescriptors(buffer);
    safeUnlink(req.file.path); // we don't keep login photos

    if (descriptors.length === 0) {
      return res.json({ success: false, message: 'No face detected. Please try again.' });
    }

    const probe = descriptors[0];
    const users = store.readAll();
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
    if (req.file) safeUnlink(req.file.path);
    return res.status(500).json({ success: false, message: 'Server error: ' + err.message });
  }
});

async function start() {
  console.log('Loading face-api models from', MODELS_PATH, '...');
  await faceService.loadModels(MODELS_PATH);
  console.log('Models loaded. Match threshold =', MATCH_THRESHOLD);
  app.listen(PORT, () => {
    console.log(`Face auth server running on http://localhost:${PORT}`);
    console.log('Android emulator should call this at http://10.0.2.2:' + PORT);
  });
}

start().catch((e) => {
  console.error('Failed to start server:', e);
  process.exit(1);
});
