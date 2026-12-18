import { Chart } from "./HomeWidgets";
import { allowed, filterRows } from "./workFilters";
import { WorkList } from "./WorkList";
import { DetailPanel } from "./DetailPanel";
import { PhoneActionBar } from "./PhoneActionBar";
import { projects } from "../../modules/ui/home/homeConfig";
import "./workdesk.css";
export function ModuleHome({
  dashboard = null,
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
  const index = projects.findIndex((p) => p.code === route.project) + 1;
  const custom = !!config.chart.data;
  const filtered = filterRows(rows, chip);
  const row = filtered.find((item) => item.id === id) || filtered[0];
  const totals =
    dashboard &&
    Object.fromEntries(dashboard.chips.map((c) => [c.key, c.count]));
  const filter = (key) => go(path, key);
  const action = allowed(config.mainAction, access) && (
    <button
      className="primary"
      onClick={
        config.mainAction.to === "/field/scan"
          ? scan
          : () => go(config.mainAction.to)
      }
    >
      {config.mainAction.labelKey}
    </button>
  );
  const detail = row && (
    <DetailPanel
      row={row}
      config={dashboard ? { ...config, steps: row.stepBar.steps } : config}
      advance={dashboard ? undefined : advance}
      scan={!custom && access.includes("scan") ? scan : null}
      open={() =>
        dashboard ? follow(row.link) : go(row.to || "/record", "All", row.id)
      }
    />
  );
  return (
    <>
      <div className="heading">
        <h1>{config.titleKey}</h1>
        <div className="nonphone">{action}</div>
      </div>
      {inbox}
      <p>{config.subtitleKey}</p>
      <div className="stats">
        {config.tiles
          .filter((tile) => allowed(tile, access))
          .map((tile) => (
            <button
              key={tile.labelKey}
              onClick={() =>
                tile.to
                  ? go(
                      tile.to,
                      "All",
                      "",
                      route.project,
                      tile.query ? { q: tile.query } : {},
                    )
                  : filter(tile.labelKey)
              }
            >
              {t(tile.labelKey)}
              <strong className={tile.tone}>
                {dashboard
                  ? totals[tile.labelKey.toLowerCase()]
                  : tile.values
                    ? tile.values[index]
                    : tile.value(rows)}
              </strong>
              {tile.values && !index && <Legend values={tile.values} />}
            </button>
          ))}
      </div>
      {custom && <div className="phone mainTask">{action}</div>}
      <div className="columns">
        <WorkList
          dashboard={dashboard}
          t={t}
          rows={rows}
          chip={chip}
          filter={filter}
          selected={row?.id}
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
          <div className="panel padBox">
            {dashboard ? (
              <Chart chart={dashboard.chart} t={t} />
            ) : (
              <>
                <h2>{config.chart.titleKey}</h2>
                {custom ? (
                  <BarChart chart={config.chart} index={index} />
                ) : (
                  config.chart.series(rows).map(({ label, values }) => (
                    <div key={label}>
                      {label}
                      {values.map((count, i) => (
                        <div className="bar" key={i}>
                          {projects[i].short}
                          <span
                            style={{
                              width:
                                (count / Math.max(1, rows.length)) * 45 + "%",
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
        </div>
      </div>
      {!custom && <PhoneActionBar>{action}</PhoneActionBar>}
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
function BarChart({ chart, index }) {
  const max = Math.max(...chart.data.flatMap((row) => row.slice(1)));
  return (
    <>
      <Legend index={index} />
      {chart.data.map(([label, ...values]) => (
        <div className="metric" key={label}>
          {label}
          <div>
            {values.map((v, i) =>
              !index || index === i + 1 ? (
                <div key={i} className={"series" + i}>
                  <span style={{ width: (70 * v) / max + "%" }} />
                  {v}
                </div>
              ) : null,
            )}
          </div>
        </div>
      ))}
    </>
  );
}
