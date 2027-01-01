import { FilePen, Paperclip, Plus, ScrollText, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import {
  manualReasons,
  takenBack,
  voucherEntity,
} from "../../../../shared/finBooks";
import { cash } from "../../../../shared/rupees";
import { todayIST } from "../../../../shared/today";
import { say } from "../../../../shared/words/say";
import { api } from "../../../platform/api/client";
import { uploadFile } from "../../../platform/files/upload";
import { PhotoField } from "../../../platform/forms/capture";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApiState } from "../../../platform/workdesk/ApiState";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { bookText } from "./parts";
import { Balance } from "./Vouchers";
// The form of a manual voucher. Each account shows only the places that its
// rules ask for, and the accounts that a module keeps are not offered.
const blank = {
  account: "",
  side: "DR",
  amount: "",
  wbs: "",
  costCode: "",
  costCentre: "",
  department: "",
};
const paise = (v) => Math.round(Number(v || 0) * 100);
const lineOf = (l) => ({
  ...blank,
  account: l.account,
  side: l.debitPaise ? "DR" : "CR",
  amount: ((l.debitPaise || l.creditPaise) / 100).toFixed(2),
  wbs: l.wbs ?? "",
  costCode: l.costCode ?? "",
  costCentre: l.costCentre ?? "",
  department: l.department ?? "",
});
const start = (v, copy, scope) => ({
  projectId: v ? (v.project ?? "") : scope && scope !== "all" ? scope : null,
  day: v && !copy ? v.day : todayIST(),
  reason: v && !(copy && v.reason === "CORRECTION") ? v.reason : "",
  reasonWords: v?.reasonWords ?? "",
  corrects: (!copy && v?.corrects?.number) || "",
  narration: v?.narration ?? "",
  reverseOn: (!copy && v?.reverseOn) || "",
  lines: v ? v.lines.map(lineOf) : [{ ...blank }, { ...blank, side: "CR" }],
});
export function VoucherForm({ actor, lang, scope, id, copy, close }) {
  const t = bookText(lang),
    old = useServerData(!!id, "fin/vouchers/" + id),
    choices = useServerData(true, "fin/vouchers/choices"),
    error = old.error ?? choices.error;
  if (!choices.data || (id && !old.data))
    return (
      <div className="accPage bookPage">
        <PageHeader
          title={t("Manual voucher")}
          parent={t("Manual vouchers")}
          t={t}
          glyph={<FilePen />}
          back={() => close()}
        />
        {error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )}
      </div>
    );
  return (
    <Entry
      old={copy ? null : (old.data ?? null)}
      first={start(old.data ?? null, copy, scope)}
      c={choices.data}
      {...{ actor, lang, t, close }}
    />
  );
}
function Entry({ old, first, c, actor, lang, t, close }) {
  const [f, put] = useState({
      ...first,
      projectId:
        first.projectId ??
        (c.projects.length === 1 ? c.projects[0].code : null),
    }),
    [photos, attach] = useState([]),
    [busy, lock] = useState(false),
    [message, tell] = useState(""),
    made = useRef(old),
    key = useRef(crypto.randomUUID()),
    set = (more) => put((x) => ({ ...x, ...more })),
    line = (i, more) =>
      put((x) => ({
        ...x,
        lines: x.lines.map((l, n) => (n === i ? { ...l, ...more } : l)),
      })),
    place = c.projects.find((p) => p.code === f.projectId),
    sum = (side) =>
      f.lines.reduce((n, l) => n + (l.side === side ? paise(l.amount) : 0), 0),
    difference = sum("DR") - sum("CR"),
    total = sum("DR");
  async function other() {
    tell("");
    try {
      const w = await api("fin/vouchers/wrong", {
        query: { number: f.corrects.trim() },
      });
      // What a module keeps is corrected in its module.
      set({
        corrects: w.number,
        projectId: w.project ?? "",
        lines: w.lines.map((l) => lineOf(l.keeper ? { ...l, account: "" } : l)),
      });
    } catch (x) {
      tell(x.message);
    }
  }
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const send = e.nativeEvent.submitter?.value === "send",
      body = {
        projectId: f.projectId ?? "",
        day: f.day,
        reason: f.reason,
        reasonWords: f.reasonWords,
        corrects: f.corrects.trim(),
        narration: f.narration,
        reverseOn: takenBack.includes(f.reason) ? f.reverseOn : "",
        lines: f.lines.map((l) => ({
          account: l.account,
          [l.side === "DR" ? "debitPaise" : "creditPaise"]: paise(l.amount),
          wbs: l.wbs,
          costCode: l.costCode,
          costCentre: l.costCentre,
          department: l.department.trim(),
        })),
      };
    lock(true);
    tell("");
    try {
      // The voucher first, then its paper, then the approval. A second try goes
      // on where the first one stopped and never makes the voucher twice.
      const now = made.current
        ? await api("fin/vouchers/" + made.current.id, {
            method: "PUT",
            body: { ...body, version: made.current.version },
            key: crypto.randomUUID(),
          })
        : await api("fin/journals", { method: "POST", body, key: key.current });
      made.current = now;
      for (const p of photos) {
        const sent = await uploadFile(
          actor,
          {
            file: p.file,
            facts: {
              ...p.facts,
              projectId: now.filedUnder,
              entityType: voucherEntity,
              entityId: now.id,
              purpose: "OTHER",
            },
          },
          "PROOF",
          now.number,
        );
        if (sent.queued) return close(now.id);
        attach((list) => list.filter((x) => x !== p));
      }
      if (send)
        await api("fin/vouchers/" + now.id + "/submit", {
          method: "POST",
          body: {},
          key: crypto.randomUUID(),
        });
      close(now.id);
    } catch (x) {
      tell(x.message);
      lock(false);
    }
  }
  return (
    <form className="accPage accForm bookPage" onSubmit={save}>
      <PageHeader
        title={old ? old.number : t("Manual voucher")}
        parent={t("Manual vouchers")}
        t={t}
        glyph={<FilePen />}
        back={() => close(old?.id)}
      />
      <section className="accCard">
        <DeskSection title={t("Voucher")} icon={FilePen}>
          <div className="bookForm">
            <label>
              {t("Project")}
              <select
                required
                disabled={old?.state === "RETURNED"}
                value={f.projectId === null ? "?" : f.projectId}
                onChange={(e) =>
                  set({
                    projectId: e.target.value,
                    lines: f.lines.map((l) => ({
                      ...l,
                      wbs: "",
                      costCentre: "",
                    })),
                  })
                }
              >
                {f.projectId === null && (
                  <option value="?" disabled>
                    {t("Choose")}
                  </option>
                )}
                {c.projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
                {c.company && <option value="">{t("Head office")}</option>}
              </select>
            </label>
            <label>
              {t("Date")}
              <input
                type="date"
                required
                max={todayIST()}
                value={f.day}
                onChange={(e) => set({ day: e.target.value })}
              />
            </label>
            <label>
              {t("Reason")}
              <select
                required
                value={f.reason}
                onChange={(e) => set({ reason: e.target.value })}
              >
                <option value="">{t("Choose")}</option>
                {Object.entries(manualReasons).map(([k, v]) => (
                  <option key={k} value={k}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </label>
            {f.reason === "OTHER" && (
              <label>
                {t("Which other reason")}
                <input
                  required
                  minLength={5}
                  maxLength={200}
                  value={f.reasonWords}
                  onChange={(e) => set({ reasonWords: e.target.value })}
                />
              </label>
            )}
            {takenBack.includes(f.reason) && (
              <label>
                {t("Take it back on")}
                <input
                  type="date"
                  min={f.day}
                  value={f.reverseOn}
                  onChange={(e) => set({ reverseOn: e.target.value })}
                />
              </label>
            )}
            {f.reason === "CORRECTION" && (
              <div className="bookWrong">
                <label>
                  {t("Number of the wrong voucher")}
                  <input
                    required
                    maxLength={40}
                    value={f.corrects}
                    onChange={(e) => set({ corrects: e.target.value })}
                  />
                </label>
                <button
                  type="button"
                  disabled={!f.corrects.trim()}
                  onClick={other}
                >
                  {t("Fill its other side")}
                </button>
              </div>
            )}
            <label className="bookWide">
              {t("Narration")}
              <textarea
                rows={2}
                required
                minLength={20}
                maxLength={500}
                value={f.narration}
                onChange={(e) => set({ narration: e.target.value })}
              />
            </label>
          </div>
        </DeskSection>
      </section>
      <section className="accCard">
        <DeskSection
          title={t("Lines")}
          icon={ScrollText}
          count={f.lines.length}
        >
          <ol className="bookLines">
            {f.lines.map((l, i) => (
              <Line
                key={i}
                {...{ l, i, c, place, t, line }}
                remove={
                  f.lines.length > 2
                    ? () => set({ lines: f.lines.filter((_, n) => n !== i) })
                    : null
                }
              />
            ))}
          </ol>
          <div className="bookAdd">
            <button
              type="button"
              disabled={f.lines.length >= 50}
              onClick={() =>
                set({
                  lines: [
                    ...f.lines,
                    {
                      ...blank,
                      side: difference > 0 ? "CR" : "DR",
                      amount: difference
                        ? (Math.abs(difference) / 100).toFixed(2)
                        : "",
                    },
                  ],
                })
              }
            >
              <Plus size={16} aria-hidden="true" />
              {t("Add a line")}
            </button>
          </div>
          <Balance paise={difference} t={t} />
        </DeskSection>
      </section>
      <section className="accCard">
        <DeskSection title={t("Attachment")} icon={Paperclip}>
          <div className="bookPhoto">
            <PhotoField
              gallery
              language={lang}
              label={t("Add the photo or PDF")}
              context={{
                projectId: f.projectId || c.projects[0]?.code,
                purpose: "OTHER",
              }}
              receive={(p) => attach((list) => [...list, p])}
            />
            <span role="status">
              {photos.length + (old?.files ?? 0) > 0
                ? t("Photos") + " · " + (photos.length + (old?.files ?? 0))
                : total > c.paperFromPaise &&
                  say(lang, "Above {amount} a voucher needs its paper", {
                    amount: cash(c.paperFromPaise),
                  })}
            </span>
          </div>
        </DeskSection>
      </section>
      {message && <p role="alert">{t(message)}</p>}
      <div className="bookSend">
        <button type="submit" disabled={busy || difference !== 0 || !total}>
          {t("Save draft")}
        </button>
        <button
          type="submit"
          value="send"
          className="primary"
          disabled={busy || difference !== 0 || !total}
        >
          {t("Send for approval")}
        </button>
      </div>
    </form>
  );
}
function Line({ l, i, c, place, t, line, remove }) {
  const account = c.accounts.find((a) => a.code === l.account),
    asks = account?.asks ?? {},
    open = (k) => asks[k] && asks[k] !== "NOT_ALLOWED",
    must = (k) => asks[k] === "MANDATORY",
    pick = (name, label, options, required, more = null) => (
      <label className={more ?? undefined}>
        {t(label)}
        <select
          required={required}
          value={l[name]}
          onChange={(e) => line(i, { [name]: e.target.value })}
        >
          <option value="">{t("Choose")}</option>
          {options.map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <li data-row={i + 1}>
      {pick(
        "account",
        "Account",
        c.accounts
          .filter((a) => !a.keeper)
          .map((a) => [a.code, a.code + " · " + t(a.name)]),
        true,
        "bookAccount",
      )}
      <label className="bookSide">
        {t("Dr or Cr")}
        <select
          value={l.side}
          onChange={(e) => line(i, { side: e.target.value })}
        >
          <option value="DR">{t("Dr")}</option>
          <option value="CR">{t("Cr")}</option>
        </select>
      </label>
      <label>
        {t("Amount (₹)")}
        <input
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          required
          value={l.amount}
          onChange={(e) => line(i, { amount: e.target.value })}
        />
      </label>
      {remove && (
        <button
          type="button"
          className="bookRemove"
          aria-label={t("Remove the line") + " " + (i + 1)}
          onClick={remove}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      )}
      <div className="bookPlaces">
        {open("WBS") &&
          pick(
            "wbs",
            "Work",
            (place?.works ?? []).map((w) => [w.code, w.code + " · " + w.name]),
            must("WBS"),
          )}
        {open("WBS") &&
          pick(
            "costCode",
            "Cost code",
            c.costCodes.map((x) => [x.code, x.code + " · " + t(x.name)]),
            must("WBS"),
          )}
        {open("COST_CENTRE") &&
          pick(
            "costCentre",
            "Cost centre",
            (place?.costCentres ?? []).map((x) => [x.code, x.name]),
            must("COST_CENTRE"),
          )}
        {open("DEPARTMENT") && (
          <label>
            {t("Department")}
            <input
              required={must("DEPARTMENT")}
              minLength={2}
              maxLength={80}
              value={l.department}
              onChange={(e) => line(i, { department: e.target.value })}
            />
          </label>
        )}
      </div>
    </li>
  );
}
