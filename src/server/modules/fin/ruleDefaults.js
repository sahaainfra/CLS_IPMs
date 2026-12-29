import { postingsFlag, postingsView } from "../../../shared/finPostings.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { finScope } from "./access.js";
import { waitingItems } from "./changes.js";
import { kinds } from "./kinds.js";
import { defaultAccounts, defaultRules } from "./posting/defaults.js";
// The first rules, as a finance change request. A rule that the company made
// itself with its own lines is never touched; a plain debit and credit of the
// first set-up gets the lines of the event.
// The code of each new account. A company that has the account under another code
// keeps it, and a code that is taken gives way to the next free one.
function accountPlan(s) {
  const own = s.all(
      "SELECT code,name FROM fin_accounts WHERE company_id=? AND level='ACCOUNT' AND deleted_at IS NULL",
      s.c,
    ),
    taken = new Set([
      ...own.map((r) => r.code),
      ...defaultAccounts.map((x) => x.code),
    ]),
    items = [],
    codes = new Map();
  for (const { code, name, group } of defaultAccounts) {
    const same = own.find((r) => r.name === name && r.code.startsWith(group));
    let use = same?.code ?? code;
    if (!same && own.some((r) => r.code === code)) {
      use = Number(group + "01");
      while (taken.has(String(use))) use++;
      use = String(use);
      taken.add(use);
    }
    codes.set(code, use);
    if (!same)
      items.push({
        kind: "ACCOUNT",
        key: use,
        values: { name, group, state: "ACTIVE" },
      });
  }
  return { items, codes };
}
const ruleItems = (s, from, starts, codes) =>
  defaultRules.flatMap(({ event, name, lines }) => {
    const own = kinds.POSTING_RULE.read(s, event);
    if (own?.lines) return [];
    return [
      {
        kind: "POSTING_RULE",
        key: event,
        values: {
          name: own?.name ?? name,
          state: "ACTIVE",
          effectiveFrom: starts[event] ?? from,
          lines: lines.map((l) => ({
            ...l,
            account: codes.get(l.account) ?? l.account,
          })),
        },
      },
    ];
  });
/** How many first rules and accounts the company does not have. */
export function missingDefaults(deps, a) {
  const s = finScope(deps, a, postingsView, postingsFlag),
    waits = waitingItems(s, "POSTING_RULE");
  return {
    accounts: defaultAccounts.filter((x) => !kinds.ACCOUNT.read(s, x.code))
      .length,
    rules: defaultRules.filter(
      (r) => !kinds.POSTING_RULE.read(s, r.event)?.lines,
    ).length,
    waiting: waits.length
      ? { reference: waits[0].reference, id: waits[0].changeId }
      : null,
    canPropose: can(a, "fin.coa.edit") && can(a, "fin.change.create"),
  };
}
/** The body of the change request. `from` is the first day of the rules. */
export function defaultsRequest(deps, a, b, starts = {}) {
  const s = finScope(deps, a, "fin.coa.edit", postingsFlag);
  check(
    /^\d{4}-\d{2}-\d{2}$/.test(b?.from ?? ""),
    422,
    "Choose the first day of the rules",
  );
  const plan = accountPlan(s),
    items = [...plan.items, ...ruleItems(s, b.from, starts, plan.codes)];
  check(items.length, 409, "The company has all the first rules");
  return {
    title: "Posting rules of all modules, version 1",
    reason: b.reason,
    items,
  };
}
