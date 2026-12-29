import { useState } from "react";
import { CircleQuestionMark, Send } from "lucide-react";
import { priorities } from "../../../shared/engg";
import { queriesPath, queryPath } from "../../../shared/enggMovement";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DrawingRefPicker } from "../../platform/workdesk/DrawingRefPicker";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Attachments, FileLinks } from "../../platform/workdesk/RecordThread";
import { useSend } from "../proc/parts";
import { useWords } from "./drawingParts";
import { formValues, useUpload } from "./TransmittalForms";
import "./engg.css";
import "./register.css";
import "./submittals.css";
import "./movement.css";
// A question of the site to the designer. With the id of a query that came back
// the same form corrects it and sends it again.
export default function RaiseQuery(props) {
  const { actor, go, scope, route } = props,
    { t } = useWords(actor),
    [chosen, choose] = useState(""),
    old = useServerData(!!route.id, "engg/rfis/" + route.id, ""),
    list = useServerData(!route.id && (!scope || scope === "all"), "engg/rfis", "", {
      projectId: "all",
      size: "1",
    }),
    projects = list.data?.projects.filter((p) => list.data.canRaise.includes(p.code)) ?? [],
    project =
      old.data?.projectId ??
      (scope && scope !== "all" ? scope : chosen || projects[0]?.code),
    form = useServerData(!!project && (!route.id || !!old.data), "engg/rfis/choices", project ?? ""),
    error = old.error ?? list.error ?? form.error,
    back = () =>
      route.id
        ? go(queryPath, "All", route.id, project)
        : go(queriesPath, "All", "", scope),
    ready = form.data && (!route.id || old.data);
  return ready ? (
    <Raise
      key={project + (route.id ?? "")}
      {...{ actor, go, t, back, choose, projects }}
      c={form.data}
      q={old.data ?? null}
    />
  ) : (
    <div className="enggPage dspPage regPage movePage">
      <Head {...{ t, back }} />
      {error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>}
    </div>
  );
}
const Head = ({ t, back, primary = null }) => (
  <PageHeader
    title={t("Raise a technical query")}
    parent={t("Technical queries (TQ)")}
    glyph={<CircleQuestionMark />}
    t={t}
    back={back}
    primary={primary}
  />
);
function Raise({ actor, go, t, back, choose, projects, c, q }) {
  const phone = usePhone(),
    { busy, send, error } = useSend("engg/", t),
    { uploading, failed, upload } = useUpload(actor, t),
    [wbs, place] = useState(q?.wbsCode ?? ""),
    [activity, plan] = useState(q?.activityCode ?? ""),
    [priority, rank] = useState(q?.priority ?? "MEDIUM"),
    [holds, hold] = useState(q?.holds ?? false),
    [drawings, draw] = useState({ refs: q?.refs ?? null, removed: [] }),
    [photos, take] = useState([]),
    // The work under the chosen code. The one that is chosen stays in the list.
    activities = c.activities.filter(
      (a) =>
        !wbs || a.wbsCode === wbs || a.wbsCode?.startsWith(wbs + ".") || a.code === activity,
    ),
    waiting = busy || uploading,
    button = (
      <button
        type="submit"
        form="raise"
        className={phone ? "primary" : "deskAction"}
        disabled={waiting}
      >
        <Send size={16} aria-hidden="true" />
        {t("Send query")}
      </button>
    );
  async function save(f) {
    const photoIds = await upload(photos);
    if (!photoIds) return;
    await send(
      q ? "rfis/" + q.id + "/send" : "rfis",
      "POST",
      {
        projectId: c.projectId,
        question: f.question,
        proposal: f.proposal,
        wbsCode: wbs || undefined,
        activityCode: activity || undefined,
        location: f.location,
        priority,
        holdsActivity: holds,
        designerId: f.designerId || undefined,
        drawingRefs: drawings.refs?.map(({ drawingId, revisionId }) => ({
          drawingId,
          revisionId,
        })),
        drawingsRemoved: drawings.removed,
        photoIds,
      },
      (made) => go(queryPath, "All", made.id, made.projectId),
    );
  }
  return (
    <div className="enggPage dspPage regPage movePage">
      <Head {...{ t, back }} primary={phone ? null : button} />
      <form
        id="raise"
        className="enggCard enggForm raiseForm"
        onSubmit={(e) => {
          e.preventDefault();
          if (!waiting) save(formValues(e.currentTarget));
        }}
      >
        {q?.sentBack && (
          <p className="moveBack" role="note">
            {q.reference} · {t("Sent back")}: {q.sentBack}
          </p>
        )}
        {projects.length > 1 && (
          <label>
            {t("Project")}
            <select value={c.projectId} onChange={(e) => choose(e.target.value)}>
              {projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("Question")}
          <textarea name="question" rows={4} required maxLength={2000} defaultValue={q?.question} />
        </label>
        <label>
          {t("Proposed solution")}
          <textarea name="proposal" rows={2} maxLength={2000} defaultValue={q?.proposal ?? ""} />
        </label>
        <div className="raisePairs">
          <label>
            {t("WBS code")}
            <select value={wbs} onChange={(e) => (place(e.target.value), plan(""))}>
              <option value="">{t("Not in the list")}</option>
              {c.wbs.map((x) => (
                <option key={x.code} value={x.code}>
                  {x.code} · {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Place")}
            <input
              name="location"
              maxLength={200}
              list="raisePlaces"
              defaultValue={q?.location ?? ""}
            />
          </label>
          <datalist id="raisePlaces">
            {c.locations.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
          <label>
            {t("Activity")}
            <select value={activity} onChange={(e) => plan(e.target.value)}>
              <option value="">{t("Not in the list")}</option>
              {activities.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.title} · {a.code}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Priority")}
            <select value={priority} onChange={(e) => rank(e.target.value)}>
              {Object.entries(priorities).map(([k, word]) => (
                <option key={k} value={k}>
                  {t(word)} · {t("{count} days", { count: c.days[k] })}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Designer")}
            <select name="designerId" defaultValue={q?.designerId ?? ""}>
              <option value="">{t("Designer of the drawing")}</option>
              {c.designers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="raiseHolds">
            <legend>{t("Does it hold the work?")}</legend>
            <div className="chips" role="group" aria-label={t("Does it hold the work?")}>
              {["Yes", "No"].map((word) => (
                <button
                  key={word}
                  type="button"
                  aria-pressed={holds === (word === "Yes")}
                  onClick={() => hold(word === "Yes")}
                >
                  {t(word)}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
        <DrawingRefPicker
          actor={actor}
          projectId={c.projectId}
          wbsCode={wbs}
          activityId={activity}
          refs={drawings.refs}
          removed={drawings.removed}
          change={draw}
        />
        <div className="raisePhotos">
          <b>{t("Photos")}</b>
          {q?.photos.length > 0 && <FileLinks files={q.photos} />}
          <Attachments
            label="Add photo or file"
            list={photos}
            change={take}
            projectId={c.projectId}
            language={actor.language}
          />
        </div>
        {failed}
        {error}
      </form>
      {phone && <PhoneActionBar t={t}>{button}</PhoneActionBar>}
    </div>
  );
}
