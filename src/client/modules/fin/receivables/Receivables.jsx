// Receivables (ERP-168): where the money of the clients stands, its age, what came short,
// and the tax that the clients cut. Every figure is the one of Client billing. Accounts enters
// a receipt here once, from the payment advice.
import { useState } from "react";
import { Clock, FolderOpen, HandCoins, Landmark, Layers, Percent, Plus, ReceiptIndianRupee } from "lucide-react";
import { billsPath, trackerPath } from "../../../../shared/bill";
import { adviceKinds } from "../../../../shared/billCert";
import { fullDate } from "../../../../shared/longDate";
import { agedFrom, arBands, arPath, arSteps, arTabs, heldKinds } from "../../../../shared/receivables";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../../platform/workdesk/PhoneActionBar";
import { money } from "../../bill/bookParts";
import { DueWord, Letter, ReminderState, useAskClient, Wait } from "../../bill/certParts";
import { percent, PhoneLine, Register } from "../../bill/deductionParts";
import { Tiles } from "../../bill/raParts";
import { Facts } from "../../site/deskParts";
import { ReceiptEntry } from "./ReceiptEntry";
import { arText } from "./words";
import "./receivables.css";
const day = (d) => (d ? fullDate(d) : "—"),
  days = (n, t) => (n === null ? "—" : t("{n} days").replace("{n}", String(n)));
export default function Receivables({ actor, go, hasPath, route, scope }) {
  const t = arText(actor.language),
    tab = arTabs.some(([q]) => q === route.q) ? route.q : "",
    Body = { "": Pipeline, ageing: Ageing, short: ShortPayments, taxes: Taxes }[tab];
  return (
    <div className="sitePage bookPage cbPage certPage arPage">
      <PageHeader title={t("Receivables")} parent={t("Accounts")} glyph={<ReceiptIndianRupee />} t={t} back={() => go(hasPath("/home") ? "/home" : "/", "All", "", scope)} />
      <DeskTabs label={t("Receivables")}>
        {arTabs.map(([q, label]) => (
          <button key={q} type="button" aria-pressed={tab === q} onClick={() => go(arPath, "All", "", scope, q ? { q } : {})}>
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      <Body key={tab + scope} {...{ actor, go, hasPath, t }} scope={scope || "all"} />
    </div>
  );
}
const BillButton = ({ r, go, hasPath, t }) =>
  hasPath(billsPath) ? (
    <button type="button" className="rfiOpen" aria-label={t("Open the bill") + " " + r.reference} onClick={() => go(billsPath, "All", r.id, r.projectId)}>
      {r.reference}
    </button>
  ) : (
    r.reference
  );
// ---------- where the money is ----------
function Pipeline({ actor, go, hasPath, scope, t }) {
  const phone = usePhone(),
    [version, bump] = useState(0),
    [chosen, choose] = useState("CERTIFIED"),
    [entering, enter] = useState(false),
    { data: d, error } = useServerData(true, "fin/receivables/pipeline", "", { scope }, String(version), true);
  if (!d) return <Wait error={error} t={t} />;
  const step = d.steps.find((s) => s.key === chosen),
    button = d.can.receive && (
      <button type="button" className="primary" onClick={() => enter(true)}>
        <Plus size={16} aria-hidden="true" />
        {t("Enter a receipt")}
      </button>
    );
  return (
    <>
      <div className="siteScroll siteList">
        <div data-steps>
          <Tiles list={d.steps.map((x) => [t(arSteps[x.key]), money(x.amountPaise), x.key === "SHORT" && x.amountPaise ? "bad" : undefined])} />
        </div>
        {!phone && button && <div className="siteButtons">{button}</div>}
        <section className="siteCard" data-rows={chosen}>
          <DeskSection title={t("Pipeline of the money")} icon={Layers} summary={phone ? undefined : money(step.amountPaise)}>
            <DeskTabs label={t("Pipeline of the money")}>
              {d.steps.map((x) => (
                <button key={x.key} type="button" data-step={x.key} aria-pressed={x.key === chosen} onClick={() => choose(x.key)}>
                  {t(arSteps[x.key])} {x.count}
                </button>
              ))}
            </DeskTabs>
            {chosen === "UNBILLED" ? <Unbilled rows={step.rows} t={t} /> : <Money rows={step.rows} {...{ chosen, go, hasPath, t }} />}
            {chosen === "CERTIFIED" && d.withoutInvoicePaise > 0 && (
              <p className="siteNote">
                {t("No tax invoice before the payment")}: {money(d.withoutInvoicePaise)}
              </p>
            )}
          </DeskSection>
        </section>
        <section className="siteCard" data-held>
          <DeskSection title={t("Held by the clients")} icon={HandCoins} summary={phone ? undefined : money(Object.values(d.held).reduce((n, v) => n + v, 0))}>
            <Facts rows={Object.entries(heldKinds).map(([k, label]) => [t(label), d.held[k] ? money(d.held[k]) : null])} />
          </DeskSection>
        </section>
        {d.projects.length > 1 && (
          <section className="siteCard">
            <DeskSection title={t("By project")} icon={FolderOpen} count={d.projects.length}>
              <Register
                name="projects"
                narrow={1099}
                empty="Nothing stands here"
                rows={d.projects}
                keyOf={(r) => r.projectId}
                columns={[
                  [
                    "Project",
                    (r) => (
                      <>
                        {r.projectName}
                        <small>{r.client.name}</small>
                      </>
                    ),
                  ],
                  ...Object.entries(arSteps).map(([k, label]) => [label, (r) => money(r[k]), true]),
                  ["Held by the clients", (r) => money(r.held), true],
                ]}
                phoneRow={(r) => <PhoneLine title={r.projectName} small={[r.client.name, ...Object.entries(arSteps).map(([k, label]) => t(label) + " " + money(r[k]))]} amount={money(r.CERTIFIED)} />}
                t={t}
              />
            </DeskSection>
          </section>
        )}
      </div>
      {phone && button && <PhoneActionBar t={t}>{button}</PhoneActionBar>}
      {entering && (
        <ReceiptEntry
          {...{ actor, scope, t }}
          close={() => enter(false)}
          done={() => {
            enter(false);
            bump((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
const Unbilled = ({ rows, t }) => (
  <Register
    name="money"
    empty="Nothing stands here"
    rows={rows}
    keyOf={(r) => r.projectId}
    columns={[
      ["Project", (r) => r.reference],
      ["Client", (r) => r.client],
      ["In a draft bill", (r) => r.drafts.map((x) => x.reference + " " + money(x.amountPaise)).join(" · ") || "—"],
      ["Since", (r) => day(r.since)],
      ["Amount", (r) => <b>{money(r.amountPaise)}</b>, true],
    ]}
    phoneRow={(r) => <PhoneLine title={r.reference} small={[r.client, ...r.drafts.map((x) => t("In a draft bill") + " " + x.reference + " " + money(x.amountPaise))]} amount={money(r.amountPaise)} />}
    t={t}
  />
);
const Money = ({ rows, chosen, go, hasPath, t }) => (
  <Register
    name="money"
    empty="Nothing stands here"
    rows={rows}
    keyOf={(r) => r.reference}
    columns={[
      ["Bill", (r) => <BillButton {...{ r, go, hasPath, t }} />],
      ["Client", (r) => r.client],
      ...(chosen === "CERTIFIED" ? [["Tax invoice", (r) => <span className="arNumber">{r.invoice ?? "—"}</span>]] : []),
      ["Due", (r) => day(r.dueOn)],
      ["State", (r) => <DueWord d={r} t={t} />],
      ["Amount", (r) => <b>{money(r.amountPaise)}</b>, true],
    ]}
    phoneRow={(r) => (
      <PhoneLine title={<BillButton {...{ r, go, hasPath, t }} />} small={[r.client, t("Due") + " " + day(r.dueOn), r.invoice && t("Tax invoice") + " " + r.invoice, <DueWord key="due" d={r} t={t} />]} amount={money(r.amountPaise)} />
    )}
    t={t}
  />
);
// ---------- how old it is ----------
function Ageing({ go, hasPath, scope, t }) {
  const phone = usePhone(),
    [by, count] = useState("due"),
    { data: d, error } = useServerData(true, "fin/ar/ageing", "", { scope, by }, "", true);
  if (!d) return <Wait error={error} t={t} />;
  const bands = [...(by === "due" ? [["notDue", "Not due"]] : []), ...arBands.map(([k, , label]) => [k, label])],
    client = (r, word = r.client.name) =>
      hasPath("/finance/parties") ? (
        <button type="button" className="rfiOpen" aria-label={t("Statement of the client") + " " + r.client.name} onClick={() => go(r.link, "All", "", scope)}>
          {word}
        </button>
      ) : (
        r.client.name
      );
  return (
    <div className="siteScroll siteList">
      <section className="siteCard">
        <DeskSection title={t("Ageing by client")} icon={Clock} summary={phone ? undefined : money(d.total.openPaise)}>
          <form className="siteForm qaForm">
            <label>
              {t("Count the days")}
              <select value={by} onChange={(e) => count(e.target.value)}>
                {Object.entries(agedFrom).map(([k, label]) => (
                  <option key={k} value={k}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
          </form>
          <Register
            name="ageing"
            narrow={1599}
            empty="Every certified bill is paid in full"
            rows={d.rows.filter((r) => r.openPaise)}
            keyOf={(r) => r.client.code}
            columns={[["Client", (r) => client(r)], ...bands.map(([k, label]) => [label, (r) => (r.bands[k] ? money(r.bands[k]) : "—"), true]), ["Total", (r) => <b>{money(r.openPaise)}</b>, true]]}
            phoneRow={(r) => (
              // The name of a client is long: on a phone the button has a short word of its own.
              <PhoneLine title={r.client.name} small={[...bands.filter(([k]) => r.bands[k]).map(([k, label]) => t(label) + " " + money(r.bands[k])), hasPath("/finance/parties") && client(r, t("Statement of the client"))]} amount={money(r.openPaise)} />
            )}
            t={t}
          />
        </DeskSection>
      </section>
      <section className="siteCard">
        <DeskSection title={t("Delay")} icon={Clock} count={d.rows.length}>
          <Register
            name="delays"
            empty="Nothing stands here"
            rows={d.rows}
            keyOf={(r) => r.client.code}
            columns={[
              ["Client", (r) => r.client.name],
              ["Days of sales open (DSO)", (r) => days(r.dso, t), true],
              ["Certification late by", (r) => days(r.certificationDelay, t), true],
              ["Payment late by", (r) => days(r.paymentDelay, t), true],
            ]}
            phoneRow={(r) => <PhoneLine title={r.client.name} small={[t("Certification late by") + " " + days(r.certificationDelay, t), t("Payment late by") + " " + days(r.paymentDelay, t)]} amount={"DSO " + days(r.dso, t)} />}
            t={t}
          />
          <p className="siteNote">{t("DSO is what is open against the net certified in the last 90 days. The delays are averages of the last year.")}</p>
        </DeskSection>
      </section>
      {d.interest.on && (
        <section className="siteCard" data-interest={d.interest.rows.length}>
          <DeskSection title={t("Interest on the delay of clients")} icon={Percent} count={d.interest.rows.length}>
            <Register
              name="interest"
              empty="Nothing is late"
              rows={d.interest.rows}
              keyOf={(r) => r.reference}
              columns={[
                ["Bill", (r) => r.reference],
                ["Open", (r) => money(r.openPaise), true],
                ["Days", (r) => r.days, true],
                ["Rate", (r) => percent(r.bp), true],
                ["Interest", (r) => money(r.interestPaise), true],
              ]}
              phoneRow={(r) => <PhoneLine title={r.reference} small={[r.client, money(r.openPaise) + " · " + days(r.days, t) + " · " + percent(r.bp)]} amount={money(r.interestPaise)} />}
              t={t}
            />
            {d.interest.withoutRate.length > 0 && (
              <p className="siteNote">
                {t("The billing terms have no rate of interest")}: {d.interest.withoutRate.join(", ")}
              </p>
            )}
            <p className="siteNote">{t("A claim only. It is income when the client accepts it, and nothing is posted.")}</p>
          </DeskSection>
        </section>
      )}
    </div>
  );
}
// ---------- what came short ----------
function ShortPayments({ actor, go, hasPath, scope, t }) {
  const [version, bump] = useState(0),
    ask = useAskClient(t),
    { data: d, error } = useServerData(true, "fin/ar/short-payments", "", { scope }, String(version), true);
  if (!d) return <Wait error={error} t={t} />;
  return (
    <div className="siteScroll siteList">
      <Tiles
        list={[
          [t("Short paid"), money(d.totalPaise), d.totalPaise ? "bad" : undefined],
          [t("Bills"), d.rows.length],
        ]}
      />
      {ask.error}
      <section className="siteCard">
        <DeskSection title={t("Short payments")} icon={Landmark} count={d.rows.length}>
          {!d.rows.length && (
            <p className="siteNote" role="status">
              {t("Every certified bill is paid in full")}
            </p>
          )}
          <ul className="bookDays">
            {d.rows.map((r) => (
              <li key={r.id} data-short-bill={r.reference}>
                <span>
                  <b>
                    <BillButton {...{ r, go, hasPath, t }} />
                  </b>
                  <small>{r.client.name}</small>
                  <small>
                    <DueWord d={r} t={t} />
                  </small>
                  <small>
                    {t("Net certified")} {money(r.netPaise)} · {t("Due")} {day(r.dueOn)}
                  </small>
                  {r.receipts.map((x) => (
                    <small key={x.bankRef}>
                      {t("Received")} {money(x.amountPaise)} · {day(x.on)} · {x.bankRef}
                    </small>
                  ))}
                  <small data-tone="bad" data-why>
                    {[t(r.why), r.reason?.words].filter(Boolean).join(" · ")}
                  </small>
                  <small>
                    {t("Who follows it up")}: {r.owner ?? "—"}
                  </small>
                  <small>
                    {t("Last letter")}: {r.followUp ? r.followUp.reference + " · " + day(r.followUp.on) : t("No letter yet")} {r.followUp && <ReminderState r={r.followUp} t={t} />}
                  </small>
                  <span className="certTools">
                    {d.can.ask && (
                      <button type="button" className="siteView" disabled={ask.busy} onClick={() => ask.ask(r.projectId, r.id)}>
                        {t("Ask the client")}
                      </button>
                    )}
                    {hasPath(trackerPath) && (
                      <button type="button" className="siteView" onClick={() => go("/bill/receipts", "All", r.id, r.projectId)}>
                        {t("Money received")}
                      </button>
                    )}
                  </span>
                </span>
                <span className="bookFigure">
                  <b data-tone="bad">{money(r.openPaise)}</b>
                </span>
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
      {ask.letter && <Letter {...{ actor, t }} id={ask.letter} close={ask.close} changed={() => bump((n) => n + 1)} />}
    </div>
  );
}
// ---------- the tax that the clients cut ----------
function Taxes({ scope, t }) {
  const phone = usePhone(),
    { data: d, error } = useServerData(true, "fin/ar/taxes", "", { scope }, "", true);
  if (!d) return <Wait error={error} t={t} />;
  const from = (r) => t(r.where === "PAYMENT" ? "From the payment advice" : "From the certificate");
  return (
    <div className="siteScroll siteList">
      <Tiles
        list={[
          [t(adviceKinds.TDS), money(d.totals.TDS)],
          [t(adviceKinds.GST_TDS), money(d.totals.GST_TDS)],
        ]}
      />
      <section className="siteCard">
        <DeskSection title={t("Tax cut by clients")} icon={Percent} count={d.rows.length} summary={phone ? undefined : t("This financial year")}>
          <p className="siteNote">{t("Not matched yet: the match with Form 26AS and GSTR-7 comes with the tax returns.")}</p>
          <Register
            name="taxes"
            narrow={1023}
            empty="No client cut tax this year"
            rows={d.rows}
            keyOf={(r) => r.no + "-" + r.kind + "-" + r.where}
            columns={[
              ["Bill", (r) => r.no],
              ["Client", (r) => r.client],
              ["Deduction", (r) => t(adviceKinds[r.kind])],
              ["Date", (r) => day(r.on)],
              ["Quarter of the year", (r) => r.quarter],
              ["Source", from],
              ["Amount", (r) => <b>{money(r.amountPaise)}</b>, true],
            ]}
            phoneRow={(r) => <PhoneLine title={r.no} small={[t(adviceKinds[r.kind]) + " · " + r.quarter, day(r.on) + " · " + from(r), r.client]} amount={money(r.amountPaise)} />}
            t={t}
          />
        </DeskSection>
      </section>
    </div>
  );
}
