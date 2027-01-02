// The plan beside the budget: planned to date against done, and the budget
// against committed and actual. A table on a wide card, a row for each line on a
// narrow one. Shared by the dashboard and the later pages of Site work; the rows
// are those of GET /site/work-comparison.
import { budgetWords } from "../../../../shared/subcontracts";
import { planWords } from "../../../../shared/siteHome";
import { cash } from "../../../../shared/rupees";
import { amount, quantity } from "../deskParts";
import { percent } from "./workHomeConfig";
import "./siteHome.css";

const planTone = { AHEAD: "good", ON_PLAN: "good", BEHIND: "wait" },
  budgetTone = { WITHIN: "good", CLOSE: "wait", OVER: "bad", MISSING: "bad" };
export const State = ({ tone = undefined, children }) => (
  <span className="homeState" data-tone={tone}>
    {children}
  </span>
);
export function PlanWord({ row, t }) {
  if (!row.planWord) return <State>{t("No baseline plan")}</State>;
  const off = Math.abs(row.behindMilli);
  return (
    <State tone={planTone[row.planWord]}>
      {t(planWords[row.planWord])}
      {row.planWord === "BEHIND" && " " + amount(off)}
    </State>
  );
}
export const BudgetWord = ({ word, t }) => (
  <State tone={budgetTone[word]}>{t(budgetWords[word] ?? "—")}</State>
);
export const Bar = ({ bp, label }) => (
  <span className="homeBar" role="img" aria-label={label}>
    <span style={{ width: Math.min(100, (bp ?? 0) / 100) + "%" }} />
  </span>
);
const monthName = (month) =>
  new Date(month + "-01T00:00:00Z").toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const money = (paise) => (paise == null ? "—" : cash(paise));

// `gang`: the month's cost of our gangs for each project, money only.
export function WorkComparisonTable({ rows, gang = [], seesMoney, names, t }) {
  if (!rows.length && !gang.length)
    return <p className="homeWords">{t("No work this month")}</p>;
  const line = (r) => (names.size > 1 ? names.get(r.projectId) + " · " : "") + r.wbs;
  return (
    <div className="workCompare">
      <table>
        <thead>
          <tr>
            <th scope="col">{t("Line")}</th>
            <th scope="col" className="num">{t("Planned to date")}</th>
            <th scope="col" className="num">{t("Done to date")}</th>
            <th scope="col">{t("Plan")}</th>
            {seesMoney && (
              <>
                <th scope="col" className="num">{t("Budget")}</th>
                <th scope="col" className="num">{t("Committed")}</th>
                <th scope="col" className="num">{t("Actual")}</th>
                <th scope="col" className="num">{t("Balance")}</th>
              </>
            )}
            <th scope="col">{t("Budget word")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-wbs={r.wbs}>
              <th scope="row">
                <b>{line(r)}</b>
                <small>{r.name}</small>
                <small>
                  {t("Budget quantity")} {quantity(r.budgetMilli, r.unit ?? "")}
                </small>
              </th>
              <td className="num">{amount(r.plannedMilli)}</td>
              <td className="num">
                {amount(r.doneMilli)}
                <Bar bp={r.doneBp} label={t("Done") + " " + percent(r.doneBp)} />
                <small>{percent(r.doneBp)}</small>
              </td>
              <td>
                <PlanWord row={r} t={t} />
              </td>
              {seesMoney && (
                <>
                  <td className="num">{money(r.budgetPaise)}</td>
                  <td className="num">
                    {money(r.committedPaise)}
                    {r.pendingPaise > 0 && (
                      <small>+ {cash(r.pendingPaise)} {t("pending")}</small>
                    )}
                  </td>
                  <td className="num">{money(r.actualPaise)}</td>
                  <td className="num">{money(r.balancePaise)}</td>
                </>
              )}
              <td>
                <BudgetWord word={r.budgetWord} t={t} />
                {seesMoney && r.usedBp != null && <small>{percent(r.usedBp)}</small>}
              </td>
            </tr>
          ))}
          {gang.map((g) => (
            <tr key={"gang-" + g.projectId} data-gang={g.projectId}>
              <th scope="row">
                <b>{t("Our gang labour")}</b>
                <small>{names.size > 1 ? names.get(g.projectId) : monthName(g.month)}</small>
              </th>
              <td />
              <td />
              <td />
              {seesMoney && (
                <>
                  <td className="num">{money(g.budgetPaise)}</td>
                  <td />
                  <td className="num">{money(g.actualPaise)}</td>
                  <td className="num">{money(g.balancePaise)}</td>
                </>
              )}
              <td>
                <BudgetWord word={g.budgetWord} t={t} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul>
        {rows.map((r) => (
          <li key={r.id} data-wbs={r.wbs}>
            <div className="homeTop">
              <b>{line(r)}</b>
              <PlanWord row={r} t={t} />
            </div>
            <small>{r.name}</small>
            <Bar bp={r.doneBp} label={t("Done") + " " + percent(r.doneBp)} />
            <small>
              {t("Done to date")}{" "}
              {t("{done} of {total}", {
                done: amount(r.doneMilli),
                total: quantity(r.budgetMilli, r.unit ?? ""),
              })}{" "}
              · {percent(r.doneBp)}
            </small>
            <small>
              {t("Planned to date")} {quantity(r.plannedMilli, r.unit ?? "")}
            </small>
            {seesMoney && r.budgetPaise != null && (
              <small>
                {t("Budget")} {cash(r.budgetPaise)} · {t("Committed")}{" "}
                {money(r.committedPaise)} · {t("Actual")} {money(r.actualPaise)} ·{" "}
                {t("Balance")} {money(r.balancePaise)}
              </small>
            )}
            <BudgetWord word={r.budgetWord} t={t} />
          </li>
        ))}
        {gang.map((g) => (
          <li key={"gang-" + g.projectId} data-gang={g.projectId}>
            <div className="homeTop">
              <b>{t("Our gang labour")}{names.size > 1 ? " · " + names.get(g.projectId) : ""}</b>
              <BudgetWord word={g.budgetWord} t={t} />
            </div>
            {seesMoney && (
              <small>
                {t("Budget")} {money(g.budgetPaise)} · {t("Actual")} {money(g.actualPaise)} · {t("Balance")}{" "}
                {money(g.balancePaise)}
              </small>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// The same done quantities by activity or by place.
export function ByList({ rows, t, names }) {
  if (!rows.length)
    return <p className="homeWords">{t("No work this month")}</p>;
  return (
    <ul className="homeRows">
      {rows.map((r) => (
        <li key={r.id}>
          <div className="homeLine">
            <span>
              <b>{r.before ? t("Certified before the ERP") : r.label || t("No place given")}</b>
              <small>{(names.size > 1 ? names.get(r.projectId) + " · " : "") + r.wbs}</small>
            </span>
            <span className="homeSide">{quantity(r.doneMilli, r.unit ?? "")}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
