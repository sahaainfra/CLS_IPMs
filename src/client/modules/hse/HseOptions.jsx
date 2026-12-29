import {
  ClipboardCheck,
  FileText,
  HardHat,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Siren,
} from "lucide-react";
import { hseOptions, optionGroups, settingsPath } from "../../../shared/hse";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { OptionsPage } from "../../platform/workdesk/OptionsPage";
import { hseText } from "./words";
import "../site/siteOptions.css";
import "../qa/qaOptions.css";
import "./hse.css";
// The options of Safety, with the rules that no option switches off.
export default function HseOptions(props) {
  const t = hseText(props.actor.language);
  const after = (data) => (
    <section className="siteCard hseAlways">
      <DeskSection title={t("Always on")} icon={Lock} count={data.always.length}>
        <ul className="qaAlways">
          {data.always.map((r) => (
            <li key={r.key} data-always={r.key}>
              <Lock size={15} aria-hidden="true" />
              <span>
                {t(r.words)}
                {r.waits && <small>{t("It works fully when its page is built.")}</small>}
              </span>
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
  return <OptionsPage {...props} t={t} own={{ ...own, after }} />;
}
const own = {
  title: "Safety options",
  parent: "Safety",
  home: "/hse/home",
  path: settingsPath,
  api: "hse/settings",
  options: hseOptions,
  groups: optionGroups,
  // Who decides a value: of a project, and of the company.
  step: [
    "The Project Manager decides this for the project. It counts at once and stays in the history.",
    "The Project Director decides this for the company. It counts at once and stays in the history.",
  ],
  icons: {
    PERMIT: ShieldCheck,
    PEOPLE: HardHat,
    CHECK: ClipboardCheck,
    PENALTY: ShieldAlert,
    CONTRACT: FileText,
    EXTRA: Siren,
  },
};
