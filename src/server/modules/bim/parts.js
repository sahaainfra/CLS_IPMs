// The parts of an upload on the disk. Each part is written to its own file and
// takes its name only when it is whole, so the names say what has arrived.
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { check } from "../eng/validators.js";
import { headBytes } from "./fileHeader.js";
// Below the file store, so that the finished file moves without being copied.
export const partsFolder = "model-parts";
export function parts({ config }) {
  const root = join(config.fileRoot || "data/files", partsFolder);
  const folder = (id) => {
      check(/^[0-9a-f-]{36}$/.test(id), 404, "Upload not found");
      return join(root, id);
    },
    path = (id, no) => join(folder(id), String(no));
  // The size of each part that is there. A part of a wrong size does not count.
  const sizeOf = (u, no) =>
    no < u.part_count
      ? u.part_bytes
      : u.size_bytes - u.part_bytes * (u.part_count - 1);
  const has = (u, no) => {
    try {
      return fs.statSync(path(u.id, no)).size === sizeOf(u, no);
    } catch {
      return false;
    }
  };
  const missing = (u) =>
    Array.from({ length: u.part_count }, (_, i) => i + 1).filter(
      (no) => !has(u, no),
    );
  // The bytes that have arrived, for the percentage.
  const arrived = (u, lacking) =>
    u.size_bytes - lacking.reduce((n, no) => n + sizeOf(u, no), 0);
  const drop = (id) => fs.rmSync(folder(id), { recursive: true, force: true });
  // Straight from the network to the disk. More bytes than the part has, or
  // fewer, leave nothing behind.
  async function write(u, no, stream, inspect) {
    const expected = sizeOf(u, no),
      target = path(u.id, no),
      draft = target + "." + crypto.randomUUID();
    fs.mkdirSync(folder(u.id), { recursive: true, mode: 0o700 });
    let got = 0;
    try {
      await pipeline(
        stream,
        async function* (source) {
          for await (const piece of source) {
            got += piece.length;
            check(got <= expected, 422, "The part is larger than it should be");
            yield piece;
          }
        },
        fs.createWriteStream(draft, { flags: "wx", mode: 0o600 }),
      ).catch((e) => {
        // The connection broke: the same part comes again.
        check(e.status, 422, "The part did not arrive whole. Send it again");
        throw e;
      });
      check(
        got === expected,
        422,
        "The part did not arrive whole. Send it again",
      );
      if (no === 1) inspect?.(head(draft));
      fs.renameSync(draft, target);
    } catch (e) {
      fs.rmSync(draft, { force: true });
      throw e;
    }
  }
  function head(file) {
    const fd = fs.openSync(file, "r"),
      bytes = Buffer.alloc(headBytes);
    try {
      return bytes.subarray(0, fs.readSync(fd, bytes, 0, headBytes, 0));
    } finally {
      fs.closeSync(fd);
    }
  }
  // One file from the parts, in order, with its hash. Nothing is held whole.
  async function join_(u) {
    const file = path(u.id, "joined"),
      hash = createHash("sha256");
    await pipeline(async function* () {
      for (let no = 1; no <= u.part_count; no++)
        for await (const piece of fs.createReadStream(path(u.id, no))) {
          hash.update(piece);
          yield piece;
        }
    }, fs.createWriteStream(file, { mode: 0o600 }));
    return { file, sha256: hash.digest("hex"), head: head(file) };
  }
  // A file that the server has already, like a sample model.
  function place(id, bytes) {
    const file = path(id, "joined");
    fs.mkdirSync(folder(id), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, bytes, { mode: 0o600 });
    return {
      file,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      head: bytes.subarray(0, headBytes),
    };
  }
  return { missing, arrived, write, join: join_, place, drop };
}
