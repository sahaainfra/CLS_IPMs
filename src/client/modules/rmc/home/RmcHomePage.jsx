import { useState } from "react";
import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { MachineBadge } from "../../../platform/design/MachineBadge";
import { homeConfig } from "./homeConfig";
import { Actions } from "../Actions";
import { rmcText } from "../labels";
import "../rmc.css";
export default function RmcHomePage(props) {
  const [saved, confirm] = useState(null);
  const t = rmcText(props.actor.language);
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
    </div>
  );
}
