// What people see at the site. The list with what is open, overdue and to verify, one
// observation from its photo to its closure, and the form on the phone, also without
// signal. ?id=new opens the form, ?q=equipment~<id> fills it from the register.
import { useEffect, useState } from "react";
import { Camera, CheckCheck, Eye, ListChecks, MapPin, Plus, Wrench } from "lucide-react";
import { observationKinds, severities } from "../../../shared/hse";
import { inspectionsPath, observationLists, observationsPath } from "../../../shared/hseChecks";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { Overlay } from "../../platform/shell/ShellParts";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm, Paper } from "../qa/testParts";
import { Reason } from "../qa/testForms";
import { Facts, PhotoPick, shortDay, SiteQueue, useEntry } from "../site/deskParts";
import { keptWords, newObservation, ObservationFields, observationBody, place, sayNext, sitesPath, useCheckForm, useTold } from "./checkParts";
import { PenaltyPanel } from "./PenaltyPanel";
import { hour, indiaDay, Pages, useSite, useTop, Wait } from "./workerParts";
import { hseText } from "./words";
const api = "hse/observations",
  when = (at) => fullDate(indiaDay(at)) + ", " + hour(at);
const State = ({ x, t }) => (
  <span className="siteState" data-tone={x.late ? "bad" : x.state === "CLOSED" ? "good" : undefined}>
    {x.late ? (x.lateDays ? `${t("Overdue")} ${x.lateDays} ${t(x.lateDays === 1 ? "day" : "days")}` : t("Overdue")) : t(x.stateWord)}
  </span>
);
export default function Observations({ actor, go, route, scope }) {
  const t = hseText(actor.language),
    phone = usePhone(),
    site = useSite(scope, t, sitesPath),
    { project } = site,
    fresh = route.id === "new",
    record = route.id && !fresh,
    [version, bump] = useState(0),
    [list, pick] = useState("open"),
    [search, find] = useState(""),
    [severity, narrow] = useState(""),
    [page, turn] = useState(1),
    [doing, act] = useState(""),
    [told, tell] = useTold(),
    refresh = () => bump((n) => n + 1),
    { data, error } = useServerData(
      !!project && !route.id,
      api,
      "",
      { projectId: project, list, page, ...(search && { q: search }), ...(severity && { severity }) },
      String(version),
      true,
    ),
    one = useServerData(!!record, api + "/" + route.id, "", undefined, String(version), true),
    d = record ? one.data : null,
    // The phone reads the form while the list is open, for the next one without signal.
    mine = useCheckForm(actor, api + "/form", project, !!project && (fresh || !!data?.can.raise), version),
    add = !route.id && data?.can.raise && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => go(observationsPath, "All", "new", project)}>
        <Plus size={16} aria-hidden="true" />
        {t("New observation")}
      </button>
    ),
    home = () => go(observationsPath, "All", "", scope);
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  useTop(route.id);
  const steps = d && [
    d.can.act && (
      <button key="act" type="button" className="primary" onClick={() => act("done")}>
        {t("Action done")}
      </button>
    ),
    d.can.close && (
      <button key="close" type="button" className="primary" onClick={() => act("close")}>
        {t("Close the observation")}
      </button>
    ),
    d.can.close && (
      <button key="open" type="button" onClick={() => act("reopen")}>
        {t("Not enough")}
      </button>
    ),
  ].filter(Boolean);
  return (
    <div className="sitePage hseChecks">
      <PageHeader
        title={fresh ? t("New observation") : record ? (d?.reference ?? t("Safety observation")) : t("Safety observations")}
        parent={t(route.id ? "Safety observations" : "Safety")}
        glyph={<Eye />}
        t={t}
        back={() => (route.id ? home() : go("/home", "All", "", scope))}
        project={route.id ? null : site.select}
        primary={phone ? null : add || null}
      />
      {fresh ? (
        !mine.form ? (
          <Wait error={mine.error ?? site.error} t={t} />
        ) : (
          <NewOne
            {...{ actor, project, phone, t }}
            form={mine.form}
            equipmentId={route.q?.startsWith("equipment~") ? route.q.slice(10) : ""}
            close={home}
            done={({ queued, result }) => {
              refresh();
              if (result) go(observationsPath, "All", result.id, project);
              else {
                if (queued) {
                    sayNext(keptWords);
                    tell(keptWords);
                  }
                home();
              }
            }}
          />
        )
      ) : record ? (
        !d ? (
          <Wait error={one.error} t={t} />
        ) : (
          <>
            <SiteQueue actor={actor} project={d.projectId} />
            <One {...{ d, go, t }} refresh={refresh} language={actor.language}>{!phone && steps.length > 0 && <div className="siteButtons">{steps}</div>}</One>
            {phone && steps.length > 0 && <PhoneActionBar t={t}>{steps}</PhoneActionBar>}
          </>
        )
      ) : (
        <>
          <SiteQueue actor={actor} project={project} />
          {told && (
            <p className="siteCard siteNote" role="status">
              {t(told)}
            </p>
          )}
          <div className="siteScroll hseStack">
            <Toolbar
              t={t}
              filterSheet
              active={!!severity}
              filters={
                <div className="siteForm">
                  <label>
                    {t("Severity")}
                    <select
                      value={severity}
                      onChange={(e) => {
                        turn(1);
                        narrow(e.target.value);
                      }}
                    >
                      <option value="">{t("All")}</option>
                      {Object.entries(severities).map(([k, word]) => (
                        <option key={k} value={k}>
                          {t(word)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              }
              search={
                <input
                  type="search"
                  placeholder={t("Search observations")}
                  aria-label={t("Search observations")}
                  value={search}
                  onChange={(e) => {
                    turn(1);
                    find(e.target.value);
                  }}
                />
              }
              tabs={
                <DeskTabs label={t("Lists")}>
                  {Object.entries(observationLists).map(([k, word]) => (
                    <button
                      key={k}
                      type="button"
                      data-list={k}
                      aria-pressed={list === k}
                      onClick={() => {
                        turn(1);
                        pick(k);
                      }}
                    >
                      {t(word)} {data?.counts[k] ?? ""}
                    </button>
                  ))}
                </DeskTabs>
              }
            />
            {!data ? (
              <Wait error={error ?? site.error} t={t} />
            ) : (
              <section className="siteCard" data-total={data.total}>
                {!data.rows.length && (
                  <p className="siteNote" role="status">
                    {t("No observation here")}
                  </p>
                )}
                <ul className="siteRows">
                  {data.rows.map((x) => (
                    <li key={x.id}>
                      <button type="button" className="workRow sitePick deskRow" data-observation={x.reference} onClick={() => go(observationsPath, "All", x.id, x.projectId)}>
                        <span>
                          <small>{[x.reference, shortDay(indiaDay(x.seenAt)), t(observationKinds[x.kind]), x.kind !== "POSITIVE" && t(severities[x.severity])].filter(Boolean).join(" · ")}</small>
                          <b>{x.finding}</b>
                          <small>{[x.location, x.party ?? t("Our own people")].join(" · ")}</small>
                        </span>
                        <State x={x} t={t} />
                      </button>
                    </li>
                  ))}
                </ul>
                <Pages {...{ data, page, turn, t }} />
              </section>
            )}
          </div>
          {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
        </>
      )}
      {doing === "done" && (
        <ActionForm
          {...{ actor, d, t }}
          close={() => act("")}
          done={({ queued }) => {
            act("");
            if (queued) tell(keptWords);
            refresh();
          }}
        />
      )}
      {["close", "reopen"].includes(doing) && (
        <EntryForm
          title={t(doing === "close" ? "Close the observation" : "Not enough")}
          press={doing === "close" ? "Close the observation" : "Open it again"}
          t={t}
          close={() => act("")}
          done={() => {
            act("");
            refresh();
          }}
          save={(v, send) =>
            send(`${api}/${d.id}/close`, { version: d.version, result: doing === "close" ? "CLOSE" : "REOPEN", ...(v.reason && { remark: v.reason }) })
          }
        >
          <p>{d.actionWords}</p>
          {doing === "reopen" ? <Reason t={t} label="What is missing" least={3} /> : <p className="siteNote">{t("You have looked at the place, and the action is enough.")}</p>}
        </EntryForm>
      )}
    </div>
  );
}
function One({ d, go, refresh, language, children, t }) {
  return (
    <div className="siteList hseTwo siteScroll">
      <section className="siteCard" data-detail={d.reference}>
        <DeskSection title={t(observationKinds[d.kind])} icon={Eye}>
          <div className="siteHead">
            <h3>{d.finding}</h3>
            <State x={d} t={t} />
          </div>
          {d.pictures.map((f) => (
            <Paper key={f.id} file={f} name="Photo" t={t} />
          ))}
          <Facts
            rows={[
              [t("Severity"), d.kind === "POSITIVE" ? null : t(severities[d.severity])],
              [t("Place"), d.location],
              [t("Part of the work"), d.wbsCode],
              [t("Party"), d.party ? d.party + (d.workOrder ? ` (${d.workOrder})` : "") : t("Our own people")],
              [t("Rule"), d.ruleCode && `${d.ruleCode}${d.rule ? " · " + t(d.rule) : ""}`],
              [t("Instance"), d.instanceNo],
              [t("How many people"), d.persons],
              [t("Permit"), d.permit],
              [t("Equipment"), d.equipment],
              [t("Seen"), when(d.seenAt)],
              [t("Raised by"), d.raisedBy ?? t("The ERP, from the register")],
              [t("Entered"), d.offline ? t("Without signal") : null],
            ]}
          />
          {d.inspectionId && (
            <div className="siteButtons">
              <button type="button" onClick={() => go(inspectionsPath, "All", d.inspectionId, d.projectId)}>
                <ListChecks size={16} aria-hidden="true" />
                {t("Open the inspection")}
              </button>
            </div>
          )}
        </DeskSection>
      </section>
      {d.kind !== "POSITIVE" && (
        <section className="siteCard" data-state={d.state}>
          <DeskSection title={t("Action")} icon={d.state === "CLOSED" ? CheckCheck : Wrench}>
            <Facts
              rows={[
                [t("Action needed"), d.actionNeeded],
                [t("Due"), when(d.dueAt)],
                [t("What was done"), d.actionWords],
                [t("Done on"), d.actionAt && when(d.actionAt)],
                [t("Done by"), d.actionBy],
                [t("Closed"), d.closedAt && when(d.closedAt)],
                [t("Closed by"), d.closedBy],
              ]}
            />
            {d.escalated && <p className="siteWarn">{t("More than a day late: the Construction Manager has it too")}</p>}
            {d.state === "OPEN" && d.verifyNote && (
              <p className="siteWarn">
                {t("Not enough")}: {d.verifyNote}
              </p>
            )}
            {d.state === "ACTION_DONE" && !d.can.close && <p className="siteNote">{t("Another person verifies the action")}</p>}
            {d.actionPictures.map((f) => (
              <Paper key={f.id} file={f} name="Photo" t={t} />
            ))}
            {children}
          </DeskSection>
        </section>
      )}
      <PenaltyPanel {...{ d, go, refresh, language, t }} />
    </div>
  );
}
function ActionForm({ actor, d, close, done, t }) {
  const { busy, save, error } = useEntry(actor, t),
    [photos, change] = useState([]),
    [gap, ask] = useState(false);
  return (
    <Overlay title={t("Action done")} close={close} t={t}>
      <form
        className="siteForm"
        onSubmit={(e) => {
          e.preventDefault();
          const words = new FormData(e.currentTarget).get("words");
          if (!photos.length) return ask(true);
          save(
            { path: `${api}/${d.id}/action`, method: "POST", record: "observation/" + d.id, name: d.reference + " · " + t("Action done"), projectId: d.projectId, photos, body: { version: d.version, words } },
            done,
          );
        }}
      >
        <p>{d.finding}</p>
        <label>
          {t("What was done")}
          <textarea name="words" required maxLength={1000} rows={3} />
        </label>
        <PhotoPick {...{ actor, photos, change, t }} projectId={d.projectId} />
        {gap && !photos.length && <p role="alert">{t("Add a photo of the work")}</p>}
        {error}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
// Photo first, then what, where, who and until when.
function NewOne({ actor, form, project, phone, equipmentId, close, done, t }) {
  const { busy, save, error } = useEntry(actor, t),
    tool = useServerData(!!equipmentId, api + "/form", "", { projectId: project, equipment: equipmentId }).data?.equipment ?? null,
    [photos, change] = useState([]),
    [v, set] = useState(newObservation({ kind: "UNSAFE_ACT" })),
    [filled, fill] = useState(false);
  useEffect(() => {
    if (!tool || filled) return;
    fill(true);
    set((now) => ({
      ...now,
      kind: "UNSAFE_CONDITION",
      equipmentId: tool.id,
      location: tool.location,
      finding: tool.tag + (tool.over ? ": " + t("Its time is over") : ""),
      workOrderId: form.parties.find((p) => p.subcontractorId === tool.subcontractorId)?.workOrderId ?? "",
      subcontractorId: tool.subcontractorId ?? undefined,
    }));
  }, [tool]);
  async function submit(e) {
    e.preventDefault();
    const at = new Date().toISOString(),
      here = await place();
    save(
      {
        path: api,
        method: "POST",
        record: "observation/" + project + "/" + at,
        name: t("Observation") + " · " + v.finding.slice(0, 60),
        projectId: project,
        photos,
        body: { projectId: project, seenAt: at, ...(here && { place: here }), ...observationBody(v, at) },
      },
      done,
    );
  }
  const press = (
    <button key="save" type="submit" form="observation" className="primary" disabled={busy}>
      {t("Save")}
    </button>
  );
  return (
    <>
    <form id="observation" className="siteList hseTwo siteScroll" onSubmit={submit}>
      <section className="siteCard checkPhotoFirst" data-photos={photos.length}>
        <DeskSection title={t("Photo")} icon={Camera} count={photos.length}>
          <PhotoPick {...{ actor, photos, change, t }} projectId={project} />
          <p className="siteNote">
            <MapPin size={15} aria-hidden="true" /> {t("The place of the phone is saved with the entry")}
          </p>
        </DeskSection>
      </section>
      <section className="siteCard">
        <DeskSection title={t("What you saw")} icon={Eye}>
          <div className="siteForm checkFields">
            <ObservationFields {...{ form, v, set, t }} />
            {error}
            {!phone && (
              <div className="siteActs">
                <button type="button" onClick={close}>
                  {t("Close")}
                </button>
                {press}
              </div>
            )}
          </div>
        </DeskSection>
      </section>
    </form>
    {phone && <PhoneActionBar t={t}>{press}</PhoneActionBar>}
    </>
  );
}
