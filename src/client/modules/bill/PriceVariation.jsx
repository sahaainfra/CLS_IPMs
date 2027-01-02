// Price variation (ERP-136): the formula of the contract, the statements of each period with
// what the subcontractors got beside them, and the one table of the indices that the client's
// statement and the subcontractors' bills both read. The server works every figure out.
import { useState } from "react";
import { Calculator, FileSpreadsheet, HandCoins, Plus, Sigma, TrendingUp } from "lucide-react";
import { billsPath } from "../../../shared/bill";
import { priceCycles, pricePath, priceValues, statementTones, statementWords } from "../../../shared/billPrice";
import { termsPath } from "../../../shared/billTermPaths.js";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { LinkButton } from "../qa/rfiParts";
import { EntryForm, FilePick, useSend } from "../qa/testParts";
import { Facts } from "../site/deskParts";
import { milliOf, money, monthName, plain } from "./bookParts";
import { percent, PhoneLine, Register } from "./deductionParts";
import { index, PriceHead, priceText, Shell, Wait, waitText } from "./priceParts";
import { Tiles, uploadPaper } from "./raParts";
const shortOf = (reference) => reference.split("/").at(-1);
export default function PriceVariationPage({ actor, go, route, scope }) {
  const t = priceText(actor.language),
    project = scope && scope !== "all" ? scope : "",
    [version, bump] = useState(0),
    { data, error } = useServerData(true, "bill/escalation-statements", "", { projectId: project || "all" }, String(version), true),
    p = data?.projects.find((x) => x.projectId === route.q) ?? data?.projects.find((x) => x.statements.some((s) => s.billId === route.id)) ?? data?.projects[0];
  return (
    <div className="sitePage bookPage cbPage pvPage">
      <PriceHead
        {...{ go, scope, t }}
        path={pricePath}
        projects={project ? [] : data?.projects}
        picked={project ? "" : p?.projectId}
        pick={(q) => go(pricePath, "All", "", scope, { q })}
      />
      {p ? <Variation key={p.projectId} {...{ actor, go, t }} d={p} id={route.id} refresh={() => bump((n) => n + 1)} /> : <Wait error={error} t={t} />}
    </div>
  );
}
const StatementWord = ({ s, language, t }) => (
  <span className="siteState" data-state={s.word} data-tone={statementTones[s.word] === "good" ? "good" : undefined}>
    {s.word === "WAITING" && s.waiting.length ? waitText(s.waiting[0], t, language) : t(statementWords[s.word])}
  </span>
);
function Variation({ actor, d, id, go, refresh, t }) {
  const [form, open] = useState(null),
    { busy, run, error } = useSend(t),
    phone = usePhone(),
    f = d.formula,
    lang = actor.language,
    month = (m) => monthName(m, lang),
    period = (s) => (s.from.slice(0, 7) === s.to.slice(0, 7) ? month(s.from.slice(0, 7)) : month(s.from.slice(0, 7)) + " – " + month(s.to.slice(0, 7))),
    span = (s) => period({ from: s.periodFrom, to: s.periodTo }),
    done = () => (open(null), refresh());
  if (!f)
    return (
      <Shell t={t}>
        <section className="siteCard">
          <p className="siteNote" role="status">
            {t("The contract has no price variation")}
          </p>
        </section>
      </Shell>
    );
  return (
    <Shell
      t={t}
      data-price={d.projectId}
      buttons={[
        d.can.make && (
          <button
            key="make"
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => run((send) => send("bill/escalation-statements", { projectId: d.projectId }), refresh)}
          >
            <Calculator size={16} aria-hidden="true" />
            {phone ? t("New statement") : t("Make the statement of {period}").replace("{period}", period(d.next))}
          </button>
        ),
        d.can.enter && (
          <button key="index" type="button" onClick={() => open({})}>
            <Plus size={16} aria-hidden="true" />
            {t("Enter an index")}
          </button>
        ),
      ]}
    >
      {error}
      <Formula {...{ d, f, month, period, go, t }} />
      <Statements {...{ d, id, lang, span, month, go, busy, run, refresh, t }} />
      <Indices {...{ d, month, busy, run, refresh, t }} change={open} />
      {form && <IndexForm {...{ actor, d, t, done }} row={form} close={() => open(null)} />}
    </Shell>
  );
}
function Formula({ d, f, month, period, go, t }) {
  const base = (c) => d.indices.find((i) => i.name === c.index && i.month === f.baseMonth)?.valueMilli,
    total = f.components.reduce((n, c) => n + c.bp, 0);
  return (
    <section className="siteCard" data-formula={total}>
      <DeskSection title={t("Formula of the contract")} icon={Sigma} count={f.components.length}>
        <Facts
          rows={[
            [t("Contract"), d.contractNo],
            [t("Basis"), f.basis],
            [t("Base month"), f.baseMonth ? month(f.baseMonth) : t("Not entered yet")],
            [t("Statement"), t(f.cycle ? priceCycles[f.cycle] : "Not entered yet")],
            [t("Next statement"), d.next && period(d.next)],
            [t("Value of the work from"), t(f.value ? priceValues[f.value] : "Not entered yet")],
            [t("Parts"), f.parts.map((p) => p.part).join(", ")],
          ]}
        />
        <Register
          name="components"
          empty="The terms have no formula with its indices"
          rows={f.components}
          keyOf={(c) => c.name}
          columns={[
            ["Component", (c) => c.name],
            ["Share", (c) => percent(c.bp), true],
            ["Index", (c) => c.index ?? t("Not entered yet")],
            ["Base index", (c) => index(base(c)), true],
          ]}
          phoneRow={(c) => (
            <PhoneLine title={c.name} small={[c.index ?? t("Not entered yet"), t("Base index") + " " + index(base(c))]} amount={percent(c.bp)} />
          )}
          t={t}
        />
        {f.components.length > 0 && (
          <p className="bookSum" data-shares={total}>
            <span>{t("Total of the shares")}</span>
            <span>{percent(total)}</span>
          </p>
        )}
        <div className="siteButtons">
          <LinkButton onClick={() => go(termsPath, "All", "", d.projectId)}>{t("Open the billing terms")}</LinkButton>
        </div>
      </DeskSection>
    </section>
  );
}
// ---------- the statements ----------
function Statements({ d, id, lang, span, month, go, busy, run, refresh, t }) {
  const [picked, pick] = useState(""),
    s = d.statements.find((x) => x.billId === (picked || id)) ?? d.statements[0],
    beside = d.statements.some((x) => x.down),
    name = (x) => (
      <button type="button" className="siteView" aria-pressed={x === s} onClick={() => pick(x.billId)}>
        {shortOf(x.reference)}
        {x.revision ? " Rev " + x.revision : ""}
      </button>
    );
  return (
    <>
      <section className="siteCard" data-statements={d.statements.length}>
        <DeskSection title={t("Statements")} icon={FileSpreadsheet} count={d.statements.length}>
          <Register
            name="statements"
            empty="No statement is made yet"
            rows={d.statements}
            keyOf={(x) => shortOf(x.reference)}
            columns={[
              ["Statement", name],
              ["Period", span],
              ["Value of the work", (x) => money(x.valuePaise), true],
              ["Amount", (x) => (x.word === "WAITING" ? "—" : money(x.amountPaise)), true],
              ["Certified", (x) => money(x.certifiedPaise), true],
              ...(beside ? [["To subcontractors", (x) => money(x.downPaise), true]] : []),
              ["State", (x) => <StatementWord s={x} language={lang} t={t} />],
            ]}
            phoneRow={(x) => (
              <PhoneLine
                title={name(x)}
                small={[span(x), x.receivedOn && t("Received on") + " " + fullDate(x.receivedOn)]}
                amount={x.word === "WAITING" ? "—" : money(x.certifiedPaise ?? x.amountPaise)}
                state={<StatementWord s={x} language={lang} t={t} />}
              />
            )}
            t={t}
          />
        </DeskSection>
      </section>
      {s && <Statement key={s.billId + s.version} {...{ s, d, lang, span, month, go, busy, run, refresh, t }} />}
    </>
  );
}
function Statement({ s, d, lang, span, month, go, busy, run, refresh, t }) {
  const w = s.working,
    known = !s.waiting.length && !!w,
    draft = s.state === "DRAFT" && d.can.enter;
  return (
    <section className="siteCard" data-statement={shortOf(s.reference)} data-word={s.word}>
      <DeskSection title={shortOf(s.reference) + " · " + span(s)} icon={Calculator}>
        {s.waiting.length > 0 && (
          <ul className="siteWarn pvWaits" data-waits={s.waiting.length}>
            {s.waiting.map((x, i) => (
              <li key={i}>
                <b>{waitText(x, t, lang)}</b>
                {x.names && <span>{x.names.join(", ")}</span>}
              </li>
            ))}
          </ul>
        )}
        <Tiles
          list={[
            [t("Value of the work"), money(s.valuePaise)],
            [t("Price variation"), s.word === "WAITING" ? "—" : money(s.amountPaise)],
            [t("Certified"), money(s.certifiedPaise)],
            ...(s.down ? [[t("To subcontractors"), money(s.downPaise)]] : []),
          ]}
        />
        <Facts
          rows={[
            [t("Made by"), s.madeBy],
            [t("Certified on"), s.certifiedOn && fullDate(s.certifiedOn)],
            [t("Received on"), s.receivedOn && fullDate(s.receivedOn)],
            [t("Bills of work"), w?.bills.map((b) => shortOf(b.reference)).join(", ")],
            [t("Note"), !w && s.note ? t(s.note) : null],
          ]}
        />
        {w?.components.length > 0 && (
          <Register
            name="working"
            empty=""
            rows={w.components}
            keyOf={(c) => c.name}
            columns={[
              ["Component", (c) => c.name],
              ["Share", (c) => percent(c.bp), true],
              ["Base", (c) => index(c.baseMilli), true],
              ...w.components[0].months.map((m, i) => [month(m.month), (c) => index(c.months[i].valueMilli), true]),
              ["Amount", (c) => money(c.amountPaise), true],
            ]}
            phoneRow={(c) => (
              <PhoneLine
                title={c.name + " · " + percent(c.bp)}
                small={[t("Base") + " " + index(c.baseMilli), c.months.map((m) => month(m.month) + " " + index(m.valueMilli)).join(" · ")]}
                amount={money(c.amountPaise)}
              />
            )}
            t={t}
          />
        )}
        {known && (
          <p className="bookSum" data-amount={s.amountPaise}>
            <span>{t("Price variation")}</span>
            <span>{money(s.amountPaise)}</span>
          </p>
        )}
        <div className="siteButtons">
          {draft && (
            <button
              type="button"
              disabled={busy}
              onClick={() => run((send) => send("bill/escalation-statements", { projectId: d.projectId, billId: s.billId }), refresh)}
            >
              {t("Work out again")}
            </button>
          )}
          <LinkButton onClick={() => go(billsPath, "All", s.billId, d.projectId)}>{t("Open the bill")}</LinkButton>
        </div>
      </DeskSection>
      {s.down?.length > 0 && (
        <DeskSection title={t("Price variation of the subcontractors")} icon={HandCoins} count={s.down.length}>
          <Register
            name="down"
            empty=""
            rows={s.down}
            keyOf={(x) => x.bill + x.month}
            columns={[
              ["Subcontractor", (x) => x.firm],
              ["Work order", (x) => x.workOrder],
              ["Bill", (x) => x.bill],
              ["Month", (x) => month(x.month)],
              ["Amount", (x) => money(x.amountPaise), true],
            ]}
            phoneRow={(x) => <PhoneLine title={x.firm} small={[x.workOrder + " · " + x.bill, month(x.month)]} amount={money(x.amountPaise)} />}
            t={t}
          />
          {known && (
            <p className="bookSum" data-margin={(s.certifiedPaise ?? s.amountPaise) - s.downPaise}>
              <span>{t("Stays with us")}</span>
              <span>{money((s.certifiedPaise ?? s.amountPaise) - s.downPaise)}</span>
            </p>
          )}
        </DeskSection>
      )}
    </section>
  );
}
// ---------- the indices ----------
function Indices({ d, month, busy, run, refresh, change, t }) {
  const rows = [...d.indices].reverse(),
    source = (i) =>
      i.file ? (
        <a className="siteView" href={i.file.url} target="_blank" rel="noreferrer">
          {i.source}
        </a>
      ) : (
        i.source
      ),
    state = (i) =>
      i.checkedAt ? (
        <span className="siteState" data-state="CHECKED" data-tone="good">
          {t("Checked")}
        </span>
      ) : i.canCheck ? (
        <button
          type="button"
          className="siteView"
          disabled={busy}
          onClick={() => run((send) => send(`bill/price-indices/${i.id}/check`, { projectId: d.projectId }), refresh)}
        >
          {t("Mark as checked")}
        </button>
      ) : d.can.enter ? (
        <button type="button" className="siteView" onClick={() => change(i)}>
          {t("Waits for its check")}
        </button>
      ) : (
        <span className="siteState">{t("Waits for its check")}</span>
      );
  return (
    <section className="siteCard" data-indices={rows.length}>
      <DeskSection title={t("Index table")} icon={TrendingUp} count={rows.length}>
        <p className="siteNote">{t("Entered once for each month. The subcontractors' price variation reads the same table.")}</p>
        <Register
          name="indices"
          empty="No index is entered yet"
          rows={rows}
          keyOf={(i) => i.name + " " + i.month}
          columns={[
            ["Month", (i) => month(i.month)],
            ["Index", (i) => i.name],
            ["Value", (i) => index(i.valueMilli), true],
            ["Source", source],
            ["Entered by", (i) => i.enteredBy],
            ["State", state],
          ]}
          phoneRow={(i) => (
            <PhoneLine title={i.name + " · " + month(i.month)} small={[source(i), i.enteredBy]} amount={index(i.valueMilli)} state={state(i)} />
          )}
          t={t}
        />
      </DeskSection>
    </section>
  );
}
function IndexForm({ actor, d, row, close, done, t }) {
  const [files, change] = useState([]);
  return (
    <EntryForm
      title={t("Enter an index") + " · " + d.projectName}
      {...{ close, done, t }}
      save={async (v, send) =>
        send("bill/price-indices", {
          projectId: d.projectId,
          name: v.name,
          month: v.month,
          valueMilli: milliOf(v.value),
          source: v.source,
          fileId: await uploadPaper(actor, files, d.projectId),
        })
      }
    >
      <label>
        {t("Index")}
        {d.names.length ? (
          <select name="name" defaultValue={row.name ?? d.names[0]}>
            {[...new Set([...d.names, ...(row.name ? [row.name] : [])])].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        ) : (
          <input name="name" required maxLength={120} defaultValue={row.name} />
        )}
      </label>
      <div className="sitePair">
        <label>
          {t("Month")}
          <input name="month" type="month" required defaultValue={row.month} />
        </label>
        <label>
          {t("Value of the index")}
          <input name="value" type="number" inputMode="decimal" min="0.001" step="0.001" required defaultValue={plain(row.valueMilli)} />
        </label>
      </div>
      <label>
        {t("Source document")}
        <input name="source" required maxLength={200} defaultValue={row.source} />
      </label>
      <FilePick {...{ actor, files, change, t }} projectId={d.projectId} label="Document" many={false} />
      <p className="siteNote">{t("Another person compares it with the paper before it counts.")}</p>
    </EntryForm>
  );
}
