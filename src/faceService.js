// faceService.js
// Loads the face-api.js models once and turns an image buffer into 128-d
// face embeddings (descriptors). Runs on the CPU via @tensorflow/tfjs-node.

const tf = require('@tensorflow/tfjs-node');
const faceapi = require('@vladmandic/face-api');

// A single shared promise so concurrent requests on a cold serverless
// instance don't try to load the models more than once.
let loadPromise = null;

/**
 * Load detection + landmark + recognition models from disk (idempotent).
 * On Vercel the models must be part of the deployed bundle (see vercel.json
 * `includeFiles` and make sure the model files are committed to the repo).
 */
function loadModels(modelsPath) {
  if (!loadPromise) {
    loadPromise = (async () => {
      await faceapi.nets.ssdMobilenetv1.loadFromDisk(modelsPath);
      await faceapi.nets.faceLandmark68Net.loadFromDisk(modelsPath);
      await faceapi.nets.faceRecognitionNet.loadFromDisk(modelsPath);
    })();
  }
  return loadPromise;
}

/**
 * Detect every face in the image and return an embedding for each one.
 * @param {Buffer} imageBuffer JPEG/PNG bytes
 * @returns {Promise<number[][]>} array of 128-length embeddings (one per face)
 */
async function getAllDescriptors(imageBuffer) {
  const tensor = tf.node.decodeImage(imageBuffer, 3);
  try {
    const results = await faceapi
      .detectAllFaces(tensor, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptors();
    return results.map((r) => Array.from(r.descriptor));
  } finally {
    tensor.dispose();
  }
}

module.exports = { loadModels, getAllDescriptors };
