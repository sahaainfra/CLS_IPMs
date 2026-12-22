import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { projectText } from "../labels";
import { homeConfig } from "./homeConfig";
import "../projects.css";
export default function ProjHomePage(props) {
  const { actor, route, go, scope } = props,
    t = projectText(actor.language);
  return (
    <div className={"projHome" + (route.id ? "" : " folded")}>
      <ScopedHome
        {...props}
        authenticated
        t={t}
        module="proj"
        homeConfig={{
          ...homeConfig,
          text: t,
          headerMenu: (
            <div className="chips">
              <button onClick={() => go("/proj/projects", "All", "", scope)}>
                {t("Portfolio")}
              </button>
              <button
                onClick={() => go("/proj/risk-dashboard", "All", "", scope)}
              >
                {t("Risks")}
              </button>
            </div>
          ),
          extraFacts: (row) => <p className="projectNote">{t(row.state)}</p>,
        }}
      />
    </div>
  );
}
