import {BudgetCompare} from "../../../platform/workdesk/BudgetCompare";
import { MachineBadge } from "../../../platform/design/MachineBadge";
import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { plantText } from "../labels";
import { BillsPanel } from "../ServiceBills";
import { homeConfig } from "./homeConfig";
import "../plant.css";
function HomeBody(props) {
  const t = plantText(props.actor.language);
  return (
    <div className={props.route.id ? "plantHome" : "plantHome folded"}>
      <ScopedHome
        {...props}
        module="plant"
        authenticated
        t={t}
        homeConfig={{
          ...homeConfig,
          text: t,
          rowToItem: (row, t) => ({
            ...homeConfig.rowToItem(row, t),
            title: (
              <>
                <MachineBadge machine={row} />
                {row.title}
              </>
            ),
          }),
          value: (key, n) => (
            <>
              <MachineBadge
                icon={homeConfig.tiles.find((v) => v.key === key)?.icon}
              />
              {homeConfig.value(key, n)}
            </>
          ),
        }}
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

export default function PlantHomePage(props){return <><HomeBody {...props}/>{!props.route.id&&<BillsPanel actor={props.actor} go={props.go} scope={props.scope}/>}{!props.route.id&&<BudgetCompare module="plant" scope={props.scope} actor={props.actor}/>}</>}
