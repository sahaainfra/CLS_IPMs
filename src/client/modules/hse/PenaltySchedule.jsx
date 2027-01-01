// The penalty schedule: the standard of the company beside the rules of the site and the
// table of each work order, a change through its approval, and the changes before.
import { useEffect, useState } from "react";
import { Building2, FileText, History, Hourglass, MapPin, Plus, Scale } from "lucide-react";
import { ruleUnits, severities } from "../../../shared/hse";
import { ruleScopes } from "../../../shared/hsePenalties";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm } from "../qa/testParts";
import { Reason } from "../qa/testForms";
import { rupees } from "../site/deskParts";
import { sitesPath } from "./checkParts";
import { Agree, DemoRate, paise, PenaltiesOff, ruleWords, StepForm, typed } from "./penaltyParts";
import { useSite, useTop, Wait } from "./workerParts";
import { hseText } from "./words";
const amounts = [
  ["firstPaise", "1st"],
  ["secondPaise", "2nd"],
  ["thirdPaise", "3rd and after"],
];
const rate = (r, key, t) => (r.warns && key === "firstPaise" ? t("Warning letter") : rupees(r[key]));
export default function PenaltySchedule({ actor, go, route, scope }) {
  const t = hseText(actor.language),
    phone = usePhone(),
    site = useSite(scope, t, sitesPath),
    { project } = site,
    [version, bump] = useState(0),
    [doing, act] = useState(null),
    { data: d, error } = useServerData(!!project, "hse/penalty-rules", "", { projectId: project }, String(version), true),
    props = {
      t,
      close: () => act(null),
      done: () => {
        act(null);
        bump((n) => n + 1);
      },
    },
    add = d?.can.change && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => act({ k: "rule", x: null })}>
        <Plus size={16} aria-hidden="true" />
        {t("Change the schedule")}
      </button>
    );
  useTop(route.id);
  useEffect(() => act(null), [project]);
  return (
    <div className="sitePage hsePenalties">
      <PageHeader
        title={t("Penalty schedule")}
        parent={t("Safety")}
        glyph={<Scale />}
        t={t}
        back={() => go("/home", "All", "", scope)}
        project={site.select}
        primary={phone ? null : add || null}
      />
      {!d ? (
        <Wait error={error ?? site.error} t={t} />
      ) : (
        <div className="siteScroll hseStack">
          {!d.on && <PenaltiesOff t={t} />}
          {!d.confirmed && (
            <section className="siteCard" role="status" data-confirmed="false">
              <p className="siteWarn">
                <b>{t("Enter your rates")}</b>{" "}
                {t("These amounts are demo rates until the Project Director approves the standard of the company.")}
              </p>
              {d.can.company && d.company.some((r) => r.demoRate) && (
                <div className="siteButtons">
                  <button type="button" onClick={() => act({ k: "confirm" })}>
                    {t("These amounts are ours")}
                  </button>
                </div>
              )}
            </section>
          )}
          <Waiting {...{ d, act, t }} opened={route.id} />
          <div className="siteList hseTwo penaltyWide">
            <Table title={t("Every project")} icon={Building2} rows={d.company} name="COMPANY" {...{ d, act, t }} />
            <div className="siteList">
              {d.project.length > 0 && <Table title={t("Only this project")} icon={MapPin} rows={d.project} name="PROJECT" {...{ d, act, t }} />}
              {d.orders.map((o) => (
                <Table key={o.workOrderId} title={o.reference} summary={o.party} icon={FileText} rows={o.rules} order={o} name={o.reference} {...{ d, act, t }} />
              ))}
            </div>
          </div>
          <p className="siteNote">{t("The table of a work order goes before the rules of the project, and these before the standard of the company.")}</p>
          <p className="siteNote">{t("A penalty is never taken from the wage of a worker. It is recovered from the party who is responsible.")}</p>
          <Before d={d} t={t} />
        </div>
      )}
      {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
      {doing?.k === "rule" && <RuleForm d={d} x={doing.x} where={doing.where} {...props} />}
      {doing?.k === "confirm" && <ConfirmForm d={d} {...props} />}
      {doing?.k === "change" && (
        <StepForm path={`hse/penalty-rules/${doing.x.id}/decide`} way={doing.way} {...props}>
          <Lines x={doing.x} t={t} />
        </StepForm>
      )}
    </div>
  );
}
const marksOf = (r, t) =>
  [t(ruleUnits[r.unit]), t(severities[r.severity]), r.warns && t("Warning first"), r.removes && t("3rd time: removal list")].filter(Boolean).join(" · ");
function Table({ title, summary = null, icon, rows, order = null, name, d, act, t }) {
  const where = { scope: order ? "WORK_ORDER" : name, workOrderId: order?.workOrderId };
  return (
    <section className="siteCard" data-schedule={name}>
      <DeskSection title={title} icon={icon} summary={summary} count={rows.length}>
        {!rows.length && <p className="siteNote">{t(order ? "No table of its own: the rules of the project count" : "No rule is written yet")}</p>}
        <ul className="siteLevels penaltyRules">
          {rows.map((r) => (
            <li key={r.code} data-rule={r.code}>
              <span>
                <b>
                  {r.code} · {ruleWords(r, t)}
                </b>
                <small>{marksOf(r, t)}</small>
                <span className="penaltyRates">
                  {amounts.map(([key, label]) => (
                    <span key={key}>
                      <small>{t(label)}</small> {rate(r, key, t)}
                    </span>
                  ))}
                </span>
                {r.demoRate && <DemoRate t={t} />}
              </span>
              {d.can.change && (order || name !== "COMPANY" || d.can.company) && (
                <div className="lineActs">
                  <button type="button" aria-label={t("Change") + " " + r.code} onClick={() => act({ k: "rule", x: r, where })}>
                    {t("Change")}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {order?.terms.length > 0 && (
          <ul className="siteLevels" data-terms={order.terms.length}>
            {order.terms.map((x) => (
              <li key={x.name}>
                <span>
                  {x.name}
                  <small>{t("From the terms of the work order")}</small>
                </span>
                <b className="penaltyMoney">{rupees(x.amountPaise)}</b>
              </li>
            ))}
          </ul>
        )}
      </DeskSection>
    </section>
  );
}
const whereWords = (x, t) => (x.scope === "WORK_ORDER" ? [x.workOrder, x.party].filter(Boolean).join(" · ") : t(ruleScopes[x.scope]));
// Each line with what it replaces.
const Lines = ({ x, t }) => (
  <ul className="siteLevels" data-lines={x.rules.length}>
    {x.rules.map((r) => (
      <li key={r.code}>
        <span>
          <b>
            {r.code} {r.end ? "· " + t("Not used any more") : "· " + ruleWords(r, t)}
          </b>
          {!r.end && (
            <>
              <small>{marksOf(r, t)}</small>
              <span className="penaltyRates">
                {amounts.map(([key, label]) => (
                  <span key={key}>
                    <small>{t(label)}</small> {rate(r, key, t)}
                    {r.before && r.before[key] !== r[key] && <small> ({t("before")} {rate(r.before, key, t)})</small>}
                  </span>
                ))}
              </span>
              {r.demoRate && <DemoRate t={t} />}
            </>
          )}
        </span>
      </li>
    ))}
  </ul>
);
function Waiting({ d, act, opened, t }) {
  if (!d.waiting.length) return null;
  return (
    <section className="siteCard" data-waiting={d.waiting.length}>
      <DeskSection title={t("Waiting for approval")} icon={Hourglass} count={d.waiting.length}>
        {d.waiting.map((x) => (
          <div key={x.id} className="checkItem" data-change={x.scope} data-opened={x.id === opened || undefined}>
            <div className="hseRow">
              <span>
                <b>{whereWords(x, t)}</b>
                <small>{[x.by, fullDate(x.on), x.reason].join(" · ")}</small>
              </span>
              <span className="siteState">{x.with.length ? `${t("Waiting")}: ${x.with.join(", ")}` : t("Waiting")}</span>
            </div>
            <Lines x={x} t={t} />
            {x.canDecide && (
              <div className="siteButtons">
                <Agree {...{ act, x, t }} k="change" />
              </div>
            )}
          </div>
        ))}
      </DeskSection>
    </section>
  );
}
function Before({ d, t }) {
  if (!d.changes.length) return null;
  return (
    <section className="siteCard" data-before={d.changes.length}>
      <DeskSection title={t("Changes")} icon={History} count={d.changes.length} initial={false}>
        <ul className="siteLevels">
          {d.changes.map((x) => (
            <li key={x.id}>
              <span>
                <b>
                  {whereWords(x, t)}: {x.rules.map((r) => r.code).join(", ")}
                </b>
                <small>{[x.by, fullDate(x.on), x.reason].join(" · ")}</small>
                <small>{x.state === "APPROVED" ? `${t("Approved by")} ${x.approvedBy}, ${fullDate(x.approvedOn)}` : [t("Sent back"), x.sentBack].filter(Boolean).join(": ")}</small>
              </span>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
const Way = ({ t }) => (
  <p className="siteNote">{t("The Project Director approves it. For one project or work order the Project Manager says yes first. Violations from before keep their amount.")}</p>
);
const save = (d, where, rules, v, send) =>
  send("hse/penalty-rules", { projectId: d.projectId, scope: where.scope, workOrderId: where.workOrderId || undefined, rules, reason: v.reason });
function RuleForm({ d, x, where = { scope: "COMPANY", workOrderId: "" }, ...props }) {
  const { t } = props,
    [at, place] = useState(x ? { workOrderId: "", ...where } : { ...where, scope: d.can.company ? "COMPANY" : "PROJECT" }),
    [from, take] = useState(x),
    [warns, warn] = useState(x?.warns ?? false),
    [ends, end] = useState(false);
  return (
    <EntryForm
      {...props}
      wide
      title={t(x ? "Change the rule" : "Change the schedule")}
      press="Send for approval"
      save={(v, send) =>
        save(
          d,
          at,
          [
            ends
              ? { code: x.code, end: true }
              : {
                  code: v.code,
                  words: v.words,
                  te: v.te || null,
                  unit: v.unit,
                  severity: v.severity,
                  warns,
                  removes: v.removes === "on",
                  firstPaise: warns ? 0 : paise(v.firstPaise),
                  secondPaise: paise(v.secondPaise),
                  thirdPaise: paise(v.thirdPaise),
                },
          ],
          v,
          send,
        )
      }
    >
      {x ? (
        <p>
          <b>
            {x.code} · {ruleWords(x, t)}
          </b>
        </p>
      ) : (
        <div className="sitePair">
          <label>
            {t("Where it counts")}
            <select name="scope" value={at.scope} onChange={(e) => place({ scope: e.target.value, workOrderId: "" })}>
              {Object.entries(ruleScopes)
                .filter(([k]) => k !== "COMPANY" || d.can.company)
                .map(([k, word]) => (
                  <option key={k} value={k}>
                    {t(word)}
                  </option>
                ))}
            </select>
          </label>
          {at.scope === "WORK_ORDER" && (
            <label>
              {t("Work order")}
              <select name="workOrderId" required value={at.workOrderId} onChange={(e) => place({ ...at, workOrderId: e.target.value })}>
                <option value="">{t("Choose")}</option>
                {d.orders.map((o) => (
                  <option key={o.workOrderId} value={o.workOrderId}>
                    {o.reference} · {o.party}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t("Start from a rule")}
            <select
              name="from"
              value={from?.code ?? ""}
              onChange={(e) => {
                const r = d.company.find((c) => c.code === e.target.value) ?? null;
                take(r);
                warn(r?.warns ?? false);
              }}
            >
              <option value="">{t("New rule")}</option>
              {d.company.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} · {ruleWords(r, t)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {x && (
        <label className="qaCheck">
          <input type="checkbox" name="end" checked={ends} onChange={(e) => end(e.target.checked)} />
          {t("This rule is not used any more")}
        </label>
      )}
      {!ends && (
        <div key={from?.code ?? "new"} className="siteForm">
          {!x && (
            <label>
              {t("Code")}
              <input name="code" required maxLength={20} defaultValue={from?.code ?? ""} autoCapitalize="characters" />
            </label>
          )}
          {x && <input type="hidden" name="code" value={x.code} />}
          <label>
            {t("Rule")}
            <input name="words" required maxLength={300} defaultValue={from?.words ?? ""} />
          </label>
          <label>
            {t("In Telugu, if you have it")}
            <input name="te" maxLength={300} lang="te" defaultValue={from?.te ?? ""} />
          </label>
          <div className="sitePair">
            <label>
              {t("What is counted")}
              <select name="unit" defaultValue={from?.unit ?? "DEFAULT"}>
                {Object.entries(ruleUnits).map(([k, word]) => (
                  <option key={k} value={k}>
                    {t(word)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Severity")}
              <select name="severity" defaultValue={from?.severity ?? "MEDIUM"}>
                {Object.entries(severities).map(([k, word]) => (
                  <option key={k} value={k}>
                    {t(word)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="qaCheck">
            <input type="checkbox" checked={warns} onChange={(e) => warn(e.target.checked)} name="warns" />
            {t("The first time is a written warning")}
          </label>
          <div className="qaThree">
            {amounts.map(([key, label]) => (
              <label key={key}>
                {t(label)} (₹)
                <input
                  name={key}
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  required={!(warns && key === "firstPaise")}
                  disabled={warns && key === "firstPaise"}
                  defaultValue={from && !(from.warns && key === "firstPaise") ? typed(from[key]) : ""}
                />
              </label>
            ))}
          </div>
          <label className="qaCheck">
            <input type="checkbox" name="removes" defaultChecked={from?.removes ?? false} />
            {t("The third time the worker goes on the removal list")}
          </label>
        </div>
      )}
      <Reason t={t} least={5} />
      <Way t={t} />
    </EntryForm>
  );
}
function ConfirmForm({ d, ...props }) {
  const { t } = props,
    rows = d.company.filter((r) => r.demoRate);
  return (
    <EntryForm
      {...props}
      title={t("These amounts are ours")}
      press="Send for approval"
      save={(v, send) => save(d, { scope: "COMPANY" }, rows.map((r) => ({ ...r, demoRate: false })), v, send)}
    >
      <p>{t("The mark of the demo rate goes when the Project Director approves these amounts.")}</p>
      <Lines x={{ rules: rows.map((r) => ({ ...r, demoRate: false })) }} t={t} />
      <Reason t={t} least={5} />
    </EntryForm>
  );
}
