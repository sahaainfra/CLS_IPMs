import {
  BadgeIndianRupee,
  ChartColumn,
  ClipboardCheck,
  FileText,
  Hourglass,
  ListChecks,
  MessageCircleQuestion,
  Scale,
  Wallet,
} from "lucide-react";
import { useRef, useState } from "react";
import { billChips, qsPath } from "../../../../shared/billHome";
import { billsPath, trackerPath } from "../../../../shared/bill";
import { cash } from "../../../../shared/rupees";
import { fullDate } from "../../../../shared/longDate";
import { DeskTabs } from "../../../platform/workdesk/DeskParts";
import { BillingComparisonTable } from "./BillingComparisonTable";
import { Ages, CertificationDays, Months } from "./Charts";
import { billNewPath } from "../../../../shared/billRa";
import { homeConfig, metric, wordsOf } from "./homeConfig";
import { Card, Dashboard, Line, opener, State } from "./homeParts";
// The first page of Client billing: the sale value and the plan against what is
// billed, certified and received, the bills with their step at the client, and what
// waits for a person.
const portalPath = "/bill/portal";
export default function ClientBillingHomePage({ actor, route, go, scope, hasPath }) {
  const t = wordsOf(actor.language),
    [chip, pick] = useState("All"),
    list = useRef(null),
    can = (right) => actor.permissions.includes(right),
    open = opener(hasPath);
  const show = (key) => {
    pick(key);
    list.current?.scrollIntoView({ block: "start" });
  };
  const button = (path, label, right = "", primary = false, to = path) =>
    hasPath(path) &&
    (!right || can(right)) && (
      <button key={path} type="button" className={primary ? "primary" : undefined} onClick={() => go(to, "All", "", scope)}>
        {t(label)}
      </button>
    );
  const newBill = button(billsPath, "New bill", "bill.client_bill.prepare", true, billNewPath),
    certify = button(trackerPath, "Record certification", "bill.certification.record");
  return (
    <Dashboard
      module="bill"
      config={homeConfig}
      press={(tile) => show(billChips.includes(tile.chip) ? tile.chip : "All")}
      head={[newBill, button(portalPath, "Billing portal"), certify, button(qsPath, "QS dashboard")].filter(Boolean)}
      actions={newBill || certify ? [certify, newBill].filter(Boolean) : null}
      {...{ t, route, go, scope }}
    >
      {(data, phone) => {
        const bills = (
            <div ref={list} className="billAnchor">
              <Bills {...{ data, chip, pick, t, open }} />
            </div>
          ),
          compare = (
            <Card title={t("Sale value and billing")} icon={Scale}>
              <BillingComparisonTable rows={data.comparison} total={data.total} t={t} />
              <Apart rows={data.comparison} t={t} />
            </Card>
          ),
          todo = <Todo {...{ data, t, open }} />,
          decide = <Decisions {...{ data, t, open }} />;
        return (
          <>
            {!phone && compare}
            <div className="billSplit">
              <div>
                {bills}
                {phone && todo}
                {phone && decide}
                {phone && compare}
                {data.chart && (
                  <Card title={t("Billing plan against billed, certified and received")} icon={ChartColumn}>
                    <Months months={data.chart.months} t={t} />
                  </Card>
                )}
              </div>
              <div>
                {!phone && decide}
                <MoneyIn {...{ data, t }} />
                {!phone && todo}
                <Card title={t("Receivable by age")} icon={Hourglass}>
                  <Ages rows={data.chart.ages} t={t} />
                </Card>
                <Card title={t("Days to certify")} icon={ClipboardCheck}>
                  {data.chart.certification.length ? (
                    <>
                      <CertificationDays rows={data.chart.certification} t={t} />
                      <p className="billWords">{t("The mark is the day that the contract expects.")}</p>
                    </>
                  ) : (
                    <p className="billWords">{t("No bill was sent yet")}</p>
                  )}
                </Card>
              </div>
            </div>
          </>
        );
      }}
    </Dashboard>
  );
}
const stepTone = (r) => (r.daysLate ? "bad" : r.status === "Done" ? "good" : r.chips.includes("With the client") ? "wait" : undefined);
function Bills({ data, chip, pick, t, open }) {
  const names = new Map(data.projects.map((p) => [p.code, p.name])),
    rows = data.work.filter((r) => chip === "All" || r.chips.includes(chip)),
    count = (key) => data.chips.find((c) => c.key === key.toLowerCase())?.count;
  return (
    <Card title={t("Bills")} icon={FileText} count={rows.length}>
      <DeskTabs label={t("Bills")} className="billChips">
        {billChips.map((key) => (
          <button key={key} type="button" data-chip={key} aria-pressed={chip === key} onClick={() => pick(key)}>
            {t(key)} {count(key)}
          </button>
        ))}
      </DeskTabs>
      {!rows.length && <p className="billWords">{t("No bill stands here")}</p>}
      <ul className="billRows">
        {rows.map((r) => (
          <Line
            key={r.id}
            name={r.reference}
            open={open(r.link)}
            title={r.reference}
            note={
              <>
                {[names.get(r.project), t(r.kind), fullDate(r.periodTo)].join(" · ")}
                <br />
                <em>{cash(r.openPaise ?? r.grossPaise)}</em>{" "}
                {r.openPaise !== null
                  ? t("to receive")
                  : r.status === "Done"
                    ? t("gross")
                    : r.chips.includes("Draft")
                      ? t("so far")
                      : t("gross")}
                {r.heldLines > 0 && (
                  <span className="billBad">
                    {" · " + t("{count} held lines", { count: r.heldLines }) + " " + cash(r.heldPaise)}
                  </span>
                )}
                {r.owner && " · " + t("Waiting with {names}", { names: r.owner })}
              </>
            }
            side={
              <>
                <State tone={stepTone(r)}>
                  {t(r.step)}
                  {r.stepOn && " · " + fullDate(r.stepOn)}
                </State>
                {r.due && (
                  <small className={r.daysLate ? "billBad" : undefined}>
                    {t(r.dueFor)} {fullDate(r.due)}
                    {r.daysLate > 0 && " · " + t("{count} days late", { count: r.daysLate })}
                  </small>
                )}
              </>
            }
          />
        ))}
      </ul>
    </Card>
  );
}
const sentences = {
  SHORT: "{bill} was paid {amount} short and no reason is given. Ask the client: it is {count} days late.",
  HELD_SMALL: "{bill} has {count} held lines ({amount}) and does not reach the minimum bill of {minimum}.",
  HELD: "{bill} has {count} held lines ({amount}).",
  CERTIFICATION_LATE: "The certification of {bill} ({amount}) is {count} days late.",
  GUARANTEE_ENDS: "{project}: the {name} ends on {day}.",
  GUARANTEE_SHORT: "{project}: the {name} ends on {day}, before the work does. Ask for an extension.",
};
function Decisions({ data, t, open }) {
  const [all, more] = useState(false),
    rows = all ? data.decisions : data.decisions.slice(0, 3);
  return (
    <Card title={t("Needs a decision")} icon={MessageCircleQuestion} count={data.decisions.length}>
      {!rows.length && <p className="billWords">{t("Nothing waits for a decision")}</p>}
      <ul className="billRows">
        {rows.map((d) => {
          const go = open(d.link);
          return (
            <li key={d.id} data-kind={d.kind}>
              <div className="billLine">
                <span>
                  {t(sentences[d.kind], {
                    bill: d.no,
                    name: d.no,
                    project: d.projectName,
                    amount: cash(d.amountPaise ?? 0),
                    minimum: cash(d.minimumPaise ?? 0),
                    count: d.days ?? d.count ?? 0,
                    day: fullDate(d.on),
                  })}
                  {d.reasons && <small>{d.reasons.join(" · ")}</small>}
                </span>
                {go && (
                  <button type="button" className="deskAction" onClick={go}>
                    {t("Open|button")}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {data.decisions.length > 3 && (
        <button type="button" className="deskAction billMore" aria-expanded={all} onClick={() => more(!all)}>
          {all ? t("Show less") : t("Show all {count}", { count: data.decisions.length })}
        </button>
      )}
    </Card>
  );
}
function MoneyIn({ data, t }) {
  const tiles = homeConfig.beside.map((key) => data.tiles.find((x) => x.key === key));
  return (
    <Card title={t("Money due in")} icon={Wallet}>
      {!data.due.length && <p className="billWords">{t("The client owes nothing now")}</p>}
      <ul className="billRows">
        {data.due.map((b) => (
          <Line
            key={b.id}
            name={"due-" + b.reference}
            title={b.reference}
            note={
              <span className={b.daysLate ? "billBad" : undefined}>
                {fullDate(b.on)}
                {b.daysLate > 0 && " · " + t("{count} days late", { count: b.daysLate })}
              </span>
            }
            side={<b>{cash(b.amountPaise)}</b>}
          />
        ))}
        {data.guarantees.map((g) => (
          <Line key={g.id} title={g.number} note={t("ends {day}", { day: fullDate(g.validTo) })} side={<State tone="bad">{t(g.word === "EXPIRING" ? "Ends soon" : "Ends before the work")}</State>} />
        ))}
      </ul>
      <dl className="billFacts">
        {tiles.filter(Boolean).map((x) => (
          <div key={x.key} data-fact={x.key}>
            <dt>{t(homeConfig.tiles.find((k) => k.key === x.key).labelKey)}</dt>
            <dd>{metric(x.key, x.value)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
function Todo({ data, t, open }) {
  return (
    <Card title={t("To do")} icon={ListChecks} count={data.todo.length}>
      {!data.todo.length && <p className="billWords">{t("Nothing waits for you")}</p>}
      <ul className="billRows">
        {data.todo.map((n) => {
          const [no, what] = n.title.split(" · ");
          return (
            <Line
              key={n.id}
              open={open(n.link)}
              title={no}
              note={t(what)}
              side={n.due && <small>{fullDate(n.due)}</small>}
            />
          );
        })}
      </ul>
    </Card>
  );
}
// Price variation and extra items stand on their own lines, and the parts of a
// contract under their project.
function Apart({ rows, t }) {
  return (
    <details className="billParts">
      <summary>
        <BadgeIndianRupee size={15} aria-hidden="true" />
        {t("Parts of the contract, price variation and extra items")}
      </summary>
      {rows.map((r) => (
        <section key={r.projectId}>
          <h3>{r.name}</h3>
          <dl className="billFacts">
            {r.parts.rows.map((p) => (
              <div key={p.id}>
                <dt>
                  {p.name}
                  <small>{t("Sale value") + " " + cash(p.salePaise)}</small>
                </dt>
                <dd>{t("Billed") + " " + cash(p.billedPaise)}</dd>
              </div>
            ))}
            {r.parts.unsplitPaise !== 0 && (
              <div>
                <dt>{t("Billed before the ERP, not split by part")}</dt>
                <dd>{cash(r.parts.unsplitPaise)}</dd>
              </div>
            )}
            {[
              ["Price variation, certified", r.escalation.certifiedPaise],
              ["Price variation, with the client", r.escalation.waitingPaise],
              ["Extra items, approved by the client", r.extra.approvedPaise],
              ["Extra items, with the client", r.extra.waitingPaise],
              ["Extra items that are in the bills already", r.extra.billedPaise],
            ].map(([label, paise]) => (
              <div key={label}>
                <dt>{t(label)}</dt>
                <dd>{cash(paise)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </details>
  );
}
