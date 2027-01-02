// Small parts of the productivity pages, and the tile of the lowest works.
import { TrendingDown } from "lucide-react";
import { productivityPath, toneOf } from "../../../shared/siteProductivity";
import { fullDate } from "../../../shared/longDate";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { amount, shortDay } from "./deskParts";
import { share } from "./measureParts";
import "./measure.css";
import "./productivity.css";
const periods = { week: "This week", month: "This month", quarter: "Three months" };
export function firstDay(kind, day) {
  const at = new Date(day + "T00:00:00Z");
  if (kind === "week") at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
  else {
    at.setUTCDate(1);
    if (kind === "quarter") at.setUTCMonth(at.getUTCMonth() - 2);
  }
  return at.toISOString().slice(0, 10);
}
// A week, a month or two dates. The dates show what the server took.
export function Period({ t, period, data, choose, today = undefined, future = false }) {
  const shown = { from: period.from || data?.from || "", to: period.to || data?.to || "" };
  return (
    <div className="outputPeriod">
      {!future && (
        <DeskTabs label={t("Period")}>
          {Object.entries(periods).map(([k, label]) => (
            <button
              key={k}
              type="button"
              data-period={k}
              disabled={!today}
              aria-pressed={period.kind === k}
              onClick={() => choose({ kind: k, from: firstDay(k, today), to: today })}
            >
              {t(label)}
            </button>
          ))}
        </DeskTabs>
      )}
      <span className="outputDates">
        {["from", "to"].map((k) => (
          <input
            key={k}
            type="date"
            aria-label={t(k === "from" ? "From" : "To")}
            value={shown[k]}
            max={future ? undefined : today}
            onChange={(e) =>
              e.target.value && choose({ ...shown, kind: "", [k]: e.target.value })
            }
          />
        ))}
      </span>
    </div>
  );
}
const at = (x) => (x.length === 7 ? x : shortDay(x));
// The share of the norm day by day. The line is the norm.
export function Trend({ points, t }) {
  const list = points.filter((p) => p.bp !== null);
  if (list.length < 2) return null;
  const top = Math.max(12000, ...list.map((p) => p.bp)),
    wide = 9,
    high = 28,
    y = (bp) => high - Math.round((bp * high) / top);
  return (
    <svg
      className="outputTrend"
      role="img"
      aria-label={
        t("Trend") + ": " + list.map((p) => at(p.at) + " " + share(p.bp)).join(", ")
      }
      viewBox={`0 0 ${list.length * wide - 2} ${high}`}
      width={Math.min(150, list.length * wide - 2)}
      height={high}
      preserveAspectRatio="none"
    >
      {list.map((p, i) => (
        <g key={p.at}>
          <title>{at(p.at) + " · " + share(p.bp)}</title>
          <rect className="hit" x={i * wide - 1} y="0" width={wide} height={high} />
          <rect x={i * wide} y={y(p.bp)} width={wide - 2} height={high - y(p.bp)} rx="1.5" />
        </g>
      ))}
      <line x1="0" x2={list.length * wide} y1={y(10000)} y2={y(10000)} />
    </svg>
  );
}
// The lowest five works of the last seven days, on the dashboard of the site.
export function ProductivityTile({ t, project, go }) {
  const { data } = useServerData(
    true,
    "site/productivity/lowest",
    "",
    { projectId: project },
    "",
    true,
  );
  if (!data?.rows.length) return null;
  const open = () => go(productivityPath, "All", "", project);
  return (
    <section className="siteCard" data-productivity-tile>
      <DeskSection title={t("Productivity")} icon={TrendingDown}>
        <p className="siteNote">
          {t("The lowest works")} · {fullDate(data.from)} – {fullDate(data.to)}
        </p>
        <ul className="siteRows">
          {data.rows.map((r) => (
            <li key={r.activityId + r.unit}>
              <button type="button" className="workRow sitePick deskRow" onClick={open}>
                <span>
                  {project === "all" && <small>{r.projectId}</small>}
                  <b>{r.activity}</b>
                  {r.outputMilli !== null && (
                    <small>
                      {amount(r.outputMilli)} {r.unit} {t("for a labour day")}
                      {r.normOutputMilli !== null &&
                        ` · ${t("Norm")} ${amount(r.normOutputMilli)}`}
                    </small>
                  )}
                </span>
                <span className="siteState" data-tone={toneOf(r.bp, r.limitPct)}>
                  {share(r.bp)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
