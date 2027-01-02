// What the pages of the client's side share (ERP-138): the steps of a bill, what is carried
// forward, the word of a day and the letter that reminds the client.
import { useState } from "react";
import { Check, CornerDownRight, Mail, Printer } from "lucide-react";
import { clientSteps, differenceReasons } from "../../../shared/bill";
import { carriedStates, certsPath, dueText, reminderKinds, reminderStates, sentWays } from "../../../shared/billCert";
import { fullDate } from "../../../shared/longDate";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { Overlay } from "../../platform/shell/ShellParts";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { EntryForm, FilePick, useSend } from "../qa/testParts";
import { Facts, shortDay } from "../site/deskParts";
import { money } from "./bookParts";
import { uploadPaper } from "./raParts";
import "./cert.css";
export const Wait = ({ error, t }) => (error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>);
const tones = { OVERDUE: "bad", DUE_TODAY: "warn", ON_TIME: "good", DONE: "good", LATE: "warn" };
export const DueWord = ({ d, t }) => (
  <span className="siteState" data-word={d.word} data-tone={tones[d.word]}>
    {dueText(d, t)}
  </span>
);
// Submitted, Checked, Recommended, Certified, Paid: each with its day, who signed and the
// word of the step that is next.
export function Timeline({ steps, go, projectId, t }) {
  const next = steps.find((s) => !s.done);
  return (
    <ol className="certLine" data-timeline={steps.filter((s) => s.done).length}>
      {steps.map((s) => (
        <li key={s.step} data-step={s.step} data-done={s.done} data-next={s === next || undefined}>
          <span className="certDot" aria-hidden="true">
            {s.done && <Check size={13} />}
          </span>
          <b>{t(clientSteps[s.step])}</b>
          <small>{s.done ? (s.doneOn ? fullDate(s.doneOn) : t("No day on record")) : s.dueOn ? t("Due") + " " + fullDate(s.dueOn) : t("Not due yet")}</small>
          {(s.by || s.withWhom) && <small>{s.by ?? t("With") + " " + s.withWhom}</small>}
          {(s === next || s.word === "LATE") && s.word !== "NOT_DUE" && <DueWord d={s} t={t} />}
          {s.certificationId && (
            <button type="button" className="siteView" onClick={() => go(certsPath, "All", s.certificationId, projectId)}>
              {t("Open the paper")}
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}
// What the client did not certify: where each rest stands now.
export function Carried({ actor, rows, projectId, can, refresh, t }) {
  const [clearing, clear] = useState(null),
    [files, change] = useState([]),
    close = () => (clear(null), change([]));
  if (!rows.length) return null;
  return (
    <section className="siteCard" data-carried={rows.length}>
      <DeskSection title={t("Carried forward")} icon={CornerDownRight} count={rows.length}>
        <ul className="bookDays">
          {rows.map((r) => (
            <li key={r.id} data-carried-line={r.code ?? ""} data-state={r.state}>
              <span>
                <b>{[r.code, r.description].filter(Boolean).join(" · ")}</b>
                <small>{[t(differenceReasons[r.reason]), r.note].filter(Boolean).join(" · ")}</small>
                <small>
                  {r.dispute
                    ? r.dispute.reference
                    : r.ncrNo
                      ? r.ncrNo + " · " + t(r.state === "WAITING" ? "It comes back when Quality closes this NCR" : "The NCR is closed")
                      : r.clearedOn
                        ? fullDate(r.clearedOn) + " · " + r.clearedNote
                        : t("It comes back when a paper clears it")}
                </small>
                {can && (r.state === "CLOSED" || (r.state === "WAITING" && !r.ncrNo && r.dispute?.state !== "OPEN")) && (
                  <button type="button" className="siteView" onClick={() => clear(r)}>
                    {t("The reason is gone")}
                  </button>
                )}
              </span>
              <span className="bookFigure">
                <b>{money(r.amountPaise)}</b>
                <span className="siteState" data-tone={{ CLEARED: "good", WAITING: "warn" }[r.state]}>
                  {t(carriedStates[r.state])}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </DeskSection>
      {clearing && (
        <EntryForm
          title={t("The reason is gone") + " · " + (clearing.code ?? clearing.description)}
          close={close}
          done={() => (close(), refresh())}
          t={t}
          save={async (v, send) => send(`bill/carried-lines/${clearing.id}/clear`, { on: v.on, note: v.note, fileId: await uploadPaper(actor, files, projectId) })}
        >
          <p className="siteNote">{t("The next bill claims the line again.")}</p>
          <label>
            {t("Date")}
            <input name="on" type="date" required />
          </label>
          <label>
            {t("Why it can be claimed now")}
            <textarea name="note" rows={2} maxLength={300} required />
          </label>
          <FilePick {...{ actor, files, change, projectId, t }} label="The paper that clears it" many={false} />
        </EntryForm>
      )}
    </section>
  );
}
export const ReminderState = ({ r, t }) => (
  <span className="siteState" data-state={r.state} data-tone={{ DRAFT: "warn", SENT: "good" }[r.state]}>
    {t(reminderStates[r.state])}
  </span>
);
// The letter as it will go out. The ERP writes it and never sends it.
export function Letter({ actor, id, close, changed, t }) {
  const [version, bump] = useState(0),
    [mode, set] = useState(""),
    { busy, run, error: refused } = useSend(t),
    { data: d, error } = useServerData(true, "bill/reminders/" + id, "", undefined, String(version), true),
    done = () => {
      set("");
      bump((n) => n + 1);
      changed();
    };
  if (mode === "print") return <PrintSheet path={`bill/reminders/${id}/print`} fileName={d.reference + ".pdf"} language={actor.language} close={() => set("")} t={t} />;
  if (mode === "sent")
    return (
      <EntryForm title={t("It was sent") + " · " + d.reference} close={() => set("")} {...{ done, t }} save={(v, send) => send(`bill/reminders/${id}/sent`, { on: v.on, how: v.how, ref: v.ref || undefined })}>
        <p className="siteNote">{t("The ERP sends nothing. Enter what a person did.")}</p>
        <div className="sitePair">
          <label>
            {t("Sent on")}
            <input name="on" type="date" required />
          </label>
          <label>
            {t("How")}
            <select name="how">
              {Object.entries(sentWays).map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          {t("Number of our letter")}
          <input name="ref" maxLength={80} />
        </label>
      </EntryForm>
    );
  if (mode === "drop")
    return (
      <EntryForm title={t("Drop the letter") + " · " + d.reference} close={() => set("")} {...{ done, t }} save={(v, send) => send(`bill/reminders/${id}/drop`, { reason: v.reason })}>
        <label>
          {t("Reason")}
          <textarea name="reason" rows={2} maxLength={300} required />
        </label>
      </EntryForm>
    );
  return (
    <Overlay title={d ? t(reminderKinds[d.kind]) + " · " + d.bill : t("Letter")} close={close} t={t}>
      {!d ? (
        <Wait error={error} t={t} />
      ) : (
        <form
          className="siteForm qaForm certLetter"
          data-letter={d.reference}
          data-state={d.state}
          onSubmit={(e) => {
            e.preventDefault();
            const paragraphs = String(new FormData(e.currentTarget).get("words"))
              .split(/\n{2,}/)
              .map((p) => p.trim())
              .filter(Boolean);
            run((send) => send(`bill/reminders/${id}/approve`, { version: d.version, paragraphs }), done);
          }}
        >
          <div className="siteHead">
            <h3>
              {d.subject}
              <small>{[d.reference, fullDate(d.writtenOn), d.to].join(" · ")}</small>
            </h3>
            <ReminderState r={d} t={t} />
          </div>
          {d.can.decide ? (
            <label>
              {t("Words of the letter")}
              <textarea name="words" rows={12} required defaultValue={d.paragraphs.join("\n\n")} />
            </label>
          ) : (
            <div className="certWords">
              {d.paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          )}
          <Facts
            rows={[
              [t("Approved by"), d.approvedBy],
              [t("Sent on"), d.sentOn && [fullDate(d.sentOn), t(sentWays[d.sentHow]), d.sentRef].filter(Boolean).join(" · ")],
              [t("Reason"), d.droppedReason && t(d.droppedReason)],
            ]}
          />
          <p className="siteNote">{t("The ERP writes the letter. The Project Manager approves it and a person sends it.")}</p>
          {refused}
          <div className="siteActs">
            {(d.can.decide || d.can.send) && (
              <button type="button" onClick={() => set("drop")}>
                {t("Drop the letter")}
              </button>
            )}
            <button type="button" onClick={() => set("print")}>
              <Printer size={15} aria-hidden="true" />
              {t("Print")}
            </button>
            {d.can.decide && (
              <button className="primary" disabled={busy}>
                {t("Approve")}
              </button>
            )}
            {d.can.send && (
              <button type="button" className="primary" onClick={() => set("sent")}>
                <Mail size={15} aria-hidden="true" />
                {t("It was sent")}
              </button>
            )}
          </div>
        </form>
      )}
    </Overlay>
  );
}
// "Ask the client": the draft of the letter for this bill, the one that is open or a new one.
export function useAskClient(t) {
  const { busy, run, error } = useSend(t),
    [letter, open] = useState("");
  return { busy, error, letter, close: () => open(""), ask: (projectId, billId) => run((send) => send("bill/reminders", { projectId, billId }), (r) => open(r.id)), open };
}
export const day = shortDay;
