// faceService.js
// Loads the face-api.js models once and turns an image buffer into 128-d
// face embeddings (descriptors). Runs on the CPU via @tensorflow/tfjs-node.

const path = require('path');
const tf = require('@tensorflow/tfjs-node');
const faceapi = require('@vladmandic/face-api');

let modelsLoaded = false;

/**
 * Load the three models we need:
 *  - ssdMobilenetv1     : face detection (accurate, still light enough for CPU)
 *  - faceLandmark68Net  : 68 landmarks, used to align the face before embedding
 *  - faceRecognitionNet : produces the 128-number embedding
 */
async function loadModels(modelsPath) {
  if (modelsLoaded) return;
  await faceapi.nets.ssdMobilenetv1.loadFromDisk(modelsPath);
  await faceapi.nets.faceLandmark68Net.loadFromDisk(modelsPath);
  await faceapi.nets.faceRecognitionNet.loadFromDisk(modelsPath);
  modelsLoaded = true;
}

/**
 * Detect every face in the image and return an embedding for each one.
 * @param {Buffer} imageBuffer JPEG/PNG bytes
 * @returns {Promise<number[][]>} array of 128-length embeddings (one per face)
 */
async function getAllDescriptors(imageBuffer) {
  // Decode straight to a tensor; no native "canvas" dependency needed.
  const tensor = tf.node.decodeImage(imageBuffer, 3);
  try {
    const results = await faceapi
      .detectAllFaces(tensor, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptors();

    return results.map((r) => Array.from(r.descriptor));
  } finally {
    tensor.dispose(); // free the tensor memory
  }
}

module.exports = { loadModels, getAllDescriptors };
