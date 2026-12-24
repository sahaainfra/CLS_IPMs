import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { today } from "../updates/store.js";
import { projectRows } from "../proj/index.js";
import {
  coaView,
  dimensions,
  recordStates,
  rules,
} from "../../../shared/finance.js";
import { finScope } from "./access.js";
import { kinds } from "./kinds.js";
import { date } from "../hr/validators.js";
import { valuesOn } from "./revisions.js";
const flag = "ff.mdm.p0605";
const open = (deps, a, code) => {
  const s = finScope(deps, a, coaView, flag),
    account = kinds.ACCOUNT.read(s, String(code));
  check(account, 404, "Account not found");
  return { s, account };
};
export function dimensionRules(deps, a, code) {
  const { s } = open(deps, a, code),
    set = kinds.DIMENSIONS.read(s, code);
  return {
    code,
    rows: dimensions.map(([key, name]) => ({
      dimension: key,
      name,
      rule: set[key],
      label: rules[set[key]],
    })),
  };
}
// Every record that points to the account.
export function accountUsedBy(deps, a, code) {
  const { s } = open(deps, a, code);
  const id = s.one(
    "SELECT id FROM fin_accounts WHERE company_id=? AND code=? AND deleted_at IS NULL",
    s.c,
    code,
  ).id;
  const list = (sql, ...values) =>
    s.all(sql + " AND company_id=? AND deleted_at IS NULL", ...values, s.c);
  const label = (r) => ({ ...r, label: recordStates[r.state ?? "ACTIVE"] });
  return {
    code,
    categories: list(
      "SELECT category AS key,name,CASE WHEN inventory_account_id=? THEN 'Stock account' ELSE 'Expense account' END AS use FROM fin_category_mappings WHERE (inventory_account_id=? OR expense_account_id=?)",
      id,
      id,
      id,
    ),
    costCodes: list(
      "SELECT code AS key,name,state FROM fin_cost_codes WHERE account_id=?",
      id,
    ).map(label),
    postingRules: can(a, "fin.posting_rule.view")
      ? list(
          "SELECT event_name AS key,name,state,CASE WHEN debit_account_id=? THEN 'Debit' ELSE 'Credit' END AS use FROM fin_posting_rules WHERE (debit_account_id=? OR credit_account_id=?)",
          id,
          id,
          id,
        ).map(label)
      : [],
    bankAccounts: can(a, "fin.bank.view")
      ? list(
          "SELECT code AS key,number_last4 AS ending,state,(SELECT bank FROM mdm_banks b WHERE b.id=bank_id) AS name FROM fin_bank_accounts WHERE account_id=?",
          id,
        ).map(label)
      : [],
  };
}
const projectsFor = (deps, a) =>
  projectRows(deps.db, a.companyId, (code) =>
    can(a, coaView, { projectId: code }),
  );
// What a person can choose for a test of a posting.
export function postingChoices(deps, a) {
  finScope(deps, a, coaView, flag);
  return {
    projects: projectsFor(deps, a).map((p) => ({
      code: p.code,
      name: p.name,
      costCentres: p.stores.map((x) => ({ code: x.code, name: x.name })),
      wbs: p.wbs.map((x) => ({ code: x.code, name: x.name })),
    })),
  };
}
// Says whether a posting would pass the rules of the account. Nothing posts.
export function checkPosting(deps, a, b) {
  check(
    valid(b?.account) &&
      Number.isSafeInteger(b.amountPaise) &&
      b.amountPaise > 0 &&
      (b.date === undefined || date(b.date)) &&
      b.dimensions &&
      typeof b.dimensions === "object" &&
      Object.entries(b.dimensions).every(
        ([key, v]) =>
          dimensions.some(([k]) => k === key) &&
          (v === "" || (valid(v) && v.length <= 100)),
      ),
    422,
    "Check the account, the amount and the dimensions",
  );
  const { s } = open(deps, a, b.account),
    // A posting follows the revision in force on its own day.
    day = b.date ?? today(deps),
    {
      values: account,
      revision,
      startsOn,
    } = valuesOn(s, "ACCOUNT", b.account, day),
    given = Object.fromEntries(
      Object.entries(b.dimensions).filter(([, v]) => v !== ""),
    ),
    set = valuesOn(s, "DIMENSIONS", b.account, day).values,
    projects = projectsFor(deps, a),
    project = projects.find((p) => p.code === given.PROJECT);
  check(!given.PROJECT || project, 422, "Choose a project you can open");
  if (given.WBS)
    check(
      (project ? [project] : projects).some((p) =>
        p.wbs.some((x) => x.code === given.WBS),
      ),
      422,
      "Choose a WBS item of the project",
    );
  if (given.COST_CENTRE && project)
    check(
      project.stores.some((x) => x.code === given.COST_CENTRE),
      422,
      "Choose a cost centre of the project",
    );
  const reasons = [
    ...(startsOn ? [b.account + " starts on " + startsOn] : []),
    ...(account.state === "ACTIVE" ? [] : [b.account + " is blocked"]),
    ...dimensions.flatMap(([key, name]) =>
      set[key] === "MANDATORY" && !given[key]
        ? [name + " is required on " + b.account]
        : set[key] === "NOT_ALLOWED" && given[key]
          ? [name + " is not allowed on " + b.account]
          : [],
    ),
  ];
  return {
    passes: !reasons.length,
    text: reasons.length ? "Blocked: " + reasons.join(", ") : "Passes",
    reasons,
    date: day,
    revision,
  };
}
// The masters change through a request only.
export function noDirectChange() {
  check(
    false,
    403,
    "Send a change request. Finance masters are not changed directly",
  );
}
