import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempDisposableSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

test("private comparison binds approval to a complete capture and its scope", async () => {
  const temp = mkdtempDisposableSync(join(tmpdir(), "design-check-"));
  try {
    const root = temp.path;
    const folder = join(root, "audit-reports/fresh-ui/ERP-073/baseline");
    const script = join(root, "scripts/design-check.mjs");
    mkdirSync(folder, { recursive: true });
    mkdirSync(join(root, "scripts"));
    copyFileSync("scripts/design-check.mjs", script);
    const screen = {
      id: "example",
      module: "demo",
      path: "/demo",
      user: "demo",
    };
    for (const file of ["inventory", "supplement", "journeys"])
      writeFileSync(
        join(folder, file + ".json"),
        JSON.stringify(file === "inventory" ? [screen] : []),
      );
    const { inspect, compare } = await import(pathToFileURL(script).href);
    const id = "example-en-360-compact";
    const dir = join(root, "matrix/demo");
    mkdirSync(dir, { recursive: true });
    const png = await sharp({
      create: { width: 360, height: 740, channels: 3, background: "white" },
    })
      .png()
      .toBuffer();
    const sha256 = createHash("sha256").update(png).digest("hex");
    const row = {
      id,
      user: "demo",
      surface: "example",
      lang: "en",
      mode: "compact",
      width: 360,
      height: 740,
      scope: ["demo"],
      issues: [],
      sha256,
      image: "demo/" + id + ".png",
      actual: {
        route: "/demo",
        lang: "en",
        root: true,
        content: true,
        headings: 1,
        heading: "Example",
      },
    };
    const image = join(dir, id + ".png");
    const log = join(dir, "cases.jsonl");
    writeFileSync(image, png);
    writeFileSync(log, JSON.stringify(row));
    const before = inspect(root);
    const review = { [id]: { reviewer: "QA", result: "pass", sha256 } };
    const result = compare(before, inspect(root), review);
    assert.equal(result.expected, 24);
    assert.equal(result.counts.clear, 1);
    assert.equal(result.counts["missing baseline"], 23);
    assert.equal(result.unreviewed, 23);
    for (const invalid of [
      { reviewer: " " },
      { sha256: "stale" },
      { result: "fail" },
    ])
      assert.equal(
        compare(before, before, { [id]: { ...review[id], ...invalid } })
          .unreviewed,
        24,
      );
    writeFileSync(log, JSON.stringify({ ...row, scope: ["other"] }));
    assert.equal(compare(before, inspect(root)).counts["scope changed"], 1);
    writeFileSync(log, [row, row].map((r) => JSON.stringify(r)).join("\n"));
    assert.deepEqual(inspect(root).errors, ["Duplicate " + id]);
    const truncated = png.subarray(0, 24);
    writeFileSync(image, truncated);
    writeFileSync(
      log,
      JSON.stringify({
        ...row,
        sha256: createHash("sha256").update(truncated).digest("hex"),
      }),
    );
    assert.equal(compare(before, inspect(root)).counts["evidence gap"], 1);
  } finally {
    temp.remove();
  }
});
