// Small parts that the pages of the tests share.
import { useRef, useState } from "react";
import { testStages } from "../../../shared/qaTests";
import { api } from "../../platform/api/client";
import { ownerKey } from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
import { PhotoField } from "../../platform/forms/capture";
import { Overlay } from "../../platform/shell/ShellParts";
import "../site/siteOptions.css";
import "../site/workDesk.css";
import "./qaTests.css";
export const strength = (milli) =>
  milli === null || milli === undefined
    ? "—"
    : (milli / 1000).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
export const percent = (bp) => (bp % 100 ? (bp / 100).toFixed(2) : bp / 100) + " %";
/** What a person types, in thousandths; empty stays empty. */
export const milli = (text) =>
  text === undefined || text === null || String(text).trim() === ""
    ? null
    : Math.round(Number(text) * 1000);
export const whole = (text) =>
  text === undefined || text === null || String(text).trim() === "" ? null : Number(text);
// Which test it is: "7 days · M35", or the name of the test in the plan.
export const testName = (x, t) =>
  x.ageDays ? `${t("Cubes")} ${x.ageDays} ${t("days")} · ${x.grade}` : planWord(x.title, t);
// "Weight per metre · 2/3" is a test of the plan with its count.
export const planWord = (title, t) => {
  const [name, count] = String(title ?? "").split(/ · (?=\d+\/\d+$)/);
  return t(name) + (count ? " · " + count : "");
};
const word = (x) =>
  x.stage === "MISSED" || x.missed ? "Missed" : x.optional ? "Optional" : testStages[x.stage];
const toneOf = (x) =>
  x.missed || x.stage === "MISSED" || x.lateDays > 0 || x.passed === false
    ? "bad"
    : x.stage === "APPROVED"
      ? "good"
      : undefined;
export const StageWord = ({ x, t }) => (
  <span className="siteState" data-tone={toneOf(x)} data-stage={x.stage}>
    {t(word(x))}
  </span>
);
// The six stages as one bar. The word beside it says the same.
function StageBar({ x, t }) {
  const keys = Object.keys(testStages),
    at = keys.indexOf(x.stage);
  return (
    <span
      className="qaBar"
      role="img"
      aria-label={`${t("Stage")}: ${t(word(x))}, ${Math.max(at + 1, 0)}/${keys.length}`}
      data-tone={toneOf(x)}
    >
      {keys.map((k, i) => (
        <i key={k} data-done={i <= at ? "" : undefined} />
      ))}
    </span>
  );
}
// The word of a row with its bar under it.
export const StageMark = (props) => (
  <span className="qaMark">
    <StageWord {...props} />
    <StageBar {...props} />
  </span>
);
export function StageList({ x, t }) {
  const keys = Object.keys(testStages),
    at = keys.indexOf(x.stage);
  return (
    <ol className="qaStages" aria-label={t("Stage")}>
      {keys.map((k, i) => (
        <li key={k} aria-current={i === at ? "step" : undefined} data-done={i <= at ? "" : undefined}>
          {t(testStages[k])}
        </li>
      ))}
    </ol>
  );
}
// Sends one form. The key stays the same while the same words are sent again, so
// that a second press or a second try makes nothing twice.
export function useSend(t) {
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    last = useRef({ text: "", key: "" });
  async function send(path, body, { method = "POST" } = {}) {
    const text = JSON.stringify([path, method, body]);
    if (last.current.text !== text) last.current = { text, key: crypto.randomUUID() };
    return api(path, { method, body, key: last.current.key });
  }
  async function run(fn, done) {
    lock(true);
    fail("");
    try {
      const answer = await fn(send);
      lock(false);
      done(answer);
    } catch (e) {
      lock(false);
      fail(e.message);
    }
  }
  return { busy, run, error: error && <p role="alert">{t(error)}</p> };
}
/** @param {any} props */
export const EntryForm = (props) => <Entry {...props} />;
// A pop-up with its fields. `save(values, send)` gets what was typed.
function Entry({ title, press = "Save", close, done, save, children, t, wide = false }) {
  const { busy, run, error } = useSend(t);
  return (
    <Overlay title={title} close={close} t={t}>
      <form
        className={"siteForm qaForm" + (wide ? " qaWide" : "")}
        onSubmit={(e) => {
          e.preventDefault();
          const values = Object.fromEntries(new FormData(e.currentTarget));
          run((send) => save(values, send), done);
        }}
      >
        {children}
        {error}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t(press)}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
/** Uploads what the camera or the gallery gave, and answers the ids. */
export async function uploadAll(actor, list) {
  const ids = [];
  for (const { key, photo } of list)
    ids.push((await sendFile({ ...photo, key, owner: ownerKey(actor) })).id);
  return ids;
}
// Photos and papers of a form: from the camera, or a picture or PDF of the phone.
export function FilePick({ actor, projectId, files, change, t, label, many = true }) {
  const receive = (photo) => {
      const next = { key: crypto.randomUUID(), photo };
      change(many ? [...files, next] : [next]);
    },
    context = { projectId, purpose: "QUALITY" };
  return (
    <div className="qaFiles">
      <b>{t(label)}</b>
      <div className="sitePhotoPick">
        <PhotoField label={t("Camera")} context={context} language={actor.language} receive={receive} />
        <PhotoField label={t("Photo or PDF")} gallery context={context} language={actor.language} receive={receive} />
        {files.length > 0 && (
          <span>
            {many ? `${t("Photos")} ${files.length}` : files[0].photo.file.name}
            <button type="button" onClick={() => change([])}>
              {t("Clear")}
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
// A certificate or a report that is there: the picture, or a link to the PDF.
export function Paper({ file, earlier = [], name, t }) {
  if (!file && !earlier.length) return null;
  return (
    <div className="qaPaper">
      {file && (
        <a href={file.url} target="_blank" rel="noreferrer">
          {file.preview && <img src={file.preview} alt={t(name)} />}
          <span>
            <b>{t(name)}</b>
            <small>{file.name}</small>
          </span>
        </a>
      )}
      {earlier.length > 0 && (
        <p>
          <small>{t("Earlier files")}</small>
          {earlier.map((f) => (
            <a key={f.id} href={f.url} target="_blank" rel="noreferrer">
              {f.name}
            </a>
          ))}
        </p>
      )}
    </div>
  );
}
