import {
  protocolFlag as flag,
  protocolLimitKind,
} from "../../../shared/finProtocol.js";
import { settingsRight as right } from "../../../shared/finOptions.js";
import { today } from "../updates/store.js";
import { datedLimits } from "./datedLimits.js";
import { optionValue, savedOption } from "./options.js";
// The dated limits of the approval protocol of Accounts, by the chain and the
// step that they ask for. The bands of a payment run are limits of payments and
// stay with them.
const codes = new Set([
    "FIN_VOUCHER:CFO",
    "FIN_AP_DIRECT:CFO",
    "FIN_CLIENT_CREDIT:CFO",
  ]),
  limits = datedLimits({ table: "fin_protocol_limits", codes, flag, right });
export const protocolKinds = { [protocolLimitKind]: limits.kind };
export const protocolLimitOn = limits.on;
export const protocolLimitHistory = limits.history;
/** Does the CFO approve a paper of this amount? The dated limit decides: above
 * it, yes. A value that somebody saved in the Accounts settings, for the company
 * or for the project, can only ask the CFO earlier. Without a dated limit the
 * setting decides alone, as before. */
export function cfoDecides(s, chain, amountPaise, optionKey, projectId) {
  const place = { projectId: projectId ?? undefined },
    limit = limits.on(s, chain + ":CFO", today(s.deps));
  if (limit === null)
    return amountPaise >= optionValue(s, optionKey, place).fromPaise;
  const own = savedOption(s, optionKey, place);
  return amountPaise > limit || (!!own && amountPaise >= own.fromPaise);
}
