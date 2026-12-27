import { Children, useId } from "react";
import { PageHeader, usePhone } from "./PageHeader";
import { lazy, Suspense } from "react";
const Overview = lazy(() =>
  import("../../modules/updates/Dashboard").then((m) => ({
    default: m.Overview,
  })),
);
import { useEffect, useState } from "react";
import { api } from "../api/client";
import { ApiState } from "./ApiState";
import { normalizeItem, visibleTiles } from "./workFilters";
import { Chart, FigureTile } from "./HomeWidgets";
import { allowed, filterRows } from "./workFilters";
import { WorkList } from "./WorkList";
import { DetailPanel } from "./DetailPanel";
import { PhoneActionBar } from "./PhoneActionBar";
import { projects } from "../../modules/ui/home/homeConfig";
import "./workdesk.css";
export function ModuleHome(props) {
  return props.config.load && props.rows === undefined ? (
    <LoadedHome key={props.route.path + ":" + props.route.project} {...props} />
  ) : (
    <Dashboard {...props} />
  );
}
function LoadedHome(props) {
  const { config, route, t = (key) => key } = props;
  const [result, setResult] = useState(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const request = (path, options = {}) =>
      api(path, {
        project: route.project,
        ...options,
        signal: controller.signal,
      });
    Promise.resolve()
      .then(() => config.load({ api: request, project: route.project }))
      .then((rows) => {
        if (!controller.signal.aborted) setResult({ rows });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ error });
      });
    return () => controller.abort();
  }, [config.load, route.project, attempt]);
  if (!result) return <p role="status">{t("Loading")}</p>;
  if (result.error)
    return (
      <>
        <ApiState error={result.error} t={t} />
        <button
          onClick={() => {
            setResult(null);
            retry(attempt + 1);
          }}
        >
          {t("Retry")}
        </button>
      </>
    );
  const rows = result.rows.map((row) =>
    normalizeItem(config.rowToItem(row), t),
  );
  return <Dashboard {...props} rows={rows} />;
}
function Dashboard({
  dashboard = null,
  choose = undefined,
  follow = undefined,
  t = (key) => key,
  config,
  inbox = null,
  rows,
  access,
  route,
  go,
  advance = undefined,
  scan = undefined,
}) {
  const { chip, id, path } = route;
  const phone = usePhone();
  const noteId = useId();
  const tiles = visibleTiles(config, access);
  const notes = phone && ["/proc", "/inv", "/ctr/sub"].includes(path)
    ? tiles.filter((tile) => tile.note)
    : [];
  const index = projects.findIndex((p) => p.code === route.project) + 1;
  const scoped = !!(dashboard && choose);
  const custom = scoped || !!config.chart?.data;
  const filtered = filterRows(rows, chip);
  const row = filtered.find((item) => item.id === id) || filtered[0];
  const totals =
    dashboard &&
    Object.fromEntries(dashboard.chips.map((c) => [c.key, c.count]));
  const filter = (key) => go(path, key);
  const action = config.mainAction && allowed(config.mainAction, access) && (
    <button
      className="primary"
      onClick={
        config.mainAction.to === "/field/scan"
          ? scan
          : () => go(config.mainAction.to)
      }
    >
      {t(config.mainAction.labelKey)}
    </button>
  );
  const detail = row && (
    <DetailPanel
      row={row}
      config={{ ...config, steps: (row.stepBar?.steps ?? config.steps).map(t) }}
      t={t}
      advance={
        dashboard || !allowed(row.nextAction ?? {}, access)
          ? undefined
          : advance
      }
      scan={
        !custom &&
        allowed(row.photoAction ?? {}, access) &&
        access.includes("scan")
          ? scan
          : null
      }
      open={
        allowed(row.openAction ?? { permission: row.openPermission }, access)
          ? () =>
              row.link && follow
                ? follow(row.link)
                : go(
                    row.to || "/record",
                    "All",
                    row.id,
                    scoped ? row.project : route.project,
                  )
          : null
      }
    />
  );
  return (
    <>
      <PageHeader
        title={t(config.titleKey)}
        parent={t("Home")}
        back={() => go("/home")}
        t={t}
        project={config.headerProject}
        primary={action}
        phoneAction
        secondary={
          config.headerMenu?.props?.className === "chips"
            ? Children.toArray(config.headerMenu.props.children)
            : config.headerMenu
        }
      />
      <div className={route.path === "/mdm/home" ? "stats itemFigures" : "stats"}>
        {tiles.map((tile) => (
          <FigureTile
            aria-describedby={notes.includes(tile) ? noteId + tile.key : undefined}
            label={t(tile.labelKey)}
            phoneLabel={tile.phoneLabel && t(tile.phoneLabel)}
            paise={tile.paise}
            tone={tile.tone}
            icon={config.tileIcon?.(tile)}
            value={
              scoped
                ? tile.display
                : dashboard
                  ? totals[tile.labelKey.toLowerCase()]
                  : tile.values
                    ? tile.values[index]
                    : tile.value(rows)
            }
            key={tile.labelKey}
            onClick={() =>
              tile.to
                ? go(
                    tile.to,
                    tile.chip ?? "All",
                    "",
                    route.project,
                    tile.query ? { q: tile.query } : {},
                  )
                : filter(tile.labelKey)
            }
          >
            {tile.note && !notes.includes(tile) && <small className="muted">{t(tile.note)}</small>}
            {tile.values && !index && <Legend values={tile.values} />}
          </FigureTile>
        ))}
      </div>
      {notes.map((tile) => (
        <small className="muted" key={tile.key} id={noteId + tile.key}>
          <b>{t(tile.labelKey)}</b> · {t(tile.note)}
        </small>
      ))}
      {config.lead?.(dashboard)}
      <div className="columns">
        <WorkList
          chipOptions={config.chips}
          toolbar={path === "/ui/workdesk-kit"}
          dashboard={dashboard}
          t={t}
          rows={rows}
          chip={chip}
          filter={filter}
          selected={row?.id}
          expanded={id || (scoped ? row?.id : "")}
          select={(key) =>
            go(
              path,
              chip,
              key,
              route.project,
              route.tab ? { tab: route.tab } : {},
            )
          }
          detail={detail}
        />
        <div>
          <div className="sideDetail">{detail}</div>
          {config.sidebar ? (
            config.sidebar(dashboard)
          ) : (
            <div className="panel padBox">
              {scoped ? (
                <div className="setupChart">
                  <h2>{t(config.chart.titleKey)}</h2>
                  <ProjectLegend dashboard={dashboard} />
                  {!config.chart.data.length && (
                    <p>{t("No matching records")}</p>
                  )}
                  <BarChart
                    chart={config.chart}
                    index={0}
                    dashboard={dashboard}
                    t={t}
                  />
                </div>
              ) : dashboard ? (
                <Chart chart={dashboard.chart} t={t} />
              ) : (
                <>
                  <h2>{t(config.chart.titleKey)}</h2>
                  {custom ? (
                    <BarChart chart={config.chart} index={index} />
                  ) : (
                    config.chart
                      .series(rows)
                      .map(({ label, a, b, values = [a, b] }) => (
                        <div key={label}>
                          {t(label)}
                          {values.map((count, i) => (
                            <div className="bar" key={i}>
                              {projects[i].short}
                              <span
                                style={{
                                  width:
                                    (count / Math.max(1, rows.length)) * 45 +
                                    "%",
                                }}
                              />
                              {count}
                            </div>
                          ))}
                        </div>
                      ))
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {scoped && (
        <dl className="figureDetails">
          {visibleTiles(config, access)
            .filter((tile) =>
                tile.compare ||
                (dashboard.projects.length > 1 && tile.breakdown),
           )
            .map((tile) => (
              <div key={tile.labelKey}>
                <dt>{t(tile.labelKey)}</dt>
                <dd>
                  {tile.compare && (
                    <small>
                      {t(tile.compare.word)} ·{" "}
                      {config.formatMetric?.(tile.key, tile.compare.change) ??
                        tile.compare.change}{" "}
                      (
                      {config.formatMetric?.(tile.key, tile.compare.previous) ??
                        tile.compare.previous}
                      )
                    </small>
                  )}
                  {dashboard.projects.length > 1 && tile.breakdown && (
                    <ProjectLegend
                      dashboard={dashboard}
                      values={tile.breakdown}
                    />
                  )}
                </dd>
              </div>
            ))}
        </dl>
      )}
      {inbox}
      <p>{t(config.subtitleKey)}</p>
      {scoped && dashboard.standard && (
        <Suspense fallback={null}>
          <Overview data={dashboard} {...{ config, route }} top />
        </Suspense>
      )}
      {scoped && dashboard.standard && (
        <Suspense fallback={null}>
          <Overview data={dashboard} {...{ config, route }} />
        </Suspense>
      )}
      <PhoneActionBar t={t}>{action}</PhoneActionBar>
    </>
  );
}

function Legend({ values = [], index = 0 }) {
  return (
    <span className="chartKey">
      {["Lakeview", "NH-44"].map((name, i) =>
        !index || index === i + 1 ? (
          <span key={name} className={"series" + i}>
            {name} {values[i + 1]}
          </span>
        ) : null,
      )}
    </span>
  );
}
function ProjectLegend({ dashboard, values = undefined }) {
  return (
    <span className="chartKey">
      {dashboard.projects.map((p, i) => (
        <span
          key={p.code}
          className={
            "series" +
            (dashboard.available.findIndex((a) => a.code === p.code) % 2)
          }
        >
          {p.name.split(" ")[0]} {values?.[i]}
        </span>
      ))}
    </span>
  );
}
function BarChart({ chart, index, dashboard = null, t = (s) => s }) {
  const max =
    chart.maximum ?? Math.max(1, ...chart.data.flatMap((row) => row.slice(1)));
  return (
    <>
      {!dashboard && <Legend index={index} />}
      {chart.data.map(([label, ...values]) => (
        <div className="metric" key={label}>
          {t(label)}
          <div>
            {values.map((v, i) =>
              !index || index === i + 1 ? (
                <div
                  key={i}
                  className={
                    "series" +
                    (dashboard
                      ? dashboard.available.findIndex(
                          (a) => a.code === dashboard.projects[i].code,
                        ) % 2
                      : i)
                  }
                >
                  <span style={{ width: (70 * v) / max + "%" }} />
                  {v == null ? "—" : v.toLocaleString("en-IN")}
                </div>
              ) : null,
            )}
          </div>
        </div>
      ))}
    </>
  );
}
