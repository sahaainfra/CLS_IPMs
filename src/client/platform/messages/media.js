function position() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve(
          coords.latitude.toFixed(4) + ", " + coords.longitude.toFixed(4),
        ),
      () => resolve(""),
      { timeout: 4000, maximumAge: 60000 },
    );
  });
}
export async function compressImage(file) {
  const bitmap = await createImageBitmap(file);
  const coords = await position();
  const stamp =
    new Date().toLocaleString("en-IN") + " · " + (coords || "GPS unavailable");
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
      return { photo, stamp };
    }
  }
  bitmap.close();
  throw Error("Image too large");
}
