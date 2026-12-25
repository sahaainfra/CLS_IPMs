import { budgetWords, notPaidWord } from "../../../shared/subcontracts";
import { cash } from "../../../shared/rupees";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { quantity } from "./words";
export const wordTone = {
  WITHIN: "Done",
  CLOSE: "Waiting",
  OVER: "Late",
  MISSING: "Late",
};
const amount = (n) => (n == null ? "—" : cash(n));
export const usedText = (bp) =>
  bp == null ? "—" : Number((bp / 100).toFixed(2)) + " %";
export const Word = ({ word, t }) => (
  <span className={"status " + (wordTone[word] ?? "")}>
    {t(budgetWords[word] ?? "—")}
  </span>
);
export const Used = ({ row }) => (
  <span className="subUsed">
    {usedText(row.usedBp)}
    <progress max="10000" value={Math.min(10000, row.usedBp ?? 0)} />
  </span>
);
const measuredText = (r) =>
  r.check
    ? quantity(r.check.measuredMilli) +
      " / " +
      quantity(r.check.budgetMilli) +
      " " +
      r.check.unit
    : "—";
// The same columns wherever a page sets subcontract work against its budget.
// `rights` leaves out what the person may not read.
export function BudgetComparisonTable({
  rows,
  totals = null,
  rights,
  t,
  selected = "",
  select,
  // What opens a row, or nothing when there is no page for it.
  open = (_) => null,
}) {
  const phone = usePhone(),
    { money, budget } = rights;
  const under = (label, n) =>
    !n ? null : (
      <small>
        {t(label)} {amount(n)}
      </small>
    );
  const pair = (n, label, below) => (
    <span className="subPair">
      {amount(n)}
      {under(label, below)}
    </span>
  );
  // On a desktop a figure that belongs to another stands under it, so that all
  // of them fit side by side.
  const figures = (r) =>
    phone
      ? [
          budget && ["Budget", amount(r.budgetPaise)],
          money && ["Work order value", amount(r.orderPaise)],
          money && ["Pending", amount(r.pendingPaise)],
          money && ["Forecast", amount(r.forecastPaise)],
          money && ["Measured", amount(r.measuredPaise)],
          money && ["Billed", amount(r.billedPaise)],
          money && ["Paid", t(notPaidWord)],
          money && ["Balance to bill", amount(r.balancePaise)],
          budget && ["Budget left", amount(r.leftPaise)],
        ]
      : [
          budget && ["Budget", pair(r.budgetPaise, "Left", r.leftPaise)],
          money && [
            "Work order value",
            pair(r.orderPaise, "Pending", r.pendingPaise),
          ],
          money && ["Forecast", amount(r.forecastPaise)],
          money && ["Measured", amount(r.measuredPaise)],
          money && ["Billed", amount(r.billedPaise)],
          money && ["Balance to bill", amount(r.balancePaise)],
        ];
  const parts = (r) =>
    [
      ...figures(r),
      !money && [
        "Ordered",
        r.check ? quantity(r.check.orderedMilli) + " " + r.check.unit : "—",
      ],
      !money && ["Measured / budget", measuredText(r)],
      budget && phone && ["Used", <Used key="u" row={r} />],
      [
        "Status",
        <span key="w" className="subPair">
          {r.word && <Word word={r.word} t={t} />}
          {budget && !phone && r.usedBp != null && (
            <small>
              {t("Used")} {usedText(r.usedBp)}
            </small>
          )}
        </span>,
      ],
    ].filter(Boolean);
  const sum = totals && {
    ...totals,
    id: "total",
    title: t("Total"),
    detail: "",
  };
  const all = sum ? [...rows, sum] : rows;
  if (!rows.length)
    return <p className="panel padBox">{t("No subcontract work here yet")}</p>;
  return (
    <div className="subCompare">
      <TreeTable
        columns={[t("Line"), ...parts(all[0]).map(([label]) => t(label))]}
        selected={selected}
        select={select}
        groups={[
          {
            id: "rows",
            label: "",
            flat: true,
            items: all.map((r) => {
              const own = parts(r).map(([, cell]) => cell);
              return {
                id: r.id,
                title: phone ? (
                  t(r.title)
                ) : (
                  <>
                    {t(r.title)}
                    <small>{r.detail}</small>
                  </>
                ),
                detail: [
                  r.detail,
                  budget && r.usedBp != null && usedText(r.usedBp),
                ]
                  .filter(Boolean)
                  .join(" · "),
                status: r.word ? t(budgetWords[r.word]) : "",
                tone: wordTone[r.word],
                cells: phone
                  ? [
                      ...own.slice(0, -1),
                      open(r) ? (
                        <button key="open" type="button" onClick={open(r)}>
                          {t("Open")}
                        </button>
                      ) : (
                        own.at(-1)
                      ),
                    ]
                  : own,
              };
            }),
          },
        ]}
      />
    </div>
  );
}
