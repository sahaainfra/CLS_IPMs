import { bookPath } from "../../../shared/rateSchedules";
import { leadPath } from "../../../shared/basicRates";
import { PlaceSwitch, projectRates } from "./placeParts";
import { useRateTabs } from "./RateTabs";
import { Plus } from "lucide-react";
import {
  PageHeader,
  Toolbar,
  usePhone,
} from "../../platform/workdesk/PageHeader";
import Builder from "../est/Builder";
import { useState, lazy } from "react";
import {
  recordPath,
  analysisPath,
  impactPath,
  libraryPath,
  schedulePath,
} from "./ratePaths";
import { rateText } from "./rateText";
import { Pending, fmtDate, rupees, Facts, num } from "../est/common";
import { useServerData } from "../../platform/shell/useNavigation";
import { WorkList, Status } from "../../platform/workdesk/WorkList";
import { StepBar } from "../../platform/workdesk/StepBar";
import { DetailPanel } from "../../platform/workdesk/DetailPanel";
import { Schedules } from "./Schedules";
import { Impact } from "./Impact";
import "../est/est.css";
import "../est/pages.css";
import "./rates.css";
const Library = lazy(() => import("./MasterPage"));
const SorLibrary = lazy(() => import("./SorLibrary"));
const PlaceRates = lazy(() => import("./PlaceRates"));
// The switch from the rates of the projects to those of a place.
function LibraryPlace({ go, scope, t }) {
  const { data } = useServerData(true, "mdm/resource-rates", "", {
    level: "CENTRAL",
  });
  return (
    <PlaceSwitch
      t={t}
      first={[projectRates, ["CENTRAL||", "Central"]]}
      places={data?.places ?? []}
      value=""
      choose={(key) => key && go(libraryPath, "All", "", scope, { category: key })}
    />
  );
}
const steps = ["Draft", "In approval", "Released"];
function display(r, t) {
  return {
    ...r,
    title: r.code + " · v" + r.version + " · " + r.title,
    label: t(r.status),
    status:
      { Released: "Done", "In approval": "Waiting", Superseded: "Late" }[
        r.status
      ] || "Progress",
    date: rupees(r.unitRatePaise),
    ownerName: r.owner,
    owner: "",
    step: r.status === "Superseded" ? 2 : Math.max(0, steps.indexOf(r.status)),
    meta: [
      r.workItem === r.title ? "" : r.workItem,
      t("Per") + " " + r.basis,
      t(r.scope),
      r.project,
      fmtDate(r.effectiveDate),
      r.outOfDate ? t("Out of date") : "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
function Breakdown({ row: r, t }) {
  return (
    <div className="stack">
      {[
        [t("Direct cost"), r.directPaise],
        [t("Add-ons"), r.addOnsPaise],
        [t("Unit rate"), r.unitRatePaise],
      ].map(
        ([label, value]) =>
          value != null && (
            <div className="estLine" key={label}>
              <span>{label}</span>
              <b>{rupees(value)}</b>
            </div>
          ),
      )}
      {r.shares && (
        <>
          <h3>{t("Cost shares")}</h3>
          {r.shares.map(({ label, percent }) => (
            <div key={label} className="estLine">
              <span>{t(label)}</span>
              <b>
                <span className="estMeter">
                  <span style={{ width: percent + "%" }} />
                </span>
                {num(percent)}%
              </b>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
function List({ data, scope, t, go, route, rateTools, rateBar }) {
  const phone = usePhone();
  const [key, select] = useState("");
  const [selectedProject, selectProject] = useState("");
  const choices = data.createProjects;
  const project =
    choices.find((x) => x.code === selectedProject)?.code || choices[0]?.code;
  const create = project && (
    <button
      className="primary"
      aria-label={t("New analysis")}
      onClick={() => go(recordPath, "All", "new", project)}
    >
      {phone ? <Plus size={18} /> : t("New analysis")}
    </button>
  );
  const rows = data.rows.map((r) => display(r, t)),
    row = rows.find((r) => r.id === key) || rows[0];
  const { status = "All", category = "All" } = route.listParams;
  const filter = (options) =>
    go(analysisPath, "All", "", scope, { category, status, ...options });
  const open = (r) => go(recordPath, "All", r.id, r.project);
  const dashboard = {
    projects: data.projects,
    chips: Object.entries(data.counts).map(([key, count]) => ({
      key: key.toLowerCase(),
      count,
    })),
  };
  return (
    <>
      <PageHeader
        title={t("Rate analyses")}
        t={t}
        detail={rateBar}
        secondary={rateTools}
        back={() => go("/mdm/home")}
        icon={phone ? create : null}
        primary={phone ? null : create}
      />
      <div className="estSplit">
        <WorkList
          renderTools={(tabs) => (
            <Toolbar
              t={t}
              active={category !== "All"}
              search={tabs}
              filters={
                <>
                  {" "}
                  <select
                    className="raScope"
                    value={category}
                    aria-label={t("Scope")}
                    onChange={(e) => filter({ category: e.target.value })}
                  >
                    {["All", ...data.scopes].map((o) => (
                      <option key={o} value={o}>
                        {t(o === "All" ? "All scopes" : o)}
                      </option>
                    ))}
                  </select>
                  {choices.length > 1 && (
                    <select
                      className="raScope"
                      aria-label={t("Project for new analysis")}
                      value={project}
                      onChange={(e) => selectProject(e.target.value)}
                    >
                      {choices.map((x) => (
                        <option value={x.code} key={x.code}>
                          {x.name || x.code}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              }
            />
          )}
          rows={rows}
          dashboard={dashboard}
          filtered
          chipOptions={Object.keys(data.counts)}
          groupSummary={(items) => num(items.length)}
          chip={status}
          selected={row?.id}
          t={t}
          filter={(status) => filter({ status })}
          select={(id) =>
            window.matchMedia("(min-width:1024px)").matches
              ? select(id)
              : open(rows.find((r) => r.id === id))
          }
          detail={null}
        />
        {row && (
          <div className="estAside">
            <DetailPanel
              row={{ ...row, date: fmtDate(row.due), owner: row.ownerName }}
              config={{
                steps: steps.map(t),
                extraFacts: () => <Breakdown row={row} t={t} />,
              }}
              t={t}
              open={() => open(row)}
              advance={null}
              scan={null}
            />
          </div>
        )}
      </div>
    </>
  );
}
function Record({ data, t, go, actor, rateTools, rateBar }) {
  const phone = usePhone();
  const [expanded, setExpanded] = useState(false);
  const r = data.record;
  if (!r) return <p>{t("No matching records")}</p>;
  const row = display(r, t);
  return (
    <>
      <PageHeader
        className="raRecordHeader"
        title={
          <>
            <span className="raReference">
              {r.code} · {t("v")}
              {r.version}
            </span>
            {!phone && <> · {r.title}</>}
          </>
        }
        detail={phone ? <div className="raRecordName">{r.title}</div> : rateBar}
        t={t}
        back={() => go(analysisPath)}
        icon={<Status row={row} />}
        secondary={rateTools}
      />
      {r.newerVersionReleased && <b>{t("Newer version released")}</b>}
      {r.outOfDate && !r.newerVersionReleased && <b>{t("Out of date")}</b>}

      <details
        className="raFacts"
        onToggle={(e) => setExpanded(e.currentTarget.open)}
      >
        <summary>
          {r.workItem} · {r.basis} · {r.project}
        </summary>
        {expanded && (
          <>
            <StepBar steps={steps.map(t)} current={row.step} />
            <Facts
              pairs={[
                [t("Work item"), r.workItem],
                [t("Basis"), t("Per") + " " + r.basis],
                [t("Scope"), t(r.scope)],
                [t("Project"), r.project],
                [t("Region"), r.region],
                [t("Effective date"), fmtDate(r.effectiveDate)],
              ]}
            />
            <section className="panel padBox">
              <Breakdown row={r} t={t} />
            </section>
          </>
        )}
      </details>
      {(r.approval || r.directPaise != null) && (
        <div className="raRecordActions">
          {r.approval && (
            <button
              onClick={() =>
                go("/work/approvals", "All", r.id, r.project, {
                  q: r.protocol || "EST_ANALYSIS",
                })
              }
            >
              {t("Open approval")}
            </button>
          )}
          {r.directPaise != null && (
            <button onClick={() => window.print()}>{t("Print")}</button>
          )}
        </div>
      )}
      {r.directPaise != null && (
        <Builder key={r.id} actor={actor} record={r} go={go} />
      )}
      <div className="panel priceTable rateTable raResources">
        <table data-no-cards="" aria-label={t("Resources")}>
          <thead>
            <tr>
              <th>{t("Resources")}</th>
              <th className="num">{t("Quantity")}</th>
              {r.directPaise != null && <th className="num">{t("Cost")}</th>}
            </tr>
          </thead>
          <tbody>
            {r.resources.map((l, i) => (
              <tr key={i}>
                <th className="priceItem">
                  {l.label}
                  <span className="raGroup">{t(l.group)}</span>
                </th>
                <td className="num priceSource">
                  {num(l.quantityMilli / 1000)} {l.unit}
                </td>
                {r.directPaise != null && (
                  <td className="num priceValue">
                    {l.amountPaise != null && rupees(l.amountPaise)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={2}>
                {t("Resources")} · {r.resources.length}
              </th>
              {r.directPaise != null && (
                <td className="num">{rupees(r.directPaise)}</td>
              )}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
function Content(props) {
  const { actor, route, scope, t } = props;
  const { path, id, listParams } = route;
  const [attempt, retry] = useState(0);
  const schedule = path === schedulePath;
  const record = path === recordPath || (path === analysisPath && id);
  const query =
    record && !id
      ? { first: "1" }
      : path === analysisPath && !record
        ? {
            scope: listParams.category || "All",
            status: listParams.status || "All",
          }
        : undefined;
  const target = schedule
    ? "mdm/sor/books" + (id ? "/" + id + "/items" : "")
    : "mdm/rate-analyses" + (record && id ? "/" + id : "");
  const { data, error } = useServerData(
    record && id === "new" ? "" : actor.userId,
    target,
    scope,
    query,
    String(attempt),
  );
  if (record && id === "new")
    return (
      <>
        <PageHeader
          title={t("New analysis")}
          detail={props.rateBar}
          secondary={props.rateTools}
          t={t}
          back={() => props.go(analysisPath)}
        />
        <Builder
          key={scope}
          record={{ id, project: scope }}
          actor={actor}
          go={props.go}
        />
      </>
    );
  if (!data || error)
    return (
      <>
        {props.rateBar}
        <Pending error={error} reload={() => retry(attempt + 1)} t={t} />
      </>
    );
  if (schedule) return <Schedules {...props} data={data} />;
  if (path === impactPath) return <Impact {...props} data={data} />;
  return record ? (
    <Record {...props} data={data} />
  ) : (
    <List {...props} data={data} />
  );
}
export default function RatePages(props) {
  const { actor, route, scope, go, hasPath } = props,
    t = rateText(actor.language);
  const { rateTools, rateBar } = useRateTabs({ route, scope, go, hasPath, t });
  // The library of the company's schedules holds the list of the project books too.
  if (route.path === schedulePath && !route.id && hasPath(bookPath) && !route.q)
    return (
      <SorLibrary {...props} t={t} rateTools={rateTools} rateBar={rateBar} />
    );
  // With a place the basic rates of that place, without one the rates of the projects.
  if (
    route.path === libraryPath &&
    hasPath(leadPath) &&
    (route.listParams.category || route.tab === "sheet")
  )
    return <PlaceRates {...props} rateTools={rateTools} rateBar={rateBar} />;
  // The switch to a place stands beside the tabs. On a phone it goes with them into the menu
  // of the heading, so that the list keeps its place on the first screen.
  const place = hasPath(leadPath) && !route.id && !route.tab && <LibraryPlace {...{ go, scope, t }} />;
  return route.path === libraryPath ? (
    <Library
      {...props}
      rateTools={
        rateTools && place ? (
          <>
            {rateTools}
            {place}
          </>
        ) : (
          rateTools
        )
      }
      rateBar={
        !rateTools && place ? (
          <div className="placeBar">
            {rateBar}
            {place}
          </div>
        ) : (
          rateBar
        )
      }
    />
  ) : (
    <section className="estPages estRecords stack raPages">
      <Content {...props} rateTools={rateTools} rateBar={rateBar} t={t} />
    </section>
  );
}
