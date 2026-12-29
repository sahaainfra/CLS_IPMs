// The uploads of model files. They belong to the app, not to a page: a person
// who opens another page finds the upload going on. `useUploads` gives them to
// any page, and to the upload chip of ERP-453 when it is built.
import { useSyncExternalStore } from "react";
import { MiB } from "../../../shared/bim.js";
import { displayError } from "../../../shared/words/serverWording.js";
import { api } from "../../platform/api/client";
import { sha256 } from "./sha256.js";
const partSize = 4 * MiB,
  // A short break of the network is bridged without asking.
  pauses = [1000, 3000, 8000],
  listeners = new Set();
let items = {};
const show = (modelId, change) => {
  items = { ...items, [modelId]: { ...items[modelId], ...change } };
  for (const tell of listeners) tell();
};
export const useUploads = () =>
  useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    () => items,
    () => items,
  );
export const forget = (modelId) => {
  const { [modelId]: _, ...others } = items;
  items = others;
  for (const tell of listeners) tell();
};
export const isRunning = (u) =>
  !!u && ["HASH", "SEND", "JOIN"].includes(u.step);
const leaving = (e) => e.preventDefault();
const guard = () => {
  if (Object.values(items).some(isRunning))
    addEventListener("beforeunload", leaving);
  else removeEventListener("beforeunload", leaving);
};
async function hashOf(file, tell) {
  const hash = sha256();
  for (let at = 0; at < file.size; at += partSize) {
    hash.update(
      new Uint8Array(await file.slice(at, at + partSize).arrayBuffer()),
    );
    tell(Math.min(1, (at + partSize) / file.size));
  }
  return hash.hex();
}
// One part, with the bytes that have left this computer as they go.
const sendPart = (id, no, bytes, tell) =>
  new Promise((done, fail) => {
    const r = new XMLHttpRequest();
    r.open("PUT", `/api/v1/bim/uploads/${id}/parts/${no}`);
    r.setRequestHeader("Content-Type", "application/octet-stream");
    r.upload.onprogress = (e) => tell(e.loaded);
    r.onerror = () => fail(Object.assign(Error("The connection broke"), { broken: true }));
    r.onload = () => {
      if (r.status === 200) return done(null);
      let message = "Request failed";
      try {
        message = displayError(
          JSON.parse(r.responseText).error,
          document.documentElement.lang,
        );
      } catch {
        /* An answer that is not ours, like one of a proxy. */
      }
      fail(Object.assign(Error(message), { status: r.status, broken: r.status >= 500 }));
    };
    r.send(bytes);
  });
async function patient(run) {
  for (const pause of pauses)
    try {
      return await run();
    } catch (e) {
      if (!e.broken) throw e;
      await new Promise((r) => setTimeout(r, pause));
    }
  return run();
}
// Starts an upload, or goes on with one that stopped. The server says which
// parts it has. `done` is told when the version stands in the register.
export async function upload(modelId, { file, note = "", drawings = [] }) {
  if (isRunning(items[modelId])) return;
  const work = { file, note, drawings };
  show(modelId, { step: "HASH", percent: 0, name: file.name, error: "", work, versionId: null });
  guard();
  try {
    const hash =
      items[modelId].hash?.of === file
        ? items[modelId].hash.value
        : await hashOf(file, (x) => show(modelId, { percent: Math.floor(100 * x) }));
    show(modelId, { hash: { of: file, value: hash } });
    const u = await api("bim/uploads", {
      method: "POST",
      body: { modelId, name: file.name, size: file.size, hash, partSize },
    });
    let sent = 0;
    const missing = u.state === "OPEN" ? u.missing : [],
      sizeOf = (no) => Math.min(u.partSize, file.size - (no - 1) * u.partSize);
    for (let no = 1; no <= u.partCount; no++)
      if (!missing.includes(no)) sent += sizeOf(no);
    const tell = (more) =>
      show(modelId, { percent: Math.min(99, Math.floor((100 * (sent + more)) / file.size)) });
    show(modelId, { step: "SEND" });
    tell(0);
    for (const no of missing) {
      const bytes = file.slice((no - 1) * u.partSize, no * u.partSize);
      await patient(() => sendPart(u.id, no, bytes, tell));
      sent += sizeOf(no);
      tell(0);
    }
    show(modelId, { step: "JOIN", percent: 99 });
    if (u.state === "OPEN")
      await api(`bim/uploads/${u.id}/finish`, { method: "POST", body: {} });
    await register(modelId, u.id, work);
  } catch (e) {
    show(modelId, { step: "STOPPED", error: e.message, refused: e.status === 422 || e.status === 413 });
  } finally {
    guard();
  }
}
const register = async (modelId, uploadId, { note, drawings }) => {
  const r = await api(`bim/models/${modelId}/versions`, {
    method: "POST",
    key: "bim-version-" + uploadId,
    body: { uploadId, note, drawingRevisionIds: drawings },
  });
  show(modelId, { step: "DONE", percent: 100, work: null, versionId: r.versions[0].id });
};
// The same file and words again, after a break.
export const goOn = (modelId) => {
  const { work } = items[modelId] ?? {};
  if (work) upload(modelId, work);
};
// The whole file has arrived, but the person left before the version was made.
export async function finishStored(modelId, stored) {
  show(modelId, { step: "JOIN", percent: 99, name: stored.name, error: "", work: null });
  try {
    await register(modelId, stored.id, { note: "", drawings: [] });
  } catch (e) {
    show(modelId, { step: "STOPPED", error: e.message, refused: true });
  }
}
