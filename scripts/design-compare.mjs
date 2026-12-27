// Use local fictional records only. Keep reference artwork outside source control.
import sharp from "sharp";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
const [references, base, candidate, out] = process.argv.slice(2);
if (!out)
  throw Error(
    "Provide the target, baseline, candidate and new output directories",
  );
await mkdir(out);
const rows = [];
const link = (file) =>
  relative(out, file).split("/").map(encodeURIComponent).join("/");
const digest = (buf) => createHash("sha256").update(buf).digest("hex");
const devices = [
  [360, 740, "Phone-360"],
  [390, 844, "Phone"],
  [768, 1024, "Tablet"],
  [1280, 800, "Desktop"],
];
for (const [width, height, model] of devices) {
  const filename = "Title-" + model + ".png";
  const files = [
    join(references, filename),
    join(base, filename),
    join(candidate, "advances-en-" + width + "-compact.png"),
  ];
  const inputs = await Promise.all(
    files.map(async (file) => {
      const buf = await readFile(file);
      const { data, info } = await sharp(buf)
        .removeAlpha()
        .toColourspace("srgb")
        .raw()
        .toBuffer({ resolveWithObject: true });
      assert.deepEqual(
        [info.width, info.height, info.channels],
        [width * 2, height * 2, 3],
        file,
      );
      return { file: link(file), sha256: digest(buf), data };
    }),
  );
  const [target, before, after] = inputs;
  assert.notEqual(
    target.sha256,
    after.sha256,
    "The supplied target cannot be submitted as a capture",
  );
  const changes = [];
  for (const [label, input] of [
    ["target", target],
    ["base", before],
  ]) {
    const diff = Buffer.alloc(input.data.length);
    let total = 0,
      changed = 0;
    for (let p = 0; p < diff.length; p += 3) {
      let max = 0;
      for (let c = p; c < p + 3; c++) {
        diff[c] = Math.abs(input.data[c] - after.data[c]);
        total += diff[c];
        max = Math.max(max, diff[c]);
      }
      if (max > 0) changed++;
    }
    const file = label + "-delta-" + width + ".png";
    const raw = { width: width * 2, height: height * 2, channels: 3 };
    const png = await sharp(diff, { raw }).png().toBuffer();
    await writeFile(join(out, file), png, { flag: "wx" });
    changes.push({
      file,
      sha256: digest(png),
      differentPixels: changed,
      meanAbsoluteChannelError: total / diff.length,
    });
  }
  rows.push({
    width,
    height,
    scale: 2,
    files: [
      ...inputs.map(({ file, sha256 }) => ({ file, sha256 })),
      ...changes,
    ],
  });
}
await writeFile(
  join(out, "measurements.json"),
  JSON.stringify(rows, null, 2) + "\n",
);
const headings = [
  "Target",
  "Before",
  "Candidate",
  "Difference from target",
  "Difference from baseline",
];
const doc = rows
  .map(
    (r) =>
      `<section><h2>${r.width} × ${r.height} · 2×</h2><div>${r.files.map(({ file }, i) => `<figure><figcaption>${headings[i]}</figcaption><a href="${file}"><img loading="lazy" width="${r.width}" height="${r.height}" alt="${headings[i]}" src="${file}"></a></figure>`).join("")}</div></section>`,
  )
  .join("");
await writeFile(
  join(out, "index.html"),
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>Advances comparison</title><style>body{background:#eef3fb;color:#12365e;font:16px system-ui;margin:24px}div{display:flex;gap:12px;overflow:auto}figure{margin:0}figcaption{font-weight:bold;padding:8px}img{display:block;background:white}</style><h1>Advances · compact</h1><p>Click an image to inspect the source. Black pixels indicate exact agreement. Pixel counts do not establish visual approval.</p>${doc}</html>`,
);
