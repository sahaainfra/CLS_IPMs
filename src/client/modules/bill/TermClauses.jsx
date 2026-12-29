import { CircleHelp, Plus } from "lucide-react";
import { useState } from "react";
import {
  clauseStates,
  controlKinds,
  controls,
} from "../../../shared/billTerms";
import { fullDate } from "../../../shared/longDate";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";
import { Overlay } from "../../platform/shell/ShellParts";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { useSend } from "../proc/parts";
import LoadTemplate from "./LoadTemplate";
// The billing clauses of the contract: the rule, the control of the ERP that
// answers it, the prompt that builds the control, and the proof it leaves.
const tone = (state) =>
  ({ BUILT_IN: "good", MANUAL_CHECK: "wait" })[state];
export default function Clauses({ d, t, phone, turn, canChange, done }) {
  const small = usePhone(1023),
    [show, filter] = useState(""),
    [asking, ask] = useState(null),
    { data, error } = useServerData(
      true,
      "bill/term-clauses",
      "",
      { contractId: d.contractId, ...(d.version && { id: d.version.id }) },
      String(turn),
      true,
    ),
    x = data?.clauses;
  if (!x) return error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading…")}</p>;
  const rows = x.rows.filter((c) => !show || c.state === show),
    // The rows of a draft change here; a missing title may be entered on any version.
    mayEdit = d.version?.open && canChange && !phone && x.source === "HERE",
    action = (c) =>
      mayEdit ? (
        <button type="button" aria-label={t("Change") + ": " + nameOf(c, t)} onClick={() => ask({ kind: "clause", c })}>
          {t("Change")}
        </button>
      ) : c.source === "HERE" && !c.title && x.canEdit && !phone && d.version.state !== "SUBMITTED" ? (
        <button type="button" aria-label={t("Enter the title") + ": " + c.no} onClick={() => ask({ kind: "title", c })}>
          {t("Enter the title")}
        </button>
      ) : null;
  return (
    <>
      <div className="termTools">
        <label className="billFilter">
          <span>{t("Show")}</span>
          <select value={show} onChange={(e) => filter(e.target.value)}>
            <option value="">
              {t("All clauses")} ({x.rows.length})
            </option>
            {Object.entries(clauseStates).map(([key, name]) => (
              <option key={key} value={key}>
                {t(name)} ({x.rows.filter((c) => c.state === key).length})
              </option>
            ))}
          </select>
        </label>
        {mayEdit && (
          <button type="button" onClick={() => ask({ kind: "clause", c: null })}>
            <Plus size={16} aria-hidden="true" />
            {t("Add a clause")}
          </button>
        )}
        {canChange && !phone && !d.version?.template && (
          <button type="button" onClick={() => ask({ kind: "load" })}>
            {t("Load NIT template")}
          </button>
        )}
      </div>
      {x.source === "PROJECT" && (
        <p className="billEmpty">
          {t("These are the terms of Step 11 that touch a bill. The clause numbers and rules of the tender come with a template or are entered in a draft.")}
        </p>
      )}
      {small ? (
        <ul className="billCard termClauses">
          {rows.map((c) => (
            <li key={c.id} data-clause={c.no || c.title}>
              <div className="termTop">
                <Name {...{ c, t }} />
                <State {...{ c, t }} />
              </div>
              <Rule {...{ c, t }} />
              <Control {...{ c, t }} />
              <Built {...{ c, t }} />
              {action(c)}
            </li>
          ))}
        </ul>
      ) : (
        <div className="termTable">
          <table>
            <thead>
              <tr>
                {["Clause", "Rule", "Control in the ERP", "Built by", "Status"].map((h) => (
                  <th key={h} scope="col">
                    {t(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} data-clause={c.no || c.title}>
                  <td>
                    <Name {...{ c, t }} />
                    {action(c)}
                  </td>
                  <td>
                    <Rule {...{ c, t }} />
                  </td>
                  <td>
                    <Control {...{ c, t }} />
                  </td>
                  <td>
                    <Built {...{ c, t }} />
                  </td>
                  <td>
                    <State {...{ c, t }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!rows.length && <p className="billEmpty">{t("No clause with this state.")}</p>}
      {x.points.length > 0 && (
        <section className="billCard" data-card="POINTS">
          <DeskSection title={t("Points to raise")} icon={CircleHelp} count={x.points.length} initial={!phone}>
            <ul className="billValues">
              {x.points.map((p) => (
                <li key={p.item}>
                  <span>
                    <b>{p.item}</b>
                    {p.answer && <small>{p.answer}</small>}
                  </span>
                  <span className="billState" data-tone={p.status === "Answered" ? "good" : "wait"}>
                    {t(p.status === "Open" ? "Open|status" : p.status)}
                  </span>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      )}
      {asking?.kind === "load" && (
        <LoadTemplate {...{ d, t, done }} templates={x.templates} close={() => ask(null)} />
      )}
      {asking && asking.kind !== "load" && (
        <ClauseForm
          {...{ d, t }}
          kind={asking.kind}
          c={asking.c}
          close={() => ask(null)}
          done={(next) => {
            ask(null);
            done(next, "clauses");
          }}
        />
      )}
    </>
  );
}
const nameOf = (c, t) => c.no || (c.source === "PROJECT" ? t(c.title) : c.title);
const Name = ({ c, t }) => (
  <span className="termName">
    {c.no && <b>{c.no}</b>}
    {c.title ? (
      c.no ? (
        <span>{c.title}</span>
      ) : (
        <b>{nameOf(c, t)}</b>
      )
    ) : (
      <span className="billNone">{t("Title not entered")}</span>
    )}
  </span>
);
const State = ({ c, t }) => (
  <span className="billState" data-tone={tone(c.state)}>
    {t(clauseStates[c.state])}
  </span>
);
// A fact of Step 11 as people read it: money, a percentage, a day.
function fact(label, value) {
  if (["Amount", "Value"].includes(label) && value && Number.isFinite(+value)) return cash(Math.round(+value * 100));
  if (["Percent", "Plus", "Minus", "Limit", "Weight", "Withheld"].includes(label) && Number.isFinite(+value)) return value + " %";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return fullDate(value);
  if (/^\d{4}-\d{2}$/.test(value)) return fullDate(value + "-01").replace(/^\d+ /, "");
  return value;
}
function Rule({ c, t }) {
  if (c.rule) return <p className="termRule">{c.rule}</p>;
  if (!c.facts.length) return <p className="termRule billNone">{t("Not in contract")}</p>;
  const line = (list) => list.map((f) => t(f.label) + ": " + fact(f.label, f.value)).join(" · ");
  return (
    <div className="termRule">
      {c.facts[0].fields ? (
        c.facts.map((f) => (
          <p key={f.label}>
            {t(f.label)} · {line(f.fields)}
          </p>
        ))
      ) : (
        <p>{line(c.facts)}</p>
      )}
    </div>
  );
}
const Control = ({ c, t }) => (
  <p className="termControl">
    <b>{t(controlKinds[c.control.kind])}</b>
    <span>{t(c.control.note)}</span>
    {c.state !== "NOT_IN_CONTRACT" && (
      <small>
        {t("Proof")}: {t(c.evidence)}
      </small>
    )}
  </p>
);
// A control whose page is not built yet says so.
const Built = ({ c, t }) => (
  <p className="termBuilt">
    <span>{c.prompts.map((p) => p.serial).join(", ")}</span>
    {c.prompts.some((p) => !p.ready) && (
      <small>
        {t("page comes later")}
        {c.prompts.some((p) => p.ready) &&
          ": " + c.prompts.filter((p) => !p.ready).map((p) => p.serial).join(", ")}
      </small>
    )}
  </p>
);
function ClauseForm({ d, c, kind, t, close, done }) {
  const { busy, send, error } = useSend("bill/", t),
    [control, choose] = useState(c?.control.key ?? "BY_HAND"),
    save = (body) =>
      send("terms", "PUT", { contractId: d.contractId, rowVersion: d.version.rowVersion, ...body }, done);
  return (
    <Overlay title={kind === "title" ? "Title of the clause" : c ? "Change the clause" : "Add a clause"} close={close} t={t}>
      <form
        className="billForm"
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          save(
            kind === "title"
              ? { titles: [{ id: c.id, title: f.title }] }
              : { clauses: [{ ...(c && { id: c.id }), no: f.no, title: f.title, rule: f.rule, control }] },
          );
        }}
      >
        {kind === "title" ? (
          <p>
            <b>{c.no}</b> · {c.rule}
          </p>
        ) : (
          <label>
            {t("Clause number")}
            <input name="no" maxLength={60} defaultValue={c?.no ?? ""} />
          </label>
        )}
        <label>
          {t("Title, as in the contract")}
          <input name="title" required={kind === "title"} maxLength={200} defaultValue={c?.title ?? ""} />
        </label>
        {kind === "title" ? (
          <p className="billStep">{t("Write only the words of the contract. Once saved, a change needs a new version.")}</p>
        ) : (
          <>
            <label>
              {t("Rule in plain words")}
              <textarea name="rule" rows={4} required maxLength={1000} defaultValue={c?.rule ?? ""} />
            </label>
            <label>
              {t("Control in the ERP")}
              <select value={control} onChange={(e) => choose(e.target.value)}>
                {Object.entries(controls).map(([key, x]) => (
                  <option key={key} value={key}>
                    {t(controlKinds[x.kind])}: {t(x.note)}
                  </option>
                ))}
              </select>
            </label>
            <p className="billStep">
              {controls[control].prompts.join(", ")} · {t("Proof")}: {t(controls[control].evidence)}
            </p>
          </>
        )}
        {error}
        <div className="billActs">
          {kind === "clause" && c ? (
            <button type="button" disabled={busy} onClick={() => save({ clauses: [{ id: c.id, remove: true }] })}>
              {t("Remove")}
            </button>
          ) : (
            <button type="button" onClick={close}>
              {t("Close")}
            </button>
          )}
          <button className="primary" disabled={busy}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
