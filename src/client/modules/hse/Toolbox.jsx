// The toolbox talks of a site: the topic that the server suggests from yesterday or
// from the plan, the talk with its attendance and photos, and who missed the week.
import { useEffect, useState } from "react";
import { CalendarClock, Lightbulb, Megaphone, UserX, X } from "lucide-react";
import { talksPath, topicSources } from "../../../shared/hseWorkers";
import { fullDate } from "../../../shared/longDate";
import { todayIST } from "../../../shared/today";
import { useServerData } from "../../platform/shell/useNavigation";
import { Overlay } from "../../platform/shell/ShellParts";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { EntryForm, Paper } from "../qa/testParts";
import { Facts, PhotoPick, SiteQueue, useEntry } from "../site/deskParts";
import { cardCode, useGateList } from "./gateList";
import { CardField, hour, Pages, useSite, useTop, Wait } from "./workerParts";
import { hseText } from "./words";
const api = "hse/toolbox-talks";
export default function Toolbox({ actor, go, route, scope }) {
  const t = hseText(actor.language),
    phone = usePhone(),
    site = useSite(scope, t),
    { project } = site,
    [version, bump] = useState(0),
    [doing, act] = useState(null),
    [told, tell] = useState(""),
    refresh = () => bump((n) => n + 1),
    q = { projectId: project },
    { data, error } = useServerData(!!project && !route.id, api, "", q, String(version), true),
    hint = useServerData(!!project && !route.id, api + "/suggest", "", q, String(version), true).data,
    one = useServerData(!!route.id, api + "/" + route.id, "", undefined, "", true),
    hold = data?.can.hold && (
      <button type="button" className={phone ? "primary" : "siteView"} onClick={() => act({ topic: null })}>
        <Megaphone size={16} aria-hidden="true" />
        {t("Toolbox talk")}
      </button>
    );
  const people = useGateList(actor, project, !!data?.can.hold && !route.id, version);
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  useTop(route.id);
  return (
    <div className="sitePage hseTalks">
      <PageHeader
        title={route.id ? (one.data?.reference ?? t("Toolbox talk")) : t("Toolbox talks")}
        parent={t(route.id ? "Toolbox talks" : "Safety")}
        glyph={<Megaphone />}
        t={t}
        back={() => (route.id ? go(talksPath, "All", "", scope) : go("/home", "All", "", scope))}
        project={route.id ? null : site.select}
        primary={route.id || phone ? null : hold || null}
      />
      {route.id ? (
        one.data ? (
          <Talk d={one.data} t={t} />
        ) : (
          <Wait error={one.error} t={t} />
        )
      ) : !data ? (
        <Wait error={error ?? site.error} t={t} />
      ) : (
        <>
          <SiteQueue actor={actor} project={project} />
          {told && (
            <p className="siteCard siteNote" role="status">
              {t(told)}
            </p>
          )}
          <div className="siteList hseTwo siteScroll">
            <section className="siteCard" data-suggestions={hint?.rows.length}>
              <DeskSection title={t("Topic for today")} icon={Lightbulb} count={hint?.rows.length}>
                {hint && !hint.rows.length && (
                  <p className="siteNote">{t("Nothing is planned and yesterday brought no finding")}</p>
                )}
                <ul className="siteRows">
                  {(hint?.rows ?? []).map((x) => (
                    <li key={x.id} className="hseRow" data-source={x.reference ?? "PLAN"}>
                      <span>
                        <b>{x.topic}</b>
                        <small>{[t(topicSources[x.source]), x.reference, x.location, x.crew].filter(Boolean).join(" · ")}</small>
                      </span>
                      {data.can.hold && (
                        <button type="button" className="siteView" onClick={() => act({ topic: x })}>
                          {t("Take this")}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </DeskSection>
            </section>
            <section className="siteCard" data-talks={data.total}>
              <DeskSection title={t("Talks")} icon={Megaphone} count={data.total}>
                {!data.rows.length && <p className="siteNote">{t("No talk yet")}</p>}
                <ul className="siteRows">
                  {data.rows.map((x) => (
                    <li key={x.id}>
                      <button
                        type="button"
                        className="workRow sitePick deskRow"
                        data-talk={x.reference}
                        onClick={() => go(talksPath, "All", x.id, project)}
                      >
                        <span>
                          <small>
                            {[x.reference, x.today ? t("Today") + " " + hour(x.heldAt) : fullDate(x.heldAt), x.location, x.crew]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                          <b>{x.topic}</b>
                          <small>{[x.heldBy, x.source?.reference].filter(Boolean).join(" · ")}</small>
                        </span>
                        <span className="siteState">
                          {t("Present")} {x.present}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </DeskSection>
            </section>
            <Absent {...{ project, version, t }} />
            <section className="siteCard" data-plan={data.plan.length}>
              <DeskSection title={t("Plan of topics")} icon={CalendarClock} count={data.plan.length}>
                {data.can.plan && (
                  <div className="siteButtons">
                    <button type="button" onClick={() => act("plan")}>
                      {t("Plan a topic")}
                    </button>
                  </div>
                )}
                {!data.plan.length && <p className="siteNote">{t("No topic is planned")}</p>}
                <ul className="siteRows">
                  {data.plan.map((x) => (
                    <li key={x.id} className="hseRow">
                      <span>
                        <b>{x.topic}</b>
                        <small>{[fullDate(x.day), x.crew ?? t("Whole site")].join(" · ")}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              </DeskSection>
            </section>
          </div>
          {phone && hold && <PhoneActionBar t={t}>{hold}</PhoneActionBar>}
        </>
      )}
      {doing === "plan" && (
        <EntryForm
          title={t("Plan a topic")}
          t={t}
          close={() => act(null)}
          done={() => {
            act(null);
            refresh();
          }}
          save={(v, send) =>
            send("hse/toolbox-topics", { projectId: project, day: v.day, topic: v.topic, crew: v.crew || null })
          }
        >
          <label>
            {t("Date")}
            <input name="day" type="date" required min={todayIST()} defaultValue={todayIST()} />
          </label>
          <label>
            {t("Topic")}
            <input name="topic" required maxLength={200} />
          </label>
          <label>
            {t("Crew, empty for the whole site")}
            <input name="crew" maxLength={80} />
          </label>
        </EntryForm>
      )}
      {doing && doing !== "plan" && (
        <TalkForm
          {...{ actor, project, people, t }}
          from={doing.topic}
          close={() => act(null)}
          done={({ queued, result }) => {
            act(null);
            tell(queued ? "Kept on this phone. It goes out when there is signal." : "Saved");
            if (result) go(talksPath, "All", result.id, project);
          }}
        />
      )}
    </div>
  );
}
function Absent({ project, version, t }) {
  const [page, turn] = useState(1),
    { data } = useServerData(true, api + "/absent", "", { projectId: project, page }, String(version), true);
  if (!data) return null;
  return (
    <section className="siteCard" data-absent={data.total}>
      <DeskSection title={t("Not in a talk this week")} icon={UserX} count={data.total} initial={data.total > 0}>
        <p className="siteNote">
          {t("Let in at the gate since")} {fullDate(data.from)}
          {data.unnamed > 0 && ` · ${t("Talks with a head count only")}: ${data.unnamed}`}
        </p>
        <ul className="siteRows">
          {data.rows.map((w) => (
            <li key={w.id} className="hseRow" data-worker={w.code}>
              <span>
                <b>{[w.code, w.name].filter(Boolean).join(" · ")}</b>
                <small>{[t(w.trade), w.party ?? t("Our own worker")].join(" · ")}</small>
              </span>
            </li>
          ))}
        </ul>
        <Pages {...{ data, page, turn, t }} />
      </DeskSection>
    </section>
  );
}
function Talk({ d, t }) {
  return (
    <div className="siteList hseTwo">
      <section className="siteCard" data-detail={d.reference}>
        <DeskSection title={t("Toolbox talk")} icon={Megaphone}>
          <Facts
            rows={[
              [t("Topic"), d.topic],
              [t("Held"), fullDate(d.heldAt) + ", " + hour(d.heldAt)],
              [t("Place"), d.location],
              [t("Crew"), d.crew ?? t("Whole site")],
              [t("Held by"), d.heldBy],
              [t("Present"), d.present],
              [t("Named"), d.named],
              [t("Topic from"), d.source && [t(topicSources[d.source.type]), d.source.reference].filter(Boolean).join(" · ")],
              [t("Entered"), d.offline ? t("Without signal") : null],
            ]}
          />
          {d.pictures.map((f) => (
            <Paper key={f.id} file={f} name="Photo" t={t} />
          ))}
        </DeskSection>
      </section>
      <section className="siteCard">
        <DeskSection title={t("Who was there")} icon={Megaphone} count={d.workers.length} initial={d.workers.length < 40}>
          <ul className="siteRows">
            {d.workers.map((w) => (
              <li key={w.code} className="hseRow">
                <span>{[w.code, w.name, t(w.trade)].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
    </div>
  );
}
// The form on the phone: the topic, the crew, the cards of who is there, photos.
function TalkForm({ actor, project, people, from, close, done, t }) {
  const { busy, save, error } = useEntry(actor, t),
    [codes, name] = useState([]),
    [photos, change] = useState([]),
    [topic, write] = useState(from?.topic ?? ""),
    [count, set] = useState(""),
    [unknown, miss] = useState("");
  const add = (text) => {
    const code = cardCode(text),
      here = !people || people.some((x) => x.worker.code === code);
    miss(here ? "" : code);
    if (here) name((all) => (all.includes(code) ? all : [...all, code]));
  };
  function submit(e) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)),
      at = new Date().toISOString();
    save(
      {
        path: api,
        method: "POST",
        record: "talk/" + project + "/" + at,
        name: t("Toolbox talk") + " · " + topic,
        projectId: project,
        photos,
        body: {
          projectId: project,
          topic,
          crew: v.crew || null,
          location: v.location || null,
          heldAt: at,
          workerCodes: codes,
          ...(count && { present: Number(count) }),
          // Another topic than the suggested one does not come from there.
          ...(from && { source: { type: from.source, id: from.id } }),
        },
      },
      done,
    );
  }
  return (
    <Overlay title={t("Toolbox talk")} close={close} t={t}>
      <CardField receive={add} press="Add" people={people} t={t} />
      {unknown && (
        <p role="alert">
          {t("This card is not known at this site")}: {unknown}
        </p>
      )}
      <p className="hseChips" data-present={codes.length} aria-live="polite">
        <b>
          {t("Present")} {codes.length}
        </b>
        {codes.map((c) => (
          <button key={c} type="button" aria-label={t("Remove") + " " + c} onClick={() => name(codes.filter((x) => x !== c))}>
            {c} <X size={14} aria-hidden="true" />
          </button>
        ))}
      </p>
      <form className="siteForm" onSubmit={submit}>
        <label>
          {t("Topic")}
          <textarea name="topic" required maxLength={200} value={topic} onChange={(e) => write(e.target.value)} />
        </label>
        {from && (
          <p>
            {t(topicSources[from.source])} {from.reference}
          </p>
        )}
        <div className="sitePair">
          <label>
            {t("Crew")}
            <input name="crew" maxLength={80} defaultValue={from?.crew ?? ""} />
          </label>
          <label>
            {t("Place")}
            <input name="location" maxLength={200} />
          </label>
        </div>
        <label>
          {t("Head count, where not every card is read")}
          <input
            type="number"
            inputMode="numeric"
            min={Math.max(1, codes.length)}
            max={5000}
            value={count}
            required={!codes.length}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <PhotoPick {...{ actor, photos, change, t }} projectId={project} />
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
