// Daily planning: the work of today or tomorrow with what was done against the
// plan, and one piece of work with its drawing first, its elements, and what they
// need.
import { useState } from "react";
import { CalendarDays, ClipboardList, Ruler } from "lucide-react";
import { deskPath, planningPath } from "../../../shared/siteDesk";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { ItemWait } from "./DeskItem";
import { ElementPlan } from "./ElementPlan";
import { amount, ItemState, shortDay, SiteQueue } from "./deskParts";
import { siteText } from "./words";
const day = /^\d{4}-\d{2}-\d{2}$/;
export default function Planning({ actor, go, route, scope, hasPath }) {
  const t = siteText(actor.language),
    asked = day.test(route.q) ? route.q : "",
    [period, choose] = useState("week"),
    project = scope || "all",
    { data, error } = useServerData(
      !route.id,
      "site/planning",
      "",
      { projectId: project, ...(asked && { day: asked }) },
      "",
      true,
    ),
    show = (q) => go(planningPath, "All", "", project, q ? { q } : {});
  if (route.id)
    return (
      <ElementPlan
        key={route.id + asked}
        {...{ actor, go, t, hasPath }}
        id={route.id}
        day={asked}
        back={() => show(asked)}
      />
    );
  const totals = data?.[period];
  return (
    <div className="sitePage">
      <PageHeader
        title={t("Daily planning")}
        parent={t("Site work")}
        glyph={<CalendarDays />}
        t={t}
        back={() =>
          go(hasPath(deskPath) ? deskPath : "/home", "All", "", scope)
        }
        primary={
          <button
            type="button"
            className="siteView"
            onClick={() => go(deskPath, "All", "", project)}
          >
            <ClipboardList size={16} aria-hidden="true" />
            {t("My work desk")}
          </button>
        }
      />
      <SiteQueue actor={actor} project={project} />
      {!data ? (
        <ItemWait error={error} t={t} />
      ) : (
        <>
          <div className="siteDay">
            <DeskTabs label={t("Day")}>
              <button
                type="button"
                aria-pressed={data.day === data.today}
                onClick={() => show("")}
              >
                {t("Today")}
              </button>
              <button
                type="button"
                aria-pressed={data.day === data.tomorrow}
                onClick={() => show(data.tomorrow)}
              >
                {t("Tomorrow")}
              </button>
            </DeskTabs>
            <input
              type="date"
              aria-label={t("Date")}
              value={data.day}
              onChange={(e) => e.target.value && show(e.target.value)}
            />
          </div>
          <div className="siteSplit">
            <section className="siteCard">
              <DeskSection
                title={fullDate(data.day)}
                icon={Ruler}
                count={data.rows.length}
              >
                {data.rows.length ? (
                  <ul className="siteRows">
                    {data.rows.map((r) => (
                      <li key={r.id}>
                        <button
                          type="button"
                          className="workRow sitePick deskRow"
                          data-ref={r.reference}
                          onClick={() =>
                            go(
                              planningPath,
                              "All",
                              r.id,
                              r.projectId,
                              data.day === data.today ? {} : { q: data.day },
                            )
                          }
                        >
                          <span>
                            <small>
                              {r.projectId} · {r.reference}
                              {r.carried &&
                                " · " +
                                  t("Open since") +
                                  " " +
                                  shortDay(r.day ?? r.due)}
                            </small>
                            <b>{r.title}</b>
                            <small>
                              {[r.location, r.holder.name, r.foreman]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                            {r.planned !== null && (
                              <small>
                                {amount(r.actual ?? 0)} / {amount(r.planned)}{" "}
                                {r.unit}
                                {r.crewWord &&
                                  ` · ${t("Crew")} ${r.crew} / ${r.crewNeeded} · ${t(r.crewWord)}`}
                              </small>
                            )}
                          </span>
                          <ItemState row={r} t={t} />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="siteNote" role="status">
                    {t("No planned work for this day")}
                  </p>
                )}
              </DeskSection>
            </section>
            <section className="siteCard">
              <DeskSection title={t("Done against plan")} icon={ClipboardList}>
                <DeskTabs label={t("Period")}>
                  {[
                    ["week", "7 days"],
                    ["month", "Month"],
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={period === k}
                      onClick={() => choose(k)}
                    >
                      {t(label)}
                    </button>
                  ))}
                </DeskTabs>
                {totals.units.length ? (
                  <table className="siteSums">
                    <thead>
                      <tr>
                        <th>{t("Unit")}</th>
                        <th className="num">{t("Done")}</th>
                        <th className="num">{t("Plan")}</th>
                        <th className="num">%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {totals.units.map((u) => (
                        <tr key={u.unit} data-unit={u.unit}>
                          <th scope="row">{u.unit}</th>
                          <td className="num">{amount(u.actual)}</td>
                          <td className="num">{amount(u.planned)}</td>
                          <td className="num">
                            {u.planned
                              ? ((u.actual * 100) / u.planned).toFixed(2)
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="siteNote">{t("Nothing planned yet")}</p>
                )}
                <p className="siteNote">
                  {fullDate(totals.from)} – {fullDate(totals.to)}
                </p>
              </DeskSection>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
