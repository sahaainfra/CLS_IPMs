import { cash } from "../../../../shared/rupees";
import { planWords } from "../../../../shared/billHome";
import { percent } from "./homeConfig";
import { State } from "./homeParts";
// Sale value and billing plan against billed, certified and received, a row for
// each project and one for all of them. The rows are those of
// GET /bill/billing-comparison. A wide card shows a table, a narrow one the pairs.
const tones = { AHEAD: "good", ON_PLAN: "good", BEHIND: "wait" };
export const PlanWord = ({ word, t }) =>
  word ? <State tone={tones[word]}>{t(planWords[word])}</State> : <State>{t("No billing plan yet")}</State>;
const Bar = ({ bp, label }) => (
  <span className="billBar" role="img" aria-label={label}>
    <span style={{ width: Math.min(100, (bp ?? 0) / 100) + "%" }} />
  </span>
);
const against = (r, t) =>
  r.againstPlanPaise == null
    ? "—"
    : (r.againstPlanPaise < 0 ? t("Behind") : t("Ahead")) + " " + cash(Math.abs(r.againstPlanPaise));
export function BillingComparisonTable({ rows, total = null, t }) {
  const all = total && rows.length > 1 ? [...rows, { ...total, projectId: "total", name: t("All projects") }] : rows,
    pairs = (r) => [
      ["Sale value", cash(r.salePaise), "Balance to bill", cash(r.balancePaise)],
      ["Plan to date", r.planPaise == null ? "—" : cash(r.planPaise), "Against the plan", against(r, t)],
      ["Billed", cash(r.billedPaise), "Of the sale value", percent(r.billedBp)],
      ["Certified", cash(r.certifiedPaise)],
      ["Received", cash(r.receivedPaise)],
    ];
  return (
    <div className="billCompare">
      <table>
        <thead>
          <tr>
            <th scope="col">{t("Project")}</th>
            {pairs(all[0]).map(([label, , second]) => (
              <th key={label} scope="col">
                {t(label)}
                {second && <small>{t(second)}</small>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {all.map((r) => (
            <tr key={r.projectId} data-project={r.projectId}>
              <th scope="row">
                {r.name}
                <PlanWord word={r.word} t={t} />
              </th>
              {pairs(r).map(([label, value, second, more]) => (
                <td key={label}>
                  {value}
                  {label === "Billed" && (
                    <Bar bp={r.billedBp} label={t("Billed") + " " + percent(r.billedBp)} />
                  )}
                  {second && <small>{more}</small>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul>
        {all.map((r) => (
          <li key={r.projectId} data-project={r.projectId}>
            <div className="billTop">
              <b>{r.name}</b>
              <PlanWord word={r.word} t={t} />
            </div>
            <Bar bp={r.billedBp} label={t("Billed") + " " + percent(r.billedBp)} />
            <dl>
              {pairs(r)
                .flatMap(([a, b, c, d]) => [[a, b], ...(c ? [[c, d]] : [])])
                .map(([label, value]) => (
                  <div key={label}>
                    <dt>{t(label)}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}
