// download-models.js
// Downloads the face-api.js model weights needed by this backend into ./models
// (ssdMobilenetv1 + faceLandmark68 + faceRecognition). Run once:  npm run download-models
// Requires internet access. Uses only Node's built-in https (no extra deps).

const fs = require('fs');
const path = require('path');
const https = require('https');

const OUT_DIR = path.join(__dirname, '..', 'models');
const LISTING_URL = 'https://api.github.com/repos/vladmandic/face-api/contents/model';
const PREFIXES = ['ssd_mobilenetv1', 'face_landmark_68', 'face_recognition'];

function fetch(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { 'User-Agent': 'face-auth-setup' } }, (res) => {
        // follow redirects (raw.githubusercontent uses them)
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(fetch(res.headers.location));
        }
        if (res.statusCode !== 200) {
          return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      })
      .on('error', reject);
  });
}

(async () => {
  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log('Fetching model file list...');
  const listing = JSON.parse((await fetch(LISTING_URL)).toString());
  const wanted = listing.filter((f) => PREFIXES.some((p) => f.name.startsWith(p)));

  if (wanted.length === 0) {
    throw new Error('No matching model files found in the repo listing.');
  }

  console.log(`Downloading ${wanted.length} files into ${OUT_DIR} ...`);
  for (const f of wanted) {
    const buf = await fetch(f.download_url);
    fs.writeFileSync(path.join(OUT_DIR, f.name), buf);
    console.log('  saved', f.name, `(${buf.length} bytes)`);
  }
  console.log('All models downloaded.');
})().catch((e) => {
  console.error('Model download failed:', e.message);
  console.error('You can also download them manually from:');
  console.error('  https://github.com/vladmandic/face-api/tree/master/model');
  console.error('and place the ssd_mobilenetv1_*, face_landmark_68_*, face_recognition_* files in ./models');
  process.exit(1);
});
