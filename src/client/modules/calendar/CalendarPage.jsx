import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { useServerData } from "../../platform/shell/useNavigation";
import { calendarText } from "./labels";
import {
  dayNames,
  fullDay,
  hashQuery,
  Loading,
  monthName,
  nameOf,
  number,
  shortDay,
} from "./shared";
import "./calendar.css";

const layers = [
  ["company", "Company holidays"],
  ["national", "National"],
  ["state", "State festivals"],
  ["optional", "Optional"],
  ["central", "Central list"],
  ["targets", "Work targets"],
];
const off = ["HOLIDAY", "WEEKLY_OFF"];
export const statusText = {
  HOLIDAY: "Company holiday",
  SITE_WORKS: "Offices closed, sites work",
  WEEKLY_OFF: "Weekly off",
  WORKING: "Working day",
  NOT_DECIDED: "Not decided yet. Counts as a working day",
};
const layerOf = {
  NATIONAL: "national",
  GENERAL: "state",
  OPTIONAL: "optional",
  CENTRAL: "central",
};
const moveMonth = (month, n) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const lastDay = (month) =>
  new Date(Date.parse(moveMonth(month, 1) + "-01") - 86400000)
    .toISOString()
    .slice(0, 10);
const india = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const plain = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** What a day holds, for the layers that are switched on. */
function entries(day, targets, on, language) {
  const list = [];
  const company = day.reasons.filter((r) => r.kind === "COMPANY");
  // A company holiday that stands in the state list takes its name from there.
  const same = (r) => day.government.find((h) => plain(h.en) === plain(r.name));
  if (on.company)
    for (const r of company)
      list.push({
        layer: "company",
        text: nameOf(same(r) ?? r, language),
        note: statusText[day.status],
      });
  for (const h of day.government) {
    const layer = layerOf[h.kind];
    if (
      on[layer] &&
      !company.some((r) => on.company && plain(r.name) === plain(h.en))
    )
      list.push({
        layer,
        text: nameOf(h, language),
        note: {
          national: "National holiday",
          state: "State list",
          optional: "Optional holiday",
          central: "Central government list",
        }[layer],
        moon: h.moon,
        unchecked: !h.verified,
      });
  }
  if (on.targets)
    for (const x of targets ?? [])
      list.push({ layer: "targets", text: x.title, note: x.detail, target: x });
  return list;
}
function Entry({ item, t }) {
  const { target } = item;
  return (
    <li className="calEntry">
      <span className="calDot" data-layer={item.layer} aria-hidden="true" />
      <span>
        {target?.link ? (
          <a href={"#" + target.link}>{t(item.text)}</a>
        ) : (
          <b>{t(item.text)}</b>
        )}
        <small>
          {[
            target &&
              t(
                {
                  MILESTONE: "Milestone",
                  WEEKLY: "Weekly plan",
                  LOOKAHEAD: "Look-ahead",
                  CLOSE: "Monthly close",
                }[target.kind] ?? target.kind,
              ),
            t(item.note ?? ""),
            target?.project,
            item.moon && t("Depends on the moon"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </span>
    </li>
  );
}
function Month({ data, month, picked, pick, on, language, t }) {
  const phone = usePhone();
  const byDay = new Map();
  for (const x of data.targets)
    byDay.set(x.date, [...(byDay.get(x.date) ?? []), x]);
  const lead = new Date(month + "-01T00:00:00Z").getUTCDay();
  return (
    <div className="calMonth panel">
      <div className="calWeek" aria-hidden="true">
        {dayNames(language).map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      <div className="calGrid">
        {data.days.map((day, i) => {
          const list = entries(day, byDay.get(day.date), on, language),
            kinds = [...new Set(list.map((x) => x.layer))];
          const named = list.filter((x) => x.layer !== "targets"),
            work = list.length - named.length;
          return (
            <button
              type="button"
              key={day.date}
              className="panel calDay"
              style={i ? undefined : { gridColumnStart: lead + 1 }}
              data-off={off.includes(day.status) || day.status === "SITE_WORKS"}
              data-company={
                on.company && ["HOLIDAY", "SITE_WORKS"].includes(day.status)
              }
              data-today={day.date === data.today}
              aria-pressed={picked === day.date}
              aria-label={[
                fullDay(day.date, language),
                t(statusText[day.status]),
                ...named.map((x) => t(x.text)),
                work ? t("Work targets") + " " + work : "",
              ]
                .filter(Boolean)
                .join(", ")}
              onClick={() => pick(day.date)}
            >
              <span className="calNumber">{Number(day.date.slice(8))}</span>
              {phone ? (
                <span className="calDots">
                  {kinds.slice(0, 4).map((k) => (
                    <span key={k} className="calDot" data-layer={k} />
                  ))}
                </span>
              ) : (
                <>
                  {named.slice(0, 2).map((x, j) => (
                    <span key={j} className="calTag" data-layer={x.layer}>
                      {t(x.text)}
                    </span>
                  ))}
                  {(work > 0 || named.length > 2) && (
                    <small className="calMore">
                      {[
                        named.length > 2 && "+" + (named.length - 2),
                        work && t("Targets") + " " + work,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
function Targets({ data, language, month, t }) {
  if (!data.monthly.length) return null;
  return (
    <section className="panel padBox stack">
      <h2>
        {t("Targets of the month")} · {monthName(month, language)}
      </h2>
      <ul className="calList">
        {data.monthly.map((m) => (
          <li key={m.id} className="calTarget">
            <span>
              <b>{t(m.title)}</b>
              <small>{[m.detail, m.project].filter(Boolean).join(" · ")}</small>
            </span>
            <dl>
              {[
                ["Target", number(m.target) + " " + t(m.unit ?? "")],
                ["Done", m.done === null ? t("not recorded") : number(m.done)],
                ["Left", number(m.left)],
                ["Working days left", m.daysLeft],
                [
                  "Needed per working day",
                  m.perDay === null ? "—" : number(m.perDay),
                ],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{t(k)}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}
function Year({ data, on, language, open, t }) {
  const rows = data.days
    .map((day) => ({ day, list: entries(day, [], on, language) }))
    .filter((r) => r.list.length);
  if (!rows.length)
    return <p className="panel padBox">{t("No holiday in this year")}</p>;
  return (
    <ul className="panel calList calYear">
      {rows.map(({ day, list }) => (
        <li key={day.date}>
          <button
            type="button"
            className="panel calRow"
            onClick={() => open(day.date)}
          >
            <span className="calDate">{shortDay(day.date, language)}</span>
            <span>
              {list.map((x, i) => (
                <span key={i} className="calLine">
                  <span
                    className="calDot"
                    data-layer={x.layer}
                    aria-hidden="true"
                  />
                  {t(x.text)}
                </span>
              ))}
            </span>
            <span className="status">
              {t(
                {
                  HOLIDAY: "Holiday",
                  SITE_WORKS: "Sites work",
                  WEEKLY_OFF: "Weekly off",
                  WORKING: "Working",
                  NOT_DECIDED: "Not decided",
                }[day.status],
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
export default function CalendarPage({ actor, go }) {
  const { language } = actor,
    t = calendarText(language);
  const [picked, pick] = useState(() => {
    const { date } = hashQuery();
    return /^\d{4}-\d\d-\d\d$/.test(date ?? "") ? date : india();
  });
  const [month, setMonth] = useState(picked.slice(0, 7)),
    [year, setYear] = useState(false),
    [on, turn] = useState({
      company: true,
      national: true,
      state: true,
      targets: true,
    }),
    [revision, reload] = useState(0);
  const range = year
    ? { from: month.slice(0, 4) + "-01-01", to: month.slice(0, 4) + "-12-31" }
    : { from: month + "-01", to: lastDay(month) };
  const { data, error } = useServerData(
    true,
    "core/calendar",
    "",
    range,
    String(revision),
  );
  const move = (n) => {
    const next = moveMonth(month, year ? 12 * n : n);
    setMonth(next);
    pick(next === india().slice(0, 7) ? india() : next + "-01");
  };
  const day = data?.days.find((d) => d.date === picked);
  const list =
    day &&
    entries(
      day,
      data.targets.filter((x) => x.date === picked),
      on,
      language,
    );
  return (
    <section className="calendarPage stack">
      <PageHeader
        title={t("Calendar")}
        parent={t("My Work")}
        back={() => go("/home")}
        status={data?.state && t(data.state.name)}
        t={t}
      />
      <div className="calBar">
        <button
          type="button"
          aria-label={t(year ? "Previous year" : "Previous month")}
          onClick={() => move(-1)}
        >
          <ChevronLeft size={18} />
        </button>
        <b>{year ? month.slice(0, 4) : monthName(month, language)}</b>
        <button
          type="button"
          aria-label={t(year ? "Next year" : "Next month")}
          onClick={() => move(1)}
        >
          <ChevronRight size={18} />
        </button>
        <span className="calViews">
          {["Month", "Year"].map((label) => (
            <button
              type="button"
              key={label}
              aria-pressed={year === (label === "Year")}
              onClick={() => setYear(label === "Year")}
            >
              {t(label)}
            </button>
          ))}
        </span>
      </div>
      <div className="chips calLayers" role="group" aria-label={t("Show")}>
        {layers
          .filter(([key]) => !year || key !== "targets")
          .map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={!!on[key]}
              onClick={() => turn({ ...on, [key]: !on[key] })}
            >
              <span className="calDot" data-layer={key} aria-hidden="true" />
              {t(label)}
            </button>
          ))}
      </div>
      {!data ? (
        <Loading {...{ error, t }} refresh={() => reload((n) => n + 1)} />
      ) : year ? (
        <Year
          {...{ data, on, language, t }}
          open={(date) => {
            setMonth(date.slice(0, 7));
            pick(date);
            setYear(false);
          }}
        />
      ) : (
        <div className="calSplit">
          <Month {...{ data, month, picked, pick, on, language, t }} />
          <div className="stack">
            {day && (
              <section className="panel padBox stack" aria-live="polite">
                <h2>{fullDay(day.date, language)}</h2>
                <p className="calStatus" data-off={off.includes(day.status)}>
                  {t(statusText[day.status])}
                </p>
                {list.length > 0 && (
                  <ul className="calList">
                    {list.map((item, i) => (
                      <Entry key={i} {...{ item, t }} />
                    ))}
                  </ul>
                )}
              </section>
            )}
            <p className="muted calFacts">
              {t("Working days in the month")}: {data.workingDays}
              {data.project && " · " + data.project.name}
              {data.office && " · " + t("Office")}
            </p>
            {data.days.some((d) => d.government.some((h) => !h.verified)) && (
              <p className="muted calFacts">
                {t(
                  "Some government dates are not checked against the government order yet.",
                )}
              </p>
            )}
          </div>
          <Targets {...{ data, language, month, t }} />
        </div>
      )}
    </section>
  );
}
