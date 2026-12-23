import {BudgetCompare} from "../../../platform/workdesk/BudgetCompare";
import Operations from "../Operations";
import { useState } from "react";
import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { MachineBadge } from "../../../platform/design/MachineBadge";
import { homeConfig } from "./homeConfig";
import { Actions } from "../Actions";
import { rmcText } from "../labels";
import "../rmc.css";
function HomeBody(props) {
  const [saved, confirm] = useState(null);
  const t = rmcText(props.actor.language);
  if (!props.actor.permissions.includes("rmc.register.view"))
    return <Operations {...props} siteHome />;
  return (
    <div className={"rmcHome" + (props.route.id ? "" : " folded")}>
      <ScopedHome
        {...props}
        authenticated
        module="rmc"
        t={t}
        homeConfig={{
          ...homeConfig,
          text: t,
          tileIcon: (tile) => <MachineBadge icon={tile.icon} size={32} />,
          actions: (row) => (
            <Actions
              key={row.id}
              {...props}
              row={row}
              t={t}
              saved={saved}
              confirm={confirm}
            />
          ),
        }}
      />
      <nav className="chips">
        {[
          ["control", "Plant control room"],
          ["requisitions", "Concrete Requisitions"],
          ["receipt", "Receive truck"],
        ].map(
          ([key, label]) =>
            props.hasPath("/rmc/" + key) && (
              <button
                key={key}
                onClick={() => props.go("/rmc/" + key, "All", "", props.scope)}
              >
                {t(label)}
              </button>
            ),
        )}
      </nav>
    </div>
  );
}

export default function RmcHomePage(props){return <><HomeBody {...props}/>{!props.route.id&&<BudgetCompare module="rmc" scope={props.scope} actor={props.actor}/>}</>}
