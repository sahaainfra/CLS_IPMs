import { useState } from "react";
import { words } from "./labels";
// Convert a recorded note to a single-channel PCM WAV with a fixed header.
export function Voice({ receive, context, language }) {
  const t = words(language),
    [error, set] = useState(false);
  async function load(e) {
    const file = e.target.files[0];
    if (!file) return;
    set(false);
    const audio = new AudioContext({ sampleRate: 16000 });
    try {
      if (file.size > 15 * 1024 * 1024) throw Error();
      const sound = await audio.decodeAudioData(await file.arrayBuffer());
      const samples = sound.getChannelData(0),
        bytes = 2 * samples.length;
      if (bytes > 15 * 1024 * 1024 - 44) throw Error();
      const buffer = new ArrayBuffer(44 + bytes),
        v = new DataView(buffer);
      const text = (i, s) =>
        new Uint8Array(buffer, i, s.length).set(new TextEncoder().encode(s));
      text(0, "RIFF");
      text(8, "WAVEfmt ");
      text(36, "data");
      for (const [i, n] of [
        [4, bytes + 36],
        [16, 16],
        [24, sound.sampleRate],
        [28, sound.sampleRate * 2],
        [40, bytes],
      ])
        v.setUint32(i, n, true);
      for (const [i, n] of [
        [20, 1],
        [22, 1],
        [32, 2],
        [34, 16],
      ])
        v.setUint16(i, n, true);
      samples.forEach((v0, i) =>
        v.setInt16(44 + i * 2, Math.min(1, Math.max(-1, v0)) * 32767, true),
      );
      receive({
        file: new File([buffer], "voice.wav", { type: "audio/wav" }),
        facts: context,
      });
    } catch {
      set(true);
    } finally {
      await audio.close();
    }
  }
  return (
    <label>
      {t("Voice note")}
      <input type="file" capture="user" accept="audio/*" onChange={load} />
      {error && <span role="alert">{t("Try again")}</span>}
    </label>
  );
}
