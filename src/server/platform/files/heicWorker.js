import { parentPort, workerData } from "node:worker_threads";
import heic from "heic-decode";
import { check } from "../../modules/eng/validators.js";
const { buffer, limit } = workerData;
let images;
try {
  images = await heic.all({ buffer });
  const { width, height } = images[0];
  check(
    width > 0 && height > 0 && width * height <= limit,
    422,
    "Image dimensions too large",
  );
  const { data } = await images[0].decode();
  parentPort.postMessage({ width, height, data });
} catch (error) {
  parentPort.postMessage({
    error: error.message || "Unreadable image",
    status: error.status,
  });
} finally {
  images?.dispose();
}
