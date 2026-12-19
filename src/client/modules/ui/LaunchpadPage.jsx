import { translate } from "../workflow/labels";
import { Camera, LayoutGrid } from "lucide-react";
import { KpiRow } from "../../platform/workdesk/HomeWidgets";
import { homeText } from "./home/labels";
import { modules, projects, tileOrder } from "./home/homeConfig";
import { WorkRow } from "../../platform/workdesk/WorkList";
export function LaunchpadPage({
  dashboard = null,
  follow = undefined,
  rows,
  go,
  project,
  person,
  stars,
  open,
  access,
  pending,
  inbox = null,
  language = "en",
}) {
  const t = translate(language);
  const tasks = dashboard
    ? rows.filter((r) => !r.done && r.kind !== "approval")
    : rows
        .filter((r) => r.status !== "Done")
        .sort((a, b) => a.offset - b.offset);
  const late = dashboard
    ? null
    : tasks.filter((item) => item.status === "Late");
  const visible = modules.filter((m) => access.includes(m.permission));
  const now = new Date();
  const greeting =
    now.getHours() < 12
      ? "Good morning"
      : now.getHours() < 17
        ? "Good afternoon"
        : "Good evening";
  const names = dashboard
    ? dashboard.projects.map((p) => p.name).join(" and ")
    : projects
        .filter((p) => !project || p.code === project)
        .map((p) => p.short)
        .join(" and ");
  return (
    <>
      <h1>
        {greeting}, {person}
      </h1>
      <p className="summary">
        {now.toLocaleDateString("en-IN", {
          weekday: "short",
          day: "numeric",
          month: "short",
        })}{" "}
        · <span className="nonphone">{names}</span>
        <span className="phone">
          {project ? names : (dashboard?.projects.length ?? 2) + " projects"}
        </span>{" "}
        · {dashboard?.totals.needsYou ?? tasks.length}{" "}
        {inbox ? t("openTasks") : "things need you"}
      </p>
      {!!pending && (
        <button className="banner" onClick={() => open("Outbox")}>
          <Camera />
          {pending} photos waiting to upload · Demo
        </button>
      )}
      {inbox}
      {dashboard ? (
        <KpiRow
          tiles={tileOrder.flatMap((key) =>
            dashboard.tiles.filter((tile) => tile.key === key),
          )}
          follow={follow}
          t={homeText(language)}
        />
      ) : (
        <div className="stats homeStats">
          {[
            inbox ? t("tasks") : "Needs you",
            "Late items",
            "Photos to check",
            "Spend this month",
          ].map((label, i) => (
            <button
              key={label}
              title={i > 1 ? "ERP data unavailable" : label}
              onClick={() =>
                i < 2 ? go("/work", i ? "Late" : "All") : open("Demo data")
              }
            >
              {label}
              <strong>{[tasks.length, late.length, "—", "—"][i]}</strong>
            </button>
          ))}
        </div>
      )}
      <div className="columns">
        <div className="panel homeList">
          <div className="panelHead">
            <h2>{inbox ? t("otherTasks") : "Needs you today"}</h2>
            <button className="plain phone" onClick={() => go("/work")}>
              See all
            </button>
          </div>
          {tasks.length === 0 && (
            <p className="padBox">{inbox ? t("noTasks") : "All caught up"}</p>
          )}
          {tasks.map((row) => (
            <WorkRow
              key={row.id}
              row={row}
              onClick={() =>
                dashboard ? follow(row.link) : go("/record", "All", row.id)
              }
            />
          ))}
        </div>
        <div className="panel quick">
          <div className="panelHead">
            <h2 className="nonphone">Modules</h2>
            <h2 className="phone">Quick open</h2>
            <button className="plain nonphone" onClick={() => open("Menu")}>
              All {visible.length}
            </button>
            <button className="plain phone" onClick={() => open("Starred")}>
              Edit
            </button>
          </div>
          <div className="quickGrid">
            {stars.slice(0, 12).map(({ Icon, name, path, permission }) => {
              const summary = dashboard?.byModule[
                { projects: "proj", users: "iam", company: "core" }[
                  permission
                ] ?? permission
              ] ?? { open: 0, late: 0 };
              const list = dashboard
                ? null
                : tasks.filter((task) => task.permission === permission);
              return (
                <button key={name} onClick={() => go(path)} title={name}>
                  <span className="iconTile">
                    <Icon />
                  </span>
                  <b className="nonphone">{name}</b>
                  <b className="phone">
                    {name.startsWith("My ") ? name : name.split(" ")[0]}
                  </b>
                  <span className="nonphone muted">
                    {dashboard ? summary.open : list.length} open{" "}
                    <strong>
                      {dashboard
                        ? summary.late
                        : list.filter((r) => r.status === "Late").length}{" "}
                      late
                    </strong>
                  </span>
                </button>
              );
            })}
          </div>
          <button className="phone all" onClick={() => open("Menu")}>
            <LayoutGrid />
            All {visible.length} modules
          </button>
        </div>
      </div>
    </>
  );
}
