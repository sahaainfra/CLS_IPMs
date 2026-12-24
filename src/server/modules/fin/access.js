import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { store } from "../updates/store.js";
// Finance masters belong to the company, so a right in any project opens them.
export function finScope(deps, a, right, flag) {
  check(a?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, a.companyId),
    404,
    "Page unavailable",
  );
  check(can(a, right), 403, "Finance access denied");
  return store(deps, a);
}
