import { useEffect, useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
// How many budget lines use a code, project by project.
export const usageWords = (r, t) =>
  r.usage.map((u) => u.name + " " + u.lines).join(", ") ||
  t("Not used by a budget");
// Codes and heads whose name shares a word with a new one.
export function SimilarCodes({ name, except = "", t }) {
  const [asked, ask] = useState(name);
  useEffect(() => {
    const timer = setTimeout(() => ask(name), 250);
    return () => clearTimeout(timer);
  }, [name]);
  const { data } = useServerData(
    asked.trim().length > 2,
    "fin/cost-codes/similar",
    "",
    { name: asked.trim() },
  );
  if (asked.trim().length < 3 || !data) return null;
  const rows = data.rows.filter((r) => r.code !== except);
  return (
    <div className="wide finSimilar" role="status">
      <b>{t("Similar codes")}</b>
      {rows.length ? (
        <ul>
          {rows.map((r) => (
            <li key={r.kind + r.code}>
              {r.code} · {t(r.name)}
              {r.kind === "COST_HEAD" && " · " + t("Cost head")}
            </li>
          ))}
        </ul>
      ) : (
        <span> · {t("None")}</span>
      )}
    </div>
  );
}
// What goes into the code and where the budgets in force use it.
export function CodeExtras({ row, t }) {
  return (
    <>
      <section className="panel padBox">
        <h2>{t("Examples of items")}</h2>
        {row.examples.length ? (
          row.examples.map((x) => (
            <p key={x.name}>
              <b>{t(x.name)}</b>
              {x.words && " · " + x.words.split(/\s*,\s*/).join(", ")}
            </p>
          ))
        ) : (
          <p className="muted">{t("No item category maps to this code yet")}</p>
        )}
      </section>
      <section className="panel padBox">
        <h2>{t("Used by budgets in force")}</h2>
        {row.usage.length ? (
          <dl className="facts">
            {row.usage.map((u) => (
              <div key={u.project}>
                <dt>
                  {u.name} · {u.lines} {t(u.lines === 1 ? "line" : "lines")}
                </dt>
                <dd>
                  {u.sections
                    .map((s) => s.wbs + " (" + s.lines + ")")
                    .join(", ") || "—"}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="muted">{t("Not used by a budget")}</p>
        )}
      </section>
    </>
  );
}
// The codes a new budget takes until its lines are mapped.
export function DefaultCodes({ data, t }) {
  const { codes, projects } = data.defaults;
  return (
    <section className="panel padBox">
      <h2>{t("Default codes")}</h2>
      <p>{codes.join(" · ")}</p>
      <p className="muted">
        {t("A new budget takes these codes until its lines are mapped.")}
      </p>
      {projects.length ? (
        <dl className="facts">
          {projects.map((p) => (
            <div key={p.project}>
              <dt>{p.name}</dt>
              <dd>
                {p.onDefaults} / {p.lines} {t("lines on default codes")}
                {p.waiting && (
                  <div>
                    {p.waiting.onDefaults} {t("after")} {p.waiting.reference}
                  </div>
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="muted">{t("No approved budget")}</p>
      )}
    </section>
  );
}
