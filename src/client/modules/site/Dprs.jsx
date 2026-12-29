// The daily progress reports: the days that are not in, the register and the month
// of the reports. One report opens from here.
import { useEffect, useState } from "react";
import {
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  FileText,
  Plus,
} from "lucide-react";
import { dprChips, dprPath } from "../../../shared/siteDpr";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { useSend } from "../proc/parts";
import { ItemWait } from "./DeskItem";
import { DprReport } from "./DprReport";
import { DprWords } from "./DprWords";
import { amount, clock, SiteQueue } from "./deskParts";
import { DprState, percent } from "./dprParts";
import { ShortWord } from "./labourParts";
import { siteText } from "./words";
const day = /^\d{4}-\d{2}-\d{2}$/;
export default function Dprs({ actor, go, route, scope, hasPath }) {
  const t = siteText(actor.language),
    project = scope || "all",
    open = (id, projectId, options = {}) =>
      go(dprPath, "All", id, projectId, options),
    home = () => go(dprPath, "All", "", project);
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id, route.q]);
  if (route.id)
    return (
      <DprReport
        key={route.id}
        {...{ actor, t, go, hasPath }}
        id={route.id}
        back={home}
      />
    );
  // Without signal there is no report yet: only its words are written here.
  if (day.test(route.q) && project !== "all")
    return (
      <DprWords
        key={route.q}
        {...{ actor, t, open }}
        projectId={project}
        day={route.q}
        back={home}
      />
    );
  return <DprList {...{ actor, t, go, open, scope, project, hasPath }} />;
}
function DprList({ actor, t, go, open, scope, project, hasPath }) {
  const [filter, choose] = useState("all"),
    [month, pick] = useState(""),
    [offset, move] = useState(0),
    [version, bump] = useState(0),
    phone = usePhone(699),
    { busy, send, error: refused } = useSend("site/dprs/", t),
    { data, error } = useServerData(
      true,
      "site/dprs",
      "",
      {
        projectId: project,
        filter,
        offset,
        ...(month && { from: month + "-01", to: lastDay(month) }),
      },
      String(version),
      true,
    ),
    own =
      data &&
      (data.canCreate.includes(project)
        ? project
        : data.canCreate.length === 1
          ? data.canCreate[0]
          : null),
    // The server fills the report. Without signal the words are kept on this phone.
    fill = (projectId, date) =>
      navigator.onLine
        ? send("prefill", "POST", { projectId, day: date }, (d) =>
            open(d.id, projectId),
          )
        : open("", projectId, { q: date }),
    several = data?.projects.length > 1,
    today =
      own &&
      !data.rows.some((r) => r.day === data.today && r.projectId === own) && (
        <button
          type="button"
          className={phone ? "primary" : "siteView"}
          disabled={busy}
          onClick={() => fill(own, data.today)}
        >
          <Plus size={16} aria-hidden="true" />
          {t("Report of today")}
        </button>
      );
  useEffect(() => {
    const refresh = () => bump((n) => n + 1),
      events = ["cls-files-synced", "online"];
    for (const e of events) window.addEventListener(e, refresh);
    return () => {
      for (const e of events) window.removeEventListener(e, refresh);
    };
  }, []);
  return (
    <div className="sitePage">
      <PageHeader
        title={t("Daily progress report")}
        parent={t("Site work")}
        glyph={<FileText />}
        t={t}
        back={() =>
          go(hasPath("/site/desk") ? "/site/desk" : "/home", "All", "", scope)
        }
        primary={phone ? null : today || null}
      />
      <SiteQueue actor={actor} project={project} />
      {refused}
      {!data && error && !error.status ? (
        <p className="siteCard siteNote" role="status">
          {t("No signal. The list comes back with the signal.")}
        </p>
      ) : !data ? (
        <ItemWait error={error} t={t} />
      ) : (
        <>
          <div className="siteSplit siteLabourSplit siteScroll">
            <div className="siteList">
              {data.due.length > 0 && (
                <section className="siteCard">
                  <DeskSection
                    title={t("Not in yet")}
                    icon={CalendarClock}
                    count={data.due.length}
                  >
                    <ul className="siteChanges">
                      {data.due.map((d) => (
                        <li key={d.projectId + d.day} data-due={d.day}>
                          <span>
                            <b>{fullDate(d.day)}</b>
                            <small>
                              {[several && d.projectId, d.reference]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                          </span>
                          <span
                            className="siteState"
                            data-tone={d.late ? "bad" : undefined}
                          >
                            {t(d.late ? "Overdue" : "Due today")}
                          </span>
                          {(d.id || data.canCreate.includes(d.projectId)) && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                d.id
                                  ? open(d.id, d.projectId)
                                  : fill(d.projectId, d.day)
                              }
                            >
                              {t(d.id ? "Open" : "Fill the report")}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </DeskSection>
                </section>
              )}
              <section className="siteCard">
                <DeskSection
                  title={t("Reports")}
                  icon={ClipboardList}
                  count={data.total}
                >
                  <DeskTabs label={t("Filters")}>
                    {Object.entries(dprChips).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        data-filter={k}
                        aria-pressed={filter === k}
                        onClick={() => {
                          move(0);
                          choose(k);
                        }}
                      >
                        {t(label)} {data.counts[k]}
                      </button>
                    ))}
                  </DeskTabs>
                  {data.rows.length ? (
                    <ul className="siteRows">
                      {data.rows.map((r) => (
                        <li key={r.id}>
                          <Row row={r} {...{ t, several, open }} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="siteNote" role="status">
                      {t("No report here")}
                    </p>
                  )}
                  {(offset > 0 || data.total > offset + data.limit) && (
                    <div className="siteActs">
                      <button
                        type="button"
                        disabled={!offset}
                        onClick={() => move(Math.max(0, offset - data.limit))}
                      >
                        {t("Previous")}
                      </button>
                      <button
                        type="button"
                        disabled={offset + data.limit >= data.total}
                        onClick={() => move(offset + data.limit)}
                      >
                        {t("Next")}
                      </button>
                    </div>
                  )}
                </DeskSection>
              </section>
            </div>
            <Month
              {...{ t, open }}
              project={project}
              version={version}
              month={month || data.today.slice(0, 7)}
              pick={(m) => {
                move(0);
                pick(m);
              }}
            />
          </div>
          {phone && today && <PhoneActionBar t={t}>{today}</PhoneActionBar>}
        </>
      )}
    </div>
  );
}
// Done of one work with its per cent of the plan. The names stand in the report.
const Done = ({ x }) => (
  <span className="dprDone">
    {amount(x.doneMilli)} {x.unit}
    {x.shareBp !== null && ` (${percent(x.shareBp)})`}
  </span>
);
function Row({ row: r, t, several, open }) {
  const sum = (key, of = r.labour) => of.reduce((n, x) => n + (x[key] ?? 0), 0),
    people = sum("people"),
    // The short of the subcontractors against what they promised together.
    promised = r.labour.filter((x) => x.promised),
    missing = promised.reduce((n, x) => n + (x.short?.missing ?? 0), 0),
    gangs = {
      word: missing ? "Short" : null,
      short: {
        missing,
        bp: Math.round((missing * 10000) / (sum("promised", promised) || 1)),
      },
    };
  return (
    <button
      type="button"
      className="workRow sitePick deskRow"
      data-ref={r.reference}
      onClick={() => open(r.id, r.projectId)}
    >
      <span>
        <small>
          {[
            several && r.projectId,
            r.reference,
            r.site,
            r.scope === "SUPERVISOR" && t("Part of the supervisor"),
            r.maker,
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
        <b>{fullDate(r.day)}</b>
        {r.work.length > 0 && (
          <small data-works>
            {t("Done")}{" "}
            {r.work.map((x) => <Done key={x.key} x={x} />)}
          </small>
        )}
        {r.labour.length > 0 && (
          <small data-labour>
            {t("Labour")} {people} <ShortWord row={gangs} t={t} />
          </small>
        )}
        {(r.open.length > 0 || r.photos > 0) && (
          <small>
            {[
              ...r.open.map((h) => `${h.ref} · ${t("Days")} ${h.days}`),
              r.photos > 0 && t("Photos") + " " + r.photos,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        )}
      </span>
      <span className="labourEnd">
        <DprState row={r} t={t} />
      </span>
    </button>
  );
}
const lastDay = (month) =>
  new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0))
    .toISOString()
    .slice(0, 10);
// Were the reports in on their day.
function Month({ t, project, month, pick, open, version }) {
  const { data, error } = useServerData(
    true,
    "site/dprs/compliance",
    "",
    { projectId: project, month },
    String(version),
    true,
  );
  return (
    <section className="siteCard" data-month={month}>
      <DeskSection title={t("Reports of the month")} icon={CalendarCheck}>
        <div className="siteForm labourMonth">
          <label>
            {t("Month")}
            <input
              type="month"
              value={month}
              onChange={(e) => e.target.value && pick(e.target.value)}
            />
          </label>
        </div>
        {!data ? (
          <ItemWait error={error} t={t} />
        ) : (
          data.projects.map((p) => (
            <div key={p.projectId} data-project={p.projectId}>
              <p className="labourTotal">
                <span>{p.name}</span>
                <span>
                  {t("On time")} <b>{p.onTime}</b>
                </span>
                <span>
                  {t("Late")} <b>{p.late}</b>
                </span>
                <span>
                  {t("Not in")} <b>{p.missing}</b>
                </span>
              </p>
              {p.days.length > 0 ? (
                <ul className="siteRows">
                  {[...p.days].reverse().map((d) => (
                    <li key={d.day} data-day={d.day}>
                      <button
                        type="button"
                        className="workRow sitePick deskRow"
                        disabled={!d.id}
                        onClick={() => open(d.id, p.projectId)}
                      >
                        <span>
                          <b>{fullDate(d.day)}</b>
                          <small>
                            {[
                              d.reference,
                              d.maker,
                              d.sentAt && t("Sent at") + " " + clock(d.sentAt),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </span>
                        <span
                          className="siteState"
                          data-tone={d.word === "On time" ? "good" : "bad"}
                        >
                          {t(d.word)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="siteNote" role="status">
                  {t("No report in this month")}
                </p>
              )}
            </div>
          ))
        )}
      </DeskSection>
    </section>
  );
}
