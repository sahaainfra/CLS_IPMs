import {
  ChartColumn,
  ClipboardList,
  ListChecks,
  Ruler,
  Smartphone,
  TriangleAlert,
  Users,
} from "lucide-react";
import { optionGroups, settingsPath, siteOptions } from "../../../shared/site";
import { OptionsPage } from "../../platform/workdesk/OptionsPage";
import { siteText } from "./words";
import "./siteOptions.css";
// The options of Site work, on the options page that the modules share.
const own = {
  title: "Site options",
  parent: "Site work",
  home: "/site/work",
  path: settingsPath,
  api: "site/settings",
  options: siteOptions,
  groups: optionGroups,
  icons: {
    DESK: ListChecks,
    LABOUR: Users,
    MEASURE: Ruler,
    HINDRANCE: TriangleAlert,
    REPORT: ClipboardList,
    OUTPUT: ChartColumn,
    OFFLINE: Smartphone,
  },
};
export default function SiteOptions(props) {
  return (
    <OptionsPage {...props} t={siteText(props.actor.language)} own={own} />
  );
}
