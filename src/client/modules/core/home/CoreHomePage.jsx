import { ModuleHome } from "../../../platform/workdesk/ModuleHome";
import { useModuleHome } from "../../../platform/workdesk/useModuleHome";
import { ApiState } from "../../../platform/workdesk/ApiState";
import { homeConfig } from "./homeConfig";
import { setupText } from "./labels";
import "./dashboard.css";
export function CoreHomePage({
  route,
  go,
  access,
  choose,
  language,
  authenticated,
}) {
  const t = setupText(language);
  const { data, error, offline, retry } = useModuleHome(
    authenticated ? "core" : null,
    route.project || "all",
  );
  if (!authenticated)
    return (
      <>
        <h1>{t(homeConfig.titleKey)}</h1>
        <a href="/">Sign in</a>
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
            display: homeConfig.value(tile.key, result.value, t),
            breakdown: result.values.map((v) =>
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
    mainAction: tiles.some((tile) => tile.key === "series")
      ? homeConfig.mainAction
      : null,
  };
  const rows = data.work.map((row) => homeConfig.rowToItem(row, t));
  return (
    <div className="setupHome">
      <ModuleHome
        {...{ route, go, access, t, config, rows, dashboard: data, choose }}
      />
      <small className="muted">
        {t("As of")}{" "}
        <time dateTime={data.asOf}>
          {new Date(data.asOf).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            dateStyle: "medium",
            timeStyle: "short",
          })}{" "}
          IST
        </time>
      </small>
    </div>
  );
}
