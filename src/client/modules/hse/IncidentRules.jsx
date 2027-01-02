// What the Safety Manager keeps for the incidents: the forms that each state asks for with
// their days, and the man-hours of the days before the daily labour of the ERP.
import { useState } from "react";
import { Clock3, Scale } from "lucide-react";
import { incidentKinds } from "../../../shared/hse";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { EntryForm } from "../qa/testParts";
import { shortDay } from "../site/deskParts";
import { milliOf } from "./checkParts";
import { Wait } from "./workerParts";
const hoursOf = (milli) => (milli / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
export function IncidentRules({ scope, t }) {
  const [version, bump] = useState(0),
    [doing, act] = useState(null),
    { data, error } = useServerData(true, "hse/incident-rules", "", { projectId: scope || "all" }, String(version), true);
  if (!data) return <Wait error={error} t={t} />;
  const edits = data.sites.some((s) => s.canEdit),
    name = (code) => data.states.find((s) => s.code === code)?.name ?? code,
    props = {
      data,
      t,
      close: () => act(null),
      done: () => {
        act(null);
        bump((n) => n + 1);
      },
    };
  return (
    <div className="siteScroll siteList">
      <section className="siteCard" data-rules={data.rules.length}>
        <DeskSection title={t("Forms of the states")} icon={Scale} count={data.rules.length}>
          <p className="siteNote">{t("The legal adviser confirms each form and its days. The ERP holds none of its own")}</p>
          <ul className="siteRows">
            {data.rules.map((r) => (
              <li key={r.id} className="hseRow incAction">
                <span>
                  <small>{[t(name(r.state)), r.goesTo].filter(Boolean).join(" · ")}</small>
                  <b>{r.form}</b>
                  <small>{r.kinds.map((k) => t(incidentKinds[k])).join(", ")}</small>
                  {r.law && <small>{r.law}</small>}
                </span>
                {edits ? (
                  <button type="button" onClick={() => act({ rule: r })}>
                    {r.withinDays} {t(r.withinDays === 1 ? "day" : "days")}
                  </button>
                ) : (
                  <span>
                    {r.withinDays} {t(r.withinDays === 1 ? "day" : "days")}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {edits && (
            <div className="siteButtons">
              <button type="button" onClick={() => act({ rule: null })}>
                {t("Add a form")}
              </button>
            </div>
          )}
        </DeskSection>
      </section>
      {data.sites.map((s) => (
        <section key={s.code} className="siteCard" data-muster={s.code}>
          <DeskSection title={t("Man-hours before the ERP")} icon={Clock3} count={s.muster.length}>
            <p className="siteNote">
              <b>{s.name}</b>
            </p>
            <p className="siteNote">{t("For days whose labour is not in the daily labour. No day counts twice")}</p>
            <ul className="siteRows">
              {s.muster.map((m) => (
                <li key={m.id} className="hseRow incAction">
                  <span>
                    <b>
                      {shortDay(m.from)} – {shortDay(m.to)}
                    </b>
                    <small>{m.source}</small>
                    {m.ltiOn && (
                      <small>
                        {t("Last lost-time injury before")}: {shortDay(m.ltiOn)}
                      </small>
                    )}
                  </span>
                  {s.canEdit ? (
                    <button type="button" onClick={() => act({ muster: m, site: s.code })}>
                      {hoursOf(m.hoursMilli)}
                    </button>
                  ) : (
                    <span>{hoursOf(m.hoursMilli)}</span>
                  )}
                </li>
              ))}
            </ul>
            {s.canEdit && (
              <div className="siteButtons">
                <button type="button" onClick={() => act({ muster: null, site: s.code })}>
                  {t("Add man-hours")}
                </button>
              </div>
            )}
          </DeskSection>
        </section>
      ))}
      {doing && ("rule" in doing ? <Rule {...props} r={doing.rule} /> : <Muster {...props} m={doing.muster} site={doing.site} />)}
    </div>
  );
}
const Remove = ({ off, set, t }) => (
  <label className="qaCheck">
    <input type="checkbox" checked={off} onChange={(e) => set(e.target.checked)} />
    {t("Take it off the list")}
  </label>
);
function Rule({ data, r, ...props }) {
  const { t } = props,
    [kinds, pick] = useState(r?.kinds ?? []),
    [off, set] = useState(false);
  return (
    <EntryForm
      {...props}
      title={t(r ? "Change the form" : "Add a form")}
      save={(v, send) =>
        send("hse/incident-rules" + (r ? "/" + r.id : ""), off ? { version: r.version, remove: true } : { version: r?.version, state: v.state, form: v.form, law: v.law || undefined, goesTo: v.goesTo || undefined, kinds, withinDays: Number(v.days) }, { method: r ? "PUT" : "POST" })
      }
    >
      <label>
        {t("State")}
        <select name="state" required defaultValue={r?.state ?? data.sites[0]?.state ?? ""}>
          <option value="">{t("Choose")}</option>
          {data.states.map((s) => (
            <option key={s.code} value={s.code}>
              {t(s.name)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Form")}
        <input name="form" required maxLength={200} defaultValue={r?.form ?? ""} />
      </label>
      <label>
        {t("Law or rule")}
        <input name="law" maxLength={300} defaultValue={r?.law ?? ""} />
      </label>
      <label>
        {t("Who it goes to")}
        <input name="goesTo" maxLength={200} defaultValue={r?.goesTo ?? ""} />
      </label>
      <fieldset className="contractPick">
        <legend>{t("After which incidents")}</legend>
        {Object.entries(incidentKinds).map(([k, words]) => (
          <label key={k} className="qaCheck">
            <input type="checkbox" checked={kinds.includes(k)} onChange={(e) => pick(e.target.checked ? [...kinds, k] : kinds.filter((x) => x !== k))} />
            {t(words)}
          </label>
        ))}
      </fieldset>
      <label>
        {t("Days after the incident")}
        <input name="days" type="number" inputMode="numeric" min="0" max="365" required defaultValue={r?.withinDays ?? ""} />
      </label>
      {r && <Remove off={off} set={set} t={t} />}
    </EntryForm>
  );
}
function Muster({ data: _, m, site, ...props }) {
  const { t } = props,
    [off, set] = useState(false);
  return (
    <EntryForm
      {...props}
      title={t("Man-hours before the ERP")}
      save={(v, send) =>
        send("hse/man-hours" + (m ? "/" + m.id : ""), off ? { version: m.version, remove: true } : { version: m?.version, projectId: site, from: v.from, to: v.to, hoursMilli: milliOf(v.hours), ltiOn: v.ltiOn || undefined, source: v.source }, { method: m ? "PUT" : "POST" })
      }
    >
      <div className="sitePair">
        <label>
          {t("From")}
          <input name="from" type="date" required defaultValue={m?.from ?? ""} />
        </label>
        <label>
          {t("To")}
          <input name="to" type="date" required defaultValue={m?.to ?? ""} />
        </label>
      </div>
      <label>
        {t("Man-hours")}
        <input name="hours" required inputMode="decimal" pattern="\d{1,9}(\.\d{1,3})?" defaultValue={m ? m.hoursMilli / 1000 : ""} />
      </label>
      <label>
        {t("Last lost-time injury before")}
        <input name="ltiOn" type="date" defaultValue={m?.ltiOn ?? ""} />
      </label>
      <label>
        {t("Where the hours come from")}
        <input name="source" required maxLength={200} defaultValue={m?.source ?? ""} />
      </label>
      {m && <Remove off={off} set={set} t={t} />}
    </EntryForm>
  );
}
