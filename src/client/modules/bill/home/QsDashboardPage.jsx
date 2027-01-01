import {
  ArrowLeftRight,
  Banknote,
  ClipboardCheck,
  FilePlus2,
  HardHat,
  ListChecks,
  Percent,
  Scale,
} from "lucide-react";
import { chainSteps, homePath, marginWords, qsBlocks, readyWords } from "../../../../shared/billHome";
import { cash } from "../../../../shared/rupees";
import { fullDate } from "../../../../shared/longDate";
import { quantity as measured } from "../../proc/words";
import { percent, qsConfig, wordsOf } from "./homeConfig";
import { Card, Dashboard, Line, opener, State } from "./homeParts";
// The home of the Quantity Surveyor: how far the work of each project has come on
// its way to the money, and what stands in the way. The server leaves a block out
// when its option is off.
// The unit stays with its figure.
const quantity = (milli, unit) => measured(milli, unit).replaceAll(" ", "\u00a0");
const rate = (paise, unit, t) => (paise == null ? "—" : cash(paise) + " " + t("per {unit}", { unit }));
const anchors = {
  wip: "chain",
  receivable: "chain",
  variations: "variations",
  margin: "margin",
  subBills: "subcontract",
  escalation: "escalation",
};
export default function QsDashboardPage({ actor, route, go, scope, hasPath }) {
  const t = wordsOf(actor.language),
    open = opener(hasPath);
  return (
    <Dashboard
      module="bill/qs"
      prefix="qs."
      config={qsConfig}
      press={(tile) =>
        document.querySelector('[data-block="' + anchors[tile.key] + '"]')?.scrollIntoView({ block: "start" })
      }
      head={
        hasPath(homePath)
          ? [
              <button key="home" type="button" onClick={() => go(homePath, "All", "", scope)}>
                {t("Client billing dashboard")}
              </button>,
            ]
          : []
      }
      {...{ t, route, go, scope }}
    >
      {(data, phone) => {
        const names = new Map(data.projects.map((p) => [p.code, p.name])),
          name = (code) => (data.projects.length > 1 ? names.get(code) : ""),
          shared = { t, open, name },
          b = data.blocks,
          check = <CheckNow rows={data.checkNow} {...shared} />;
        return (
          <>
            {phone && check}
            <div className="billSplit">
              <div>
                {b.chain && <Chain rows={b.chain} {...shared} />}
                {b.next_bill && <NextBill rows={b.next_bill} {...shared} />}
                {b.margin && <Margin rows={b.margin} {...shared} />}
              </div>
              <div>
                {!phone && check}
                {b.subcontract && <Subcontract rows={b.subcontract} {...shared} />}
                {b.variations && <Variations rows={b.variations} {...shared} />}
                {b.escalation && <Escalation rows={b.escalation} {...shared} />}
                {b.budget && <Budget rows={b.budget} {...shared} />}
              </div>
            </div>
          </>
        );
      }}
    </Dashboard>
  );
}
const Block = ({ name, icon, count = null, t, children }) => (
  <div className="billAnchor" data-block={name}>
    <Card title={t(qsBlocks[name])} icon={icon} count={count}>
      {children}
    </Card>
  </div>
);
const None = ({ children }) => <p className="billWords">{children}</p>;
const join = (...parts) => parts.filter(Boolean).join(" · ");
const alarm = {
  PAID_ABOVE: "Paid above what the client certified",
  RATE_ABOVE: "Our rate is above the client's",
  MATERIAL: "{material}: {quantity} used above the limit",
  NOT_READY: "Not ready for the next bill",
};
function CheckNow({ rows, t, open, name }) {
  return (
    <Card title={t("Check now")} icon={ListChecks} count={rows.length}>
      {!rows.length && <None>{t("Nothing to check now")}</None>}
      <ul className="billRows">
        {rows.map((r) => (
          <Line
            key={r.id}
            name={r.kind}
            open={open(r.link)}
            title={r.kind === "MATERIAL" ? t(alarm.MATERIAL, { material: r.text, quantity: quantity(r.quantityMilli, r.unit) }) : t(r.text)}
            note={join(r.no, r.kind !== "MATERIAL" && t(alarm[r.kind]), name(r.project))}
          />
        ))}
      </ul>
    </Card>
  );
}
function Chain({ rows, t }) {
  return (
    <Block name="chain" icon={ArrowLeftRight} t={t}>
      {rows.map((p) => {
        const top = Math.max(1, ...p.steps.map((s) => s.paise));
        return (
          <section key={p.projectId} className="billChain" data-project={p.projectId}>
            <div className="billTop">
              <h3>{p.name}</h3>
              <State tone={p.wipPaise > 0 ? "wait" : "good"}>
                {t("Not billed") + " " + cash(p.wipPaise)}
              </State>
            </div>
            <ol>
              {p.steps.map((s) => (
                <li key={s.key} data-step={s.key}>
                  <span>{t(chainSteps[s.key])}</span>
                  <span className="billBar">
                    <span style={{ width: (100 * s.paise) / top + "%" }} />
                  </span>
                  <b>{cash(s.paise)}</b>
                  {s.gapPaise > 0 && (
                    <small>
                      {t("{amount} has not come this far", { amount: cash(s.gapPaise) })}
                      {s.days > 0 && " · " + t("the oldest {count} days", { count: s.days })}
                    </small>
                  )}
                </li>
              ))}
            </ol>
            {p.unpriced > 0 && (
              <p className="billWords">{t("{count} rows have no client rate in their unit and are not in the sum.", { count: p.unpriced })}</p>
            )}
            {!p.stagesKnown && (
              <p className="billWords">{t("The bills before the ERP are not split by stages, so achieved stages are not in the sum.")}</p>
            )}
          </section>
        );
      })}
    </Block>
  );
}
const readyTone = { READY: "good", NOT_READY: "bad" };
function readyNote(l, t) {
  if (l.key === "measured") return l.open > 0 && t("{count} measurements are not approved yet", { count: l.open });
  if (l.key === "tests") return l.records.join(", ");
  if (l.of) return t("{done} of {all} lines", { done: l.done, all: l.of });
  if (l.minimumPaise) return cash(l.minimumPaise);
  return l.reason && t(l.reason);
}
function NextBill({ rows, t, open, name }) {
  return (
    <Block name="next_bill" icon={ClipboardCheck} t={t}>
      {!rows.length && <None>{t("No contract to bill yet")}</None>}
      {rows.map((n) => {
        const go = open(n.link);
        return (
          <section key={n.projectId} data-project={n.projectId}>
            <div className="billTop">
              <h3>
                {n.reference ?? t("No draft yet")}
                <small>
                  {join(
                    name(n.projectId),
                    t("up to {day}", { day: fullDate(n.cutOffOn) }),
                    n.daysLeft >= 0 && t("{count} days left", { count: n.daysLeft }),
                    n.reference && cash(n.amountPaise),
                  )}
                </small>
              </h3>
              {go && (
                <button type="button" className="deskAction" onClick={go}>
                  {t("Open|button")}
                </button>
              )}
            </div>
            <ul className="billRows">
              {n.lines.map((l) => (
                <Line key={l.key} name={l.key} title={t(l.label)} note={readyNote(l, t)} side={<State tone={readyTone[l.word]}>{t(readyWords[l.word])}</State>} />
              ))}
            </ul>
          </section>
        );
      })}
    </Block>
  );
}
function Subcontract({ rows, t, open, name }) {
  const papers = [
    ["Measurements to check", rows.flatMap((r) => r.measurements)],
    ["Running account bills waiting", rows.flatMap((r) => r.bills)],
    ["Debit notes open", rows.flatMap((r) => r.notes)],
  ];
  return (
    <Block name="subcontract" icon={HardHat} t={t}>
      {papers.map(([label, list]) => (
        <section key={label}>
          <div className="billTop">
            <h3>{t(label)}</h3>
            <b>{list.length}</b>
          </div>
          <ul className="billRows">
            {list.slice(0, 5).map((d) => (
              <Line
                key={d.id}
                open={open(d.link)}
                title={d.reference}
                note={join(d.name, name(d.projectId), t("{count} days", { count: d.days }))}
                side={d.amountPaise != null && <b>{cash(d.amountPaise)}</b>}
              />
            ))}
          </ul>
          {list.length > 5 && <None>{t("{count} more in Subcontracts", { count: list.length - 5 })}</None>}
        </section>
      ))}
      <dl className="billFacts">
        {rows
          .filter((r) => r.advancePaise != null)
          .flatMap((r) => [
            [r.projectId + "a", "Advances to recover", r.advancePaise, name(r.projectId)],
            [r.projectId + "r", "Retention held", r.retentionPaise, name(r.projectId)],
          ])
          .map(([key, label, paise, project]) => (
            <div key={key}>
              <dt>
                {t(label)}
                {project && <small>{project}</small>}
              </dt>
              <dd>{cash(paise)}</dd>
            </div>
          ))}
      </dl>
    </Block>
  );
}
function Margin({ rows, t, open, name }) {
  const bad = (r) => ["PAID_ABOVE", "RATE_ABOVE"].includes(r.word);
  return (
    <Block name="margin" icon={Percent} count={rows.length} t={t}>
      {!rows.length && <None>{t("No work order is running")}</None>}
      <ul className="billRows">
        {rows.map((r) => (
          <Line
            key={r.id}
            name={r.word}
            open={open(r.link)}
            title={r.description}
            note={
              <>
                {join(r.reference, r.name, r.wbsCode, name(r.projectId))}
                <br />
                {join(
                  t("Client") + " " + rate(r.clientRatePaise, r.unit, t),
                  t("Subcontractor") + " " + rate(r.ratePaise, r.unit, t),
                )}
                <br />
                {join(
                  t("Certified by the client") + " " + (r.certifiedMilli === null ? "—" : quantity(r.certifiedMilli, r.unit)),
                  t("Measured") + " " + quantity(r.measuredMilli, r.unit),
                  t("Paid for") + " " + quantity(r.paidMilli, r.unit),
                )}
              </>
            }
            side={<State tone={bad(r) ? "bad" : r.word === "OK" ? "good" : undefined}>{t(marginWords[r.word])}</State>}
          />
        ))}
      </ul>
    </Block>
  );
}
function Variations({ rows, t, open, name }) {
  return (
    <Block name="variations" icon={FilePlus2} count={rows.length} t={t}>
      {!rows.length && <None>{t("No deviation or extra item is open")}</None>}
      <ul className="billRows">
        {rows.map((r) => (
          <Line
            key={r.id}
            name={r.reference}
            open={open(r.link)}
            title={r.reference + " · " + r.description}
            note={join(
              t(r.kind),
              r.deviationBp != null && (r.deviationBp > 0 ? "+" : "") + percent(r.deviationBp),
              r.amountPaise !== null && cash(r.amountPaise),
              name(r.projectId),
            )}
            side={
              <>
                <State tone={r.withClient ? "wait" : undefined}>{t(r.withClient ? "With the client" : "With us")}</State>
                {r.rateNeeded && <State tone="bad">{t("Rate needed")}</State>}
                {r.days !== null && <small>{t("{count} days", { count: r.days })}</small>}
              </>
            }
          />
        ))}
      </ul>
    </Block>
  );
}
function Escalation({ rows, t, open, name }) {
  const bills = rows.flatMap((r) => r.bills.map((b) => ({ ...b, projectId: r.projectId }))),
    materials = rows.flatMap((r) => r.materials);
  return (
    <Block name="escalation" icon={Banknote} t={t}>
      {rows[0] && (
        <div className="billTop">
          <h3>{t("Price variation")}</h3>
          <small>{fullDate(rows[0].from) + " – " + fullDate(rows[0].to)}</small>
        </div>
      )}
      {!bills.length && <None>{t("No price variation bill is open in this quarter")}</None>}
      <ul className="billRows">
        {bills.map((b) => (
          <Line key={b.id} name={b.reference} open={open(b.link)} title={b.reference} note={join(b.note, name(b.projectId))} side={<><b>{cash(b.amountPaise)}</b><small>{t(b.withClient ? "With the client" : "Draft")}</small></>} />
        ))}
      </ul>
      <div className="billTop">
        <h3>{t("Material used against the theory")}</h3>
      </div>
      {!materials.length && <None>{t("No material check yet")}</None>}
      <ul className="billRows">
        {materials.map((m) => (
          <Line
            key={m.id}
            name={"material-" + m.material}
            title={t(m.material)}
            note={
              <>
                {join(m.reference, fullDate(m.on), name(m.projectId))}
                <br />
                {join(
                  t("By theory") + " " + quantity(m.theoreticalMilli, m.unit),
                  t("Used") + " " + quantity(m.actualMilli, m.unit),
                )}
              </>
            }
            side={
              <>
                <State tone={m.word === "ABOVE" ? "bad" : "good"}>
                  {t(m.word === "ABOVE" ? "Above the limit" : m.word === "BELOW" ? "Below the limit" : "Within the limit")}
                </State>
                <small>{(m.differenceBp > 0 ? "+" : "") + percent(m.differenceBp) + (m.limitBp == null ? "" : " / " + percent(m.limitBp))}</small>
              </>
            }
          />
        ))}
      </ul>
    </Block>
  );
}
function Budget({ rows, t, open }) {
  return (
    <Block name="budget" icon={Scale} t={t}>
      {!rows.length && <None>{t("The budget is not open to you")}</None>}
      {rows.map((r) => (
        <section key={r.projectId} data-project={r.projectId}>
          <div className="billTop">
            <h3>{r.name}</h3>
            {r.costPaise !== null && <State tone={r.low ? "bad" : "good"}>{t("Margin") + " " + percent(r.marginBp)}</State>}
          </div>
          <dl className="billFacts">
            {[
              ["Sale value", r.salePaise],
              ["Cost in the budget", r.costPaise],
              ["Margin", r.marginPaise],
            ].map(([label, paise]) => (
              <div key={label}>
                <dt>{t(label)}</dt>
                <dd>{paise == null ? t("No approved budget") : cash(paise)}</dd>
              </div>
            ))}
          </dl>
          {open(r.link) && (
            <button type="button" className="deskAction billMore" onClick={open(r.link)}>
              {t("Open the budget")}
            </button>
          )}
        </section>
      ))}
    </Block>
  );
}
