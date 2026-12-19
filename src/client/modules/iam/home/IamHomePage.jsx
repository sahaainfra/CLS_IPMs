import { ScopedHome } from "../../../platform/workdesk/ScopedHome";
import { homeConfig } from "./homeConfig";
import { iamText } from "../strings";
export function IamHomePage(props) {
  return (
    <ScopedHome
      {...props}
      module="iam"
      homeConfig={homeConfig}
      t={iamText(props.language)}
    />
  );
}
