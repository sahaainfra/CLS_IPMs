// Small parts that the pages of the contract share: their tabs, the stages of a sample,
// a time in the zone of the site, and the decision forms.
import { clientLevels, contractTabs, externalStages } from "../../../shared/qaContract";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { EntryForm } from "./testParts";
import "./contract.css";
export const ContractTabs = ({ path, go, scope, hasPath, t }) => (
  <DeskTabs label={t("Contract quality")} navigation>
    {Object.entries(contractTabs)
      .filter(([p]) => p === path || hasPath(p))
      .map(([p, label]) => (
        <button
          key={p}
          type="button"
          data-tab={p.slice(4)}
          aria-current={p === path ? "page" : undefined}
          aria-pressed={p === path}
          onClick={() => go(p, "All", "", scope)}
        >
          {t(label)}
        </button>
      ))}
  </DeskTabs>
);
export const Wait = ({ error, t }) =>
  error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>;
// The phone may be in any zone; the site is in India.
export const isoOf = (local) => (local ? new Date(local + ":00+05:30").toISOString() : undefined);
export const localNow = (at = Date.now()) => new Date(new Date(at).getTime() + 19800000).toISOString().slice(0, 16);
export const lateWords = (x, t) => `${t("Overdue")} ${x.lateDays} ${t(x.lateDays === 1 ? "day" : "days")}`;
const keys = Object.keys(externalStages);
const wordOf = (x, t) => (x.lateDays ? lateWords(x, t) : t(x.stageWord));
const toneOf = (x) =>
  x.lateDays || x.passed === false ? "bad" : x.stage === "APPROVED" ? "good" : undefined;
export const SampleWord = ({ x, t }) => (
  <span className="siteState" data-tone={toneOf(x)} data-stage={x.stage}>
    {wordOf(x, t)}
  </span>
);
// Six short bars, and the word above them says the same.
export const SampleMark = ({ x, t }) => {
  const at = keys.indexOf(x.stage);
  return (
    <span className="qaMark">
      <SampleWord x={x} t={t} />
      <span className="qaBar" role="img" aria-label={`${t("Stage")}: ${wordOf(x, t)}, ${at + 1}/${keys.length}`} data-tone={toneOf(x)}>
        {keys.map((k, i) => (
          <i key={k} data-done={i <= at ? "" : undefined} />
        ))}
      </span>
    </span>
  );
};
export const Levels = ({ t, name = "level", label = "Designation", only = Object.keys(clientLevels) }) => (
  <label>
    {t(label)}
    <select name={name} required defaultValue="">
      <option value="">{t("Choose")}</option>
      {only.map((k) => (
        <option key={k} value={k}>
          {t(clientLevels[k])}
        </option>
      ))}
    </select>
  </label>
);
export const ProjectPick = ({ projects, value, change, t }) => (
  <label>
    {t("Project")}
    <select value={value} onChange={(e) => change(e.target.value)}>
      {projects.map((p) => (
        <option key={p.code} value={p.code}>
          {p.name}
        </option>
      ))}
    </select>
  </label>
);
// Yes, or back with the reason. send gets { ok, note }.
export function DecisionForm({ title, yes = "Approve", ok, save, note = null, children = null, ...props }) {
  const { t } = props;
  return (
    <EntryForm {...props} title={title} press={ok ? yes : "Send back"} save={(v, send) => save({ ok, note: v.reason || undefined, values: v }, send)}>
      {note}
      {children}
      <label>
        {t(ok ? "Remark" : "Reason")}
        <textarea name="reason" rows={3} required={!ok} minLength={ok ? undefined : 10} maxLength={500} />
      </label>
    </EntryForm>
  );
}
