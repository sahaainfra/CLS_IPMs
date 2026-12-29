// SHA-256 of a file that is read piece by piece. The browser's own function
// wants the whole file in memory at once, and works only over https.
const K = new Uint32Array(64),
  first = new Uint32Array(8);
for (let n = 2, i = 0; i < 64; n++) {
  let prime = true;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false;
  if (!prime) continue;
  const part = (x) => ((x - Math.floor(x)) * 0x100000000) >>> 0;
  if (i < 8) first[i] = part(Math.sqrt(n));
  K[i++] = part(Math.cbrt(n));
}
export function sha256() {
  const h = first.slice(),
    w = new Uint32Array(64),
    rest = new Uint8Array(64);
  let held = 0,
    length = 0;
  function block(b, at) {
    for (let i = 0; i < 16; i++, at += 4)
      w[i] = (b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3];
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15],
        y = w[i - 2];
      w[i] =
        (w[i - 16] +
          (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) +
          w[i - 7] +
          (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10))) |
        0;
    }
    let [a, c, d, e, f, g, i2, j] = h;
    for (let i = 0; i < 64; i++) {
      const t =
          (j +
            (((f >>> 6) | (f << 26)) ^ ((f >>> 11) | (f << 21)) ^ ((f >>> 25) | (f << 7))) +
            ((f & g) ^ (~f & i2)) +
            K[i] +
            w[i]) |
          0,
        u =
          ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) +
            ((a & c) ^ (a & d) ^ (c & d))) |
          0;
      j = i2;
      i2 = g;
      g = f;
      f = (e + t) | 0;
      e = d;
      d = c;
      c = a;
      a = (t + u) | 0;
    }
    h[0] += a;
    h[1] += c;
    h[2] += d;
    h[3] += e;
    h[4] += f;
    h[5] += g;
    h[6] += i2;
    h[7] += j;
  }
  function update(bytes) {
    length += bytes.length;
    let at = 0;
    if (held) {
      at = Math.min(64 - held, bytes.length);
      rest.set(bytes.subarray(0, at), held);
      held += at;
      if (held < 64) return;
      block(rest, 0);
      held = 0;
    }
    for (; at + 64 <= bytes.length; at += 64) block(bytes, at);
    rest.set(bytes.subarray(at));
    held = bytes.length - at;
  }
  function hex() {
    const size = length * 8,
      end = new Uint8Array(held < 56 ? 64 - held : 128 - held),
      view = new DataView(end.buffer);
    end[0] = 0x80;
    view.setUint32(end.length - 8, Math.floor(size / 0x100000000));
    view.setUint32(end.length - 4, size >>> 0);
    update(end);
    return Array.from(h, (n) => n.toString(16).padStart(8, "0")).join("");
  }
  return { update, hex };
}
