import { ModuleHome } from "./ModuleHome";
import { homeConfig } from "./homeConfig";
export default function BudHomePage(props) {
  return <ModuleHome config={homeConfig} {...props} />;
}
