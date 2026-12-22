import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { StepBar } from "../../platform/workdesk/StepBar";
import { RecordFiles, Sheet } from "../../platform/workdesk/RecordFiles";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { fmtDate, Pending } from "../est/common";
import { projectText, stateLabel } from "./labels";
import {
  types,
  period,
  timeline,
  withTax,
  lifecycle,
  ruleText,
  toClauses,
  bp,
  difference,
} from "./contractTerms";
import { Input, Tick, cash, Translate } from "./Inputs";
const status = (s) =>
  s === "SUBMITTED" ? "Waiting for approval" : stateLabel(s);
const facts = [
  ["contractType", "Contract type"],
  ["client", "Client"],
  ["contractNo", "Contract number"],
  ["start", "Start date", "date"],
  ["completion", "Scheduled completion", "date"],
  ["revisedCompletion", "Revised completion", "date"],
  ["dlpMonths", "DLP months", "number"],
  ["retentionPct", "Retention (%)", "number"],
  ["mobAdvancePct", "Mobilisation advance (%)", "number"],
  ["guaranteePct", "Performance guarantee (%)", "number"],
  ["guaranteeValidTo", "Guarantee valid to", "date"],
  ["loaNo", "LOA number"],
  ["loaDate", "LOA date", "date"],
  ["agreementDate", "Date of agreement", "date"],
  ["ldSummary", "LD in words"],
  ["billCycle", "Bill cycle"],
  ["paymentDays", "Days to pay", "number"],
];
const tabs = [
  "Contract",
  "Payment terms",
  "Milestones",
  "Money",
  "WBS and BOQ",
  "Sites and team",
  "History",
];
function Facts({ items, t }) {
  return (
    <dl className="facts">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd>{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
function Change({ mode, close, p, t, done }) {
  const next =
    p.lifecycle === "Suspended"
      ? "Execution"
      : lifecycle[lifecycle.indexOf(p.lifecycle) + 1];
  const [to, choose] = useState(next),
    [reason, why] = useState(""),
    [changes, set] = useState(/** @type {Record<string,any>} */ ({})),
    [ticked, tick] = useState([]),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [cause, setCause] = useState("");
  const c = p.contract,
    extension = mode === "Ask for extension",
    move = mode === "Next stage";
  const diff = (changes.valuePaise ?? c.valuePaise) - c.valuePaise;
  const options = useServerData(
    !extension && !move && p.canEdit,
    "proj/project-options",
  );
  const until = c.revisedCompletion || c.completion;
  async function submit() {
    wait(true);
    try {
      const path = "proj/projects/" + p.id;
      const body = move
        ? { to, ticked }
        : extension
          ? { newCompletion: changes.revisedCompletion, reason, cause }
          : {
              changes: Object.fromEntries(
                Object.entries(changes).filter(([k, v]) => v !== c[k]),
              ),
              reason,
            };
      await api(
        path + (move ? "/transitions" : extension ? "/eot" : "/amend"),
        { method: "POST", body: { ...body, version: p.version } },
      );
      done();
    } catch (e) {
      fail(e.message);
      wait(false);
    }
  }
  return (
    <Sheet close={close} label={t(mode)} busy={busy}>
      <div className="stack">
        {move ? (
          <>
            <Input
              label="Next stage"
              value={to}
              set={choose}
              choices={[
                next,
                ...(p.lifecycle === "Execution" ? ["Suspended"] : []),
              ]}
            />
            {p.checklists.MOVE.map((label, i) => (
              <Tick
                key={i}
                label={label}
                value={ticked[i]}
                set={(v) => {
                  const copy = [...ticked];
                  copy[i] = v;
                  tick(copy);
                }}
              />
            ))}
          </>
        ) : (
          <>
            {extension ? (
              <>
                <p>
                  {t("Current completion")} · {fmtDate(until)}
                </p>
                <Input
                  label="New completion"
                  type="date"
                  value={changes.revisedCompletion}
                  set={(revisedCompletion) => set({ revisedCompletion })}
                />
                {changes.revisedCompletion && (
                  <b>
                    {difference(until, changes.revisedCompletion)} {t("days")}
                  </b>
                )}
                <Input label="Cause" value={cause} set={setCause} />
              </>
            ) : (
              <>
                <Input
                  label="Contract value"
                  value={String((changes.valuePaise ?? c.valuePaise) / 100)}
                  type="number"
                  set={(v) => set({ ...changes, valuePaise: bp(v) })}
                />
                <b>
                  {t("Change of")} {diff >= 0 ? "+" : ""}
                  {cash(diff)} ({((diff * 100) / c.valuePaise).toFixed(1)}%)
                </b>
                {facts.map(([k, label, type]) => (
                  <Input
                    key={k}
                    {...{ label, type }}
                    value={changes[k] ?? c[k]}
                    set={(v) =>
                      set({
                        ...changes,
                        [k]: type === "number" ? Number(v) : v,
                      })
                    }
                    choices={
                      k === "contractType"
                        ? Object.entries(types).map(([key, [label]]) => [
                            key,
                            label,
                          ])
                        : k === "client"
                          ? options.data?.clients.map((a) => [a.code, a.name])
                          : null
                    }
                  />
                ))}
              </>
            )}
            <Input label="Reason" value={reason} set={why} />
          </>
        )}
        {error && <p role="alert">{t(error)}</p>}
        <div className="chips">
          <button disabled={busy} onClick={close}>
            {t("Cancel")}
          </button>
          <button
            className="primary"
            disabled={
              busy ||
              (!move && reason.trim().length < 5) ||
              (extension && !(changes.revisedCompletion > until))
            }
            onClick={submit}
          >
            {t("Send for approval")}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
function History({ p, t, refresh }) {
  const [error, fail] = useState("");
  const [note, comment] = useState("");
  async function act(h, action) {
    try {
      const path = ["resubmit", "withdraw"].includes(action)
        ? "workflow/instances/" + h.workflowId + "/" + action
        : "workflow/tasks/" + h.taskId + "/act";
      await api(path, {
        method: "POST",
        body: { action, comment: note },
      });
      refresh();
    } catch (e) {
      fail(e.message);
    }
  }
  const display = (k, v) =>
    v == null
      ? "—"
      : k === "valuePaise"
        ? cash(v)
        : /^\d{4}-\d\d-\d\d$/.test(v)
          ? fmtDate(v)
          : String(v);
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {!p.history.length && <p>{t("No matching records")}</p>}
      {[...p.history].reverse().map((h) => (
        <article className="panel padBox stack" key={h.id}>
          <small>
            {fmtDate(h.date)} · {h.number} · {h.askedBy}
          </small>
          <strong>{h.reason}</strong>
          {Object.keys(h.after).map((k) => (
            <p key={k}>
              {t(
                k === "valuePaise"
                  ? "Contract value"
                  : facts.find((f) => f[0] === k)?.[1] || k,
              )}{" "}
              · {display(k, h.before[k])} → {display(k, h.after[k])}
            </p>
          ))}
          <b>
            {t(status(h.status))} · {h.step || h.approvedBy || "—"}
          </b>
          {h.remarks.map(({ by, note }, i) => (
            <p key={i}>
              {by} · {note}
            </p>
          ))}
          {(h.actions.length > 0 || h.canResubmit) && (
            <Input label="Review note" value={note} set={comment} />
          )}
          <div className="chips">
            {[
              ...h.actions,
              ...(h.canResubmit ? ["resubmit"] : []),
              ...(h.canWithdraw ? ["withdraw"] : []),
            ].map((action) => (
              <button
                key={action}
                disabled={action === "return" && note.trim().length < 5}
                onClick={() => act(h, action)}
              >
                {t(stateLabel(action))}
              </button>
            ))}
          </div>
        </article>
      ))}
    </>
  );
}
async function print(path) {
  const data = await api(path + "/print");
  const { toPdf } = await import("../../platform/print/toPdf");
  const { header, project, contract: c, signOff } = data;
  const rows = [
    ["Project", project.name],
    ["Client", data.client],
    ["Contract value", cash(c.valuePaise)],
    ["With GST", cash(data.withGST)],
    ...facts
      .filter(([k]) => c[k] != null)
      .map(([k, label]) => [label, String(c[k])]),
  ].map(([key, value]) => ({ key, value }));
  const blob = await toPdf({
    company: header,
    orientation: "portrait",
    project: project.code,
    title: "Contract summary",
    period: c.start + " – " + c.completion,
    columns: [
      { key: "key", label: "Term", width: 30 },
      { key: "value", label: "Contract", width: 70 },
    ],
    rows,
    totals: {},
    notes: "",
    approved: !!signOff[1].name,
    signOff,
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = project.code + "-contract.pdf";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export default function Summary({ actor, scope, go, route }) {
  const t = projectText(actor.language),
    path = "proj/projects/" + scope;
  const [rev, load] = useState(0),
    [tab, select] = useState(0),
    [mode, open] = useState(""),
    [failed, fail] = useState(false);
  const { data: p, error } = useServerData(
    true,
    path,
    "",
    undefined,
    String(rev),
  );
  const refresh = () => load(rev + 1);
  if (!p)
    return (
      <section className="projPage">
        <Pending {...{ t, error }} reload={refresh} />
      </section>
    );
  const c = p.contract,
    v = c.valuePaise,
    time = timeline(p, p.today),
    duration = period(c.start, c.completion);
  const active = p.approval === "APPROVED",
    pending = p.history.find((h) =>
      ["SUBMITTED", "RETURNED"].includes(h.status),
    );
  const editable = active && p.canAmend && !pending;
  const change = () => open("Change contract");
  const edit = () => go("/proj/wizard", "All", "", scope, { q: "edit" });
  const durationLabel = [
    duration.months ? t("months") : "",
    duration.days ? t("days") : "",
  ];
  const values = (
    <article className="panel padBox stack">
      <h2>{t("Contract value")}</h2>
      <Facts
        t={t}
        items={[
          ["Original value", cash(p.originalPaise)],
          ["Approved changes", cash(v - p.originalPaise)],
          ["Current value", cash(v)],
          ["With GST", cash(withTax(c))],
        ]}
      />
    </article>
  );
  return (
    <Translate.Provider value={t}>
      <section className="projPage projSummary stack">
        <div className="heading">
          <button onClick={() => go("/proj/projects", "All", "", scope)}>
            ← {t("Projects")}
          </button>
          <b className="status">{t(status(p.approval))}</b>
          <strong>{t(p.lifecycle)}</strong>
        </div>
        <h1>
          {scope} · {p.basics.name}
        </h1>
        <StepBar
          steps={lifecycle.map(t)}
          current={lifecycle.indexOf(
            p.lifecycle === "Suspended" ? "Execution" : p.lifecycle,
          )}
        />
        <div className="chips">
          {editable && (
            <button className="primary projWide" onClick={change}>
              {t("Change contract")}
            </button>
          )}
          {p.canEdit && p.approval === "DRAFT" && (
            <button className="primary" onClick={edit}>
              {t("Edit draft")}
            </button>
          )}
          {p.canMove && active && !pending && p.lifecycle !== "Closed" && (
            <button onClick={() => open("Next stage")}>
              {t("Next stage")}
            </button>
          )}
          <button onClick={() => print(path).catch(() => fail(true))}>
            {t("Print")}
          </button>
          {failed && <p role="alert">{t("Try again")}</p>}
        </div>
        {route.q === "draft-clauses" && (
          <p>{t("Baseline clauses will stay in your browser draft.")}</p>
        )}
        {pending && (
          <button onClick={() => select(6)}>
            {t(status(pending.status))} · {pending.step}
          </button>
        )}
        <nav className="projTabs">
          {tabs.map((k, i) => (
            <button key={k} aria-pressed={tab === i} onClick={() => select(i)}>
              {t(k)}
            </button>
          ))}
        </nav>
        {tab === 0 ? (
          <>
            <article className="panel padBox stack">
              <h2>{t(types[c.contractType][0])}</h2>
              <p>{t(types[c.contractType][1])}</p>
              <Facts
                t={t}
                items={[
                  ["Client", c.client + " · " + p.clientName],
                  ["Consultant", p.consultantName],
                  ["Funding agency", p.fundingName],
                  ["Contract number", c.contractNo],
                  ["Sale value without GST", cash(v)],
                  ["With GST", cash(withTax(c))],
                  ["Agreement", fmtDate(c.agreementDate)],
                  [
                    "Tender",
                    p.tenderId ? (
                      p.tender ? (
                        <button
                          onClick={() =>
                            go(
                              "/proj/from-award",
                              "All",
                              p.tenderId,
                              p.tender.project_id,
                            )
                          }
                        >
                          {p.tender.reference}
                        </button>
                      ) : (
                        "—"
                      )
                    ) : (
                      t("Entered directly, no tender")
                    ),
                  ],
                ]}
              />
            </article>
            <article className="panel padBox stack">
              <div className="heading">
                <h2>{t("Completion time")}</h2>
                <strong className={time.left < 0 ? "error" : ""}>
                  {time.left < 0
                    ? t("Late by") + " " + -time.left + " " + t("days")
                    : time.left + " " + t("days left")}
                </strong>
              </div>
              <p>
                {c.loaNo || "—"} · {fmtDate(c.loaDate) || t("Add LOA details")}
              </p>
              <p>
                {ruleText(c) || "—"} → {fmtDate(c.start)}
              </p>
              <p>
                {duration.months} {durationLabel[0]}{" "}
                {duration.days > 0
                  ? duration.days + " " + durationLabel[1]
                  : ""}
              </p>
              <p>
                {t("Scheduled completion")} · {fmtDate(c.completion)}
              </p>
              {p.extensions.map((e) => (
                <div key={e.id} className="compareLine">
                  <b>
                    {e.number} · {e.asked_days} {t("days")} ·{" "}
                    {t(status(e.status))}
                  </b>
                  <p>
                    {e.reason} → {fmtDate(e.new_completion)}
                  </p>
                </div>
              ))}
              <p>
                {t("Revised completion")} ·{" "}
                {fmtDate(c.revisedCompletion) || "—"}
              </p>
              {editable && (
                <button onClick={() => open("Ask for extension")}>
                  {t("Ask for extension")}
                </button>
              )}
            </article>
            <article className="panel padBox stack">
              <h2>{t("Key dates")}</h2>
              <b>
                {t("Time gone")} {time.gone}% · {t("Work done")} {p.done}% ·{" "}
                {t(time.status)}
              </b>
              <ol className="projDates">
                {time.dates.map(([k, d], i) => (
                  <li key={i}>
                    <strong>{t(k)}</strong>
                    <span>{d.includes("handover") ? d : fmtDate(d)}</span>
                  </li>
                ))}
              </ol>
            </article>
            {values}
            {p.check.missing.length > 0 && (
              <article className="panel padBox stack">
                <h2>
                  {t("To check")} · {p.check.complete}%
                </h2>
                {p.check.missing.map((m) => (
                  <p key={m}>{t(m)}</p>
                ))}
              </article>
            )}
            {actor.permissions.includes("core.file.view") && (
              <RecordFiles
                actor={actor}
                language={actor.language}
                projectId={scope}
                entityId={scope}
                entityType="proj_projects"
                kind="AGREEMENT"
                canAttach={p.canAmend}
                addLabel={t("Add the signed agreement")}
              />
            )}
          </>
        ) : tab === 1 ? (
          <article className="panel padBox stack">
            <p>{c.ldSummary}</p>
            {toClauses(p.terms).map((r) => (
              <details key={r.title}>
                <summary>
                  {t(r.title)} {r.ref}
                </summary>
                <p className="termText">{r.summary || "—"}</p>
              </details>
            ))}
          </article>
        ) : tab === 2 ? (
          <>
            <b>
              {t("Payment-linked milestones due in 90 days")} · {p.due90}
            </b>
            {p.milestones.map((m) => (
              <article className="panel padBox stack" key={m.id}>
                <b>
                  {m.code} · {m.name}
                </b>
                <p>
                  {fmtDate(m.planned)} ·{" "}
                  {m.actual ? fmtDate(m.actual) : t("Open")}
                </p>
                {m.withheldPaise > 0 && (
                  <p>
                    {t("Withheld if missed")} · {m.withheldPct}% ={" "}
                    {cash(m.withheldPaise)}
                  </p>
                )}
              </article>
            ))}
          </>
        ) : tab === 3 ? (
          <>
            {values}
            <article className="panel padBox stack">
              <Facts
                t={t}
                items={[
                  [
                    "Advance to recover",
                    p.advanceToRecoverPaise == null
                      ? "—"
                      : cash(p.advanceToRecoverPaise),
                  ],
                  ["Certified bills", "—"],
                  ["Received", "—"],
                  ["Retention held", "—"],
                ]}
              />
            </article>
          </>
        ) : tab === 4 ? (
          <article className="panel padBox stack">
            {!p.lines.length && <p>{t("No matching records")}</p>}
            {p.lines.map((l) => (
              <div key={l.id}>
                <b>
                  {l.wbs} · {p.wbs.find((w) => w.id === l.wbs_id)?.name}
                </b>
                <p>
                  {(l.quantity_milli / 1000).toLocaleString("en-IN")} {l.unit} ×{" "}
                  {cash(l.rate_paise)}
                </p>
              </div>
            ))}
          </article>
        ) : tab === 5 ? (
          <article className="panel padBox stack">
            <Facts
              t={t}
              items={[
                ["Project manager", p.manager],
                ["Director", p.director],
              ]}
            />
            {p.sites.map((s) => (
              <p key={s.id}>
                {s.name} · {s.lat}, {s.lng} · {s.radius || "—"} m
              </p>
            ))}
            <button onClick={() => go("/proj/map", "All", "", scope)}>
              {t("Project Map")}
            </button>
          </article>
        ) : (
          <History {...{ p, t, refresh }} />
        )}
        {editable && (
          <PhoneActionBar>
            <button className="primary" onClick={change}>
              {t("Change contract")}
            </button>
          </PhoneActionBar>
        )}
        {mode && (
          <Change
            {...{ mode, p, t }}
            close={() => open("")}
            done={() => {
              open("");
              refresh();
              select(0);
            }}
          />
        )}
      </section>
    </Translate.Provider>
  );
}
