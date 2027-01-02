// Productivity against the norms: what each gang and machine puts out, the norm of
// every work, the hours of the machines and the concrete by place.
import { useState } from "react";
import {
  ChartColumn,
  FileSpreadsheet,
  Printer,
  TableProperties,
  TrendingDown,
  Users,
  X,
} from "lucide-react";
import {
  gapWords,
  groupings,
  noForeman,
  pageParts,
  productivityPath,
  toneOf,
} from "../../../shared/siteProductivity";
import { fullDate } from "../../../shared/longDate";
import { paperFile, saveBlob } from "../../platform/print/paperFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { ItemWait } from "./DeskItem";
import { amount, quantity, rupees, shortDay } from "./deskParts";
import { share } from "./measureParts";
import { ConcreteSupply } from "./ProductivityConcrete";
import { MachineHours, Norms } from "./ProductivityNorms";
import { Period, Trend, firstDay } from "./productivityParts";
import { siteText } from "./words";
export default function Productivity({ actor, go, route, scope, hasPath }) {
  const t = siteText(actor.language),
    project = scope || "all",
    part = Object.hasOwn(pageParts, route.q) ? route.q : "output",
    // What the list below reads, so that the file holds the same.
    // What was told for another project or part is not asked again.
    at = project + part,
    [told, keep] = useState({ at, query: {} }),
    query = told.at === at ? told.query : {},
    tell = (next) => keep({ at, query: next }),
    [fault, fail] = useState("");
  async function paper(format) {
    fail("");
    try {
      const { blob } = await paperFile("site/productivity/reports/" + part, {
        projectId: project,
        ...query,
        format,
      });
      saveBlob(blob, `productivity-${part}-${project}.${format}`);
    } catch (e) {
      fail(e.message);
    }
  }
  const Part = { output: Output, norms: Norms, machines: MachineHours, concrete: ConcreteSupply }[part];
  return (
    <div className="sitePage">
      <PageHeader
        title={t("Productivity")}
        parent={t("Site work")}
        glyph={<ChartColumn />}
        t={t}
        back={() =>
          go(hasPath("/site/desk") ? "/site/desk" : "/home", "All", "", scope)
        }
        more={
          <>
            <button type="button" onClick={() => paper("xlsx")}>
              <FileSpreadsheet size={16} aria-hidden="true" />
              {t("Excel")}
            </button>
            <button type="button" onClick={() => paper("pdf")}>
              <Printer size={16} aria-hidden="true" />
              {t("PDF")}
            </button>
          </>
        }
      />
      {fault && <p role="alert">{t(fault)}</p>}
      <DeskTabs label={t("Productivity")}>
        {Object.entries(pageParts).map(([k, label]) => (
          <button
            key={k}
            type="button"
            data-part={k}
            aria-pressed={part === k}
            onClick={() =>
              go(productivityPath, "All", "", project, k === "output" ? {} : { q: k })
            }
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      {/* Another project or part begins anew: no choice of before stays behind. */}
      <Part key={at} {...{ actor, t, project, go, hasPath, tell }} />
    </div>
  );
}
const gangName = (r, t) =>
  [r.foreman, r.firm ?? t("Our gang")].filter(Boolean).join(" · ");
const nameOf = {
  activity: (r) => r.activity,
  gang: gangName,
  subcontractor: (r, t) => r.firm ?? t("Our gang"),
  day: (r) => fullDate(r.day),
  month: (r) => r.month,
  project: (r) => r.projectId,
};
// A row is one work or gang of one project, so its days are those of that project.
const focusOf = {
  activity: (r) => ({ projectId: r.projectId, activityId: r.activityId }),
  gang: (r) => ({
    projectId: r.projectId,
    subcontractorId: r.subcontractorId ?? "OWN",
    gang: r.foreman || noForeman,
  }),
  subcontractor: (r) => ({
    projectId: r.projectId,
    subcontractorId: r.subcontractorId ?? "OWN",
  }),
};
function Output({ t, project, tell }) {
  const [by, group] = useState("activity"),
    [period, span] = useState({ kind: "week", from: "", to: "" }),
    // One work or gang that is looked at day by day.
    [focus, look] = useState(/** @type {any} */ (null)),
    narrow = usePhone(1023),
    asked = {
      groupBy: by,
      ...(period.from && { from: period.from }),
      ...(period.to && { to: period.to }),
      ...focus?.query,
    },
    { data, error } = useServerData(
      true,
      "site/productivity",
      "",
      { projectId: project, ...asked },
      "",
      true,
    ),
    several = data?.projects.length > 1;
  const choose = (next) => {
    span(next);
    tell({ ...asked, from: next.from, to: next.to });
  };
  const regroup = (next, nextFocus = focus) => {
    group(next);
    look(nextFocus);
    const { from, to } = asked;
    tell({ groupBy: next, ...(from && { from }), ...(to && { to }), ...nextFocus?.query });
  };
  const open = (r) =>
    regroup("day", { label: nameOf[by](r, t), from: by, query: focusOf[by](r) });
  return (
    <>
      <Period t={t} period={period} today={data?.today} data={data} choose={choose} />
      {!data ? (
        <ItemWait error={error} t={t} />
      ) : (
        <>
          {data.low.length > 0 && <Low rows={data.low} t={t} several={several} />}
          <section className="siteCard" data-output={by}>
            <DeskSection title={t("Output against the norm")} icon={TableProperties}>
              <DeskTabs label={t("Group by")}>
                {Object.entries(groupings)
                  .filter(([k]) => k !== "project" || several)
                  .map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      data-by={k}
                      aria-pressed={by === k}
                      onClick={() => regroup(k)}
                    >
                      {t(label)}
                    </button>
                  ))}
              </DeskTabs>
              {focus && (
                <p className="outputFocus">
                  <b>{focus.label}</b>
                  <button type="button" onClick={() => regroup(focus.from, null)}>
                    <X size={15} aria-hidden="true" />
                    {t("Show all")}
                  </button>
                </p>
              )}
              {!data.rows.length ? (
                <p className="siteNote" role="status">
                  {t("No approved measurement in this time")}
                  {data.last && (
                    <button
                      type="button"
                      onClick={() =>
                        choose({ kind: "", from: firstDay("week", data.last), to: data.last })
                      }
                    >
                      {t("Last work")} {fullDate(data.last)}
                    </button>
                  )}
                </p>
              ) : narrow ? (
                <Cards {...{ data, by, t, several }} open={focusOf[by] && !focus ? open : null} />
              ) : (
                <Table {...{ data, by, t, several }} open={focusOf[by] && !focus ? open : null} />
              )}
              {data.waiting > 0 && (
                <p className="siteNote" data-waiting>
                  {t("Measurement sheets waiting for approval, not counted yet")}: {data.waiting}
                </p>
              )}
            </DeskSection>
          </section>
          <div className="siteSplit outputSplit">
            {data.best && <Gangs {...{ data, t }} />}
            {data.loose.length > 0 && !focus && <Loose rows={data.loose} {...{ t, several }} />}
          </div>
        </>
      )}
    </>
  );
}
// Works that stay below the limit of the project for three days of work.
function Low({ rows, t, several }) {
  return (
    <section className="siteCard" data-low>
      <DeskSection title={t("Below the norm for 3 days")} icon={TrendingDown} count={rows.length}>
        <ul className="siteChanges">
          {rows.map((a) => (
            <li key={a.activityId}>
              <span>
                <b>{a.activity}</b>
                <small>
                  {several && a.projectId + " · "}
                  {t("Limit")} {a.limitPct} %
                </small>
              </span>
              <span className="outputDays">
                {a.last.map((x) => (
                  <span key={x.day}>
                    {shortDay(x.day)} <b data-tone="bad">{share(x.bp)}</b>
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
const Share = ({ r, limit }) =>
  r.bp === null ? (
    "—"
  ) : (
    <span className="siteState" data-tone={toneOf(r.bp, limit)} data-share>
      {share(r.bp)}
    </span>
  );
// Why some of the rows have no comparison.
const Gaps = ({ r, t }) =>
  r.words.length > 0 && (
    <small data-gaps>
      {r.words.map((w) => t(gapWords[w.word]) + ": " + w.rows).join(" · ")}
    </small>
  );
const people = (r, t) =>
  r.trades
    .map((x) => (x.trade ?? t("People of the measurement")) + " " + amount(x.milli))
    .concat(r.otMilli ? [t("Overtime hours") + " " + amount(r.otMilli)] : [])
    .join(" · ");
const normName = (r) => r.norm && r.norm.code + " · " + r.norm.title;
function Table({ data, by, t, several, open }) {
  const trend = data.rows.some((r) => r.trend.length > 1),
    machine = data.rows.some((r) => r.machineMilli);
  return (
    <table className="siteSums outputTable">
      <thead>
        <tr>
          <th>{t(groupings[by])}</th>
          <th className="num">{t("Done")}</th>
          <th className="num">{t("Labour days")}</th>
          <th className="num">{t("For a labour day")}</th>
          <th className="num">{t("Norm")}</th>
          <th className="num">{t("Of the norm")}</th>
          {machine && <th className="num">{t("Machine hours")}</th>}
          {data.money && <th className="num">{t("Cost of the gap")}</th>}
          {trend && <th>{t("Trend")}</th>}
        </tr>
      </thead>
      <tbody>
        {data.rows.map((r) => (
          <tr key={r.id} data-row={nameOf[by](r, t)}>
            <th scope="row">
              {open ? (
                <button type="button" className="outputOpen" onClick={() => open(r)}>
                  {nameOf[by](r, t)}
                </button>
              ) : (
                nameOf[by](r, t)
              )}
              {several && by !== "project" && <small>{r.projectId}</small>}
              {r.norm && <small>{normName(r)}</small>}
              {r.sources && <small data-sources>{r.sources.join(" · ")}</small>}
              <Gaps r={r} t={t} />
            </th>
            <td className="num">{r.unit ? quantity(r.doneMilli, r.unit) : "—"}</td>
            <td className="num">
              {r.spentMilli ? amount(r.spentMilli) : "—"}
            </td>
            <td className="num">{amount(r.outputMilli)}</td>
            <td className="num">{amount(r.normOutputMilli)}</td>
            <td className="num">
              <Share r={{ bp: r.labourBp }} limit={data.limits[r.projectId]} />
            </td>
            {machine && (
              <td className="num">
                {r.machineMilli ? amount(r.machineMilli) : "—"}
                {r.machineBp !== null && <small>{share(r.machineBp)}</small>}
              </td>
            )}
            {data.money && <td className="num">{rupees(r.costPaise)}</td>}
            {trend && (
              <td>
                <Trend points={r.trend} t={t} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function Cards({ data, by, t, several, open }) {
  return (
    <ul className="siteRows outputCards">
      {data.rows.map((r) => {
        const body = (
          <>
            <span>
              {several && by !== "project" && <small>{r.projectId}</small>}
              <b>{nameOf[by](r, t)}</b>
              {r.outputMilli !== null && (
                <small>
                  {quantity(r.outputMilli, r.unit)} {t("for a labour day")}
                  {r.normOutputMilli !== null && ` · ${t("Norm")} ${amount(r.normOutputMilli)}`}
                </small>
              )}
              {r.spentMilli > 0 && <small>{people(r, t)}</small>}
              {r.machineMilli > 0 && (
                <small>
                  {t("Machine hours")} {amount(r.machineMilli)}
                  {r.machineBp !== null && " · " + share(r.machineBp)}
                </small>
              )}
              {r.sources && <small data-sources>{r.sources.join(" · ")}</small>}
              <Gaps r={r} t={t} />
            </span>
            <span className="measureEnd">
              <Share r={r} limit={data.limits[r.projectId]} />
              {r.unit && <small>{quantity(r.doneMilli, r.unit)}</small>}
              {data.money && r.costPaise !== null && (<small>
                  {t("Gap")} {rupees(r.costPaise)}
                </small>)}
              <Trend points={r.trend} t={t} />
            </span>
          </>
        );
        return (
          <li key={r.id} data-row={nameOf[by](r, t)}>
            {open ? (
              <button type="button" className="workRow sitePick deskRow" onClick={() => open(r)}>
                {body}
              </button>
            ) : (
              <div className="workRow deskRow">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
function Gangs({ data, t }) {
  return (
    <section className="siteCard" data-gangs>
      <DeskSection title={t("Best and lowest gang")} icon={Users}>
        <ul className="siteChanges">
          {[
            ["Best", data.best],
            ["Lowest", data.worst],
          ].map(([label, g]) => (
            <li key={label}>
              <span>
                <small>{t(label)}</small>
                <b>{gangName(g, t)}</b>
              </span>
              <Share r={g} limit={data.limits[g.projectId]} />
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
// Labour that an approved paper puts on a work which has no measurement that day.
function Loose({ rows, t, several }) {
  return (
    <section className="siteCard" data-loose>
      <DeskSection title={t("Labour without measured work")} icon={Users} count={rows.length} initial={false}>
        <ul className="siteChanges">
          {rows.map((r) => (
            <li key={[r.projectId, r.wbsCode, r.note, r.trade].join()}>
              <span>
                <b>{r.note ?? r.wbsCode}</b>
                <small>
                  {[several && r.projectId, r.wbsCode, r.trade].filter(Boolean).join(" · ")}
                </small>
              </span>
              <span>
                {amount(r.milli)} {t("days")}
              </span>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
