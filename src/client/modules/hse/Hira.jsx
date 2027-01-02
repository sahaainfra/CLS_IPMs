// The hazards and risks of each kind of work (HIRA): what can happen, to whom, what is done
// against it, the risk that stays, and the permits that the work needs.
import { useState } from "react";
import { ListChecks, ShieldAlert, TriangleAlert } from "lucide-react";
import { hiraPath, riskWord } from "../../../shared/hseRisk";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { ProjectPick } from "../qa/contractParts";
import { EntryForm } from "../qa/testParts";
import { Facts } from "../site/deskParts";
import { keyed, MoreRows, PaperPage, PaperWord, PermitPicks, Risk, stepFacts, TypeChips } from "./riskParts";
const Row = ({ x, t }) => (
  <span>
    <small>{`${x.projectId} · ${x.reference} Rev ${x.revision}`}</small>
    <b>{x.title}</b>
    <span className="hseChips">
      <Risk score={x.risk} t={t} />
      <span aria-hidden="true">→</span>
      <Risk score={x.residual} t={t} />
      <small>{x.permitTypes.join(", ") || t("No permit needed")}</small>
    </span>
  </span>
);
function Paper({ d, buttons, t }) {
  return (
    <>
      <section className="siteCard">
        <DeskSection title={`${d.reference} Rev ${d.revision}`} icon={ShieldAlert} summary={d.projectId}>
          <div className="siteHead">
            <h3>{d.title}</h3>
            <PaperWord x={d} t={t} />
          </div>
          <Facts
            rows={[
              [t("WBS code"), d.wbsCode],
              [t("Activities"), d.activities.map((a) => a.title).join(", ") || t("All work under this WBS code")],
              [t("Risk before the controls"), <Risk key="r" score={d.risk} t={t} />],
              [t("Risk that stays"), <Risk key="s" score={d.residual} t={t} />],
              [t("Permits needed"), <TypeChips key="p" types={d.permitTypes} t={t} />],
              ...stepFacts(d, t),
            ]}
          />
          {riskWord(d.residual) === "Extreme" && <p className="siteWarn">{t("The Project Manager decides too, after the Safety Manager")}</p>}
          {d.sentBack && d.state === "DRAFT" && (
            <p className="siteWarn" role="note">
              <b>{t("Sent back")}</b> · {d.sentBack}
            </p>
          )}
          {buttons}
        </DeskSection>
      </section>
      <section className="siteCard" data-hazards={d.hazards.length}>
        <DeskSection title={t("Hazards and controls")} icon={TriangleAlert} count={d.hazards.length}>
          <ul className="riskList">
            {d.hazards.map((h) => (
              <li key={h.hazard}>
                <div>
                  <b>{h.hazard}</b>
                  {h.who && (
                    <small>
                      {t("At risk")}: {h.who}
                    </small>
                  )}
                  <p>{h.controls}</p>
                </div>
                <span className="riskPair">
                  <Risk score={h.likelihood * h.severity} t={t} />
                  <small>{`${h.likelihood} × ${h.severity}`}</small>
                  <span aria-hidden="true">↓</span>
                  <Risk score={h.residualLikelihood * h.residualSeverity} t={t} />
                  <small>{`${h.residualLikelihood} × ${h.residualSeverity}`}</small>
                </span>
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
    </>
  );
}
const Score = ({ label, value, set, t }) => (
  <label>
    {t(label)}
    <select value={value} onChange={(e) => set(Number(e.target.value))}>
      {[1, 2, 3, 4, 5].map((n) => (
        <option key={n}>{n}</option>
      ))}
    </select>
  </label>
);
const emptyHazard = { hazard: "", who: "", controls: "", likelihood: 3, severity: 3, residualLikelihood: 1, residualSeverity: 3 };
function Form({ projects, project, old = null, revises = false, ...props }) {
  const { t } = props,
    [code, choose] = useState(old?.projectId ?? (projects.some((p) => p.code === project) ? project : projects[0].code)),
    [search, find] = useState(""),
    [activities, name] = useState(old?.activities ?? []),
    [types, permit] = useState(old?.permitTypes ?? []),
    [hazards, write] = useState(keyed(old?.hazards ?? [emptyHazard])),
    { data } = useServerData(true, "hse/hira-form", "", { projectId: code, search }, "", true),
    found = [...activities, ...(search ? (data?.activities ?? []) : []).filter((a) => !activities.some((x) => x.id === a.id))];
  return (
    <EntryForm
      {...props}
      wide
      title={t(old ? (revises ? "New revision" : "Change draft") : "New HIRA")}
      press="Save draft"
      save={(v, send) => {
        const body = {
          projectId: code,
          title: v.title,
          wbsCode: v.wbsCode || undefined,
          activityIds: activities.map((a) => a.id),
          permitTypes: types,
          hazards: hazards.map(({ key, ...h }) => h),
        };
        return old && !revises
          ? send("hse/hira/" + old.id, { ...body, version: old.version }, { method: "PUT" })
          : send("hse/hira", { ...body, ...(revises && { revisionOf: old.reference }) });
      }}
    >
      {!old && projects.length > 1 && (
        <ProjectPick
          {...{ projects, t }}
          value={code}
          change={(p) => {
            choose(p);
            name([]);
          }}
        />
      )}
      <label>
        {t("Kind of work")}
        <input name="title" required maxLength={200} defaultValue={old?.title ?? ""} />
      </label>
      <label>
        {t("WBS code")}
        <select name="wbsCode" required={!activities.length} key={code + !!data} defaultValue={old?.wbsCode ?? ""}>
          <option value="">{t("Choose")}</option>
          {data?.wbs.map((w) => (
            <option key={w.code} value={w.code}>
              {w.code} · {w.title}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="contractPick">
        <legend>{t("Activities of this kind")}</legend>
        <input type="search" aria-label={t("Search an activity")} placeholder={t("Search an activity")} value={search} onChange={(e) => find(e.target.value)} />
        {!activities.length && <small>{t("Without an activity the HIRA covers all work under the WBS code")}</small>}
        {found.map((a) => (
          <label key={a.id} className="qaCheck">
            <input
              type="checkbox"
              checked={activities.some((x) => x.id === a.id)}
              onChange={(e) => name(e.target.checked ? [...activities, a] : activities.filter((x) => x.id !== a.id))}
            />
            {a.code} · {a.title}
          </label>
        ))}
      </fieldset>
      <PermitPicks picked={types} change={permit} t={t} />
      <MoreRows rows={hazards} change={write} empty={emptyHazard} add="Add a hazard" legend="Hazards and controls" least={1} t={t}>
        {(h, set) => (
          <>
            <label>
              {t("Hazard")}
              <input required maxLength={300} value={h.hazard} onChange={(e) => set({ hazard: e.target.value })} />
            </label>
            <label>
              {t("Who is at risk")}
              <input maxLength={120} value={h.who ?? ""} onChange={(e) => set({ who: e.target.value })} />
            </label>
            <div className="sitePair">
              <Score label="Likelihood" value={h.likelihood} set={(likelihood) => set({ likelihood })} t={t} />
              <Score label="Severity" value={h.severity} set={(severity) => set({ severity })} t={t} />
            </div>
            <label>
              {t("What is done against it")}
              <textarea required rows={2} maxLength={500} value={h.controls} onChange={(e) => set({ controls: e.target.value })} />
            </label>
            <div className="sitePair">
              <Score label="Likelihood after it" value={h.residualLikelihood} set={(residualLikelihood) => set({ residualLikelihood })} t={t} />
              <Score label="Severity after it" value={h.residualSeverity} set={(residualSeverity) => set({ residualSeverity })} t={t} />
            </div>
            <p className="hseChips">
              <Risk score={h.likelihood * h.severity} t={t} />
              <span aria-hidden="true">→</span>
              <Risk score={h.residualLikelihood * h.residualSeverity} t={t} />
            </p>
          </>
        )}
      </MoreRows>
    </EntryForm>
  );
}
export default function Hira(props) {
  return (
    <PaperPage
      {...props}
      path={hiraPath}
      heading="Hazards and risks (HIRA)"
      one="HIRA"
      newLabel="New HIRA"
      glyph={<ListChecks />}
      {...{ Row, Paper, Form }}
      note="Work without an approved HIRA gets no permit"
    />
  );
}
