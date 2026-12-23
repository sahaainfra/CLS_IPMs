import { homeConfig } from "./homeConfig";
import { ModuleHome } from "./ModuleHome";
export default function PlanHomePage(props) {
  return <ModuleHome config={homeConfig} {...props} />;
}
