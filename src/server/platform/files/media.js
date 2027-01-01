import { Worker } from "node:worker_threads";
import sharp from "sharp";
import exifr from "exifr";
import { check } from "../../modules/eng/validators.js";
export const MiB = 1024 * 1024;
export const formats = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/pdf",
  "audio/wav",
  "video/mp4",
];
export function validateSize(mime, size) {
  check(formats.includes(mime), 422, "Use JPEG, PNG, WebP, HEIC or PDF");
  check(Number.isSafeInteger(size) && size > 0);
  check(
    size <= (mime === "application/pdf" ? 25 : 15) * MiB,
    413,
    "File exceeds size limit",
  );
}
const radians = (v) => (v * Math.PI) / 180;
function distance(lat, lng, x, y) {
  const a =
    Math.sin(radians(x - lat) / 2) ** 2 +
    Math.cos(radians(lat)) *
      Math.cos(radians(x)) *
      Math.sin(radians(y - lng) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, a)));
}
export function reconcile(facts, exif) {
  const lat = exif?.latitude,
    lng = exif?.longitude;
  const gps =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180;
  const raw = exif?.DateTimeOriginal ?? exif?.CreateDate;
  const offset =
    exif?.OffsetTimeOriginal ?? exif?.OffsetTimeDigitized ?? "+05:30";
  const iso =
    typeof raw === "string"
      ? raw.replace(/^(\d{4}):(\d\d):(\d\d) /, "$1-$2-$3T") + offset
      : "";
  const time = Number.isFinite(Date.parse(iso))
    ? new Date(iso).toISOString()
    : null;
  return {
    ...facts,
    taken_at: facts.taken_at ?? time,
    lat: facts.lat ?? (gps ? Math.round(lat * 1e6) : null),
    lng: facts.lng ?? (gps ? Math.round(lng * 1e6) : null),
    exif_taken_at: time,
    exif_lat: gps ? Math.round(lat * 1e6) : null,
    exif_lng: gps ? Math.round(lng * 1e6) : null,
    time_mismatch: Number(
      !!(
        time &&
        facts.taken_at &&
        Math.abs(Date.parse(time) - Date.parse(facts.taken_at)) > 7200000
      ),
    ),
    gps_mismatch: Number(
      gps &&
        facts.lat != null &&
        distance(lat, lng, facts.lat / 1e6, facts.lng / 1e6) > 500,
    ),
  };
}
// Decoding a phone photo takes seconds of work, so it has its own thread. One
// photo at a time keeps the memory of the server low.
let decoding = Promise.resolve();
function decodeHeic(buffer, limit) {
  const run = () =>
    new Promise((resolve, reject) => {
      const worker = new Worker(new URL("./heicWorker.js", import.meta.url), {
        workerData: { buffer, limit },
      });
      worker.once("message", ({ error, status, ...image }) =>
        error
          ? reject(Object.assign(Error(error), status && { status }))
          : resolve(image),
      );
      worker.once("error", reject);
      worker.once("exit", () => reject(Error("Image decoder stopped")));
    });
  const result = decoding.then(run);
  decoding = result.catch(() => {});
  return result;
}
async function decoder(buffer, mime) {
  const limitInputPixels = 64000000;
  if (mime === "image/heic") {
    check(
      buffer.toString("ascii", 4, 8) === "ftyp" &&
        /^(heic|heix|hevc|hevx|mif1|msf1)$/.test(
          buffer.toString("ascii", 8, 12),
        ),
      422,
      "Invalid HEIC",
    );
    const { width, height, data } = await decodeHeic(buffer, limitInputPixels);
    return sharp(data, {
      raw: { width, height, channels: 4 },
      limitInputPixels,
    });
  }
  const input = sharp(buffer, { limitInputPixels });
  const metadata = await input.metadata();
  check("image/" + metadata.format === mime, 422, "Image type mismatch");
  return input.autoOrient();
}
export async function prepare(buffer, mime, facts, scan) {
  validateSize(mime, buffer.length);
  if (scan)
    check((await scan(buffer, mime)) === true, 422, "File failed scanning");
  if(mime==="audio/wav"){
 check((["wf_instance","hr_cover"].includes(facts.entity_type)||facts.purpose==="VOICE_NOTE")&&buffer.length>44&&buffer.toString("ascii",0,4)==="RIFF"&&buffer.toString("ascii",8,16)==="WAVEfmt "&&buffer.readUInt16LE(20)===1&&buffer.toString("ascii",36,40)==="data"&&buffer.readUInt32LE(40)===buffer.length-44,422,"Invalid voice note");
 return {facts:reconcile({...facts,stamped:0},null)};
 }
  check(facts.purpose !== "VOICE_NOTE", 422, "Invalid voice note");
  // The short film of a safety induction, as every phone makes it. No other record
  // takes a film.
  if (mime === "video/mp4") {
    check(
      facts.entity_type === "hse_induction_contents" &&
        buffer.toString("ascii", 4, 8) === "ftyp",
      422,
      "Invalid video",
    );
    return { facts: reconcile({ ...facts, stamped: 0 }, null) };
  }
  if (mime === "application/pdf") {
    check(
      buffer.subarray(0, 5).toString() === "%PDF-" &&
        buffer.subarray(-1024).includes("%%EOF"),
      422,
      "Invalid PDF",
    );
    return { facts: reconcile({ ...facts, stamped: 0 }, null) };
  }
  try {
    const image = await decoder(buffer, mime);
    const exif = await exifr
      .parse(buffer, { reviveValues: false, gps: true })
      .catch(() => null);
    const meta = reconcile(facts, exif);
    const { data, info } = await image
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 84 })
      .toBuffer({ resolveWithObject: true });
    let preview = data;
    if (meta.stamped && meta.taken_at) {
      const width = info.width,
        height = Math.min(info.height, Math.max(1, Math.round(width / 20)));
      const stamp =
        meta.taken_at +
        (meta.lat == null
          ? ""
          : " · " +
            (meta.lat / 1e6).toFixed(6) +
            ", " +
            (meta.lng / 1e6).toFixed(6));
      const overlay = Buffer.from(
        `<svg width="${width}" height="${height}"><rect width="100%" height="100%" opacity="0.72"/><text x="2%" y="73%" fill="white" font-family="sans-serif" font-size="${Math.min(height * 0.62, width / 34)}">${stamp}</text></svg>`,
      );
      preview = await sharp(data)
        .composite([{ input: overlay, gravity: "south" }])
        .jpeg({ quality: 86 })
        .toBuffer();
    } else meta.stamped = 0;
    const thumb = await sharp(preview)
      .resize(400, 400, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 78 })
      .toBuffer();
    return { facts: meta, preview, thumb };
  } catch (error) {
    if (error.status) throw error;
    check(false, 422, "Unreadable or unsupported image");
  }
}
