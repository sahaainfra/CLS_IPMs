import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import {
  Camera,
  LayoutGrid,
  CalendarCheck,
  ClipboardCheck,
  Files,
  Image,
} from "lucide-react";
import { KpiRow } from "../../platform/workdesk/HomeWidgets";
import { homeText } from "./home/labels";
import { modules, projects, tileOrder } from "./home/homeConfig";
import { WorkRow } from "../../platform/workdesk/WorkList";
export function UploadBanner({ pending, open, t, demo = false }) {
  if (!pending) return null;
  return (
    <button className="banner" onClick={() => open("Outbox")}>
      <Camera />
      {pending}{" "}
      {t(
        pending === 1 ? "photo waiting to upload" : "photos waiting to upload",
      )}
      {demo && " · Demo"}
    </button>
  );
}
export function LaunchpadPage({
  dashboard = null,
  follow = undefined,
  rows,
  go,
  project,
  person,
  stars,
  visits,
  open,
  access,
  pending,
  inbox = null,
  language = "en",
}) {
  const t = homeText(language);
  const destinations =
    dashboard?.modules.map((item) => ({
      ...item,
      Icon:
        modules.find((m) => m.path === item.path)?.Icon ??
        {
          "/my-day": CalendarCheck,
          "/work/approvals": ClipboardCheck,
          "/work/revisions": Files,
          "/work/files": Image,
        }[item.path] ??
        LayoutGrid,
    })) ?? [];
  const quick = dashboard
    ? [
        ...stars,
        ...destinations
          .filter(
            (item) =>
              item.path !== "/home" &&
              !stars.some((star) => star.path === item.path),
          )
          .sort((a, b) => (visits[b.path] ?? 0) - (visits[a.path] ?? 0)),
      ].slice(0, 8)
    : stars.slice(0, 12);
  const total = dashboard
    ? destinations.length
    : modules.filter((m) => access.includes(m.permission)).length;
  const tasks = dashboard
    ? rows.filter((r) => !r.done)
    : rows
        .filter((r) => r.status !== "Done")
        .sort((a, b) => a.offset - b.offset);
  const late = dashboard
    ? null
    : tasks.filter((item) => item.status === "Late");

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
  const narrow = usePhone(1023);
  const summary = (
    <p className="summary">
      {now.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
      })}{" "}
      · <span className="nonphone">{names}</span>
      <span className="phone">
        {project ? names : (dashboard?.projects.length ?? 2) + " " + t("Projects").toLocaleLowerCase(language)}
      </span>{" "}
      · {dashboard?.totals.needsYou ?? tasks.length}{" "}
      {t(
        (dashboard?.totals.needsYou ?? tasks.length) === 1
          ? "thing needs you"
          : "things need you",
      )}
    </p>
  );
  return (
    <>
      <PageHeader
        title={<>{t(greeting)}, {person}</>}
        subtitle={!narrow && summary}
        detail={narrow && summary}
      />
      {dashboard?.close && (
        <button
          className="monthClose"
          style={{
            color: dashboard.close.late ? "var(--error)" : undefined,
          }}
          onClick={() => go("/mis-close")}
        >
          <span>{t("Month close")} · {dashboard.close.period} · {dashboard.close.final}/{dashboard.close.count}</span>
          <span>
            <time dateTime={dashboard.close.dept_due}>{dashboard.close.dept_due}</time>
            {" / "}
            <time dateTime={dashboard.close.final_due}>{dashboard.close.final_due}</time>
          </span>
          {dashboard.close.late && dashboard.close.lines.map((line, i) => (
            <span key={i}>{line}</span>
          ))}
        </button>
      )}
      <UploadBanner pending={pending} open={open} t={t} demo={!dashboard} />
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
            "Needs you",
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
            <h2>{t("Needs you today")}</h2>
            <button className="plain phone" onClick={() => go("/work")}>
              {t("See all")}
            </button>
          </div>
          {tasks.length === 0 && <p className="padBox">{t("All caught up")}</p>}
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
            <h2 className="nonphone">{t("Modules")}</h2>
            <h2 className="phone">{t("Quick open")}</h2>
            <button className="plain nonphone" onClick={() => open("Menu")}>
              {t("All")} {total}
            </button>
            <button className="plain phone" onClick={() => open("Starred")}>
              {t("Edit")}
            </button>
          </div>
          {dashboard && (
            <div className="quickGrid desktopModules">
              {destinations.map(({ path, Icon, name, open, late }) => (
                <button key={path} onClick={() => go(path)}>
                  <span className="iconTile">
                    <Icon />
                  </span>
                  <b>{t(name)}</b>
                  <span className="muted">
                    {open} {t("open").toLowerCase()}{" "}
                    {late > 0 && (
                      <strong>
                        {late} {t("late").toLowerCase()}
                      </strong>
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className={dashboard ? "quickGrid phoneModules" : "quickGrid"}>
            {quick.map(({ Icon, name, path, permission }) => {
              const list = dashboard
                ? []
                : tasks.filter((task) => task.permission === permission);
              const label = t(name);
              return (
                <button key={path} onClick={() => go(path)} title={label} aria-label={dashboard && path === "/agentic" ? label : undefined}>
                  <span className="iconTile">
                    <Icon />
                  </span>
                  <b className="nonphone">{label}</b>
                  <b className="phone">
                    {dashboard
                      ? (path === "/agentic" ? t("Work") : label)
                      : name.startsWith("My ")
                        ? name
                        : name.split(" ")[0]}
                  </b>
                  {!dashboard && (
                    <span className="nonphone muted">
                      {list.length} {t("open")}{" "}
                      <strong>
                        {list.filter((r) => r.status === "Late").length} {t("late")}
                      </strong>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <button className="phone all" onClick={() => open("Menu")}>
            <LayoutGrid />
            {t("All modules")} ({total})
          </button>
        </div>
      </div>
      {inbox && (
        <section className="homeExtras">
          <h2>{t("More on home")}</h2>
          {inbox}
        </section>
      )}
    </>
  );
}
