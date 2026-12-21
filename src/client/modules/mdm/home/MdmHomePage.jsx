import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { homeConfig } from "./homeConfig";
import { componentText } from "../labels";
import "../mdm.css";
export default function MdmHomePage(props) {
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
