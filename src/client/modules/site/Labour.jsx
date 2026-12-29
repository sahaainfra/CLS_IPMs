// Daily labour: the days that are not in, the papers of a period, and the month
// against its budget. One paper and the entry open from here.
import { Fragment, useEffect, useState } from "react";
import {
  CalendarClock,
  ChartColumn,
  ClipboardList,
  HardHat,
  Plus,
} from "lucide-react";
import { labourCategories } from "../../../shared/site";
import { labourChips, labourPath } from "../../../shared/siteLabour";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { ItemWait } from "./DeskItem";
import { LabourEntry } from "./LabourEntry";
import { LabourPaper } from "./LabourPaper";
import { amount, rupees, SiteQueue } from "./deskParts";
import { byKey, LabourState, percent, ShortWord } from "./labourParts";
import { siteText } from "./words";
const day = /^\d{4}-\d{2}-\d{2}$/;
export default function Labour({ actor, go, route, scope, hasPath }) {
  const t = siteText(actor.language),
    project = scope || "all",
    open = (id, projectId, options = {}) =>
      go(labourPath, "All", id, projectId, options),
    home = () => go(labourPath, "All", "", project);
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id, route.q]);
  if (route.id && route.q !== "edit")
    return (
      <LabourPaper
        key={route.id}
        {...{ actor, t, go, open, hasPath }}
        id={route.id}
        back={home}
      />
    );
  if (route.id || day.test(route.q))
    return (
      <LabourEntry
        key={route.id + route.q}
        {...{ actor, t, open }}
        id={route.id}
        projectId={project}
        day={route.id ? "" : route.q}
        back={() => (route.id ? open(route.id, project) : home())}
        home={home}
      />
    );
  return <LabourList {...{ actor, t, go, open, scope, project, hasPath }} />;
}
function LabourList({ actor, t, go, open, scope, project, hasPath }) {
  const [filter, choose] = useState("all"),
    [month, pick] = useState(""),
    [offset, move] = useState(0),
    [version, bump] = useState(0),
    phone = usePhone(699),
    { data, error } = useServerData(
      true,
      "site/labour",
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
    // The project of a new entry: the one that is open, or the only one.
    own =
      data &&
      (data.canEnter.includes(project)
        ? project
        : data.canEnter.length === 1
          ? data.canEnter[0]
          : null),
    enter = own && (
      <button
        type="button"
        className={phone ? "primary" : "siteView"}
        onClick={() => open("", own, { q: data.today })}
      >
        <Plus size={16} aria-hidden="true" />
        {t("Enter labour")}
      </button>
    ),
    several = data?.projects.length > 1;
  // An entry that waited on this phone went out, or the signal is back.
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
        title={t("Daily labour")}
        parent={t("Site work")}
        glyph={<HardHat />}
        t={t}
        back={() =>
          go(hasPath("/site/desk") ? "/site/desk" : "/home", "All", "", scope)
        }
        primary={phone ? null : enter}
      />
      <SiteQueue actor={actor} project={project} />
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
                              {[
                                several && d.projectId,
                                t("Due by") + " " + d.dueTime,
                                d.reference,
                              ]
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
                          {data.canEnter.includes(d.projectId) && (
                            <button
                              type="button"
                              onClick={() =>
                                d.id
                                  ? open(d.id, d.projectId)
                                  : open("", d.projectId, { q: d.day })
                              }
                            >
                              {t(d.id ? "Open" : "Enter")}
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
                  title={t("Entries")}
                  icon={ClipboardList}
                  count={data.total}
                >
                  <DeskTabs label={t("Filters")}>
                    {Object.entries(labourChips).map(([k, label]) => (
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
                          <button
                            type="button"
                            className="workRow sitePick deskRow"
                            data-ref={r.reference}
                            onClick={() => open(r.id, r.project_id)}
                          >
                            <span>
                              <small>
                                {[
                                  several && r.project_id,
                                  r.reference,
                                  r.site,
                                  r.maker,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </small>
                              <b>{fullDate(r.day)}</b>
                              <small>
                                {[
                                  [labourCategories.STAFF, r.staff],
                                  [labourCategories.OWN_GANG, r.ours],
                                  [labourCategories.HIRED, r.hired],
                                ]
                                  .filter(([, n]) => n > 0)
                                  .map(([label, n]) => t(label) + " " + n)
                                  .join(" · ")}
                              </small>
                              {(r.gangs > 0 || r.committed > 0) && (
                                <small>
                                  {t("Subcontractors")} {r.gangs}
                                  {r.committed > 0 && (
                                    <>
                                      {" / "}
                                      {r.committed} ·{" "}
                                      <ShortWord row={r} t={t} />
                                    </>
                                  )}
                                </small>
                              )}
                            </span>
                            <span className="labourEnd">
                              {r.amount_paise !== undefined && (
                                <b>{rupees(r.amount_paise)}</b>
                              )}
                              <LabourState row={r} t={t} />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="siteNote" role="status">
                      {t("No daily labour here")}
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
              {...{ t }}
              projects={data.projects}
              project={project}
              month={month || data.today.slice(0, 7)}
              pick={(m) => {
                move(0);
                pick(m);
              }}
            />
          </div>
          {phone && <PhoneActionBar t={t}>{enter}</PhoneActionBar>}
        </>
      )}
    </div>
  );
}
const lastDay = (month) =>
  new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0))
    .toISOString()
    .slice(0, 10);
// The month of one project. With several projects the person says which one.
function Month({ t, projects, project, month, pick }) {
  const [chosen, choose] = useState(""),
    code = projects.some((p) => p.code === project)
      ? project
      : chosen || projects[0].code,
    { data, error } = useServerData(
      true,
      "site/labour/summary",
      "",
      { projectId: code, month },
      "",
      true,
    ),
    money = data?.cost !== undefined;
  return (
    <section className="siteCard" data-month={month}>
      <DeskSection title={t("Month by trade")} icon={ChartColumn}>
        <div className="siteForm labourMonth">
          {code !== project && (
            <label>
              {t("Project")}
              <select value={code} onChange={(e) => choose(e.target.value)}>
                {projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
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
        ) : !data.rows.length ? (
          <p className="siteNote" role="status">
            {t("No approved daily labour in this month")}
          </p>
        ) : (
          <>
            <table className="siteSums labourTable">
              <thead>
                <tr>
                  <th>{t("Trade")}</th>
                  <th className="num">{t("Man-days")}</th>
                  <th className="num">{t("Short")}</th>
                  {money && <th className="num">{t("Cost")}</th>}
                </tr>
              </thead>
              <tbody>
                {byKey(data.rows, (r) => r.category).map(([kind, rows]) => (
                  <Fragment key={kind}>
                    <tr className="labourGroup">
                      <th colSpan={money ? 4 : 3} scope="colgroup">
                        {t(labourCategories[kind])}
                      </th>
                    </tr>
                    {rows.map((r) => (
                      <tr key={r.trade} data-trade={r.trade}>
                        <th scope="row">
                          {kind === "STAFF" ? t("All together") : r.trade}
                        </th>
                        <td className="num">{amount(r.manDaysMilli)}</td>
                        <td className="num">
                          {r.shortBp === null ? "—" : percent(r.shortBp)}
                        </td>
                        {money && (
                          <td className="num">
                            {r.amount_paise ? rupees(r.amount_paise) : "—"}
                          </td>
                        )}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
            {money && (
              <div className="labourBudget" data-budget={data.budgetWord}>
                <span>
                  <small>{t("Our labour cost")}</small>
                  <b>{rupees(data.cost)}</b>
                </span>
                <span>
                  <small>{t("Labour budget of the month")}</small>
                  <b>{rupees(data.budget)}</b>
                </span>
                {data.budgetWord ? (
                  <span
                    className="siteState"
                    data-tone={
                      data.budgetWord === "Within budget" ? "good" : "bad"
                    }
                  >
                    {t(data.budgetWord)}
                  </span>
                ) : (
                  <small>{t("The budget has no plan for this month")}</small>
                )}
              </div>
            )}
            <p className="siteNote">
              {t("Days with an approved entry")} {data.days} · {t("Last")}{" "}
              {fullDate(data.last)}
            </p>
          </>
        )}
      </DeskSection>
    </section>
  );
}
