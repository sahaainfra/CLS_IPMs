import { proofText } from "../../../shared/planPhoto.js";
import { words } from "../../modules/files/labels";
// fresh: where the phone is now, not where it was a minute ago.
export function position({ fresh = false } = {}) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({});
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          lat: Math.round(coords.latitude * 1e6),
          lng: Math.round(coords.longitude * 1e6),
          accuracy_m: Math.round(coords.accuracy),
        }),
      () => resolve({}),
      fresh ? { timeout: 8000, maximumAge: 0, enableHighAccuracy: true } : { timeout: 4000, maximumAge: 60000 },
    );
  });
}
export async function photoFacts(context = {}) {
  const taken_at = new Date().toISOString();
  const gps = await position();
  return { purpose: "OTHER", ...context, ...gps, taken_at, stamped: 1 };
}
export async function compressImage(file, context = {}, language = "en") {
  const facts = await photoFacts(context);
  const coords =
    facts["lat"] != null
      ? (facts["lat"] / 1e6).toFixed(6) + ", " + (facts["lng"] / 1e6).toFixed(6)
      : words(language)("gps");
  const bitmap = await createImageBitmap(file);
  const stamp = context["planningUser"]
    ? proofText(context["activity_code"], "", context["planningUser"], facts)
        .stamp
    : new Date(facts.taken_at).toLocaleString(
        language === "te" ? "te-IN" : "en-IN",
        { timeZone: "Asia/Kolkata" },
      ) +
      " · " +
      coords;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  for (let size = 1600; size >= 200; size = Math.floor(size * 0.8)) {
    const scale = Math.min(size / Math.max(bitmap.width, bitmap.height), 1);
    canvas.width = Math.max(1, bitmap.width * scale);
    canvas.height = Math.max(1, bitmap.height * scale);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const font = Math.max(8, canvas.width / 38);
    const colors = getComputedStyle(document.documentElement);
    ctx.fillStyle = colors.getPropertyValue("--text-on-primary");
    ctx.fillRect(0, canvas.height - font * 2, canvas.width, font * 2);
    ctx.fillStyle = colors.getPropertyValue("--paper");
    ctx.font = font + "px sans-serif";
    ctx.fillText(
      stamp,
      font / 2,
      canvas.height - font * 0.65,
      canvas.width - font,
    );
    const photo = canvas.toDataURL("image/jpeg", 0.78);
    if (photo.length < 400000) {
      bitmap.close();
      return { photo, stamp, facts };
    }
  }
  bitmap.close();
  throw Error("Image too large");
}
