import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { atomic, store } from "../updates/store.js";
import {
  accountTypes,
  coaView,
  recordStates,
} from "../../../shared/finance.js";
import { finScope } from "./access.js";
import { waitingItems } from "./changes.js";
import { kinds, openNumber } from "./kinds.js";
import {
  accountRows,
  costCodeRows,
  headRows,
  mappingRows,
} from "./template.js";
const coa = "ff.mdm.p0605";
const rows = (s, table, order) =>
  s.all(
    "SELECT * FROM " +
      table +
      " WHERE company_id=? AND deleted_at IS NULL ORDER BY " +
      order,
    s.c,
  );
// The first set-up of a company. Records that exist are never touched, so the
// template and the opening masters are written once.
export function provisionFinance(deps, a, records = []) {
  const s = store(deps, a);
  return atomic(deps.db, () => {
    if (!s.one("SELECT 1 FROM fin_accounts WHERE company_id=? LIMIT 1", s.c)) {
      const ids = new Map();
      for (const r of accountRows)
        ids.set(
          r.code,
          s.save("fin_accounts", {
            code: r.code,
            name: r.name,
            level: r.level,
            kind: r.kind,
            parent_id: ids.get(r.parent) ?? null,
            state: "ACTIVE",
          }),
        );
      for (const { code, ...v } of headRows) kinds.COST_HEAD.write(s, code, v);
      for (const { code, ...v } of costCodeRows)
        kinds.COST_CODE.write(s, code, v);
      for (const { category, ...v } of mappingRows)
        kinds.CATEGORY_MAPPING.write(s, category, v);
    }
    for (const [kind, key, values] of records) {
      const spec = kinds[kind];
      if (!spec.read(s, key))
        spec.write(s, key, spec.prepare ? spec.prepare(values, deps) : values);
    }
  });
}
// The chart is copied from the template when the company opens it first.
function open(deps, a) {
  const s = finScope(deps, a, coaView, coa);
  provisionFinance(deps, a);
  return s;
}
export function listAccounts(deps, a) {
  const s = open(deps, a),
    all = rows(s, "fin_accounts", "code"),
    codes = new Map(all.map((r) => [r.id, r.code])),
    waiting = waitingItems(s, "ACCOUNT");
  const rules = new Map();
  for (const r of rows(s, "fin_dimension_rules", "dimension"))
    if (r.rule !== "OPTIONAL")
      rules.set(codes.get(r.account_id), {
        ...rules.get(codes.get(r.account_id)),
        [r.dimension]: r.rule,
      });
  const list = all.map((r) => {
    const w = waiting.find((i) => i.key === r.code);
    return {
      code: r.code,
      name: r.name,
      level: r.level,
      parent: codes.get(r.parent_id) ?? null,
      kind: r.kind,
      state: r.state,
      label: w ? "Waiting for approval" : recordStates[r.state],
      waiting: w && { reference: w.reference, id: w.changeId },
      dimensions: rules.get(r.code) ?? {},
    };
  });
  const fresh = waitingItems(s, "DIMENSIONS");
  for (const w of waiting.filter((i) => !i.before)) {
    const group = all.find((r) => r.code === w.after.group);
    list.push({
      code: w.key,
      name: w.after.name,
      level: "ACCOUNT",
      parent: w.after.group,
      kind: group.kind,
      state: "PROPOSED",
      label: "Waiting for approval",
      waiting: { reference: w.reference, id: w.changeId },
      dimensions: Object.fromEntries(
        Object.entries(
          fresh.find((i) => i.key === w.key && i.changeId === w.changeId)
            ?.after ?? {},
        ).filter(([, rule]) => rule !== "OPTIONAL"),
      ),
    });
  }
  list.sort((x, y) => (x.code < y.code ? -1 : 1));
  const accounts = list.filter((r) => r.level === "ACCOUNT");
  return {
    rows: list,
    counts: {
      groups: list.filter((r) => r.level === "GROUP").length,
      accounts: accounts.filter((r) => r.state !== "PROPOSED").length,
      waiting: accounts.filter((r) => r.waiting).length,
    },
    canPropose: can(a, "fin.coa.edit"),
  };
}
export function listCostCodes(deps, a) {
  const s = open(deps, a),
    heads = rows(s, "fin_cost_heads", "created_at,code"),
    codes = rows(s, "fin_cost_codes", "code");
  const waiting = waitingItems(s, "COST_CODE"),
    head = (id) => heads.find((h) => h.id === id)?.code ?? null;
  return {
    heads: heads
      .map((h) => ({ code: h.code, name: h.name, parent: head(h.parent_id) }))
      .sort((x, y) => x.code.localeCompare(y.code, "en", { numeric: true })),
    rows: codes
      .map((r) => ({
        code: r.code,
        name: r.name,
        head: head(r.head_id),
        account: s.find("fin_accounts", r.account_id).code,
        description: r.description ?? "",
        state: r.state,
        label: waiting.some((i) => i.key === r.code)
          ? "Waiting for approval"
          : recordStates[r.state],
      }))
      .concat(
        waiting
          .filter((i) => !i.before)
          .map((i) => ({
            code: i.key,
            ...i.after,
            state: "PROPOSED",
            label: "Waiting for approval",
          })),
      ),
    counts: {
      heads: heads.filter((h) => !h.parent_id).length,
      codes: codes.length,
    },
    canPropose: can(a, "fin.costcode.edit"),
  };
}
export function listMappings(deps, a) {
  const s = open(deps, a);
  return {
    rows: rows(s, "fin_category_mappings", "category").map((r) => ({
      category: r.category,
      ...kinds.CATEGORY_MAPPING.read(s, r.category),
    })),
    canPropose: can(a, "fin.coa.edit"),
  };
}
const bankRow = (s, code) => {
  const v = kinds.BANK_ACCOUNT.read(s, code),
    bank = kinds.BANK.read(s, v.ifsc);
  return {
    code,
    bank: bank.bank,
    branch: bank.branch,
    ifsc: v.ifsc,
    type: accountTypes[v.type],
    ending: v.last4,
    account: v.account,
    main: v.main,
    projects: v.projects,
    state: v.state,
    label: recordStates[v.state],
  };
};
export function listBankAccounts(deps, a) {
  const s = finScope(deps, a, "fin.bank.view", "ff.fin.p2304");
  return {
    rows: rows(s, "fin_bank_accounts", "is_main DESC,code").map((r) =>
      bankRow(s, r.code),
    ),
  };
}
// The full number is answered here only, to people who manage the accounts.
export function readBankAccount(deps, a, code) {
  const s = finScope(deps, a, "fin.bank.view", "ff.fin.p2304");
  check(valid(code), 404, "Bank account not found");
  const v = kinds.BANK_ACCOUNT.read(s, code);
  check(v, 404, "Bank account not found");
  return {
    ...bankRow(s, code),
    ...(can(a, "fin.bank.manage")
      ? { number: openNumber(deps, v.sealed) }
      : {}),
  };
}
export function gstSettings(deps, a) {
  const s = finScope(deps, a, "fin.gst_setting.view", "ff.fin.p2307");
  const tds = s.one(
    "SELECT * FROM mdm_tds_sections WHERE company_id=? AND law='GST' AND deleted_at IS NULL ORDER BY effective_from DESC LIMIT 1",
    s.c,
  );
  return {
    clientTdsMilli: tds?.other_milli ?? null,
    rows: rows(s, "fin_gst_settings", "gstin").map((r) => {
      const { worksGstCode, ...v } = kinds.GST_SETTING.read(s, r.gstin);
      const rate = s.one(
        "SELECT rate_milli FROM mdm_gst_codes WHERE company_id=? AND code=? ORDER BY effective_from DESC LIMIT 1",
        s.c,
        worksGstCode,
      );
      return {
        gstin: r.gstin,
        ...v,
        worksGstCode,
        worksRateMilli: rate?.rate_milli ?? null,
        label: recordStates[v.state],
      };
    }),
  };
}
