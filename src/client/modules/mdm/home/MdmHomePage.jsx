import {BudgetCompare} from "../../../platform/workdesk/BudgetCompare";
import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { homeConfig } from "./homeConfig";
import { componentText } from "../labels";
import "../mdm.css";
function HomeBody(props) {
  return (
    <div className={props.route.id ? "mdmHome" : "mdmHome folded"}>
      <ScopedHome
        {...props}
        module="mdm"
        homeConfig={homeConfig}
        t={componentText(props.actor.language)}
        authenticated
      />
    </div>
  );
}

export default function MdmHomePage(props){return <><HomeBody {...props}/>{!props.route.id&&<BudgetCompare module="mdm" scope={props.scope} actor={props.actor}/>}</>}
