import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { homeConfig } from "./homeConfig";
import { setupText } from "./labels";
export function CoreHomePage(props) {
  return (
    <ScopedHome
      {...props}
      module="core"
      homeConfig={homeConfig}
      t={setupText(props.language)}
    />
  );
}
