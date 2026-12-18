import { ModuleHome } from "../../../platform/workdesk/ModuleHome";
import { homeConfig } from "./homeConfig";
import { alerts } from "../people";
import { hr } from "../index";
export function HrHomePage({ route, go, list, access }) {
  const config = homeConfig(list);
  const match = (r) => !route.project || route.project === r.project;
  const rows = config.rows.filter(match);
  function open(path, chip, id, project, params) {
    if (path === route.path) return go(path, chip, id, project, params);
    if (params?.q === "Missing ID")
      return go(path, chip, id, project, { ...params, tab: "all" });
    const task = rows.find((r) => r.id === id);
    if (task) project = task.project;
    if (id === "HR-4" || id === "HR-5")
      return go(path, "All", "", "NH44-B", {
        q: id === "HR-4" ? "Missing ID" : "Without designation",
      });
    if (id === "HR-1") return go(path, "All", "E1001", "LVR-A");
    return go(path, chip, task ? "" : id, project, params);
  }
  return (
    <>
      <ModuleHome {...{ config, rows, access, route }} go={open} />
      <section className="panel padBox expiry">
        <h2>Ending in 30 days</h2>
        <p>Demo as of 18 Dec 2026 · Includes expired records</p>
        <div className="hrGrid">
          {[...new Set(alerts.map((a) => a.group))].map((group) => {
            const items = alerts.filter(match).filter((r) => r.group === group);
            return (
              <div key={group}>
                <h3>{group}</h3>
                {!items.length && <p>No alerts</p>}
                {items.map((r) => (
                  <button
                    key={r.name}
                    className="workRow"
                    onClick={() =>
                      go(hr[r.target].path, "All", r.id, r.project)
                    }
                  >
                    <span>
                      <b>{r.name}</b>
                      {r.what}
                      <small>{r.date}</small>
                    </span>
                    <span
                      className={
                        "status " + (r.state === "Expired" ? "Late" : "")
                      }
                    >
                      {r.state}
                    </span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
