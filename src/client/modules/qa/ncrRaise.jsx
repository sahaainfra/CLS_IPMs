// Raise an NCR. From a rejected request or a failed test the facts are there already, and
// the person adds the severity, the words and photos. Anything else names its place.
import { useState } from "react";
import { ncrKinds, severities } from "../../../shared/qa";
import { useServerData } from "../../platform/shell/useNavigation";
import { ncrsApi } from "./ncrParts";
import { EntryForm, FilePick, uploadAll } from "./testParts";
export const Options = ({ of, t }) =>
  Object.entries(of).map(([k, v]) => (
    <option key={k} value={k}>
      {t(v)}
    </option>
  ));
const own = { OTHER: "Seen at the site", CLIENT: "From the client", AUDIT: "From an audit" };
export function RaiseNcr({ actor, projects, projectId, from, close, done, t }) {
  const [project, choose] = useState(projects.includes(projectId) ? projectId : projects[0]),
    [origin, pick] = useState(from ? from.originKind + "." + from.originId : ""),
    [place, put] = useState(""),
    [files, setFiles] = useState([]),
    [originKind, originId] = origin.split("."),
    { data, error } = useServerData(
      true,
      ncrsApi + "/draft",
      "",
      { projectId: project, ...(originId && { originKind, originId }) },
      "",
    ),
    source = originId ? data?.source : null,
    spot = place === "other" ? null : data?.places[place];
  return (
    <EntryForm
      {...{ close, done, t }}
      wide
      title={t("Raise NCR")}
      press="Raise NCR"
      save={async (v, send) =>
        send(ncrsApi, {
          projectId: project,
          kind: v.kind,
          severity: v.severity,
          defect: v.defect,
          photoIds: await uploadAll(actor, files),
          ...(originId
            ? { originKind, originId }
            : {
                originKind: v.originKind,
                location: spot?.location ?? v.location,
                wbsCode: spot?.wbsCode ?? v.wbsCode,
                activityId: spot?.activityId ?? undefined,
                workOrderItemId: v.work || undefined,
              }),
        })
      }
    >
      {projects.length > 1 && (
        <label>
          {t("Project")}
          <select
            value={project}
            onChange={(e) => {
              pick("");
              put("");
              choose(e.target.value);
            }}
          >
            {projects.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
      )}
      {error && <p role="alert">{t(error.message)}</p>}
      <label>
        {t("From|source")}
        <select name="source" value={origin} onChange={(e) => pick(e.target.value)}>
          <option value="">{t("No inspection and no test")}</option>
          {data?.sources.map((s) => (
            <option key={s.id} value={s.kind + "." + s.id}>
              {s.reference} · {t(s.title)}
            </option>
          ))}
        </select>
      </label>
      {source && (
        <p className="siteNote" data-source="">
          <b>{source.location}</b>
          <br />
          {[
            source.request?.title,
            source.wbsCode,
            source.grade,
            source.pourCard?.reference,
            source.ticket?.number,
            ...source.drawings.map((x) => x.drawingNo + " Rev " + x.revision),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {!originId && data && (
        <>
          <label>
            {t("Seen by")}
            <select name="originKind">
              <Options of={own} t={t} />
            </select>
          </label>
          <label>
            {t("Place")}
            <select name="place" required value={place} onChange={(e) => put(e.target.value)}>
              <option value="">{t("Choose")}</option>
              {data.places.map((p, i) => (
                <option key={i} value={i}>
                  {p.location} · {p.wbsName ?? p.wbsCode}
                </option>
              ))}
              <option value="other">{t("Another place")}</option>
            </select>
          </label>
          {place === "other" && (
            <>
              <label>
                {t("Name of the place")}
                <input name="location" required maxLength={200} />
              </label>
              <label>
                {t("WBS code")}
                <select name="wbsCode" defaultValue="">
                  <option value="">{t("None")}</option>
                  {data.wbs.map((w) => (
                    <option key={w.code} value={w.code}>
                      {w.code} · {w.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label>
            {t("Whose work")}
            <select name="work" defaultValue="">
              <option value="">{t("Our own work")}</option>
              {data.works.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.firm} · {w.order} · {w.description}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <label>
        {t("What is wrong")}
        <textarea
          key={source?.defect ?? ""}
          name="defect"
          rows={3}
          required
          maxLength={1000}
          defaultValue={source?.defect ?? ""}
        />
      </label>
      <label>
        {t("Severity")}
        <select name="severity" required defaultValue="MAJOR">
          <Options of={severities} t={t} />
        </select>
      </label>
      <label>
        {t("What went wrong")}
        <select name="kind" key={source?.kindOf ?? ""} required defaultValue={source?.kindOf ?? "WORKMANSHIP"}>
          <Options of={ncrKinds} t={t} />
        </select>
      </label>
      <FilePick {...{ actor, files, t }} projectId={project} change={setFiles} label="Photos" />
    </EntryForm>
  );
}
