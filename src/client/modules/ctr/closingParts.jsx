import { useState } from "react";
import {
  Check,
  ClipboardCheck,
  CornerDownLeft,
  IndianRupee,
} from "lucide-react";
import { say, texts } from "../../../shared/words/say";
import { day } from "../../../shared/words/format";
import { registerPath } from "../../../shared/registration";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { Overlay } from "../../platform/shell/ShellParts";
import { DeskTabs, RecordLink } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { Word } from "./labourParts";
import "./measurements.css";
import "./debitNotes.css";
import "./subLabour.css";
import "./closing.css";
const nilTitle = "Confirm nil",
  amountTitle = "Name amount";
// The words of the server are shown in the language of the reader when the
// dictionary has them. A name or a remark stays as it was written.
export const spoken = (t, words) => (texts.has(words) ? t(words) : words);
export const openWords = (l, t) =>
  [l.reference, l.key ? t(l.key, { n: l.n }) : spoken(t, l.words)].join(" · ");
// These words mean something else on other pages.
const own = {
  Clear: "Clear|state",
  Open: "Open|state",
  Live: "Live|order",
  Saving: "Saving|quantity",
};
export const stateText = (word, t) => t(own[word] ?? word);
export const State = ({ word, t }) => (
  <Word
    t={t}
    text={own[word] ?? word}
    good={["Approved", "Clear", "Nil", "Closed"].includes(word)}
    bad={["Open", "Amount"].includes(word)}
  />
);
// One list and one record on the same path. A write reads the record again.
export function useClosing({ actor, route, scope, record, list }) {
  const [rev, bump] = useState(0),
    [busy, lock] = useState(false),
    [failed, fail] = useState("");
  const t = (k, values = {}) => say(actor.language, k, values),
    dates = (x) => (x ? day(x.slice(0, 10), actor.language) : "—");
  const { data: d, error } = useServerData(
    true,
    route.id ? record(route.id) : list,
    route.id ? "" : scope || "all",
    undefined,
    String(rev),
  );
  const refresh = (_result = null) => bump((v) => v + 1);
  async function post(path, body, done = refresh) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      done(await api(path, { method: "POST", body }));
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return { d, error, t, dates, refresh, post, busy, failed, fail };
}
export const ClosingPage = ({
  title,
  t,
  back,
  d,
  error,
  primary = null,
  secondary = null,
  children,
}) => (
  <div className="jmsPage jmsStack notePage closingPage">
    <PageHeader
      title={title}
      glyph={<ClipboardCheck />}
      t={t}
      back={back}
      primary={primary}
      secondary={secondary}
    />
    {d ? (
      children
    ) : (
      <p role={error ? "alert" : "status"}>{t(error?.message || "Loading…")}</p>
    )}
  </div>
);
export const Failed = ({ t, words }) =>
  words ? (
    <p role="alert" className="noteError">
      {spoken(t, words)}
    </p>
  ) : null;
export const Tabs = ({ t, label, tab, pick }) => (
  <DeskTabs label={label}>
    {["Details", "Evidence", "Approvals"].map((k) => (
      <button
        key={k}
        type="button"
        aria-pressed={k === tab}
        onClick={() => pick(k)}
      >
        {t(k)}
      </button>
    ))}
  </DeskTabs>
);
// The firm, the order and the state: the same top on the three records.
export const Top = ({
  d,
  firm,
  firmId,
  small,
  reference,
  word,
  t,
  go,
  hasPath,
}) => (
  <>
    <div className="noteWho">
      <RecordLink
        onOpen={
          hasPath(registerPath)
            ? () => go(registerPath, "All", firmId, d.projectId)
            : null
        }
      >
        {firm}
      </RecordLink>
      <small>{small}</small>
    </div>
    <div className="noteBand">
      <div>
        <small>{reference}</small>
        <strong>{stateText(word, t)}</strong>
      </div>
      <span aria-hidden="true">
        <ClipboardCheck size={28} />
      </span>
    </div>
  </>
);
export const Projects = ({ d, t, change }) => (
  <select
    aria-label={t("Project")}
    value={d.project}
    onChange={(e) => change(e.target.value)}
  >
    {d.projects.map((p) => (
      <option key={p.code} value={p.code}>
        {p.name}
      </option>
    ))}
  </select>
);
// Six columns: a name, a firm, an order, a day, a figure and a state.
export const Papers = ({ heads, rows, t, empty, open }) => (
  <section className="noteCard">
    {!rows.length ? (
      <p role="status" className="noteEmpty">
        {t(empty)}
      </p>
    ) : (
      <table className="noteTable">
        <thead>
          <tr>
            {heads.map((h, i) => (
              <th key={h} className={i === 4 ? "num" : undefined}>
                {t(h)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={() => open(r.id)}>
              <td>
                <button
                  type="button"
                  className="noteOpen"
                  onClick={(e) => {
                    e.stopPropagation();
                    open(r.id);
                  }}
                >
                  {r.cells[0]}
                </button>
              </td>
              {r.cells.slice(1).map((c, i) => (
                <td key={i} className={i === 3 ? "num" : undefined}>
                  {c}
                </td>
              ))}
              <td>
                <State word={r.word} t={t} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </section>
);
// The person whose step it is approves here. Send back asks for the reason
// beside the history of the approvals.
export const Decide = ({ protocol, post, pick, t, busy, comment = "" }) =>
  protocol?.canAct?.includes("approve") ? (
    <div className="noteActs closingAnswers">
      {protocol.canAct.includes("return") && (
        <button type="button" onClick={() => pick("Approvals")}>
          <CornerDownLeft size={16} aria-hidden="true" />
          {t("Send back")}
        </button>
      )}
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() =>
          post("workflow/tasks/" + protocol.taskId + "/act", {
            action: "approve",
            comment: comment.trim(),
          })
        }
      >
        <Check size={16} aria-hidden="true" />
        {t("Approve")}
      </button>
    </div>
  ) : null;
// The orders for which a new paper can be made.
export function ChooseOrder({ title, orders, t, busy, error, send, close }) {
  return (
    <Overlay title={title} close={close} t={t}>
      <form
        className="jmsPage jmsStack noteForm"
        onSubmit={(e) => {
          e.preventDefault();
          send(String(new FormData(e.currentTarget).get("order")));
        }}
      >
        <label>
          {t("Work order")}
          <select name="order" required defaultValue="">
            <option value="" disabled>
              {t("Choose")}
            </option>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.reference} · {o.firm}
              </option>
            ))}
          </select>
        </label>
        <Failed t={t} words={error} />
        <div className="noteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t("Make|action")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
// The two answers of a department. The same buttons stand on My day.
export function Answers({ taskId, reference, open, language, done }) {
  const t = (k, values = {}) => say(language, k, values);
  const [form, show] = useState(""),
    [amount, set] = useState(""),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const named = form === amountTitle;
  async function send(comment) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      await api("workflow/tasks/" + taskId + "/act", {
        method: "POST",
        body: {
          action: "approve",
          comment,
          ...(named && { amountPaise: Math.round(Number(amount) * 100) }),
        },
      });
      show("");
      done();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <div className="noteActs closingAnswers">
        <button type="button" onClick={() => show(amountTitle)}>
          <IndianRupee size={16} aria-hidden="true" />
          {t(amountTitle)}
        </button>
        <button
          type="button"
          className="primary"
          disabled={open.length > 0}
          onClick={() => show(nilTitle)}
        >
          <Check size={16} aria-hidden="true" />
          {t(nilTitle)}
        </button>
      </div>
      {form && (
        <Overlay title={form} close={() => show("")} t={t}>
          <form
            className="jmsPage jmsStack noteForm"
            onSubmit={(e) => {
              e.preventDefault();
              send(String(new FormData(e.currentTarget).get("comment")).trim());
            }}
          >
            <b>{reference}</b>
            {named && (
              <label>
                {t("Amount to recover")} ₹
                <input
                  required
                  autoFocus
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(e) => set(e.target.value)}
                />
              </label>
            )}
            <label>
              {t(named ? "What it is for" : "Remarks")}
              <textarea
                name="comment"
                rows={3}
                maxLength={500}
                required={named}
              />
            </label>
            {named && (
              <p>{t("It becomes a debit note for the subcontractor.")}</p>
            )}
            <Failed t={t} words={error} />
            <div className="noteActs">
              <button type="button" onClick={() => show("")}>
                {t("Close")}
              </button>
              <button className="primary" disabled={busy}>
                {t(form)}
              </button>
            </div>
          </form>
        </Overlay>
      )}
    </>
  );
}
