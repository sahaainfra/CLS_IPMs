import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { indexPath, bookPath } from "../../../shared/rateSchedules";
import { importPath } from "../../../shared/sorImport";
import { leadPath } from "../../../shared/basicRates";
import {
  analysisPath,
  libraryPath,
  rateTabs,
  recordPath,
  schedulePath,
} from "./ratePaths";
const homes = {
  [recordPath]: analysisPath,
  [bookPath]: schedulePath,
  [indexPath]: schedulePath,
  [importPath]: schedulePath,
  [leadPath]: libraryPath,
};
// The row of the rate pages: a bar under the heading on a wide screen, a button
// in the heading of a list on a phone.
export function useRateTabs({ route, scope, go, hasPath, t }) {
  const phone = usePhone(),
    active = homes[route.path] ?? route.path,
    tabs = rateTabs.filter(([path]) => hasPath(path)),
    bar = tabs.length > 1 && (
      <DeskTabs navigation className="raTabs" label={t("Rate tools")}>
        {tabs.map(([path, label]) => (
          <button
            key={path}
            type="button"
            aria-current={path === active ? "page" : undefined}
            onClick={() => go(path, "All", "", scope)}
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
    ),
    inHeading =
      phone &&
      ([libraryPath, analysisPath, recordPath, bookPath, indexPath, importPath, leadPath].includes(
        route.path,
      ) ||
        (route.path === schedulePath && !route.id && hasPath(bookPath)));
  return {
    rateTools: inHeading ? bar : null,
    rateBar: inHeading ? null : bar,
  };
}
