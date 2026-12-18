import { allowed, filterRows } from "./workFilters";
import { WorkList } from "./WorkList";
import { DetailPanel } from "./DetailPanel";
import { PhoneActionBar } from "./PhoneActionBar";
import { projects } from "../../modules/ui/home/homeConfig";
import "./workdesk.css";
export function ModuleHome({ config, rows, access, route, go, advance, scan }) {
  const { chip, id, path } = route;
  const filtered = filterRows(rows, chip);
  const row = filtered.find((item) => item.id === id) || filtered[0];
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
      config={config}
      advance={advance}
      scan={access.includes("scan") ? scan : null}
      open={() => go("/record", "All", row.id)}
    />
  );
  return (
    <>
      <div className="heading">
        <h1>{config.titleKey}</h1>
        <div className="nonphone">{action}</div>
      </div>
      <p>{config.subtitleKey}</p>
      <div className="stats">
        {config.tiles
          .filter((tile) => allowed(tile, access))
          .map((tile) => (
            <button key={tile.labelKey} onClick={() => filter(tile.labelKey)}>
              {tile.labelKey}
              <strong>{tile.value(rows)}</strong>
            </button>
          ))}
      </div>
      <div className="columns">
        <WorkList
          rows={rows}
          chip={chip}
          filter={filter}
          selected={row?.id}
          select={(key) => go(path, chip, key)}
          detail={detail}
        />
        <div>
          <div className="sideDetail">{detail}</div>
          <div className="panel padBox">
            <h2>{config.chart.titleKey}</h2>
            {config.chart.series(rows).map(({ label, values }) => (
              <div key={label}>
                {label}
                {values.map((count, i) => (
                  <div className="bar" key={i}>
                    {projects[i].short}
                    <span
                      style={{
                        width: (count / Math.max(1, rows.length)) * 45 + "%",
                      }}
                    />
                    {count}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <PhoneActionBar>{action}</PhoneActionBar>
    </>
  );
}
