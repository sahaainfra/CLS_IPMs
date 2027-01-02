// The quality rules of each contract with the note of every clause, the template that they
// came from, the change that waits, and the scanned copies of the registers.
import { useState } from "react";
import { FileCheck2, Files, History, ScrollText } from "lucide-react";
import { accreditations, clientLevels, contractRulesPath, contractRulesType, ruleStates, shareWords, witnessWhat } from "../../../shared/qaContract";
import { billPapers } from "../../../shared/billRa";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { ContractTabs, DecisionForm, Wait } from "./contractParts";
import { ProtocolButton } from "./QaProtocol";
import { RulesForm } from "./rulesForm";
import { EntryForm, FilePick, uploadAll } from "./testParts";
import { materialWord } from "./TestPlans";
import { qaText } from "./words";
const every = { 0: "Not asked", 1: "Every bill", 2: "Each alternate bill", 3: "Every third bill" };
// Every rule as a line: what it says, its figure, and the clause.
export function rulesAsLines(r, t) {
  const by = (list) => list.map((k) => t(clientLevels[k])).join(" / "),
    yes = (on) => t(on ? "Yes" : "No");
  return [
    ...r.witness.map((x) => [t(witnessWhat[x.what]) + " · " + by(x.by) + (x.wbsCode ? " · " + x.wbsCode : ""), shareWords(x.shareBp) + (x.mandatory ? " · " + t("a must") : ""), x.note]),
    [t("Notice before a test"), r.notice.hours === null ? t("Not entered") : `${r.notice.hours} ${t("hours")}${r.notice.time ? " · " + r.notice.time : ""}`, r.notice.note],
    ...r.people.map((p) => [t("Person of the client"), p.name, t(clientLevels[p.level])]),
    [t("Third-party quality (TPQA)"), r.tpqa.engaged ? (r.tpqa.agency ?? t("Engaged")) : t("Not engaged"), r.tpqa.note],
    ...r.labs.map((l) => [
      t("Approved laboratory") + " · " + l.name,
      t(l.ended ? l.word : accreditations[l.accreditation]) + (l.validTo ? " · " + t("Valid until") + " " + fullDate(l.validTo) : ""),
      [l.certificateNo, l.days !== null && `${t("Days to a report")} ${l.days}`, l.note].filter(Boolean).join(" · "),
    ]),
    ...(r.labsNote ? [[t("Approved laboratories"), r.labs.length ? "" : t("Not entered"), r.labsNote]] : []),
    ...r.outside.map((x) => [
      `${t("To outside laboratories")} · ${materialWord(x.material, t)}, ${x.test === "ALL" ? t("every test") : x.material === "CUBES" ? x.test + " " + t("days") : x.test}`,
      shareWords(x.shareBp),
      x.note,
    ]),
    ...(r.outsideNote ? [[t("To outside laboratories"), r.outside.length ? "" : t("Not entered"), r.outsideNote]] : []),
    [t("No RFI without an approved method statement"), yes(r.methods.needed) + (r.methods.needed && r.methods.client ? " · " + t("The EIC approves it too") : ""), r.methods.note],
    [t("The client signs every hold point"), yes(r.preActivity.needed), r.preActivity.note],
    [t("Hidden services are tested before they are covered"), yes(r.covering.needed), r.covering.note],
    [t("Registers to the client"), [t(every[r.registers.every] ?? "Not asked"), r.registers.quarterly && t("Scanned copies every quarter")].filter(Boolean).join(" · "), r.registers.note],
  ];
}
const RuleTable = ({ r, t }) => (
  <table className="contractTable">
    <thead>
      <tr>
        <th>{t("Rule")}</th>
        <th>{t("Of this contract")}</th>
        <th>{t("Clause")}</th>
      </tr>
    </thead>
    <tbody>
      {rulesAsLines(r, t).map(([name, value, note], i) => (
        <tr key={i}>
          <th scope="row">{name}</th>
          <td data-name={t("Of this contract")}>{value || "—"}</td>
          <td data-name={t("Clause")}>{note || "—"}</td>
        </tr>
      ))}
    </tbody>
  </table>
);
const made = (v, t) =>
  [v.reference, v.template && t("Template") + " " + v.template, v.source, v.by, fullDate(v.at.slice(0, 10)), v.approvedBy && t("Approved by") + " " + v.approvedBy]
    .filter(Boolean)
    .join(" · ");
function CopyForm({ copy, project, actor, ...props }) {
  const { t } = props,
    [files, setFiles] = useState([]),
    today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  return (
    <EntryForm
      {...props}
      title={t(billPapers[copy.kind]) + " · " + copy.quarter}
      save={async (v, send) => {
        if (!files.length) throw Error("Add the scanned copy");
        const [fileId] = await uploadAll(actor, files);
        return send("qa/register-copies", { projectId: project, quarter: copy.quarter, kind: copy.kind, sentOn: v.sentOn, fileId });
      }}
    >
      <label>
        {t("Given to the client on")}
        <input name="sentOn" type="date" required max={today} defaultValue={today} />
      </label>
      <FilePick {...{ actor, files, t }} projectId={project} change={setFiles} label="Scanned copy" many={false} />
    </EntryForm>
  );
}
export default function ContractRules({ actor, go, scope, hasPath }) {
  const t = qaText(actor.language),
    [version, bump] = useState(0),
    [doing, act] = useState(null),
    { data, error } = useServerData(true, "qa/contract-rules", "", { projectId: scope || "all" }, String(version), true),
    shared = {
      t,
      actor,
      close: () => act(null),
      done: () => {
        act(null);
        bump((n) => n + 1);
      },
    };
  return (
    <div className="sitePage qaTests qaContract">
      <PageHeader title={t("Contract quality rules")} parent={t("Quality")} glyph={<ScrollText />} t={t} back={() => go("/home", "All", "", scope)} />
      <ContractTabs path={contractRulesPath} {...{ go, scope, hasPath, t }} />
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <div className="siteList">
          {data.rows.map((p) => (
            <div key={p.projectId} className="siteList" data-project={p.projectId}>
              {p.change && (
                <section className="siteCard siteTable" data-change={p.change.reference}>
                  <DeskSection title={t("Change of the rules") + " · " + p.projectId} icon={FileCheck2} summary={t(ruleStates[p.change.state])}>
                    <p className="siteNote">
                      {made(p.change, t)} · {p.change.reason}
                    </p>
                    {p.change.waitingWith.length > 0 && (
                      <p className="siteNote">
                        {t("With")} {p.change.waitingWith.join(", ")}
                      </p>
                    )}
                    {p.change.sentBack && (
                      <p className="siteWarn" role="note">
                        <b>{t("Sent back")}</b> · {p.change.sentBack}
                      </p>
                    )}
                    <div className="siteButtons">
                      {p.canDecide && (
                        <>
                          <button type="button" className="primary" onClick={() => act({ decide: p, ok: true })}>
                            {t("Approve")}
                          </button>
                          <button type="button" onClick={() => act({ decide: p, ok: false })}>
                            {t("Send back")}
                          </button>
                        </>
                      )}
                      <ProtocolButton {...{ actor, t }} docType={contractRulesType} docId={p.change.id} projectId={p.projectId} />
                    </div>
                    <RuleTable r={p.change} t={t} />
                  </DeskSection>
                </section>
              )}
              <section className="siteCard siteTable" data-rules={p.projectId}>
                <DeskSection title={t("Rules in force") + " · " + p.projectId} icon={ScrollText} summary={p.rules ? p.rules.reference : t("None")}>
                  {p.canEdit && (
                    <div className="siteButtons">
                      <button type="button" onClick={() => act({ edit: p })}>
                        {t(p.rules || p.change ? "Change the rules" : "Enter the rules")}
                      </button>
                    </div>
                  )}
                  {p.rules ? (
                    <>
                      <p className="siteNote">{made(p.rules, t)}</p>
                      <RuleTable r={p.rules} t={t} />
                    </>
                  ) : (
                    <p className="siteNote" role="status">
                      {t("No rules of this contract are entered. Nothing is asked for.")}
                    </p>
                  )}
                </DeskSection>
              </section>
              {p.copies.length > 0 && (
                <section className="siteCard" data-copies>
                  <DeskSection title={t("Scanned copies of the registers") + " · " + p.projectId} icon={Files} count={p.copies.filter((c) => !c.sentOn).length}>
                    <ul className="siteLevels">
                      {p.copies.map((c) => (
                        <li key={c.quarter + c.kind}>
                          <span>
                            {t(billPapers[c.kind])}
                            <small>
                              {c.quarter} · {c.sentOn ? t("Sent") + " " + fullDate(c.sentOn) : t("Due by") + " " + fullDate(c.dueOn)}
                            </small>
                          </span>
                          {!c.sentOn && p.canCopy && (
                            <button type="button" onClick={() => act({ copy: c, project: p.projectId })}>
                              {t("Add copy")}
                            </button>
                          )}
                          <span className="siteState" data-tone={c.word === "Overdue" ? "bad" : c.sentOn ? "good" : undefined}>
                            {t(c.word === "Due" ? "To send" : c.word)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </DeskSection>
                </section>
              )}
              {p.history.length > 0 && (
                <section className="siteCard">
                  <DeskSection title={t("Earlier rules") + " · " + p.projectId} icon={History} count={p.history.length} initial={false}>
                    <ul className="siteLevels">
                      {p.history.map((h) => (
                        <li key={h.id}>
                          <span>
                            {made(h, t)}
                            <small>{h.reason}</small>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </DeskSection>
                </section>
              )}
            </div>
          ))}
          <section className="siteCard siteTable" data-templates>
            <DeskSection title={t("Templates")} icon={Files} count={data.templates.length} initial={false}>
              {data.templates.map((x) => (
                <div key={x.key} data-template={x.key}>
                  <p className="siteNote">
                    <b>{x.key}</b> · {x.title} · {x.source}
                  </p>
                  <RuleTable r={x.rules} t={t} />
                </div>
              ))}
            </DeskSection>
          </section>
        </div>
      )}
      {doing?.edit && <RulesForm {...shared} row={doing.edit} templates={data.templates} />}
      {doing?.copy && <CopyForm {...shared} copy={doing.copy} project={doing.project} />}
      {doing?.decide && (
        <DecisionForm
          {...shared}
          ok={doing.ok}
          title={doing.decide.change.reference}
          note={<p>{doing.decide.change.reason}</p>}
          save={({ ok, note }, send) =>
            send(`qa/contract-rules/${doing.decide.change.id}/decide`, { version: doing.decide.change.version, action: ok ? "approve" : "return", comment: note })
          }
        />
      )}
    </div>
  );
}
