import { useServerData } from "../shell/useNavigation";
import { currency as money } from "../../modules/bud/home/homeConfig";
export function BudgetCompare({ module, scope, actor }) {
  const { data } = useServerData(
    actor.permissions.includes("bud.budget.view"),
    "bud/compare",
    scope,
    { module },
  );
  if (!data) return null;
  return (
    <section className="panel padBox stack" data-budget-compare={module}>
      <h2>Budget comparison</h2>
      {module === "proj" &&
        [...new Set(data.rows.map((r) => r.projectId))].map((project) => (
          <button
            key={project}
            onClick={() => {
              location.hash =
                "/bud/home?project=" + encodeURIComponent(project);
            }}
          >
            Open budget · {project}
          </button>
        ))}
      {!data.rows.some((r) => r.committed) && (
        <p>Nothing committed in this module</p>
      )}
      {data.rows.map((r) => (
        <details key={r.projectId + r.code}>
          <summary style={{ minHeight: 44 }}>
            {r.projectId} · {r.code} · {r.status} · {money(r.balance)}
          </summary>
          <p>
            {r.reference}{" "}
            {r.estimate != null && " · Estimate " + money(r.estimate)} · Budget{" "}
            {money(r.budget)} · Committed {money(r.committed || null)} · Actual{" "}
            {money(r.actual || null)} · Balance {money(r.balance)} · Variance{" "}
            {money(r.variance)}
          </p>
        </details>
      ))}
    </section>
  );
}
