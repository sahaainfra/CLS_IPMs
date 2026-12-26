import { planText } from "../../modules/plan/text";
import { useServerData } from "../shell/useNavigation";
import { currency as money } from "../../modules/bud/home/homeConfig";
export function BudgetCompare({ module, scope, actor, rows = null, t: said = null }) {
  const t =
    said ??
    (module === "plan" ? planText(actor.language) : (text) => text);
  // A home that already has the comparison in its answer gives the rows.
  const { data: read } = useServerData(
    !rows && actor.permissions.includes("bud.budget.view"),
    "bud/compare",
    scope,
    { module },
  );
  const data = rows ? { rows } : read;
  if (!data) return null;
  return (
    <section className="panel padBox stack" data-budget-compare={module}>
      <h2>{t("Budget comparison")}</h2>
      {module === "proj" &&
        [...new Set(data.rows.map((r) => r.projectId))].map((project) => (
          <button
            key={project}
            onClick={() => {
              location.hash =
                "/bud/home?project=" + encodeURIComponent(project);
            }}
          >
            {t("Open budget")} · {project}
          </button>
        ))}
      {!data.rows.some((r) => r.committed) && (
        <p>{t("Nothing committed in this module")}</p>
      )}
      {data.rows.map((r) => (
        <details key={r.projectId + r.code}>
          <summary>
            {r.projectId} · {t(r.code)} · {t(r.status)} · {money(r.balance)}
          </summary>
          <p>
            {t(r.reference)}{" "}
            {r.estimate != null && " · Estimate " + money(r.estimate)}{" "}
            {t("· Budget")} {money(r.budget)} {t("· Committed")}{" "}
            {money(r.committed || null)} {t("· Actual")}{" "}
            {money(r.actual || null)} {t("· Balance")} {money(r.balance)}{" "}
            {t("· Variance")} {money(r.variance)}
          </p>
        </details>
      ))}
    </section>
  );
}
