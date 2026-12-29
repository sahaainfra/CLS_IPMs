// The options of Client billing. A value stands for the company, for a project
// or for a client contract, and the nearest one counts. Where nobody set a
// value and the option says "per contract", the terms of the contract decide.
// Every service reads an option here, for the contract of its record.
import { can } from "../../platform/authz/index.js";
import {
  alwaysOn,
  settingsEdit,
  settingsFlag as flag,
} from "../../../shared/bill.js";
import {
  billOptions,
  checkLevels,
  invoiceMoments,
} from "../../../shared/billOptions.js";
import { check } from "../eng/validators.js";
import { atomic, instant, store } from "../updates/store.js";
import {
  billProjects,
  billScope,
  contractOf,
  everywhere,
  online,
  whole,
} from "./service.js";
import { billTerms } from "./terms.js";
const table = "bill_options",
  register = new Map(billOptions.map((o) => [o.key, o]));
// What the contract itself says of the options that it decides.
const byContract = {
  "bill.opt.stage_part_claim": (t) => t.stagePartClaim === true,
  "bill.opt.client_check_pct": (t) => t.checkShare,
  "bill.opt.secured_advance": (t) => !!t.securedBp,
  "bill.opt.tds": (t) => !!t.tdsBp,
  "bill.opt.gst_tds": (t) => !!t.gstTdsBp,
  "bill.opt.labour_cess": (t) => !!t.cessBp,
  "bill.opt.price_variation": (t) => t.priceVariation,
  "bill.opt.consumption_check": (t) => t.consumption.length > 0,
};
// Every saved value of the company in one read, by option.
function savedValues(s) {
  const all = new Map();
  for (const r of s.all(
    `SELECT o.*,u.name AS person FROM bill_options o LEFT JOIN iam_users u ON u.company_id=o.company_id AND u.id=o.updated_by
     WHERE o.company_id=? AND o.deleted_at IS NULL`,
    s.c,
  ))
    all.set(r.key, [...(all.get(r.key) ?? []), r]);
  return all;
}
const rowOf = (rows, projectId, contractId) =>
  rows.find(
    (r) => r.project_id === projectId && (r.contract_id ?? null) === contractId,
  );
function pick(option, rows, projectId, terms) {
  for (const [from, row] of [
    ["CONTRACT", terms && rowOf(rows, projectId, terms.contractId)],
    ["PROJECT", rowOf(rows, projectId, null)],
    ["COMPANY", rowOf(rows, null, null)],
  ])
    if (row) return { value: JSON.parse(row.value), from };
  return option.standard === null
    ? { value: terms ? byContract[option.key](terms) : null, from: "TERMS" }
    : { value: option.standard, from: "STANDARD" };
}
// The values in force for one contract: opt("ncr_gate").
export function optionsOf(g, terms) {
  const all = savedValues(g.s);
  return (name) => {
    const option = register.get("bill.opt." + name);
    check(option, 422, "Choose an option");
    return pick(option, all.get(option.key) ?? [], g.projectId, terms).value;
  };
}
// The contract with its terms and its options, as every service starts.
export function contractRules(g) {
  const contract = contractOf(g),
    terms = billTerms(g, contract);
  return { contract, terms, opt: optionsOf(g, terms) };
}
const told = (row) =>
  row && {
    changedBy: row.person ?? "",
    changedAt: row.updated_at,
    reason: row.reason,
  };
function describe(option, rows, projects) {
  const company = rowOf(rows, null, null);
  return {
    ...option,
    company: {
      value: company ? JSON.parse(company.value) : option.standard,
      own: !!company,
      ...told(company),
    },
    projects: projects.map(({ code, terms }) => {
      const own = rowOf(rows, code, null),
        contract = terms && rowOf(rows, code, terms.contractId);
      return {
        projectId: code,
        ...pick(option, rows, code, terms),
        project: own
          ? { value: JSON.parse(own.value), ...told(own) }
          : null,
        contract: contract
          ? { value: JSON.parse(contract.value), ...told(contract) }
          : null,
      };
    }),
  };
}
function settingsProjects(deps, actor, asked) {
  const s = store(deps, actor);
  return billProjects(deps, actor, asked, settingsEdit, flag).map((p) => {
    const row = s.one(
      "SELECT * FROM proj_contracts WHERE company_id=? AND project_id=? AND approval='APPROVED' AND deleted_at IS NULL",
      s.c,
      p.code,
    );
    return {
      code: p.code,
      name: p.name,
      terms:
        row &&
        billTerms({ s, projectId: p.code, projects: [p] }, row),
    };
  });
}
export function getSettings(deps, r) {
  const { actor } = r,
    projects = settingsProjects(deps, actor, r.query?.projectId),
    all = savedValues(store(deps, actor));
  return {
    projects: projects.map(({ code, name, terms }) => ({
      code,
      name,
      contractId: terms?.contractId ?? null,
      contractNo: terms?.contractNo ?? null,
      canChange: can(actor, settingsEdit, { projectId: code }),
    })),
    canChangeCompany: everywhere(deps, actor, settingsEdit),
    alwaysOn,
    options: billOptions.map((o) => describe(o, all.get(o.key) ?? [], projects)),
  };
}
const accepted = {
  SWITCH: (v) => typeof v === "boolean",
  HOLD: (v) => typeof v === "boolean",
  DAYS: (v) => whole(v, 1, 365),
  INVOICE: (v) => Object.hasOwn(invoiceMoments, v ?? ""),
  // The share of each level in whole per cent; 0: the level checks nothing.
  CHECK_SHARE: (v) =>
    !!v &&
    typeof v === "object" &&
    Object.keys(v).length === Object.keys(checkLevels).length &&
    Object.keys(checkLevels).every((k) => whole(v[k], 0, 100)) &&
    Object.values(v).some(Boolean),
};
// The keys of a value in one order, so that the same value is the same text.
const stored = (option, v) =>
  JSON.stringify(
    option.unit === "CHECK_SHARE"
      ? Object.fromEntries(Object.keys(checkLevels).map((k) => [k, v[k]]))
      : v,
  );
// One change of one value: for the company, for a project (projectId) or for its
// client contract (contractId too). null gives an own value up again. The
// Project Manager or the Project Director decides alone, with a reason (the
// table of approvals of ERP-144); the change is audited and counts at once.
export function putSettings(deps, r) {
  const { actor, body } = r;
  check(actor?.userId, 401, "Sign in required");
  online(body);
  const option = register.get(body?.key),
    projectId = body?.projectId || null,
    contractId = body?.contractId || null,
    reason = String(body?.reason ?? "").trim(),
    follow = body?.value === null;
  // Answers the same 403 and 404 for the company as a project does.
  const g = projectId && billScope(deps, actor, projectId, settingsEdit, flag);
  if (!g) {
    billProjects(deps, actor, null, settingsEdit, flag);
    check(everywhere(deps, actor, settingsEdit), 403, "Company access needed");
  }
  check(option, 422, "Choose an option");
  check(!contractId || g, 422, "Choose one project");
  check(
    !contractId || contractOf(g).id === contractId,
    422,
    "Choose the contract of this project",
  );
  check(reason.length >= 5 && reason.length <= 300, 422, "Give a reason");
  check(follow || accepted[option.unit](body.value), 422, "Check the value");
  return atomic(deps.db, () => {
    const s = store(deps, actor),
      // The own row again: `person` of the list is not a column.
      old = s.one(
        "SELECT * FROM bill_options WHERE company_id=? AND key=? AND coalesce(project_id,'')=? AND coalesce(contract_id,'')=? AND deleted_at IS NULL",
        s.c,
        option.key,
        projectId ?? "",
        contractId ?? "",
      ),
      value = follow ? null : stored(option, body.value);
    check(!follow || old, 422, "There is no own value here");
    check(
      follow || old?.value !== value,
      422,
      "The value is the same as before",
    );
    s.save(
      table,
      follow
        ? { deleted_at: instant(deps), reason }
        : {
            key: option.key,
            project_id: projectId,
            contract_id: contractId,
            value,
            reason,
          },
      old,
    );
    return describe(
      option,
      savedValues(s).get(option.key) ?? [],
      settingsProjects(deps, actor, null),
    );
  });
}
export const routes = [
  ["get", "/bill/settings", settingsEdit, getSettings],
  ["put", "/bill/settings", settingsEdit, putSettings],
];
