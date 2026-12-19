import { everySize } from "./admin-checks";
import { iam } from "../src/client/modules/iam/index";
everySize("27-iam", [
  { ...iam[0], label: "Users and access" },
  ...iam.slice(1),
]);
