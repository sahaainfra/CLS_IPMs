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
    waiting = waitingItems(s, "ACCOUNT"),
    fresh = waitingItems(s, "DIMENSIONS");
  const rules = new Map();
  for (const r of rows(s, "fin_dimension_rules", "dimension"))
    if (r.rule !== "OPTIONAL")
      rules.set(codes.get(r.account_id), {
        ...rules.get(codes.get(r.account_id)),
        [r.dimension]: r.rule,
      });
  const list = all.map((r) => {
    const w = [...waiting, ...fresh].find((i) => i.key === r.code);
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
  const head = (id) => heads.find((h) => h.id === id)?.code ?? null;
  return {
    heads: heads
      .map((h) => ({ code: h.code, name: h.name, parent: head(h.parent_id) }))
      .sort((x, y) => x.code.localeCompare(y.code, "en", { numeric: true })),
    rows: withWaiting(
      s,
      "COST_CODE",
      codes.map((r) => ({
        code: r.code,
        name: r.name,
        head: head(r.head_id),
        account: s.find("fin_accounts", r.account_id).code,
        description: r.description ?? "",
        state: r.state,
      })),
      "code",
    ),
    counts: {
      heads: heads.filter((h) => !h.parent_id).length,
      codes: codes.length,
    },
    canPropose: can(a, "fin.costcode.edit"),
  };
}
// Marks the records that wait in a change request, and adds the new ones.
export function withWaiting(s, kind, list, key, show = (k, v) => v) {
  const open = waitingItems(s, kind),
    mark = (i) => ({ reference: i.reference, id: i.changeId });
  return [
    ...list.map((r) => {
      const w = open.find((i) => i.key === r[key]);
      return {
        ...r,
        label: w ? "Waiting for approval" : (r.label ?? recordStates[r.state]),
        waiting: w && mark(w),
      };
    }),
    ...open
      .filter((i) => !i.before)
      .map((i) => ({
        ...show(i.key, i.after),
        [key]: i.key,
        state: "PROPOSED",
        label: "Waiting for approval",
        waiting: mark(i),
      })),
  ];
}
export function listMappings(deps, a) {
  const s = open(deps, a);
  return {
    rows: withWaiting(
      s,
      "CATEGORY_MAPPING",
      rows(s, "fin_category_mappings", "category").map((r) => ({
        category: r.category,
        ...kinds.CATEGORY_MAPPING.read(s, r.category),
        state: "ACTIVE",
      })),
      "category",
    ),
    canPropose: can(a, "fin.coa.edit"),
  };
}
const bankRow = (s, code, v = kinds.BANK_ACCOUNT.read(s, code)) => {
  const bank = kinds.BANK.read(s, v.ifsc);
  return {
    code,
    bank: bank.bank,
    branch: bank.branch,
    ifsc: v.ifsc,
    typeCode: v.type,
    type: accountTypes[v.type],
    ending: v.last4,
    account: v.account,
    main: v.main,
    projects: v.projects,
    state: v.state,
    label: recordStates[v.state],
  };
};
const projectsOf = (s) =>
  rows(s, "proj_projects", "code").map((p) => ({ code: p.code, name: p.name }));
export function listBankAccounts(deps, a) {
  const s = finScope(deps, a, "fin.bank.view", "ff.fin.p2304");
  return {
    rows: withWaiting(
      s,
      "BANK_ACCOUNT",
      rows(s, "fin_bank_accounts", "is_main DESC,code").map((r) =>
        bankRow(s, r.code),
      ),
      "code",
      (code, v) => bankRow(s, code, v),
    ),
    // The banks to choose from, for people who manage the accounts.
    banks: can(a, "fin.bank.manage")
      ? rows(s, "mdm_banks", "bank,branch")
          .filter((r) => r.state === "ACTIVE")
          .map((r) => ({ ifsc: r.ifsc, bank: r.bank, branch: r.branch }))
      : [],
    projects: projectsOf(s),
    canPropose: can(a, "fin.bank.manage"),
  };
}
export function listPostingRules(deps, a) {
  const s = finScope(deps, a, "fin.posting_rule.view", "ff.fin.p2302"),
    names = new Map(
      rows(s, "fin_accounts", "code").map((r) => [r.code, r.name]),
    ),
    queue = s.all(
      "SELECT event_name,count(*) n FROM core_posting_queue WHERE company_id=? AND state='WAITING' GROUP BY event_name ORDER BY event_name",
      s.c,
    ),
    waits = new Map(queue.map((r) => [r.event_name, r.n])),
    named = (r) => ({
      ...r,
      debitName: names.get(r.debit) ?? "",
      creditName: names.get(r.credit) ?? "",
      queued: waits.get(r.event) ?? 0,
    });
  const list = withWaiting(
    s,
    "POSTING_RULE",
    rows(s, "fin_posting_rules", "event_name").map((r) => ({
      event: r.event_name,
      ...kinds.POSTING_RULE.read(s, r.event_name),
    })),
    "event",
  ).map(named);
  return {
    rows: list,
    // Approved documents that wait and have no rule yet.
    without: queue
      .filter((r) => !list.some((x) => x.event === r.event_name))
      .map((r) => ({ event: r.event_name, queued: r.n })),
    canPropose: can(a, "fin.coa.edit"),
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
  const show = (gstin, { worksGstCode, ...v }) => {
    const rate = s.one(
      "SELECT rate_milli FROM mdm_gst_codes WHERE company_id=? AND code=? ORDER BY effective_from DESC LIMIT 1",
      s.c,
      worksGstCode,
    );
    return {
      gstin,
      ...v,
      worksGstCode,
      worksRateMilli: rate?.rate_milli ?? null,
      label: recordStates[v.state],
    };
  };
  return {
    clientTdsMilli: tds?.other_milli ?? null,
    rows: withWaiting(
      s,
      "GST_SETTING",
      rows(s, "fin_gst_settings", "gstin").map((r) =>
        show(r.gstin, kinds.GST_SETTING.read(s, r.gstin)),
      ),
      "gstin",
      show,
    ),
    gstCodes: s
      .all(
        "SELECT DISTINCT code FROM mdm_gst_codes WHERE company_id=? ORDER BY code",
        s.c,
      )
      .map((r) => r.code),
    projects: projectsOf(s),
    canPropose: can(a, "fin.gst_setting.edit"),
  };
}
