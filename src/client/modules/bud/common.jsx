import { budgetLabels } from "../../../shared/i18n/locales/te/bud";
import { words } from "../updates/labels";
import "./budget.css";
export const translate = (lang) => (key) =>
  lang === "te" ? budgetLabels[key] || words(lang)(key) : key;
export function Pending({ error, retry, t }) {
  return error ? (
    <div className="panel padBox" role="alert">
      {t("Unable to load")} <button onClick={retry}>{t("Try again")}</button>
    </div>
  ) : (
    <div className="panel padBox setupLoading" aria-busy="true">
      {t("Loading")}
    </div>
  );
}
export function Switch({ projects, choose, scope, t, all = true }) {
  return (
    <div className="chips budSwitch">
      {[
        ...(all ? [{ code: "all", name: "All projects" }] : []),
        ...projects,
      ].map((p) => (
        <button
          key={p.code}
          aria-pressed={scope === p.code}
          onClick={() => choose(p.code === "all" ? "" : p.code)}
        >
          {t({ "LVR-A": "Lakeview", "NH44-B": "NH-44" }[p.code] || p.name)}
        </button>
      ))}
    </div>
  );
}
export function Chain({ protocol, t }) {
  return (
    protocol && (
      <ol className="budChain">
        {protocol.steps.map((s) => (
          <li key={s.seq}>
            <strong>{s.code}</strong> {s.by || t(s.label)} · {t(s.state)}{" "}
            {s.remark}
          </li>
        ))}
      </ol>
    )
  );
}
