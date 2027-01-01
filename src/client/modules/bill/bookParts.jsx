// What the pages of the client's measurement book share: the strip of the gates, the
// tabs, the month, and the form for what the client measured again.
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { allLevels, checkPath, entryStates, gateLabels, gateWords, lineWord } from "../../../shared/billBook";
import { measurePath } from "../../../shared/bill";
import { cash } from "../../../shared/rupees";
import { Overlay } from "../../platform/shell/ShellParts";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { amount, PhotoPick, quantity, shortDay, useEntry } from "../site/deskParts";
import { compareWith } from "../site/SiteQueue";
import "../qa/requests.css";
import "./book.css";
export const money = (paise) => (paise === null || paise === undefined ? "—" : cash(paise));
// A stage is measured in per cent, everything else in its unit with three decimals.
export const much = (milli, unit) =>
  unit === "%"
    ? (milli / 1000).toLocaleString("en-IN", { maximumFractionDigits: 2 }) + " %"
    : quantity(milli, unit);
// "12.5" in thousandths, or null while it is no number.
export const milliOf = (text) => {
  const m = /^\s*(\d{1,12})(?:\.(\d{1,3}))?\s*$/.exec(text ?? "");
  return m ? Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0")) : null;
};
export const plain = (milli) => (milli === null || milli === undefined ? "" : String(milli / 1000));
const stateTones = { APPROVED: "good" },
  gateTones = { ELIGIBLE: "good", HELD: "bad" };
export const EntryState = ({ row, t }) => (
  <span className="siteState" data-state={row.state} data-tone={row.bill ? undefined : stateTones[row.state]}>
    {row.bill ? row.bill.reference : t(entryStates[row.state])}
  </span>
);
export const LineWord = ({ gates, t }) => (
  <span className="siteState" data-line={lineWord(gates)} data-tone={gateTones[lineWord(gates)]}>
    {t(gateWords[lineWord(gates)])}
  </span>
);
// Seven gates, each with its word.
export const GateStrip = ({ gates, t }) => (
  <span className="gateStrip">
    {gates.map((x) => (
      <span key={x.gate} data-gate={x.gate} data-word={x.word}>
        {t(gateLabels[x.gate])} <b data-tone={gateTones[x.word]}>{t(gateWords[x.word])}</b>
      </span>
    ))}
  </span>
);
export const heldWords = (x, t) =>
  [x.no, x.reason && t(x.reason), x.state && t(x.state)].filter(Boolean).join(" · ");
// Why a line is held, with the record that holds it.
export const HeldBy = ({ gates, t }) => {
  const held = gates.filter((x) => x.word === "HELD");
  return held.length ? (
    <span className="gateHeld">
      {held.map((x) => (
        <span key={x.gate} data-held={x.gate}>
          {t("Held")}: {heldWords(x, t)}
        </span>
      ))}
    </span>
  ) : null;
};
export const tabs = { "": "MB entries", site: "From site", check: "Client check" };
export function BookTabs({ tab, go, project, period, t }) {
  const q = period ? { q: period } : {};
  return (
    <DeskTabs label={t("Client measurement book")}>
      {Object.entries(tabs).map(([k, label]) => (
        <button
          key={k}
          type="button"
          aria-pressed={tab === k}
          data-tab={k || "entries"}
          onClick={() =>
            k === "check"
              ? go(checkPath, "All", "", project, q)
              : go(measurePath, "All", "", project, k ? { q: k + (period ? "." + period : "") } : q)
          }
        >
          {t(label)}
        </button>
      ))}
    </DeskTabs>
  );
}
const step = (period, n) => {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
export const monthName = (period, language) =>
  new Date(period + "-01T00:00:00Z").toLocaleDateString(
    { te: "te-IN", hi: "hi-IN" }[language] ?? "en-GB",
    { month: "short", year: "numeric", timeZone: "UTC" },
  );
// The month of the measurements, one step back or on.
export const Month = ({ period, change, language, t }) => (
  <div className="bookMonth" data-period={period}>
    <button type="button" aria-label={t("Previous")} onClick={() => change(step(period, -1))}>
      <ChevronLeft size={18} aria-hidden="true" />
    </button>
    <b>{monthName(period, language)}</b>
    <button type="button" aria-label={t("Next")} onClick={() => change(step(period, 1))}>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  </div>
);
// ---------- what the client measured again ----------
// The sheet carries the signature of the client. This form copies the sheet and signs
// nothing. Without signal it waits on this phone.
export const recording = "Record client check";
export function CheckForm({ actor, row, projectId, today, close, done, t }) {
  const free = Object.keys(allLevels).filter((l) => !row.checks.some((c) => c.level === l && !c.can)),
    ofLevel = (l) => row.checks.find((c) => c.level === l),
    fill = (l) => {
      const c = ofLevel(l);
      return {
        level: l,
        version: c?.version,
        name: c?.name ?? "",
        firm: c?.firm ?? "",
        checkedOn: c?.checkedOn ?? today,
        place: c?.place ?? row.place ?? "",
        value: plain(c ? c.checkedMilli : row.quantityMilli),
        reason: c?.reason ?? "",
      };
    },
    [f, set] = useState(() => fill(free.find((l) => !ofLevel(l)) ?? free[0] ?? "JE")),
    [photos, take] = useState([]),
    { busy, save, error } = useEntry(actor, t),
    put = (k) => (e) => set({ ...f, [k]: e.target.value }),
    checked = milliOf(f.value),
    difference = checked === null ? null : row.quantityMilli - checked,
    old = ofLevel(f.level);
  function send(e) {
    e.preventDefault();
    const { value: _, ...rest } = f;
    save(
      {
        path: "bill/mb-entries/" + row.id + "/check",
        method: "POST",
        record: "check/" + row.id + "/" + f.level,
        name: row.reference + " · " + t("Client check"),
        projectId,
        photos: photos.slice(-1),
        body: {
          ...rest,
          checkedMilli: checked,
          place: f.place || undefined,
          reason: difference ? f.reason : undefined,
        },
      },
      done,
    );
  }
  return (
    <Overlay title={recording} close={close} t={t}>
      <form className="siteForm bookForm" onSubmit={send}>
        <p className="siteNote">
          {[row.reference, row.itemCode, much(row.quantityMilli, row.unit)].filter(Boolean).join(" · ")}
        </p>
        <label>
          {t("Who checked")}
          <select value={f.level} onChange={(e) => set(fill(e.target.value))}>
            {free.map((l) => (
              <option key={l} value={l}>
                {t(allLevels[l])}
              </option>
            ))}
          </select>
        </label>
        <div className="sitePair">
          <label>
            {t("Name")}
            <input required maxLength={80} value={f.name} onChange={put("name")} />
          </label>
          <label>
            {t("Firm")}
            <input required maxLength={120} value={f.firm} onChange={put("firm")} />
          </label>
        </div>
        <div className="sitePair">
          <label>
            {t("Checked on")}
            <input type="date" required max={today} min={row.measuredOn} value={f.checkedOn} onChange={put("checkedOn")} />
          </label>
          <label>
            {t("Checked quantity")} ({row.unit})
            <input inputMode="decimal" required value={f.value} aria-invalid={checked === null} onChange={put("value")} />
          </label>
        </div>
        <label>
          {t("Place")}
          <input maxLength={200} value={f.place} onChange={put("place")} />
        </label>
        {!!difference && (
          <>
            <p className="siteWarn" data-difference={difference}>
              {t("Difference")}: {much(Math.abs(difference), row.unit)} {t(difference > 0 ? "less than ours" : "more than ours")}
            </p>
            <label>
              {t("Reason for the difference")}
              <textarea rows={2} required minLength={5} maxLength={300} value={f.reason} onChange={put("reason")} />
            </label>
          </>
        )}
        <div className="bookSheet">
          <b>{t("Photo of the signed sheet")}</b>
          <PhotoPick {...{ actor, projectId, photos, t }} change={take} />
        </div>
        <p className="siteNote">{t("The client signs the sheet. The ERP keeps the photo and signs nothing.")}</p>
        {error}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy || checked === null || (!photos.length && !old)}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
export const CheckLine = ({ c, unit, look, t }) => (
  <li data-check={c.level}>
    <span>
      <b>{t(allLevels[c.level])}</b>
      <small>{[c.name, c.firm, shortDay(c.checkedOn), c.place].filter(Boolean).join(" · ")}</small>
      {!!c.differenceMilli && (
        <small data-tone="bad">
          {t("Difference")} {much(Math.abs(c.differenceMilli), unit)} · {c.reason}
        </small>
      )}
    </span>
    <span className="bookFigure">
      <b>{much(c.checkedMilli, unit)}</b>
      {c.sheet?.small && (
        <button type="button" className="siteView" onClick={() => look(c.sheet)}>
          {t("Signed sheet")}
        </button>
      )}
    </span>
  </li>
);
compareWith("bill/mb-entries", (mine, now, t) => [
  [t("Quantity"), amount(mine.checkedMilli ?? mine.quantityMilli), amount(now.quantityMilli)],
  [t("Place"), mine.place || "—", now.place || "—"],
]);
