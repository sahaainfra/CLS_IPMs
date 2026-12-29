// Small parts that the pages of the work desk share.
import { useState } from "react";
import { doneStates, itemStates } from "../../../shared/site";
import { PhotoField } from "../../platform/forms/capture";
import { compareWith, SiteQueue } from "./SiteQueue";
import { saveEntry, waitingEntries } from "./offline";
import { discard } from "../../platform/device/syncQueue";
import "./siteOptions.css";
import "./workDesk.css";
export { SiteQueue };
export const amount = (milli) =>
  milli === null || milli === undefined
    ? "—"
    : (milli / 1000).toLocaleString("en-IN", {
        minimumFractionDigits: 3,
        maximumFractionDigits: 3,
      });
export const quantity = (milli, unit) =>
  milli === null || milli === undefined ? "—" : amount(milli) + " " + unit;
export const rupees = (paise) =>
  paise === null || paise === undefined
    ? "—"
    : (paise < 0 ? "−" : "") +
      "₹" +
      (Math.abs(paise) / 100).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
export const shortDay = (day) =>
  day
    ? new Date(
        day.length === 10 ? day + "T00:00:00+05:30" : day,
      ).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "Asia/Kolkata",
      })
    : "—";
export const clock = (at) =>
  new Date(at).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
export const revisionName = (d) => d.drawingNo + " Rev " + d.revision;
const toneOf = (row) =>
  row.overdue || ["BLOCKED", "REJECTED"].includes(row.state)
    ? "bad"
    : row.state === "CLOSED"
      ? "good"
      : undefined;
// The state in one word. Work past its day says so, whatever it is doing.
export const ItemState = ({ row, t }) => (
  <span className="siteState" data-tone={toneOf(row)} data-state={row.state}>
    {t(
      row.overdue && !doneStates.includes(row.state) && row.state !== "BLOCKED"
        ? "Overdue"
        : itemStates[row.state],
    )}
  </span>
);
export function Facts({ rows }) {
  return (
    <dl className="siteFacts">
      {rows
        .filter(([, v]) => v !== null && v !== undefined && v !== "")
        .map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}
// One save at a time. Without signal the entry waits on this phone; a refusal is
// said in the form and leaves nothing behind. Where the server holds another
// version, the entry stays in the list of this phone with both versions.
export function useEntry(actor, t) {
  const [busy, lock] = useState(false),
    [error, fail] = useState("");
  async function save(entry, done) {
    lock(true);
    fail("");
    try {
      done(await saveEntry(actor, entry));
    } catch (e) {
      if (e.conflict) return done({ conflict: true });
      for (const x of await waitingEntries(actor))
        if (x.site.record === entry.record && x.blocked && !x.conflict)
          await discard(x);
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return { busy, save, error: error && <p role="alert">{t(error)}</p> };
}
export function PhotoPick({ actor, projectId, photos, change, t }) {
  return (
    <div className="sitePhotoPick">
      <PhotoField
        label={t("Add photo")}
        context={{ projectId, purpose: "PROGRESS" }}
        language={actor.language}
        receive={(photo) => change([...photos, photo])}
      />
      {photos.length > 0 && (
        <span>
          {t("Photos")} {photos.length}
          <button type="button" onClick={() => change([])}>
            {t("Clear")}
          </button>
        </span>
      )}
    </div>
  );
}
const stateWord = (state, t) => (state ? t(itemStates[state]) : "—");
const nextState = {
  accept: "ACCEPTED",
  start: "WORKING",
  resume: "WORKING",
  unblock: "WORKING",
  block: "BLOCKED",
  hold: "ON_HOLD",
  submit: "REVIEW",
  return: "RETURNED",
  reject: "REJECTED",
  close: "CLOSED",
};
compareWith("site/desk", (mine, now, t) => [
  [
    t("State"),
    stateWord(nextState[mine.action] ?? now.state, t),
    stateWord(now.state, t),
  ],
  [
    t("Done"),
    mine.actualMilli === undefined || mine.actualMilli === null
      ? "—"
      : quantity(mine.actualMilli, now.unit ?? ""),
    quantity(now.actual_milli, now.unit ?? ""),
  ],
  [t("Remark"), mine.note || "—", "—"],
]);
// The picks by the codes of their elements, as they stand on the drawing.
compareWith("site/selection", (mine, now, t) => [
  [
    t("Elements"),
    (mine.codes ?? mine.elements).join(", ") || "—",
    now.elements.map((e) => e.code ?? e.id).join(", ") || "—",
  ],
]);
