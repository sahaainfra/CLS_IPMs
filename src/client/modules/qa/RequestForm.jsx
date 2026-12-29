// The form of a Request for Inspection. It opens filled from the work: the place, the
// step of the ITP, the checklist, the drawings and the quantities come from the
// server. The person adds the time, the photos and a remark. Each purpose keeps what
// was entered for it, and nothing is sent before the button.
import { useEffect, useRef, useState } from "react";
import { ClipboardCheck, FileText, HardHat, Ruler } from "lucide-react";
import { pointTypes, purposes } from "../../../shared/qa";
import { deskPath, planningPath } from "../../../shared/siteDesk";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { DrawingRefPicker } from "../../platform/workdesk/DrawingRefPicker";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { PhotoPick, SiteQueue, useEntry } from "../site/deskParts";
import {
  Checklist,
  Facts,
  fromField,
  moment,
  purposeNames,
  Quantities,
  registerPath,
  shortDay,
  stepLine,
  toField,
  whose,
} from "./rfiParts";
import { qaText } from "./words";
// Where the form was opened from: work.<item>.<day>, point.<id>, again.<request>,
// draft.<id>. Without it the person chooses a planned point.
/** @returns {{workItemId?:string,day?:string,pointId?:string,reinspectionOfId?:string,id?:string}} */
function startOf(q, id) {
  const [kind, key, day] = (q || (id && "point." + id) || "").split(".");
  return kind === "work"
    ? { workItemId: key, ...(day && { day }) }
    : kind === "point"
      ? { pointId: key }
      : kind === "again"
        ? { reinspectionOfId: key }
        : kind === "draft"
          ? { id: key }
          : {};
}
export default function RequestForm({ actor, route, go, scope, hasPath }) {
  const t = qaText(actor.language),
    start = startOf(route.q, route.id),
    /** @type {[any, (next:any)=>void]} */
    [asked, ask] = useState(start),
    [projectId, choose] = useState(scope),
    projects = useServerData(!scope, registerPath.slice(1), "", { size: 1 }).data?.projects,
    // With one project there is nothing to choose.
    project = projectId || (projects?.length === 1 ? projects[0].code : ""),
    [version, bump] = useState(0),
    { data, error } = useServerData(
      !!project || !!start.id,
      registerPath.slice(1) + "/draft",
      "",
      { ...asked, ...(project && { projectId: project }) },
      String(version),
      true,
    ),
    // Another purpose or place keeps the page while the server fills it in.
    last = useRef(null);
  if (data) last.current = data;
  const x = data ?? last.current,
    back = () =>
      asked.workItemId && asked.day && hasPath(planningPath)
        ? go(planningPath, "All", asked.workItemId, project, { q: asked.day })
        : asked.workItemId && hasPath(deskPath)
          ? go(deskPath, "All", asked.workItemId, project)
          : go(registerPath, "All", asked.reinspectionOfId ?? "", project || "all");
  useEffect(() => {
    scrollTo(0, 0);
  }, []);
  if (!project && !start.id)
    return (
      <div className="sitePage">
        <Head {...{ t, back }} />
        <section className="siteCard siteForm">
          <label>
            {t("Project")}
            <select value="" onChange={(e) => choose(e.target.value)}>
              <option value="" disabled>
                {t("Choose")}
              </option>
              {(projects ?? []).map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </section>
      </div>
    );
  if (!x)
    return (
      <div className="sitePage">
        <Head {...{ t, back }} />
        {error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>}
      </div>
    );
  return (
    <Form
      {...{ actor, x, t, go, back, hasPath, start }}
      busyRead={!data && !error}
      readError={error}
      ask={(more) => ask(more)}
      refresh={() => bump((n) => n + 1)}
    />
  );
}
const Head = ({ t, back, status = null }) => (
  <PageHeader
    title={t("Raise RFI")}
    parent={t("Quality")}
    glyph={<ClipboardCheck />}
    t={t}
    back={back}
    status={status}
  />
);
function Form({ actor, x, t, go, back, hasPath, start, ask, busyRead, readError, refresh }) {
  const phone = usePhone(),
    { busy, save, error } = useEntry(actor, t),
    [entered, enter] = useState({}),
    [told, tell] = useState(""),
    [waiting, wait] = useState(false),
    [online, set] = useState(navigator.onLine),
    p = x.point,
    key = p?.id ?? "",
    draft = x.draft,
    mine = {
      at: toField(draft?.requestedFor ?? x.earliest),
      note: draft?.description ?? "",
      urgent: draft?.urgentReason ?? "",
      inspector: draft?.inspectorId ?? "",
      photos: [],
      refs: x.drawings,
      removed: [],
      picked: false,
      ...entered[key],
    },
    put = (more) => enter((all) => ({ ...all, [key]: { ...mine, ...all[key], ...more } })),
    wanted = fromField(mine.at),
    short = !!wanted && Date.parse(wanted) < Date.now() + x.noticeHours * 3600000,
    kept = draft?.photoIds ?? [],
    count = kept.length + mine.photos.length,
    can = x.canRaise && !!p && !busyRead,
    chosen = x.purposes.choices.find((c) => c.purpose === p?.purpose);
  useEffect(() => {
    const read = () => set(navigator.onLine);
    window.addEventListener("online", read);
    window.addEventListener("offline", read);
    return () => {
      window.removeEventListener("online", read);
      window.removeEventListener("offline", read);
    };
  }, []);
  // What waited on the phone is on its way: the register shows it with its number.
  useEffect(() => {
    if (!waiting) return;
    const sent = () => go(registerPath, "All", "", x.projectId);
    window.addEventListener("cls-files-synced", sent);
    return () => window.removeEventListener("cls-files-synced", sent);
  }, [waiting]);
  const place = {
      ...(x.workItem && { workItemId: x.workItem.id, ...(x.day && { day: x.day }) }),
      ...(!x.workItem && {
        location: x.location,
        ...(x.wbsCode && { wbsCode: x.wbsCode }),
        ...(x.activityId && { activityId: x.activityId }),
        ...(x.picked.length && { elements: x.picked.join() }),
      }),
    },
    body = () => ({
      projectId: x.projectId,
      ...(x.before ? { reinspectionOfId: x.before.id } : { pointId: p.id }),
      ...(x.workItem && !x.before && { workItemId: x.workItem.id }),
      elements: x.elements,
      requestedFor: wanted,
      description: mine.note || undefined,
      urgentReason: (short && mine.urgent) || undefined,
      inspectorId: mine.inspector || undefined,
      photoIds: kept,
      ...(draft && { version: draft.version }),
      // Untouched, the server attaches the drawings that are in force when it saves.
      ...(mine.picked && {
        drawingRefs: mine.refs.map(({ drawingId, revisionId }) => ({ drawingId, revisionId })),
        removedDrawings: mine.removed,
      }),
    }),
    send = (path, what, done) =>
      save(
        {
          path,
          method: "POST",
          record: "rfi/" + (x.before?.id ?? p.id) + "/" + what,
          name: t(what === "draft" ? "Draft" : "Send for inspection") + " · " + p.title,
          projectId: x.projectId,
          photos: mine.photos,
          body: body(),
        },
        done,
      ),
    submit = (e) => {
      e.preventDefault();
      send(
        registerPath.slice(1) +
          (draft ? "/" + draft.id + "/submit" : x.before ? "/" + x.before.id + "/reinspect" : ""),
        "send",
        (answer) => {
          if (answer.result) return go(registerPath, "All", answer.result.id, x.projectId);
          wait(answer.queued === true);
          tell(
            answer.conflict
              ? "The server holds another version. Pick the one to keep."
              : "Saved on the phone, sends when online. The drawings and the checklist are attached then.",
          );
        },
      );
    },
    keep = () =>
      send(registerPath.slice(1) + "/drafts", "draft", (answer) => {
        put({ photos: [], ...(answer.result && { at: toField(answer.result.requestedFor) }) });
        tell(answer.result ? "Draft saved. Nobody is asked yet." : "Saved on this phone. It goes when there is signal.");
        refresh();
      }),
    form = "rfi-form",
    buttons = can && !waiting
      ? [
          // With an earlier hold point open only a draft can be kept.
          !(chosen?.why && !x.before) && (
            <button key="send" className="primary" form={form} disabled={busy}>
              {t("Send for inspection")}
            </button>
          ),
          <button key="draft" type="button" disabled={busy} onClick={keep}>
            {t("Save draft")}
          </button>,
        ].filter(Boolean)
      : [];
  return (
    <div className="sitePage rfiForm" data-point={p?.title}>
      <Head {...{ t, back }} status={draft ? t("Draft") : null} />
      <SiteQueue actor={actor} project={x.projectId} />
      {told && (
        <p className="siteCard siteNote" role="status">
          {t(told)}
        </p>
      )}
      <div className="siteScroll rfiGrid">
        <div className="siteList">
          {x.places.length > 0 || (!p && !x.workItem && !x.before) ? (
            <Places {...{ x, t }} pick={(id) => ask({ pointId: id })} />
          ) : null}
          {(p || x.workItem) && (
            <section className="siteCard" data-work>
              <DeskSection title={t("Work")} icon={HardHat} summary={x.workItem?.reference}>
                <Facts
                  rows={[
                    [t("What"), x.workItem?.title],
                    [t("WBS code"), [x.wbsCode, x.wbsName].filter(Boolean).join(" · ") || null],
                    [t("Activity"), x.activity ? x.activity.title : null],
                    [t("Place"), x.location],
                    [t("Whose work"), whose(x.whose, t)],
                    [t("Raised by"), x.requester.name],
                    [t("RFI number and date"), t("Automatic on issue")],
                  ]}
                />
                {start.pointId && !x.workItem && !draft && (
                  <div className="siteButtons">
                    <button type="button" onClick={() => ask({})}>
                      {t("Choose another place")}
                    </button>
                  </div>
                )}
              </DeskSection>
            </section>
          )}
          {x.before && (
            <section className="siteCard" data-again={x.before.reference}>
              <p className="siteWarn" role="note">
                {t("Re-inspection of")} {x.before.reference}: {x.before.remark}
              </p>
            </section>
          )}
          {(p || x.workItem) && !x.before && x.purposes.choices.some((c) => c.points.length) && (
            <section className="siteCard">
              <DeskSection
                title={t("Inspection purpose")}
                icon={ClipboardCheck}
                summary={p?.purpose ? t(purposeNames[p.purpose]) : null}
              >
                <div className="rfiPurposes" role="radiogroup" aria-label={t("Inspection purpose")}>
                  {x.purposes.choices.map((c) => (
                    <label key={c.purpose} data-purpose={c.purpose} data-off={!c.next || undefined}>
                      <input
                        type="radio"
                        name="purpose"
                        checked={p?.purpose === c.purpose}
                        disabled={!c.next || busyRead}
                        onChange={() => ask({ ...place, purpose: c.purpose })}
                      />
                      <span>
                        <b>{t(c.label)}</b>
                        {c.why && (
                          <small>
                            {t(c.why)}
                            {c.waitsFor && ": " + c.waitsFor}
                            {c.request && " · " + c.request.reference}
                          </small>
                        )}
                        {!p && x.purposes.suggested === c.purpose && <small>{t("Comes next")}</small>}
                      </span>
                    </label>
                  ))}
                </div>
                {x.purposes.choices
                  .filter((c) => c.request)
                  .map((c) => (
                    <div className="siteButtons" key={c.purpose}>
                      <button type="button" onClick={() => go(registerPath, "All", c.request.id, x.projectId)}>
                        {t("Open")} {c.request.reference}
                      </button>
                    </div>
                  ))}
              </DeskSection>
            </section>
          )}
          {p && (
            <section className="siteCard" data-step={p.stepNo}>
              <p className="rfiPoint">
                <b>{stepLine(p, t)}</b>
                <span className="siteState">{t(pointTypes[p.pointType])}</span>
              </p>
              {chosen?.waitsFor && (
                <p className="siteWarn" role="note">
                  {t("An earlier hold point is not done")}: {chosen.waitsFor}
                </p>
              )}
              {(x.elements.length > 0 || x.leftOut.length > 0) && (
                <ul className="rfiElements" aria-label={t("Elements")}>
                  {x.elements.map((e) => (
                    <li key={e} data-in={e}>
                      {e}
                    </li>
                  ))}
                </ul>
              )}
              {x.leftOut.map((l) => (
                <p key={l.code} className="siteNote" data-out={l.code}>
                  <b>{l.code}</b> · {t(l.reason)}{" "}
                  {l.request && (
                    <button
                      type="button"
                      onClick={() => go(registerPath, "All", l.request.id, x.projectId)}
                    >
                      {l.request.reference}
                    </button>
                  )}
                  {l.place && (
                    <button type="button" onClick={() => ask(l.place)}>
                      {t("Its own request")}
                    </button>
                  )}
                </p>
              ))}
            </section>
          )}
          {x.missing.map((m) => (
            <p key={m} className="siteCard siteNote" role="status">
              {t(m)}
            </p>
          ))}
          {readError && (
            <p className="siteCard siteWarn" role="alert">
              {t(online ? readError.message : "No signal. The form keeps what you entered.")}
            </p>
          )}
          {p && (
            <section className="siteCard" data-drawings>
              <DeskSection title={t("Drawings")} icon={FileText} count={mine.refs?.length ?? 0}>
                {!online && (
                  <p className="siteNote" role="status">
                    {t("The drawings are attached when there is signal")}
                  </p>
                )}
                <DrawingRefPicker
                  key={key}
                  {...{ actor }}
                  projectId={x.projectId}
                  wbsCode={x.wbsCode ?? ""}
                  activityId={x.activityId ?? ""}
                  locationId={x.location ?? ""}
                  refs={mine.refs}
                  removed={mine.removed}
                  change={({ refs, removed }) => put({ refs, removed, picked: true })}
                />
              </DeskSection>
            </section>
          )}
        </div>
        <div className="siteList">
          {p && (
            <section className="siteCard">
              <DeskSection title={t("Ask for")} icon={Ruler}>
                <form id={form} className="siteForm" onSubmit={submit}>
                  <label>
                    {t("Time asked for")}
                    <input
                      type="datetime-local"
                      required
                      value={mine.at}
                      onChange={(e) => put({ at: e.target.value })}
                    />
                    <small>
                      {t("Notice before an inspection")}: {x.noticeHours} {t("h")} · {t("Earliest")}{" "}
                      {moment(x.earliest)}
                    </small>
                  </label>
                  {short && (
                    <label className="rfiUrgent">
                      {t("Urgent: say why")}
                      <textarea
                        required
                        minLength={5}
                        maxLength={300}
                        rows={2}
                        value={mine.urgent}
                        onChange={(e) => put({ urgent: e.target.value })}
                      />
                      <small>{t("The Construction Manager is told")}</small>
                    </label>
                  )}
                  <label>
                    {t("Quality Engineer")}
                    <select value={mine.inspector} onChange={(e) => put({ inspector: e.target.value })}>
                      <option value="">{t("Any Quality Engineer of the project")}</option>
                      {x.inspectors.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t("Remark, if any")}
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={mine.note}
                      onChange={(e) => put({ note: e.target.value })}
                    />
                  </label>
                  <PhotoPick
                    {...{ actor, t }}
                    projectId={x.projectId}
                    photos={mine.photos}
                    change={(photos) => put({ photos })}
                  />
                  <p className="siteNote" data-photos={count}>
                    {t("Photos needed")}: {x.photos}
                    {kept.length > 0 && " · " + t("In the draft") + ": " + kept.length}
                  </p>
                  {!online && (
                    <p className="siteNote" role="status">
                      {t("Saved on the phone, sends when online. The drawings and the checklist are attached then.")}
                    </p>
                  )}
                  {error}
                </form>
              </DeskSection>
            </section>
          )}
          {x.checklist && (
            <Checklist
              lines={x.checklist.lines}
              title={x.checklist.title}
              number={x.checklist.reference + " Rev " + x.checklist.revision}
              open={!phone}
              t={t}
            />
          )}
          <Quantities rows={x.quantities} t={t} />
          {!phone && buttons.length > 0 && (
            <section className="siteCard">
              <div className="siteButtons">{buttons}</div>
            </section>
          )}
        </div>
      </div>
      {phone && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
    </div>
  );
}
// The planned points that can be asked for now, the next ones by their date first.
function Places({ x, pick, t }) {
  return (
    <section className="siteCard">
      <DeskSection title={t("What is ready for inspection")} icon={ClipboardCheck} count={x.places.length}>
        {x.places.length ? (
          <ul className="siteRows">
            {x.places.map((p) => (
              <li key={p.id}>
                <button type="button" className="workRow sitePick deskRow" data-place={p.title} onClick={() => pick(p.id)}>
                  <span>
                    <b>{p.title}</b>
                    <small>
                      {[p.location, p.purpose && t(purposes[p.purpose])].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                  {p.plannedOn && <span className="siteState">{shortDay(p.plannedOn)}</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="siteNote" role="status">
            {t("No planned point can be asked for now")}
          </p>
        )}
      </DeskSection>
    </section>
  );
}
