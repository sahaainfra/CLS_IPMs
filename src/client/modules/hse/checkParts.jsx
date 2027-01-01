// What the pages of the safety checks share: the form that the phone keeps, the
// fields of an observation, the tag of a scaffold and the place of the phone.
import { useEffect, useState } from "react";
import { observationKinds, severities } from "../../../shared/hse";
import { api } from "../../platform/api/client";
import { position } from "../../platform/device/camera";
import { lineText } from "../qa/words";
import { shortDay } from "../site/deskParts";
import "./hseChecks.css";
export const sitesPath = "hse/check-sites";
export const place = async () => {
  const at = await position({ fresh: true });
  return at.lat === undefined ? null : { lat: at.lat / 1e6, lng: at.lng / 1e6 };
};
// What the next page says once: a page is made anew when its address changes.
let word = "";
export const sayNext = (words) => {
  word = words;
  // Where the page stayed, the words are not for a later one.
  if (words) setTimeout(() => sayNext(""), 2000);
};
export function useTold() {
  const told = useState(word);
  useEffect(() => sayNext(""), []);
  return told;
}
export const keptWords = "Kept on this phone. It goes out when there is signal.";
// The form of a site, kept in memory while the app is open, so that an entry starts
// without signal too. Of one person: who signs in after them reads it anew.
let kept = { owner: "", forms: new Map() };
export function useCheckForm(actor, path, project, enabled, refresh = 0) {
  if (kept.owner !== actor.userId) kept = { owner: actor.userId, forms: new Map() };
  const id = path + " " + project,
    [error, fail] = useState(null),
    [, seen] = useState(0);
  useEffect(() => {
    if (!project || !enabled) return;
    let here = true;
    api(path, { query: { projectId: project } })
      .then((form) => {
        if (kept.owner !== actor.userId) return;
        kept.forms.set(id, form);
        if (!here) return;
        fail(null);
        seen((n) => n + 1);
      })
      .catch((e) => here && fail(e));
    return () => {
      here = false;
    };
  }, [actor.userId, id, enabled, refresh]);
  const form = kept.forms.get(id) ?? null;
  return { form, error: form && !error?.status ? null : error };
}
export const TagWord = ({ x, t }) => (
  <span className="siteState checkTag" data-tone={x.green ? "good" : "bad"} data-green={x.green}>
    {x.green ? `${t("Green to")} ${shortDay(x.greenUntil)}` : t("Red")}
  </span>
);
// "25", "26.5" as thousandths, or null.
export const milliOf = (text) => {
  const m = /^\s*(-?)(\d{1,9})(?:\.(\d{1,3}))?\s*$/.exec(text ?? "");
  return m ? (m[1] ? -1 : 1) * (Number(m[2]) * 1000 + Number((m[3] ?? "").padEnd(3, "0"))) : null;
};
export const figure = (milli) => (milli / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
export const limitWords = (l, t) =>
  [
    l.least !== null && l.least !== undefined && `${t("At least")} ${figure(l.least)} ${l.unit}`,
    l.most !== null && l.most !== undefined && `${t("At most")} ${figure(l.most)} ${l.unit}`,
  ]
    .filter(Boolean)
    .join(" · ");
// ---------- the fields of an observation ----------
const hours = [1, 2, 4, 8, 24, 72, 168];
export const hourWords = (h, t) =>
  h < 48 ? `${h} ${t(h === 1 ? "hour" : "hours")}` : `${h / 24} ${t("days")}`;
const covers = (p, wbs) => !!wbs && p.wbs.some((w) => w === wbs || w.startsWith(wbs + ".") || wbs.startsWith(w + "."));
export const newObservation = (more = {}) => ({
  kind: "UNSAFE_CONDITION",
  severity: "HIGH",
  location: "",
  wbsCode: "",
  workOrderId: "",
  ruleCode: "",
  persons: "",
  workerIds: [],
  finding: "",
  actionNeeded: "",
  hours: "",
  ...more,
});
/** What goes to the server. @param {any} v @param {string} at */
export const observationBody = (v, at) => ({
  kind: v.kind,
  ...(v.kind !== "POSITIVE" && { severity: v.severity }),
  finding: v.finding,
  location: v.location,
  wbsCode: v.wbsCode || undefined,
  workOrderId: v.workOrderId || undefined,
  subcontractorId: v.workOrderId ? undefined : v.subcontractorId,
  ...(v.kind !== "POSITIVE" && {
    ruleCode: (v.workOrderId && v.ruleCode) || undefined,
    actionNeeded: v.actionNeeded || undefined,
    ...(v.hours && { dueAt: new Date(Date.parse(at) + Number(v.hours) * 3600000).toISOString() }),
  }),
  ...(v.persons && { persons: Number(v.persons) }),
  ...(v.workOrderId && v.ruleCode && v.workerIds?.length && { workerIds: v.workerIds }),
  ...(v.permitId && { permitId: v.permitId }),
  ...(v.equipmentId && { equipmentId: v.equipmentId }),
});
export function ObservationFields({ form, v, set, t, brief = false }) {
  const good = v.kind === "POSITIVE",
    limit = form.sla[v.severity],
    party = form.parties.find((p) => p.workOrderId === v.workOrderId),
    put = (key) => (e) => set({ ...v, [key]: e.target.value }),
    // The party is the one whose order has this part of the work.
    chooseWork = (e) => {
      const wbsCode = e.target.value,
        here = form.parties.filter((p) => covers(p, wbsCode));
      set({
        ...v,
        wbsCode,
        ...(here.length === 1 && { workOrderId: here[0].workOrderId }),
        location: v.location || (form.places.find((p) => p.code === wbsCode)?.name ?? ""),
      });
    },
    // A table of the order may say a rule in its own words, or have one of its own.
    rules = [...form.rules.map((r) => party?.rules?.find((x) => x.code === r.code) ?? r), ...(party?.rules ?? []).filter((x) => !form.rules.some((r) => r.code === x.code))],
    people = party ? (form.workers ?? []).filter((w) => w.subcontractorId === party.subcontractorId) : [],
    instance = party && v.ruleCode ? (party.broken[v.ruleCode] ?? 0) + 1 : null;
  return (
    <>
      <div className="sitePair">
        <label>
          {t("Type")}
          <select name="kind" value={v.kind} onChange={put("kind")}>
            {Object.entries(observationKinds)
              .filter(([k]) => !brief || k !== "POSITIVE")
              .map(([k, word]) => (
                <option key={k} value={k}>
                  {t(word)}
                </option>
              ))}
          </select>
        </label>
        {!good && (
          <label>
            {t("Severity")}
            <select name="severity" value={v.severity} onChange={(e) => set({ ...v, severity: e.target.value, hours: "" })}>
              {Object.entries(severities).map(([k, word]) => (
                <option key={k} value={k}>
                  {t(word)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <label>
        {t(good ? "What was done well" : "What you saw")}
        <textarea name="finding" required maxLength={1000} rows={2} value={v.finding} onChange={put("finding")} />
      </label>
      {form.places.length > 0 && (
        <label>
          {t("Part of the work")}
          <select name="wbsCode" value={v.wbsCode} onChange={chooseWork}>
            <option value="">{t("Not chosen")}</option>
            {form.places.map((p) => (
              <option key={p.code} value={p.code}>
                {p.code} · {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t("Place")}
        <input name="location" required maxLength={200} value={v.location} onChange={put("location")} />
      </label>
      <label>
        {t("Party")}
        <select name="workOrderId" value={v.workOrderId} onChange={(e) => set({ ...v, workOrderId: e.target.value, workerIds: [] })}>
          <option value="">{t("Our own people")}</option>
          {form.parties.map((p) => (
            <option key={p.workOrderId} value={p.workOrderId}>
              {p.name} ({p.reference}
              {covers(p, v.wbsCode) ? " " + t("at this place") : ""})
            </option>
          ))}
        </select>
      </label>
      {!good && v.workOrderId && rules.length > 0 && (
        <label>
          {t("Rule")}
          <select name="ruleCode" value={v.ruleCode} onChange={put("ruleCode")}>
            <option value="">{t("No rule of the schedule")}</option>
            {rules.map((r) => (
              <option key={r.code} value={r.code}>
                {r.code} · {lineText({ text: r.words, te: r.te }, t)}
              </option>
            ))}
          </select>
          {instance && (
            <small data-instance={instance}>
              {t("Instance")} {instance} {t("within")} {form.days} {t("days")}
            </small>
          )}
        </label>
      )}
      {!good && !brief && v.ruleCode && people.length > 0 && (
        <div>
          <label>
            {t("Worker, if you know who")}
            <select name="worker" value="" onChange={(e) => e.target.value && set({ ...v, workerIds: [...v.workerIds, e.target.value] })}>
              <option value="">{t("Choose")}</option>
              {people
                .filter((w) => !v.workerIds.includes(w.id))
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {[w.code, w.name].filter(Boolean).join(" · ")}
                  </option>
                ))}
            </select>
          </label>
          {v.workerIds.length > 0 && (
            <p className="hseChips" data-workers={v.workerIds.length}>
              {v.workerIds.map((id) => (
                <button key={id} type="button" aria-label={t("Remove") + " " + people.find((w) => w.id === id)?.code} onClick={() => set({ ...v, workerIds: v.workerIds.filter((x) => x !== id) })}>
                  {people.find((w) => w.id === id)?.code} ×
                </button>
              ))}
            </p>
          )}
        </div>
      )}
      <div className="sitePair">
        <label>
          {t("How many people")}
          <input name="persons" type="number" inputMode="numeric" min="1" max="1000" value={v.persons} onChange={put("persons")} />
        </label>
        {!good && (
          <label>
            {t("Time to act")}
            <select name="hours" value={v.hours} onChange={put("hours")}>
              <option value="">
                {hourWords(limit, t)} · {t("as the severity")}
              </option>
              {hours
                .filter((h) => h < limit)
                .map((h) => (
                  <option key={h} value={h}>
                    {hourWords(h, t)}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>
      {!good && (
        <label>
          {t("Action needed")}
          <input name="actionNeeded" maxLength={500} value={v.actionNeeded} onChange={put("actionNeeded")} />
        </label>
      )}
      {!brief && form.permits?.length > 0 && (
        <label>
          {t("Permit")}
          <select name="permitId" value={v.permitId ?? ""} onChange={put("permitId")}>
            <option value="">{t("No permit")}</option>
            {form.permits.map((p) => (
              <option key={p.id} value={p.id}>
                {p.reference} · {p.title}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
