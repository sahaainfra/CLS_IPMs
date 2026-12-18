import { ModuleHome } from "../../../platform/workdesk/ModuleHome";
import { homeConfig as config } from "./homeConfig";
export function CoreHomePage({ route, go, access, pages }) {
  const rows = config.rows.filter(
    (row) =>
      (!route.project || row.project === route.project) &&
      pages.some((p) => p.path === row.to),
  );
  return <ModuleHome {...{ route, go, access, config, rows }} />;
}
