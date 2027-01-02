// The deductions of one bill (ERP-135), on the bill itself and on the page of the
// deductions: each line with its basis, its source and its working in words, and what the
// client is expected to take besides. The server fills every line in; nothing is typed.
import { HandCoins, Percent } from "lucide-react";
import { clientDeductionKinds, deductionKinds } from "../../../shared/bill";
import { clientDeductionStates, deductionSources, decisionWords, taxKinds, workingOf } from "../../../shared/billDeductions";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { money } from "./bookParts";
import "./deductions.css";
export const percent = (bp) => (bp / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 }) + " %";
const signed = (l) => (l.sign < 0 ? "− " : "+ ") + money(l.amountPaise),
  sourceOf = (l, t) => [t(deductionSources[l.source] ?? ""), l.sourceNo].filter(Boolean).join(" · "),
  adviser = (l, t) => taxKinds.includes(l.kind) && t("Confirm with the tax adviser"),
  basisOf = (l) => (l.bp ? percent(l.bp) : "—");
// A table where there is room, rows on a phone. The first column is a heading.
// columns: [heading, cell(row), isFigure]; `narrow` is the widest screen that gets rows.
export function Register({ name, columns, rows, keyOf, phoneRow, empty, narrow = 767, t }) {
  const phone = usePhone(narrow);
  if (!rows.length)
    return (
      <p className="siteNote" role="status">
        {t(empty)}
      </p>
    );
  return phone ? (
    <ul className="bookDays cbLines" data-register={name}>
      {rows.map((r) => (
        <li key={keyOf(r)} data-row={keyOf(r)}>
          {phoneRow(r)}
        </li>
      ))}
    </ul>
  ) : (
    <div className="rfiTable cbTable" data-register={name}>
      <table>
        <thead>
          <tr>
            {columns.map(([label, , figure]) => (
              <th key={label} className={figure ? "bookNumber" : undefined}>
                {t(label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={keyOf(r)} data-row={keyOf(r)}>
              {columns.map(([label, cell, figure], i) =>
                i ? (
                  <td key={label} className={figure ? "bookNumber" : undefined}>
                    {cell(r)}
                  </td>
                ) : (
                  <th key={label} scope="row">
                    {cell(r)}
                  </th>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export const PhoneLine = ({ title, small, amount, state = null }) => (
  <>
    <span>
      <b>{title}</b>
      {small.filter(Boolean).map((x, i) => (
        <small key={i}>{x}</small>
      ))}
    </span>
    <span className="bookFigure">
      <b>{amount}</b>
      {state}
    </span>
  </>
);
// d: { grossPaise, deductions, netPaise, notes, expected }, as a bill and its preview say it.
export function Deductions({ view: d, title = null, before = null, t }) {
  const lines = d.deductions.map((l, n) => ({ ...l, n }));
  return (
    <section className="siteCard" data-deductions={lines.length}>
      <DeskSection title={title ?? t("Deductions and net")} icon={Percent} count={lines.length}>
        {before}
        <p className="bookSum cbGross">
          <span>{t("Gross of this bill")}</span>
          <span>{money(d.grossPaise)}</span>
        </p>
        <Register
          name="deductions"
          empty="Nothing is deducted from this bill"
          rows={lines}
          keyOf={(l) => l.kind + (l.sourceId ?? "") + (l.days ?? "")}
          columns={[
            ["Kind", (l) => t(deductionKinds[l.kind])],
            ["Basis", basisOf, true],
            ["Amount", signed, true],
            [
              "Source",
              (l) => (
                <>
                  {sourceOf(l, t)}
                  {adviser(l, t) && <small>{adviser(l, t)}</small>}
                </>
              ),
            ],
            ["Working", (l) => workingOf(l, t)],
          ]}
          phoneRow={(l) => (
            <PhoneLine title={t(deductionKinds[l.kind])} small={[workingOf(l, t), [sourceOf(l, t), adviser(l, t)].filter(Boolean).join(" · ")]} amount={signed(l)} />
          )}
          t={t}
        />
        <p className="bookSum" data-net={d.netPaise ?? ""}>
          <span>{t("Net of this bill")}</span>
          <span>{money(d.netPaise)}</span>
        </p>
        {d.notes?.length > 0 && (
          <ul className="cbNotes" data-notes={d.notes.length}>
            {d.notes.map((x) => (
              <li key={x.kind}>
                <b>{t(deductionKinds[x.kind])}</b>
                <span>{t(x.reason)}</span>
              </li>
            ))}
          </ul>
        )}
      </DeskSection>
    </section>
  );
}
export const DeductionState = ({ d, t }) => (
  <span className="siteState" data-state={d.state} data-tone={d.decision === "OUR_COST" ? "good" : undefined}>
    {t(d.decision ? decisionWords[d.decision] : clientDeductionStates[d.state])}
  </span>
);
// A group of its own: the client names these, they are no deduction of ours.
export const Expected = ({ rows, t }) =>
  rows?.length > 0 && (
    <section className="siteCard" data-expected={rows.length}>
      <DeskSection title={t("Expected client deductions")} icon={HandCoins} count={rows.length}>
        <Register
          name="expected"
          empty=""
          rows={rows}
          keyOf={(d) => d.reference}
          columns={[
            ["Item", (d) => [d.sourceNo, t(clientDeductionKinds[d.kind])].filter(Boolean).join(" · ")],
            ["What for", (d) => d.description],
            ["Amount", (d) => money(d.amountPaise), true],
            ["State", (d) => <ExpectedWord d={d} t={t} />],
          ]}
          phoneRow={(d) => (
            <PhoneLine
              title={[d.sourceNo, t(clientDeductionKinds[d.kind])].filter(Boolean).join(" · ")}
              small={[d.description]}
              amount={money(d.amountPaise)}
              state={<ExpectedWord d={d} t={t} />}
            />
          )}
          t={t}
        />
      </DeskSection>
    </section>
  );
const ExpectedWord = ({ d, t }) => (
  <span className="siteState" data-state={d.state}>
    {d.state === "EXPECTED" && d.bill ? t("Expected on {bill}").replace("{bill}", d.bill) : t(clientDeductionStates[d.state])}
  </span>
);
