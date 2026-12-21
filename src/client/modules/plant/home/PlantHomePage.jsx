import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { plantText } from "../labels";
import { homeConfig } from "./homeConfig";
import "../plant.css";
export default function PlantHomePage(props) {
  const t = plantText(props.actor.language);
  return (
    <div className={props.route.id ? "plantHome" : "plantHome folded"}>
      <ScopedHome
        {...props}
        module="plant"
        authenticated
        t={t}
        homeConfig={{ ...homeConfig, text: t }}
        after={() => (
          <nav className="plantLinks">
            {props.hasPath("/plant/reports") && (
              <button onClick={() => props.go("/plant/reports")}>
                {t("Machinery reports")}
              </button>
            )}
            <button onClick={() => props.go("/plant/dashboard")}>
              {t("Plant Dashboard")}
            </button>
            <button onClick={() => props.go("/plant/maintenance")}>
              {t("Maintenance Dashboard")}
            </button>
          </nav>
        )}
      />
    </div>
  );
}
