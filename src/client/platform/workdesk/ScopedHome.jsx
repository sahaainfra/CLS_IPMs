import { PageHeader } from "./PageHeader";
import { useLanguage } from "../LanguagePicker";
import { ModuleHome } from "./ModuleHome";
import { useModuleHome } from "./useModuleHome";
import { ApiState } from "./ApiState";
import "./dashboard.css";
export function ScopedHome({
  module,
  homeConfig,
  t,
  route,
  go,
  access,
  choose,
  authenticated,
  after = undefined,
  follow = undefined,
  // More of the question to the server, such as the chosen store.
  query = null,
}) {
  const language = useLanguage();
  const { data, error, offline, retry } = useModuleHome(
    authenticated ? module : null,
    route.project || "all",
    "",
    query ? JSON.stringify(query) : "",
  );
  if (!authenticated)
    return (
      <>
        <PageHeader title={t(homeConfig.titleKey)} />
        <a href="/">{t("Sign in")}</a>
      </>
    );
  if (error || offline)
    return (
      <>
        <ApiState error={error || { state: "offline" }} t={t} />
        <button onClick={retry}>{t("Try again")}</button>
      </>
    );
  if (!data)
    return (
      <div
        className="stats setupLoading"
        role="status"
        aria-label={t("Loading")}
      >
        {homeConfig.tiles.map((tile) => (
          <div className="panel" key={tile.key} />
        ))}
      </div>
    );
  const tiles = homeConfig.tiles.flatMap((tile) => {
    const result = data.tiles.find((item) => item.key === tile.key);
    return result
      ? [
          {
            ...tile,
            compare: result.compare,
            paise:
              result.unit === "paise" ||
              [
                "payrollPaise",
                "statutoryPaise",
                "contract",
                "claimable",
                "held",
                "spend",
                "stockValue",
              ].includes(tile.key)
                ? result.value
                : null,
            display: homeConfig.value(tile.key, result.value, t),
            note: homeConfig.note?.(result, t) ?? result.note,
            tone: result.tone ?? tile.tone,
            breakdown: result.values?.map((v) =>
              homeConfig.value(tile.key, v, t),
            ),
          },
        ]
      : [];
  });
  const config = {
    ...homeConfig,
    tiles,
    chart: data.chart,
    headerProject: homeConfig.headerProject?.(data),
    mainAction:
      data.canCreate !== false &&
      tiles.some((tile) => tile.key === homeConfig.mainAction?.tile)
        ? homeConfig.mainAction
        : null,
  };
  function navigate(to, ...args) {
    if (to === homeConfig.mainAction?.to) {
      const [path, query] = to.split("?");
      return go(path, "All", "", route.project, new URLSearchParams(query));
    }
    return go(to, ...args);
  }
  const names = new Map(data.projects.map((p) => [p.code, p.name]));
  const rows = data.work.map((row) => {
    const item = homeConfig.rowToItem(row, t);
    return {
      ...item,
      date:
        item.date && language !== "en" && Number.isFinite(Date.parse(row.due))
          ? new Date(row.due).toLocaleDateString(language + "-IN", {
              day: "numeric",
              month: "short",
              timeZone: "Asia/Kolkata",
            })
          : item.date,
      title: (
        <>
          <span className="setupProject muted">{names.get(row.project)}</span>
          {homeConfig.renderTitle?.(item) ?? item.title}
        </>
      ),
    };
  });
  return (
    <div className="setupHome">
      <ModuleHome
        {...{
          route,
          go: navigate,
          access,
          t,
          config,
          rows,
          dashboard: data,
          choose,
          follow,
        }}
      />
      <small className="muted">
        {t("As of")}{" "}
        <time dateTime={data.asOf}>
          {new Date(data.asOf).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            dateStyle: "medium",
            timeStyle: "short",
          })}{" "}
          {t("IST")}
        </time>
      </small>
      {after?.(data)}
    </div>
  );
}
