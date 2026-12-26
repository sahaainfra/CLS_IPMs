import { say } from "../../../shared/words/say.js";
import "./budget.css";
const keys = {
  Open: "Open|button",
  Loading: "Loading|page",
  Balance: "Balance|remaining",
};
export const translate = (lang) => (key) => say(lang, keys[key] ?? key);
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
export function Switch({ projects, choose, scope, t }) {
  return (
    <select
      className="singleProject"
      aria-label={t("Project")}
      value={scope}
      onChange={(e) => choose(e.target.value)}
    >
      {projects.map((p) => (
        <option key={p.code} value={p.code}>
          {t({ "LVR-A": "Lakeview", "NH44-B": "NH-44" }[p.code] || p.name)}
        </option>
      ))}
    </select>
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
