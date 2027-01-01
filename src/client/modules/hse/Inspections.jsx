// The inspections of a site: what is due today, what was done, and the types that the
// Safety Manager keeps. ?q=<type>~<thing> opens the inspection itself.
import { useEffect, useState } from "react";
import { CalendarClock, ClipboardCheck, History, ListChecks, Plus, Settings2 } from "lucide-react";
import { checkSubjects, howOften, inspectionsPath, observationsPath } from "../../../shared/hseChecks";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { EntryForm, Paper } from "../qa/testParts";
import { lineText } from "../qa/words";
import { Facts, shortDay, SiteQueue } from "../site/deskParts";
import { figure, keptWords, sayNext, sitesPath, useCheckForm, useTold } from "./checkParts";
import { AnswerWord, InspectLines } from "./InspectLines";
import { hour, indiaDay, Pages, useSite, useTop, Wait } from "./workerParts";
import { hseText } from "./words";
export default function Inspections({ actor, go, route, scope }) {
  const t = hseText(actor.language),
    phone = usePhone(),
    site = useSite(scope, t, sitesPath),
    { project } = site,
    [version, bump] = useState(0),
    [page, turn] = useState(1),
    [type, pick] = useState(""),
    [told, tell] = useTold(),
    [doing, act] = useState(null),
    refresh = () => bump((n) => n + 1),
    [code, thingId] = (route.q || "").split("~").map(decodeURIComponent),
    list = useServerData(
      !!project && !route.id && !code,
      "hse/inspections",
      "",
      { projectId: project, page, ...(type && { type }) },
      String(version),
      true,
    ),
    { data } = list,
    one = useServerData(!!route.id, "hse/inspections/" + route.id, "", undefined, "", true),
    mine = useCheckForm(actor, "hse/inspections/form", project, !!project && !route.id && (!!code || !!data?.can.inspect), version),
    schedule = code ? mine.form?.schedules.find((x) => x.code === code) : null,
    thing = schedule?.things.find((x) => x.id === thingId) ?? null,
    start = (x) => go(inspectionsPath, "All", "", project, { q: [x.code, x.id].filter(Boolean).map(encodeURIComponent).join("~") }),
    home = () => go(inspectionsPath, "All", "", scope);
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  useTop(route.id + "/" + route.q);
  return (
    <div className="sitePage hseChecks">
      <PageHeader
        title={route.id ? (one.data ? t(one.data.title) : t("Safety inspection")) : code ? (schedule ? t(schedule.title) : t("Safety inspection")) : t("Safety inspections")}
        parent={t(route.id || code ? "Safety inspections" : "Safety")}
        glyph={<ClipboardCheck />}
        t={t}
        back={() => (route.id || code ? home() : go("/home", "All", "", scope))}
        project={route.id || code ? null : site.select}
      />
      {route.id ? (
        one.data ? (
          <Done d={one.data} {...{ go, t }} />
        ) : (
          <Wait error={one.error} t={t} />
        )
      ) : code ? (
        !mine.form ? (
          <Wait error={mine.error ?? site.error} t={t} />
        ) : !schedule || (thingId && !thing) || (!thingId && schedule.subject !== "SITE") ? (
          <p className="siteCard siteNote" role="status">
            {t("This inspection is not there any more")}
          </p>
        ) : (
          <>
            {thing && (
              <p className="siteCard siteNote" data-thing={thing.tag}>
                <b>{thing.tag}</b> · {t(thing.location)}
              </p>
            )}
            <InspectLines
              key={route.q}
              {...{ actor, project, schedule, thing, t }}
              form={mine.form}
              again={refresh}
              done={({ queued, result }) => {
                refresh();
                if (result) go(inspectionsPath, "All", result.id, project);
                else {
                  if (queued) {
                    sayNext(keptWords);
                    tell(keptWords);
                  }
                  home();
                }
              }}
            />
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
          {!data ? <Wait error={list.error ?? site.error} t={t} /> : <div className="siteList hseTwo siteScroll">
            <div className="siteList">
            <Due rows={data.due.filter((x) => x.now)} can={data.can.inspect} start={start} t={t} />
            <Due rows={data.due.filter((x) => !x.now)} later can={data.can.inspect} start={start} t={t} />
            <section className="siteCard" data-types={data.types.length}>
              <DeskSection title={t("Kinds of inspection")} icon={Settings2} count={data.types.length} initial={!phone || !data.types.length}>
                {!data.types.length && (
                  <p className="siteNote">{t("The Safety Manager adds the inspections of the site with their lines")}</p>
                )}
                <ul className="siteRows">
                  {data.types.map((x) => (
                    <li key={x.code} className="hseRow">
                      <span>
                        <b>{t(x.title)}</b>
                        <small>{[t(howOften[x.every]), t(checkSubjects[x.subject])].join(" · ")}</small>
                      </span>
                      {!x.inUse && <span className="siteState">{t("Not in use")}</span>}
                      {data.can.types && (
                        <button type="button" className="siteView" onClick={() => act(x)}>
                          {t("Change")}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {data.can.types && (
                  <div className="siteButtons">
                    <button type="button" onClick={() => act("new")}>
                      <Plus size={16} aria-hidden="true" />
                      {t("Add an inspection")}
                    </button>
                  </div>
                )}
              </DeskSection>
            </section>
            </div>
            <div className="siteList">
            <section className="siteCard" data-done={data.total}>
              <DeskSection title={t("Done")} icon={History} count={data.total}>
                <label className="checkFilter">
                  <span>{t("Inspection")}</span>
                  <select
                    value={type}
                    onChange={(e) => {
                      turn(1);
                      pick(e.target.value);
                    }}
                  >
                    <option value="">{t("All")}</option>
                    {data.types.map((x) => (
                      <option key={x.code} value={x.code}>
                        {t(x.title)}
                      </option>
                    ))}
                  </select>
                </label>
                {!data.rows.length && <p className="siteNote">{t("No inspection yet")}</p>}
                <ul className="siteRows">
                  {data.rows.map((x) => (
                    <li key={x.id}>
                      <button type="button" className="workRow sitePick deskRow" data-inspection={x.tag ?? x.title} onClick={() => go(inspectionsPath, "All", x.id, project)}>
                        <span>
                          <b>{[x.tag, t(x.title)].filter(Boolean).join(" · ")}</b>
                          <small>
                            {[shortDay(indiaDay(x.doneAt)) + ", " + hour(x.doneAt), x.by].filter(Boolean).join(" · ")}
                          </small>
                        </span>
                        <Result x={x} t={t} />
                      </button>
                    </li>
                  ))}
                </ul>
                <Pages {...{ data, page, turn, t }} />
              </DeskSection>
            </section>
            </div>
          </div>}
        </>
      )}
      {doing && (
        <TypeForm
          x={doing === "new" ? null : doing}
          {...{ project, t }}
          close={() => act(null)}
          done={() => {
            act(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}
// A new kind of inspection with its first lines. Later its lines change only through
// the checklist settings, with their approval.
function TypeForm({ x, project, ...props }) {
  const { t } = props;
  return (
    <EntryForm
      {...props}
      title={t(x ? "Change the inspection" : "Add an inspection")}
      save={(v, send) =>
        x
          ? send("hse/inspection-schedules/" + x.id, { projectId: x.projectId, version: x.version, title: v.title, every: v.every, inUse: v.inUse === "on" }, { method: "PUT" })
          : send("hse/inspection-schedules", {
              projectId: v.every_project === "on" ? null : project,
              title: v.title,
              every: v.every,
              subject: v.subject,
              lines: v.lines.split("\n").map((text) => text.trim()).filter(Boolean).map((text) => ({ text })),
            })
      }
    >
      <label>
        {t("Inspection")}
        <input name="title" required maxLength={120} defaultValue={x?.title} />
      </label>
      <label>
        {t("How often")}
        <select name="every" defaultValue={x?.every}>
          {Object.entries(howOften).map(([k, word]) => (
            <option key={k} value={k}>
              {t(word)}
            </option>
          ))}
        </select>
      </label>
      {x ? (
        <label className="qaCheck">
          <input type="checkbox" name="inUse" defaultChecked={x.inUse} />
          {t("In use")}
        </label>
      ) : (
        <>
          <label>
            {t("What is inspected")}
            <select name="subject">
              {Object.entries(checkSubjects).map(([k, word]) => (
                <option key={k} value={k}>
                  {t(word)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Lines, one in each row")}
            <textarea name="lines" required rows={5} />
          </label>
          <label className="qaCheck">
            <input type="checkbox" name="every_project" />
            {t("For every project")}
          </label>
        </>
      )}
    </EntryForm>
  );
}
const Result = ({ x, t }) => (
  <span className="siteState" data-tone={x.passed ? "good" : "bad"}>
    {x.passed ? t("In order") : `${t("No")} ${x.noes} / ${x.lines}`}
  </span>
);
function Due({ rows, later = false, can, start, t }) {
  return (
    <section className="siteCard" {...(later ? { "data-later": rows.length } : { "data-due": rows.length })}>
      <DeskSection title={t(later ? "Coming next" : "To inspect now")} icon={later ? CalendarClock : ListChecks} count={rows.length} initial={!later || rows.length < 8}>
        {!rows.length && <p className="siteNote">{t(later ? "Nothing is planned" : "Nothing is due today")}</p>}
        <ul className="siteRows">
          {rows.map((x) => {
            const inside = (
              <>
                <span>
                  <b>{x.tag ? x.tag + " · " + t(x.location) : t(x.title)}</b>
                  <small>
                    {[x.tag && t(x.title), (x.last ? t("Last") + " " + shortDay(x.last) : t("Not inspected yet"))].filter(Boolean).join(" · ")}
                  </small>
                </span>
                <span className="siteState" data-tone={x.late || x.red || x.over ? "bad" : undefined}>
                  {x.red && !x.late ? t("Red tag") : `${t("Due")} ${shortDay(x.due)}`}
                </span>
              </>
            );
            return (
              <li key={x.code + x.id}>
                {can ? (
                  <button type="button" className="workRow sitePick deskRow" data-start={x.tag ?? x.code} onClick={() => start(x)}>
                    {inside}
                  </button>
                ) : (
                  <div className="hseRow">{inside}</div>
                )}
              </li>
            );
          })}
        </ul>
      </DeskSection>
    </section>
  );
}
function Done({ d, go, t }) {
  return (
    <div className="siteList hseTwo siteScroll">
      <section className="siteCard" data-detail={d.tag ?? d.type}>
        <DeskSection title={t("Inspection")} icon={ClipboardCheck}>
          <Facts
            rows={[
              [t("Result"), <Result key="r" x={d} t={t} />],
              [t("Inspected"), d.tag],
              [t("Place"), t(d.location)],
              [t("Done on"), fullDate(indiaDay(d.doneAt)) + ", " + hour(d.doneAt)],
              [t("Done by"), d.by],
              [t("Version of the lines"), d.listVersion],
              [t("Remark"), d.remark],
              [t("Entered"), d.offline ? t("Without signal") : null],
            ]}
          />
        </DeskSection>
      </section>
      <section className="siteCard">
        <DeskSection title={t("Lines")} icon={ListChecks} count={d.answers.length}>
          <ol className="siteRows checkLines">
            {d.answers.map((a, i) => (
              <li key={a.key ?? i} className="checkAnswer" data-line={a.key}>
                <div className="hseRow">
                  <span>
                    <b>{lineText(a, t)}</b>
                    {(a.note || a.valueMilli !== undefined) && (
                      <small>{[a.valueMilli !== undefined && figure(a.valueMilli) + " " + a.unit, a.note].filter(Boolean).join(" · ")}</small>
                    )}
                  </span>
                  <AnswerWord answer={a.answer} t={t} />
                </div>
                {a.observation && (
                  <div className="siteButtons">
                    <button type="button" onClick={() => go(observationsPath, "All", a.observation.id, d.projectId)}>
                      {a.observation.reference} · {t(a.observation.stateWord)}
                    </button>
                  </div>
                )}
                {a.pictures.map((f) => (
                  <Paper key={f.id} file={f} name="Photo" t={t} />
                ))}
              </li>
            ))}
          </ol>
        </DeskSection>
      </section>
    </div>
  );
}
