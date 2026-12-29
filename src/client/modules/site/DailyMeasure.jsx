// Daily measurement: the sheets of a day, what was done against the plan, and the
// daily rows against the measurement book. A sheet opens on a page of its own.
import { useEffect, useState } from "react";
import {
  BookOpenCheck,
  ClipboardList,
  Plus,
  Ruler,
  TableProperties,
} from "lucide-react";
import { measureGroups, measurePath } from "../../../shared/siteMeasure";
import { deskPath } from "../../../shared/siteDesk";
import { fullDate } from "../../../shared/longDate";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { ItemWait } from "./DeskItem";
import { MeasureSheet, NewMeasure } from "./MeasureSheet";
import { doneBy, share, SheetState } from "./measureParts";
import { amount, quantity, shortDay, SiteQueue } from "./deskParts";
import { siteText } from "./words";
const isDay = /^\d{4}-\d{2}-\d{2}$/,
  periods = { day: "Day", week: "Week", month: "Month" },
  headings = {
    activity: "Activity",
    location: "Place",
    subcontractor: "Done by",
  };
export default function DailyMeasure({ actor, go, route, scope, hasPath }) {
  const t = siteText(actor.language),
    project = scope || "all",
    asked = isDay.test(route.q) ? route.q : "",
    // "new:2026-12-18" writes the sheet of a day that has none yet.
    fresh = route.q?.startsWith("new:") ? route.q.slice(4) : "",
    home = (day = "") =>
      go(measurePath, "All", "", project, day ? { q: day } : {});
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id, route.q]);
  const page = { actor, t, go, hasPath };
  if (route.id)
    return (
      <MeasureSheet
        key={route.id}
        {...page}
        id={route.id}
        back={(day) => home(day)}
      />
    );
  if (isDay.test(fresh) && project !== "all")
    return (
      <NewMeasure
        key={project + fresh}
        {...page}
        projectId={project}
        day={fresh}
        back={() => home(fresh)}
      />
    );
  return <Overview {...page} project={project} asked={asked} home={home} />;
}
function Overview({ actor, t, go, hasPath, project, asked, home }) {
  const phone = usePhone(699),
    // Two cards side by side on a tablet leave no room for a table.
    narrow = usePhone(1023),
    [version, bump] = useState(0),
    { data, error } = useServerData(
      true,
      "site/measures/day",
      "",
      { projectId: project, ...(asked && { date: asked }) },
      String(version),
      true,
    );
  useEffect(() => {
    const refresh = () => bump((n) => n + 1);
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  const start = data?.projects.filter((p) => p.canStart) ?? [],
    enter = (p) => go(measurePath, "All", "", p.code, { q: "new:" + data.day });
  return (
    <div className="sitePage">
      <PageHeader
        title={t("Daily measurement")}
        parent={t("Site work")}
        glyph={<Ruler />}
        t={t}
        back={() =>
          go(hasPath(deskPath) ? deskPath : "/home", "All", "", project)
        }
        primary={
          start.length === 1 ? (
            <button type="button" className="primary" onClick={() => enter(start[0])}>
              <Plus size={16} aria-hidden="true" />
              {t("New sheet")}
            </button>
          ) : null
        }
      />
      <SiteQueue actor={actor} project={project} />
      {!data ? (
        <ItemWait error={error} t={t} />
      ) : (
        <>
          <div className="siteDay measureDay">
            <DeskTabs label={t("Day")}>
              <button
                type="button"
                aria-pressed={data.day === data.today}
                onClick={() => home("")}
              >
                {t("Today")}
              </button>
            </DeskTabs>
            <input
              type="date"
              aria-label={t("Date")}
              value={data.day}
              max={data.today}
              onChange={(e) => e.target.value && home(e.target.value)}
            />
          </div>
          <div className="siteSplit">
            <div className="siteList">
              <section className="siteCard">
                <DeskSection
                  title={fullDate(data.day)}
                  icon={ClipboardList}
                  count={data.sheets.length}
                >
                  {data.sheets.length > 0 && (
                    <ul className="siteRows">
                      {data.sheets.map((h) => (
                        <li key={h.id}>
                          <button
                            type="button"
                            className="workRow sitePick deskRow"
                            data-ref={h.reference}
                            onClick={() =>
                              go(measurePath, "All", h.id, h.projectId)
                            }
                          >
                            <span>
                              <small>
                                {[h.projectId, h.site].filter(Boolean).join(" · ")}
                              </small>
                              <b>{h.reference}</b>
                              <small>
                                {t("Rows")} {h.entries} · {h.maker}
                              </small>
                            </span>
                            <SheetState {...h} t={t} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {start.length > 0 ? (
                    <div className="siteButtons">
                      {start.map((p) => (
                        <button
                          key={p.code}
                          type="button"
                          data-start={p.code}
                          onClick={() => enter(p)}
                        >
                          <Plus size={15} aria-hidden="true" />
                          {t("New sheet")} · {p.name}
                        </button>
                      ))}
                    </div>
                  ) : (
                    !data.sheets.length && (
                      <p className="siteNote" role="status">
                        {t("Nothing is measured on this day")}
                      </p>
                    )
                  )}
                </DeskSection>
              </section>
              <Totals
                {...{ t, project, go }}
                phone={narrow}
                key={project + data.day}
                day={data.day}
                version={version}
              />
            </div>
            <Book {...{ t, project, phone, narrow, go }} day={data.day} version={version} />
          </div>
        </>
      )}
    </div>
  );
}
function Totals({ t, project, phone, day, version, go }) {
  const [by, group] = useState("day"),
    [period, choose] = useState("week"),
    [offset, move] = useState(0),
    from = {
      day,
      week: monday(day),
      month: day.slice(0, 7) + "-01",
    }[period],
    query = { projectId: project, from, to: day },
    summary = useServerData(
      true,
      "site/measures/summary",
      "",
      { ...query, by },
      String(version),
      true,
    ),
    rows = useServerData(
      by === "day",
      "site/measures",
      "",
      { ...query, ...(offset && { offset }) },
      String(version),
      true,
    ),
    units = summary.data?.[period]?.units ?? [],
    list = by === "day" ? rows.data?.rows : summary.data?.rows;
  return (
    <section className="siteCard">
      <DeskSection title={t("Done against plan")} icon={TableProperties}>
        <DeskTabs label={t("Done against plan")}>
          {Object.entries(measureGroups).map(([k, label]) => (
            <button
              key={k}
              type="button"
              data-by={k}
              aria-pressed={by === k}
              onClick={() => group(k)}
            >
              {t(label)}
            </button>
          ))}
        </DeskTabs>
        <DeskTabs label={t("Period")}>
          {Object.entries(periods).map(([k, label]) => (
            <button
              key={k}
              type="button"
              data-period={k}
              aria-pressed={period === k}
              onClick={() => {
                choose(k);
                move(0);
              }}
            >
              {t(label)}
            </button>
          ))}
        </DeskTabs>
        <p className="siteNote">
          {from === day ? fullDate(day) : fullDate(from) + " – " + fullDate(day)}
        </p>
        {!list ? (
          <ItemWait error={summary.error ?? rows.error} t={t} />
        ) : !list.length ? (
          <p className="siteNote" role="status">
            {t("Nothing is measured in this time")}
          </p>
        ) : by === "day" ? (
          <>
            <DayRows {...{ list, phone, t, go }} />
            {rows.data.total > rows.data.limit && (
              <div className="siteActs">
                <button
                  type="button"
                  disabled={!offset}
                  onClick={() => move(Math.max(0, offset - rows.data.limit))}
                >
                  {t("Previous")}
                </button>
                <button
                  type="button"
                  disabled={offset + rows.data.limit >= rows.data.total}
                  onClick={() => move(offset + rows.data.limit)}
                >
                  {t("Next")}
                </button>
              </div>
            )}
          </>
        ) : (
          <SumRows {...{ list, phone, t }} heading={headings[by]} />
        )}
        {units.length > 0 && (
          <p className="measureTotals">
            {units.map((u) => (
              <span key={u.unit} data-unit={u.unit}>
                {u.plannedMilli
                  ? `${amount(u.againstMilli)} / ${quantity(u.plannedMilli, u.unit)} · ${share(u.shareBp)}`
                  : quantity(u.doneMilli, u.unit)}
              </span>
            ))}
          </p>
        )}
      </DeskSection>
    </section>
  );
}
const monday = (day) => {
  const at = new Date(day + "T00:00:00Z");
  at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
  return at.toISOString().slice(0, 10);
};
function DayRows({ list, phone, t, go }) {
  const open = (r) => go(measurePath, "All", r.sheetId, r.projectId);
  if (phone)
    return (
      <ul className="siteRows">
        {list.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              className="workRow sitePick deskRow"
              data-measure={r.sheetNo}
              onClick={() => open(r)}
            >
              <span>
                <small>
                  {shortDay(r.day)} · {r.sheetNo} · {r.subcontractor ?? t("Our gang")}
                </small>
                <b>{r.location}</b>
                <small>{r.activity}</small>
              </span>
              <span className="measureEnd">
                <b>{quantity(r.doneMilli, r.unit)}</b>
                <small>
                  {r.plannedMilli ? t("Plan") + " " + amount(r.plannedMilli) : "—"}
                </small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    );
  return (
    <table className="siteSums measureTable">
      <thead>
        <tr>
          <th>{t("Date")}</th>
          <th>{t("Work")}</th>
          <th className="num">{t("Done")}</th>
          <th className="num">{t("Plan")}</th>
          <th>{t("Done by")}</th>
        </tr>
      </thead>
      <tbody>
        {list.map((r) => (
          <tr key={r.id} data-measure={r.sheetNo}>
            <td>
              <button type="button" className="measureOpen" onClick={() => open(r)}>
                {shortDay(r.day)}
              </button>
              <small>{r.sheetNo}</small>
            </td>
            <th scope="row">
              {r.location}
              <small>{r.activity}</small>
            </th>
            <td className="num">{quantity(r.doneMilli, r.unit)}</td>
            <td className="num">{amount(r.plannedMilli)}</td>
            <td>{r.subcontractor ?? t("Our gang")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function SumRows({ list, phone, heading, t }) {
  const name = (r) => r.label ?? t("Our gang"),
    span = (r) =>
      r.first === r.last
        ? shortDay(r.first)
        : shortDay(r.first) + " – " + shortDay(r.last);
  if (phone)
    return (
      <ul className="siteChanges measureSums">
        {list.map((r) => (
          <li key={r.key} data-sum={name(r)}>
            <span>
              <b>{name(r)}</b>
              <small>
                {r.projectId} · {span(r)}
              </small>
            </span>
            <span className="measureEnd">
              <b>{quantity(r.doneMilli, r.unit)}</b>
              <small>
                {r.plannedMilli
                  ? t("Plan") + " " + amount(r.plannedMilli) + " · " + share(r.shareBp)
                  : "—"}
              </small>
            </span>
          </li>
        ))}
      </ul>
    );
  return (
    <table className="siteSums measureTable">
      <thead>
        <tr>
          <th>{t(heading)}</th>
          <th className="num">{t("Done")}</th>
          <th className="num">{t("Plan")}</th>
          <th className="num">%</th>
        </tr>
      </thead>
      <tbody>
        {list.map((r) => (
          <tr key={r.key} data-sum={name(r)}>
            <th scope="row">
              {name(r)}
              <small>
                {r.projectId} · {span(r)}
              </small>
            </th>
            <td className="num">{quantity(r.doneMilli, r.unit)}</td>
            <td className="num">{amount(r.plannedMilli)}</td>
            <td className="num">
              {r.shareBp === null ? "—" : (r.shareBp / 100).toFixed(2)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
// ---------- the measurement book ----------
const toneOf = { Same: "good", Differs: "bad" };
function Book({ t, project, phone, narrow, day, version, go }) {
  const [line, open] = useState(null),
    { data, error } = useServerData(
      true,
      "site/measures/book",
      "",
      { projectId: project, to: day },
      String(version),
      true,
    );
  // This person does not read the measurement book.
  if (data && !data.rows) return null;
  return (
    <section className="siteCard measureBook">
      <DeskSection
        title={t(narrow ? "Measurement book" : "Daily against measurement book")}
        icon={BookOpenCheck}
        count={data?.rows.length ?? null}
        initial={!phone}
      >
        {!data ? (
          <ItemWait error={error} t={t} />
        ) : !data.rows.length ? (
          <p className="siteNote" role="status">
            {t("Nothing is measured in this time")}
          </p>
        ) : (
          <ul className="siteRows">
            {data.rows.map((r) => {
              const inside = (
                <>
                  <span>
                    <small>
                      {r.orderNo} {t("item")} {r.itemNo} · {r.subcontractor}
                    </small>
                    <b>{r.location}</b>
                    <small>
                      {shortDay(r.from)} – {shortDay(r.to)} · {t("Daily")}{" "}
                      {quantity(r.dailyMilli, r.unit)}
                      {r.reference &&
                        ` · ${r.reference} ${quantity(r.bookMilli, r.unit)}`}
                    </small>
                  </span>
                  <span className="siteState" data-tone={toneOf[r.word]}>
                    {t(r.word)}
                  </span>
                </>
              );
              return (
                <li
                  key={r.lineId ?? [r.orderNo, r.itemNo, r.location, r.from].join("|")}
                  data-book={r.reference ?? "open"}
                >
                  {r.lineId ? (
                    <button
                      type="button"
                      className="workRow sitePick deskRow"
                      onClick={() => open(r)}
                    >
                      {inside}
                    </button>
                  ) : (
                    <div className="sitePick deskRow">{inside}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DeskSection>
      {line && <Match {...{ line, t, go }} close={() => open(null)} />}
    </section>
  );
}
// The daily rows behind one line of the book, from the daily match itself.
function Match({ line, close, t }) {
  const { data, error } = useServerData(
      true,
      "ctr/measurements/" + line.measurementId + "/daily-match",
    ),
    match = data?.find((x) => x.id === line.lineId);
  return (
    <Overlay title={line.reference} close={close} t={t}>
      <div className="siteAbout">
        <p>
          <b>{line.description}</b>
        </p>
        <p>
          {doneBy(line, t)} · {line.location}
        </p>
        {!match ? (
          <ItemWait error={error} t={t} />
        ) : (
          <table className="siteSums" data-match={line.reference}>
            <thead>
              <tr>
                <th>{t("Date")}</th>
                <th className="num">{t("Done")}</th>
              </tr>
            </thead>
            <tbody>
              {match.rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row">{shortDay(r.day)}</th>
                  <td className="num">{quantity(r.quantity_milli, line.unit)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{t("Daily total")}</th>
                <td className="num">{quantity(match.total, line.unit)}</td>
              </tr>
              <tr>
                <th scope="row">{t("Measurement book")}</th>
                <td className="num">{quantity(line.bookMilli, line.unit)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>
    </Overlay>
  );
}
