// The first page of Site work: the tiles, the plan beside the budget, what needs
// a decision, the work list of the desk, the week, the labour and the charts.
import { lazy, Suspense, useState } from "react";
import {
  ClipboardList,
  MessageCircleQuestion,
  Scale,
  Users,
  CalendarDays,
  ChartColumn,
} from "lucide-react";
import { compareWays, workChips } from "../../../../shared/siteHome";
import { labourPath } from "../../../../shared/siteLabour";
import { measurePath } from "../../../../shared/siteMeasure";
import { fullDate } from "../../../../shared/longDate";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApiState } from "../../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../../platform/workdesk/DeskParts";
import { FigureTile } from "../../../platform/workdesk/HomeWidgets";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../../platform/workdesk/PhoneActionBar";
import { amount, quantity, shortDay } from "../deskParts";
import {
  desktopTiles,
  metric,
  percent,
  phoneTiles,
  tiles as all,
  wordsOf,
  workHomeConfig,
} from "./workHomeConfig";
import { Bar, ByList, State, WorkComparisonTable } from "./WorkComparisonTable";
import "./siteHome.css";

const Overview = lazy(() =>
  import("../../updates/Dashboard").then((m) => ({ default: m.Overview })),
);
const Card = ({ title, icon, count = null, children, name }) => (
  <section className="siteCard homeCard" data-card={name}>
    <DeskSection {...{ title, icon, count }}>{children}</DeskSection>
  </section>
);

export default function SiteWorkHomePage({ actor, route, go, scope, hasPath }) {
  const t = wordsOf(actor.language),
    phone = usePhone(),
    project = scope || "all",
    [chip, pick] = useState("All"),
    { data, error } = useServerData(
      true,
      "site/work-home",
      "",
      { projectId: project },
      "",
      true,
    ),
    follow = (link) =>
      link && hasPath(link.split("?")[0])
        ? () => {
            location.hash = "#" + link;
          }
        : null,
    can = (right) => actor.permissions.includes(right),
    enter = can("site.dailymeasure.create"),
    button = (path, label, primary) =>
      hasPath(path) && (
        <button
          key={path}
          type="button"
          className={primary ? "primary" : undefined}
          onClick={() => go(path, "All", "", project)}
        >
          {t(label)}
        </button>
      ),
    measure = enter && button(measurePath, "Measure", true),
    labour = can("site.labour.create") && button(labourPath, "Daily labour"),
    actions = [labour, measure].filter(Boolean);
  const names = new Map(data?.projects.map((p) => [p.code, p.name]) ?? []),
    shared = { ...workHomeConfig, text: t, formatMetric: metric };
  return (
    <div className="sitePage siteHome">
      <PageHeader
        title={t(workHomeConfig.titleKey)}
        back={() => go("/home")}
        t={t}
        // On a phone the two stand in the bar at the bottom.
        primary={(!phone && measure) || null}
        secondary={(!phone && labour) || null}
      />
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading…")}</p>
        )
      ) : (
        <>
          <Suspense fallback={null}>
            <Overview data={data} config={shared} route={route} top />
          </Suspense>
          <div className="stats homeTiles">
            {(phone ? phoneTiles[enter ? "entry" : "decide"] : desktopTiles).map(
              (key) => {
                const x = data.tiles.find((y) => y.key === key),
                  { labelKey, shortKey, note, text } = all.find((y) => y.key === key);
                if (!x) return null;
                // A tile of a phone has its label and its figure only.
                const words = phone ? null : note?.(x, t),
                  open = follow(x.link);
                return (
                  <FigureTile
                    key={key}
                    data-tile={key}
                    label={t(labelKey)}
                    shortLabel={shortKey && t(shortKey)}
                    paise={x.unit === "paise" ? x.value : null}
                    value={text ? text(x, t, phone) : x.value.toLocaleString("en-IN")}
                    tone={x.tone}
                    onClick={() => open?.()}
                  >
                    {words && <small>{words}</small>}
                  </FigureTile>
                );
              },
            )}
          </div>
          <Compare {...{ data, t, names, project }} />
          <div className="homeSplit">
            <div className="homeMain">
              {data.week?.rows.length > 0 && <Week {...{ data, t, names }} />}
              <WorkRows {...{ data, t, chip, pick, names, follow }} />
              <Charts {...{ data, t, names }} />
            </div>
            <div className="homeAside">
              <Decisions {...{ data, t, names, follow }} />
              {data.labour && <Labour {...{ data, t, names }} />}
            </div>
          </div>
          <Suspense fallback={null}>
            <Overview data={data} config={shared} route={route} />
          </Suspense>
          {phone && actions.length > 0 && (
            <PhoneActionBar t={t}>{actions}</PhoneActionBar>
          )}
        </>
      )}
    </div>
  );
}

function Compare({ data, t, names, project }) {
  const [by, choose] = useState("line"),
    other = useServerData(by !== "line", "site/work-comparison", "", {
      projectId: project,
      by,
    });
  return (
    <Card title={t("Plan and budget")} icon={Scale} name="compare">
      <p className="homeWords">
        {t("Planned to date against done, and budget against committed and actual")}
      </p>
      <DeskTabs label={t("Show")} className="homeChips">
        {compareWays.map(([key, label]) => (
          <button
            key={key}
            type="button"
            data-by={key}
            aria-pressed={by === key}
            onClick={() => choose(key)}
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      {by === "line" ? (
        <WorkComparisonTable
          rows={data.comparison.lines}
          gang={data.gang}
          seesMoney={data.seesMoney}
          names={names}
          t={t}
        />
      ) : other.data ? (
        <ByList rows={other.data.rows} t={t} names={names} />
      ) : other.error ? (
        <ApiState error={other.error} t={t} />
      ) : (
        <p role="status">{t("Loading…")}</p>
      )}
    </Card>
  );
}

function Week({ data, t, names }) {
  return (
    <Card title={t("This week")} icon={CalendarDays} name="week">
      <ul className="homeRows">
        {data.week.rows.map((r) => (
          <li key={r.projectId + r.title + r.unit}>
            <div className="homeLine">
              <span>
                <b>{r.title}</b>
                <small>
                  {names.size > 1 && names.get(r.projectId) + " · "}
                  {t("{done} of {total}", {
                    done: amount(r.doneMilli),
                    total: quantity(r.plannedMilli, r.unit),
                  })}
                  {r.crew != null && r.crewNeeded != null &&
                    " · " + t("crew {count} of {needed}", { count: r.crew, needed: r.crewNeeded })}
                </small>
                <Bar bp={r.doneBp} label={t("Done") + " " + percent(r.doneBp)} />
                <small>
                  {t("{done} done · {gone} of the week gone", {
                    done: percent(r.doneBp),
                    gone: percent(r.goneBp),
                  })}
                </small>
              </span>
              <State tone={r.word === "BEHIND" ? "wait" : "good"}>
                {t({ AHEAD: "Ahead", ON_PLAN: "On plan", BEHIND: "Behind" }[r.word])}
              </State>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const rowTone = { Overdue: "bad", Blocked: "bad", Short: "bad", Waiting: "wait" };
function WorkRows({ data, t, chip, pick, names, follow }) {
  const rows = data.work.filter((r) => chip === "All" || r.chips.includes(chip));
  if (!data.chipCounts) return null;
  return (
    <Card title={t("Work list")} icon={ClipboardList} count={data.chipCounts.All} name="work">
      <DeskTabs label={t("Work list")} className="homeChips">
        {workChips.map((key) => (
          <button
            key={key}
            type="button"
            data-chip={key}
            aria-pressed={chip === key}
            onClick={() => pick(key)}
          >
            {t(key)} {data.chipCounts[key]}
          </button>
        ))}
      </DeskTabs>
      {!rows.length && <p className="homeWords">{t("No work stands here")}</p>}
      <ul className="homeRows">
        {rows.map((r) => {
          const open = follow(r.link);
          const body = (
            <>
              <span>
                <small>{names.get(r.projectId)}</small>
                <b>
                  {r.reference} {r.name}
                </b>
                <small>
                  {r.holder}
                  {r.crew != null && r.crewNeeded != null &&
                    " · " + t("crew {count} of {needed}", { count: r.crew, needed: r.crewNeeded })}
                  {r.actual != null && r.planned != null &&
                    " · " + t("{done} of {total}", { done: amount(r.actual), total: quantity(r.planned, r.unit) })}
                  {r.blockedBy && " · " + t("waiting for {what}", { what: r.blockedBy })}
                </small>
              </span>
              <span className="homeSide">
                <State tone={rowTone[r.word]}>{t(r.word)}</State>
                <small>
                  {t("Due")} {shortDay(r.due)}
                  {r.dueTime ? " " + r.dueTime : ""}
                </small>
              </span>
            </>
          );
          return (
            <li key={r.id} data-ref={r.reference}>
              {open ? (
                <button type="button" className="homeLine workRow" onClick={open}>
                  {body}
                </button>
              ) : (
                <div className="homeLine">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {data.chipCounts[chip] > rows.length && (
        <p className="homeWords">{t("The first {count} are shown", { count: rows.length })}</p>
      )}
    </Card>
  );
}

// A decision in a sentence, from the facts of the server.
function sentence(d, t, names) {
  const project = names.get(d.projectId);
  if (d.kind === "BEHIND") {
    const parts = [
      t("{project} {line} is behind: {done} of {planned} planned to date.", {
        project,
        line: d.name,
        done: amount(d.doneMilli),
        planned: quantity(d.plannedMilli, d.unit),
      }),
    ];
    if (d.week)
      parts.push(
        t("{work}: {done} of {planned} this week, with {gone} of the week gone.", {
          work: d.week.title,
          done: amount(d.week.doneMilli),
          planned: quantity(d.week.plannedMilli, d.unit),
          gone: percent(d.week.goneBp),
        }),
      );
    if (d.short)
      parts.push(
        t("{firm} has {present} of {committed} workers.", {
          firm: d.short.firm,
          present: d.short.present,
          committed: d.short.committed,
        }),
      );
    return parts.join(" ");
  }
  if (d.kind === "REQUEST")
    return [
      t("{reference} {purpose} is waiting with {names}.", {
        reference: d.reference,
        purpose: d.purpose,
        names: d.names.join(", ") || "—",
      }),
      d.notInPlan && t("It is not in the month's plan."),
    ]
      .filter(Boolean)
      .join(" ");
  return t(
    d.kind === "OVER"
      ? "{project} {line} is over budget."
      : "{project} {line} is close to its budget.",
    { project, line: d.name },
  );
}
function Decisions({ data, t, names, follow }) {
  const [shown, more] = useState(false),
    rows = shown ? data.decisions : data.decisions.slice(0, 3);
  return (
    <Card
      title={t("Needs a decision")}
      icon={MessageCircleQuestion}
      count={data.decisions.length}
      name="decisions"
    >
      {!rows.length && <p className="homeWords">{t("Nothing waits for a decision")}</p>}
      <ul className="homeRows">
        {rows.map((d) => {
          const open = follow(d.kind === "REQUEST" ? d.link : null);
          return (
            <li key={d.id} data-kind={d.kind}>
              <div className="homeLine">
                <span>{sentence(d, t, names)}</span>
                {open && (
                  <button type="button" className="deskAction" onClick={open}>
                    {t("Open|button")}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {data.decisions.length > 3 && (
        <button
          type="button"
          className="deskAction homeMore"
          aria-expanded={shown}
          onClick={() => more(!shown)}
        >
          {shown ? t("Show less") : t("Show all {count}", { count: data.decisions.length })}
        </button>
      )}
    </Card>
  );
}

function Labour({ data, t, names }) {
  return (
    <Card title={t("Labour on the last day")} icon={Users} name="labour">
      <ul className="homeRows">
        {data.labour.map((p) => (
          <li key={p.projectId} data-project={p.projectId}>
            <div className="homeLine">
              <span>
                <b>{names.get(p.projectId)}</b>
                <small>
                  {p.day
                    ? fullDate(p.day) + " · " + t("Our staff") + " " + p.staff + " · " + t("Ours") + " " + p.ours
                    : t("No paper of labour yet")}
                </small>
                {p.firms.map((f) => (
                  <small key={f.firm}>
                    {f.firm} · {t("{done} of {total}", { done: f.present, total: f.committed })}
                  </small>
                ))}
              </span>
              <span className="homeSide">
                {p.firms.map((f) => (
                  <State key={f.firm} tone={f.shortBp ? "bad" : "good"}>
                    {f.shortBp ? t("Short") + " " + percent(f.shortBp) : t("Balanced")}
                  </State>
                ))}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const grouped = (rows, key) => {
  const out = new Map();
  for (const r of rows) out.set(key(r), [...(out.get(key(r)) ?? []), r]);
  return [...out];
};
// Seven days: work done against planned by project and unit, and the people at
// the site against those needed. Each bar has its figures in words.
function Charts({ data, t, names }) {
  const { work, crew } = data.chart;
  const groups = grouped(work, (r) => r.projectId + "|" + r.unit),
    people = grouped(crew, (r) => r.projectId);
  if (!groups.length && !people.length) return null;
  const bar = (key, day, done, planned, label) => (
    <li key={key}>
      <span>{shortDay(day)}</span>
      <Bar bp={planned ? Math.round((done * 10000) / planned) : 0} label={label} />
      <b>{label}</b>
    </li>
  );
  return (
    <Card title={t("Last seven days")} icon={ChartColumn} name="charts">
      {groups.map(([key, rows]) => (
        <section key={key} className="homeChart">
          <h3>
            {t("Done against planned")} · {names.get(rows[0].projectId)} · {rows[0].unit}
          </h3>
          <ul>
            {rows.map((r) =>
              bar(r.day, r.day, r.doneMilli, r.plannedMilli, amount(r.doneMilli) + " / " + amount(r.plannedMilli)),
            )}
          </ul>
        </section>
      ))}
      {people.map(([key, rows]) => (
        <section key={key} className="homeChart">
          <h3>
            {t("People against those needed")} · {names.get(key)}
          </h3>
          <ul>
            {rows.map((r) => bar(r.day, r.day, r.present, r.needed, r.present + " / " + r.needed))}
          </ul>
        </section>
      ))}
    </Card>
  );
}
