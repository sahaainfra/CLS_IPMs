import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  unlinkSync,
  openSync,
  closeSync,
  writeSync,
  ftruncateSync,
} from "node:fs";
import { join } from "node:path";
import { check } from "../../modules/eng/validators.js";
export function storage(root = "data/files") {
  const path = (id, variant) => {
    check(
      /^[0-9a-f-]{36}$/.test(id) &&
        ["original", "preview", "thumb", "part"].includes(variant),
      404,
      "File not found",
    );
    return join(root, id + "." + variant);
  };
  function init() {
    mkdirSync(root, { recursive: true, mode: 0o700 });
  }
  function remove(id, variant) {
    try {
      unlinkSync(path(id, variant));
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  function save(id, parts) {
    init();
    const written = [];
    try {
      for (const [variant, buffer] of Object.entries(parts)) {
        if (!buffer) continue;
        writeFileSync(path(id, variant), buffer, { flag: "wx", mode: 0o600 });
        written.push(variant);
      }
    } catch (error) {
      for (const variant of written) remove(id, variant);
      throw error;
    }
    return () => written.forEach((variant) => remove(id, variant));
  }
  function append(id, offset, bytes) {
    init();
    const fd = openSync(path(id, "part"), offset ? "r+" : "w", 0o600);
    try {
      ftruncateSync(fd, offset);
      let done = 0;
      while (done < bytes.length)
        done += writeSync(fd, bytes, done, bytes.length - done, offset + done);
    } finally {
      closeSync(fd);
    }
  }
  return {
    read: (id, variant) => readFileSync(path(id, variant)),
    save,
    remove,
    append,
  };
}
