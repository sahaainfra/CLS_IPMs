// The use of cement, steel and bitumen against the theory, before each bill (ERP-136): what
// the billed items should have taken, what Stores gave out, the difference against the limit
// of the contract, and behind it the items and the months. Nothing is deducted here.
import { useState } from "react";
import { ClipboardCheck, History, Layers, PackageSearch } from "lucide-react";
import { consumptionPath, consumptionTones, consumptionWords } from "../../../shared/billPrice";
import { fullDate } from "../../../shared/longDate";
import { reconsPath } from "../../../shared/stores";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { LinkButton } from "../qa/rfiParts";
import { EntryForm, useSend } from "../qa/testParts";
import { Facts } from "../site/deskParts";
import { money, monthName, much } from "./bookParts";
import { PhoneLine, Register } from "./deductionParts";
import { PriceHead, priceText, Shell, Wait } from "./priceParts";
import { Tiles } from "./raParts";
const signed = (bp) => (bp == null ? "—" : (bp > 0 ? "+" : bp < 0 ? "−" : "") + (Math.abs(bp) / 100).toFixed(2) + " %"),
  limitOf = (m) =>
    m.plusBp === m.minusBp
      ? "±" + m.plusBp / 100 + " %"
      : [m.plusBp && "+" + m.plusBp / 100 + " %", m.minusBp && "−" + m.minusBp / 100 + " %"].filter(Boolean).join(", "),
  shortOf = (reference) => reference.split("/").at(-1);
export default function ConsumptionPage({ actor, go, route, scope }) {
  const t = priceText(actor.language),
    project = scope && scope !== "all" ? scope : "",
    [version, bump] = useState(0),
    { data, error } = useServerData(true, "bill/consumption", "", { projectId: project || "all" }, String(version), true),
    p = data?.projects.find((x) => x.projectId === route.q) ?? data?.projects.find((x) => x.on) ?? data?.projects[0];
  return (
    <div className="sitePage bookPage cbPage pvPage">
      <PriceHead
        {...{ go, scope, t }}
        path={consumptionPath}
        projects={project ? [] : data?.projects}
        picked={project ? "" : p?.projectId}
        pick={(q) => go(consumptionPath, "All", "", scope, { q })}
      />
      {p ? <Checks key={p.projectId} {...{ actor, go, t }} d={p} refresh={() => bump((n) => n + 1)} /> : <Wait error={error} t={t} />}
    </div>
  );
}
// Above the limit by 37.440 t
const Word = ({ m, t }) => (
  <span className="siteState" data-state={m.word} data-tone={consumptionTones[m.word]}>
    {t(consumptionWords[m.word])}
    {m.beyondMilli > 0 && " " + t("by {quantity}").replace("{quantity}", much(m.beyondMilli, m.unit))}
  </span>
);
function Checks({ actor, d, go, refresh, t }) {
  const [form, open] = useState(null),
    { busy, run, error } = useSend(t),
    month = (m) => monthName(m, actor.language),
    groups = [...new Set(d.checks.map((c) => c.reference))].map((no) => d.checks.filter((c) => c.reference === no));
  if (!d.on)
    return (
      <Shell t={t}>
        <section className="siteCard">
          <p className="siteNote" role="status">
            {t("The contract has no limit for the consumption of a material")}
          </p>
        </section>
      </Shell>
    );
  return (
    <Shell
      t={t}
      data-consumption={d.projectId}
      buttons={[
        d.can.check && d.bill && (
          <button
            key="check"
            type="button"
            className="primary"
            disabled={busy || d.now.some((m) => m.word === "NOT_KNOWN")}
            onClick={() => run((send) => send("bill/consumption", { projectId: d.projectId, billId: d.bill.id }), refresh)}
          >
            <ClipboardCheck size={16} aria-hidden="true" />
            {t(d.bill.checked ? "Check {bill} again" : "Save the check of {bill}").replace("{bill}", shortOf(d.bill.reference))}
          </button>
        ),
      ]}
    >
      {error}
      {groups.map((rows, i) => (
        <Saved key={rows[0].reference} {...{ rows, d, month, go, busy, run, refresh, t }} first={!i} explain={open} />
      ))}
      <section className="siteCard" data-now={d.bill?.reference ?? ""}>
        <DeskSection title={d.bill ? t("Up to {bill}").replace("{bill}", shortOf(d.bill.reference)) : t("Up to today")} icon={PackageSearch} count={d.now.length}>
          <p className="siteNote">{t("Worked out now from the bills and the records of Stores. The check of a bill keeps it.")}</p>
          <Uses name="now" rows={d.now} t={t} />
          {d.now.map((m) => (
            <Behind key={m.material} {...{ m, month, t }} />
          ))}
        </DeskSection>
      </section>
      {d.rule && (
        <section className="siteCard">
          <DeskSection title={t("Rule of the contract beyond the limit")} icon={Layers}>
            <p>{d.rule}</p>
          </DeskSection>
        </section>
      )}
      {form && (
        <EntryForm
          title={t("Explain to the client") + " · " + form.material}
          {...{ t }}
          close={() => open(null)}
          done={() => (open(null), refresh())}
          save={(v, send) => send(`bill/consumption-checks/${form.id}/explain`, { explanation: v.explanation })}
        >
          <label>
            {t("Why the use is beyond the limit")}
            <textarea name="explanation" rows={4} required minLength={10} maxLength={1000} defaultValue={form.explanation ?? ""} />
          </label>
        </EntryForm>
      )}
    </Shell>
  );
}
// Every material with its theory, its use and the word, as a table or as cards.
const Uses = ({ name, rows, t }) => (
  <Register
    name={name}
    empty="The contract has no limit for the consumption of a material"
    rows={rows}
    keyOf={(m) => m.material}
    columns={[
      ["Material", (m) => m.material],
      ["Theory", (m) => much(m.theoreticalMilli, m.unit), true],
      ["Used", (m) => much(m.actualMilli, m.unit), true],
      ["Difference", (m) => much(m.differenceMilli, m.unit), true],
      ["%", (m) => signed(m.bp), true],
      ["Limit", limitOf, true],
      ["State", (m) => <Word m={m} t={t} />],
    ]}
    phoneRow={(m) => (
      <PhoneLine
        title={m.material + " · " + limitOf(m)}
        small={[t("Theory") + " " + much(m.theoreticalMilli, m.unit), t("Used") + " " + much(m.actualMilli, m.unit)]}
        amount={signed(m.bp)}
        state={<Word m={m} t={t} />}
      />
    )}
    t={t}
  />
);
function Saved({ rows, d, first, month, go, busy, run, refresh, explain, t }) {
  const one = rows[0];
  return (
    <section className="siteCard" data-check={one.reference}>
      <DeskSection
        title={one.reference + (one.bill ? " · " + shortOf(one.bill) : "") + " · " + fullDate(one.on)}
        icon={first ? ClipboardCheck : History}
        count={rows.length}
      >
        <Uses name={one.reference} rows={rows} t={t} />
        {rows
          .filter((m) => m.word !== "WITHIN")
          .map((m) => (
            <div key={m.id} className="pvBeyond" data-beyond={m.material}>
              <h4>
                {m.material} · {t(consumptionWords[m.word])}
              </h4>
              {m.word === "ABOVE" && (
                <Tiles
                  list={[
                    [t("Our wastage"), much(m.beyondMilli, m.unit), "bad"],
                    [t("Rate"), m.ratePaise == null ? "—" : money(m.ratePaise) + " / " + m.unit],
                    [t("Value above the limit"), money(m.beyondPaise), "bad"],
                  ]}
                />
              )}
              <Facts
                rows={[
                  [t("Our explanation"), m.explanation && m.explanation + (m.explainedBy ? " · " + m.explainedBy : "")],
                  ...m.subcontractors.map((o) => [
                    [o.firm, o.workOrder].filter(Boolean).join(" · "),
                    o.recon ? (
                      t("Its share is in {number}").replace("{number}", o.recon)
                    ) : d.can.recon ? (
                      <button
                        type="button"
                        className="siteView"
                        disabled={busy}
                        onClick={() => run((send) => send(`bill/consumption-checks/${m.id}/reconcile`, { workOrderId: o.workOrderId }), refresh)}
                      >
                        {t("Start its reconciliation")}
                      </button>
                    ) : (
                      t("Its reconciliation is not made yet")
                    ),
                  ]),
                ]}
              />
              <div className="siteButtons">
                {d.can.check && (
                  <button type="button" onClick={() => explain(m)}>
                    {t("Explain to the client")}
                  </button>
                )}
                {m.word === "ABOVE" && <LinkButton onClick={() => go(reconsPath, "All", "", d.projectId)}>{t("Open the stores reconciliation")}</LinkButton>}
              </div>
            </div>
          ))}
        {rows.map((m) => (
          <Behind key={m.id} {...{ m, month, t }} />
        ))}
      </DeskSection>
    </section>
  );
}
// Behind a figure: what was there at the last check, each item and each month.
function Behind({ m, month, t }) {
  const phone = usePhone(),
    missing = m.missing ?? [];
  if (!m.items.length && !m.months.length && !missing.length && !m.why) return null;
  return (
    <details className="pvBehind" open={!phone && !!m.why} data-behind={m.material}>
      <summary>
        {m.material} · {t("items and months")}
      </summary>
      {m.why && (
        <p className="siteNote" role="note">
          {t(m.why)}
          {missing.length > 0 && ": " + missing.map((x) => x.code + " " + x.description).join("; ")}
        </p>
      )}
      {m.after && (
        <Facts
          rows={[
            [t("Goes on from"), m.after.reference + " · " + fullDate(m.after.on)],
            [t("Theory"), much(m.after.theoreticalMilli, m.unit)],
            [t("Used"), much(m.after.actualMilli, m.unit)],
          ]}
        />
      )}
      {m.items.length > 0 && (
        <Register
          name={m.material + "-items"}
          empty=""
          rows={m.items}
          keyOf={(i) => i.code}
          columns={[
            ["Item", (i) => i.code + " · " + i.description],
            ["Billed since", (i) => much(i.doneMilli, i.unit), true],
            ["In one unit", (i) => much(i.normMilli, m.unit), true],
            ["From", (i) => t(i.from === "CONTRACT" ? "Contract" : "Norm of the estimate")],
            ["Theory", (i) => much(i.theoreticalMilli, m.unit), true],
          ]}
          phoneRow={(i) => (
            <PhoneLine title={i.code + " · " + i.description} small={[much(i.doneMilli, i.unit) + " × " + much(i.normMilli, m.unit)]} amount={much(i.theoreticalMilli, m.unit)} />
          )}
          t={t}
        />
      )}
      {m.months.length > 0 && (
        <Register
          name={m.material + "-months"}
          empty=""
          rows={m.months}
          keyOf={(x) => x.month}
          columns={[
            ["Month", (x) => month(x.month)],
            ["Theory", (x) => much(x.theoreticalMilli, m.unit), true],
            ["Used", (x) => much(x.actualMilli, m.unit), true],
          ]}
          phoneRow={(x) => <PhoneLine title={month(x.month)} small={[t("Theory") + " " + much(x.theoreticalMilli, m.unit)]} amount={much(x.actualMilli, m.unit)} />}
          t={t}
        />
      )}
    </details>
  );
}
