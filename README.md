# Face Auth Backend (Node.js)

Node.js/Express service that powers face-based registration and login for the
Android app. On registration it computes a **128-dimension face embedding** from
the uploaded photo and stores it; on login it computes the embedding of the new
photo and finds the closest stored match.

**Embedding model:** [face-api.js](https://github.com/vladmandic/face-api)
(the maintained `@vladmandic/face-api` fork) running on **TensorFlow.js**
(`@tensorflow/tfjs-node`). It bundles face detection, landmark-based alignment,
and a ResNet-style 128-d recognition network, and runs fine on a **CPU** (a few
hundred ms per image). No GPU required.

---

## Requirements

- **Node.js 18 or newer** (`node -v` to check)
- Internet access for the one-time `npm install` and model download

## Setup (once)

```bash
cd face-backend
npm install                # installs express, tfjs-node, face-api, etc.
npm run download-models    # downloads the model weights into ./models
```

`npm install` builds/downloads the native TensorFlow binding — it can take a
couple of minutes the first time.

## Run

```bash
npm start
```

You should see:

```
Loading face-api models from .../models ...
Models loaded. Match threshold = 0.5
Face auth server running on http://localhost:3000
Android emulator should call this at http://10.0.2.2:3000
```

Leave it running while you use the app.

---

## API

| Method | Path        | Body (multipart/form-data)              | Purpose |
|--------|-------------|-----------------------------------------|---------|
| GET    | `/health`   | –                                       | health + user count |
| POST   | `/register` | `name`, `email`, `mobile`, `photo`      | store user + embedding |
| POST   | `/login`    | `photo`                                 | match against stored faces |

Responses are JSON, e.g. login success:

```json
{
  "success": true,
  "message": "Login successful",
  "distance": 0.42,
  "user": { "id": "…", "name": "Asha", "email": "asha@example.com", "mobile": "…" }
}
```

Quick manual test with curl:

```bash
curl http://localhost:3000/health
curl -F name=Asha -F email=asha@example.com -F mobile=999 -F photo=@face.jpg http://localhost:3000/register
curl -F photo=@face2.jpg http://localhost:3000/login
```

## Where data lives

- Registered users + embeddings: `data/users.json`
- Uploaded registration photos: `uploads/`
- Login photos are **not** kept (deleted right after matching)

This JSON store is for the demo. For production, replace `src/store.js` with a
real database (MongoDB, PostgreSQL, etc.) — the rest of the code only calls
`readAll`, `findByEmail`, and `add`.

## Tuning the match threshold

Set `MATCH_THRESHOLD` in a `.env` file (copy `.env.example`). It is the maximum
Euclidean distance between two 128-d embeddings that still counts as the same
person:

- **Lower** (e.g. `0.45`) = stricter: fewer false accepts, but may reject you
  under bad lighting.
- **Higher** (e.g. `0.6`, face-api's own default) = more lenient.

Start at `0.5` and adjust after testing with a few real faces. The `/login`
response includes the actual `distance`, which helps you pick a value.

---

## Security notes (please read before production)

This is a **functional demo, not production-secure auth**. Before real use, add:

- **Liveness / anti-spoofing detection.** A plain face match can be fooled by
  holding up a printed photo or a screen. This is the most important gap.
- **HTTPS** (never send face photos over plain HTTP in production).
- A **real database** and proper **session tokens / JWT** after login.
- **Rate limiting** and stricter input validation.

## Alternative embedding model (lighter + more accurate)

If you want a smaller, higher-accuracy model, swap face-api's recognition net
for **MobileFaceNet / ArcFace** in ONNX format, run via
[`onnxruntime-node`](https://www.npmjs.com/package/onnxruntime-node):

1. Keep a detector (face-api's `ssdMobilenetv1`, or an ONNX detector like SCRFD)
   to find and crop the face.
2. Align + resize the crop to **112×112** using the landmarks.
3. Run it through a `mobilefacenet.onnx` (ArcFace-trained) model to get a
   **512-d** embedding, then compare with cosine similarity.

MobileFaceNet is ~1–4 MB and typically scores higher on LFW than the older
face-api ResNet, at lower CPU cost — the tradeoff is that you write the
alignment/preprocessing yourself instead of getting it for free from face-api.

---

## Troubleshooting

- **`npm install` fails on `@tensorflow/tfjs-node`** (native build errors):
  make sure you're on Node 18/20/22 LTS. If it still fails on your platform,
  you can switch the require in `src/faceService.js` from
  `@tensorflow/tfjs-node` to the pure-JS `@tensorflow/tfjs` (add it with
  `npm i @tensorflow/tfjs`) — slower, but no native compilation.
- **App can't reach the server:** the emulator must use `http://10.0.2.2:3000/`,
  and a real phone must use your computer's LAN IP (see the app's `ApiClient.kt`).
  Make sure your firewall allows inbound connections on port 3000.
- **"No face detected" every time:** ensure the photo is upright and well lit,
  and that only one face is in frame for registration.
