import {
  ClipboardCheck,
  FlaskConical,
  ListChecks,
  Lock,
  PackageSearch,
  TriangleAlert,
  Droplets,
} from "lucide-react";
import { optionGroups, qaOptions, settingsPath } from "../../../shared/qa";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { OptionsPage } from "../../platform/workdesk/OptionsPage";
import { qaText } from "./words";
import "../site/siteOptions.css";
import "./qaOptions.css";
// The options of Quality, with the rules that no option switches off, and the hold
// of received material, which has its own page in Stores.
export default function QaOptions(props) {
  const t = qaText(props.actor.language);
  const after = (data) => (
    <div className="qaAfter">
      <section className="siteCard" data-hold="">
        <DeskSection title={t("Hold until test report")} icon={PackageSearch}>
          <p className="siteNote">
            {t(
              "Received material is not issued until its test report is accepted. Stores keeps this rule for each project and material.",
            )}
          </p>
          <ul className="siteLevels">
            {data.hold.projects.map((h) => (
              <li key={h.projectId}>
                <span>
                  <b>
                    {data.projects.find((p) => p.code === h.projectId).name}
                  </b>
                </span>
                <span
                  className="siteState"
                  data-tone={h.on ? "good" : "off"}
                >
                  {t(h.on ? "On" : "Off")}
                </span>
                {h.canChange && props.hasPath(data.hold.path) && (
                  <button
                    type="button"
                    aria-label={
                      t("Change") +
                      ": " +
                      t("Hold until test report") +
                      ", " +
                      h.projectId
                    }
                    onClick={() =>
                      props.go(data.hold.path, "All", "", h.projectId)
                    }
                  >
                    {t("Change")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
      <section className="siteCard">
        <DeskSection
          title={t("Always on")}
          icon={Lock}
          count={data.always.length}
        >
          <ul className="qaAlways">
            {data.always.map((r) => (
              <li key={r.key} data-always={r.key}>
                <Lock size={15} aria-hidden="true" />
                <span>
                  {t(r.words)}
                  {r.waits && (
                    <small>{t("It works when its page is built.")}</small>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </DeskSection>
      </section>
    </div>
  );
  return <OptionsPage {...props} t={t} own={{ ...own, after }} />;
}
const own = {
  title: "Quality options",
  parent: "Quality",
  home: "/qa/home",
  path: settingsPath,
  api: "qa/settings",
  options: qaOptions,
  groups: optionGroups,
  icons: {
    REQUEST: ClipboardCheck,
    POUR: Droplets,
    NCR: TriangleAlert,
    CHECK: ListChecks,
    TEST: FlaskConical,
  },
};
