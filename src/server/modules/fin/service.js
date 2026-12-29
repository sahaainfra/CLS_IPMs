import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { atomic, store } from "../updates/store.js";
import {
  accountTypes,
  coaView,
  costClasses,
  recordStates,
} from "../../../shared/finance.js";
import { linesOfRule } from "../../../shared/finPostings.js";
import { finScope } from "./access.js";
import { waitingItems } from "./changes.js";
import { current, effective } from "../bud/service.js";
import { itemCategories } from "./itemCategories.js";
import { proposeCodes } from "./wbsMapping.js";
import { kinds, openNumber, row } from "./kinds.js";
import { awaitedEvents, postingEvents } from "./posting/all.js";
import { revisionsOf } from "./revisions.js";
import {
  allUsage,
  defaultList,
  defaultsLeft,
  similarTo,
  usageText,
} from "./usage.js";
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
const inOrder = (x, y) => x.code.localeCompare(y.code, "en", { numeric: true });
// The only list of site overhead heads. Tender, budget, the monthly statement
// and the MIS read it here.
export function overheadHeads(s) {
  const heads = rows(s, "fin_cost_heads", "code"),
    codes = rows(s, "fin_cost_codes", "code");
  return heads
    .filter((h) => h.parent_id && h.cost_class === "SITE_OVERHEAD")
    .map((h) => ({
      code: h.code,
      name: h.name,
      codes: codes.filter((c) => c.head_id === h.id).map((c) => c.code),
    }))
    .sort(inOrder);
}
export function listCostCodes(deps, a, { withUsage = false } = {}) {
  const s = open(deps, a),
    heads = rows(s, "fin_cost_heads", "created_at,code"),
    codes = rows(s, "fin_cost_codes", "code");
  const head = (id) => heads.find((h) => h.id === id),
    waiting = waitingItems(s, "COST_HEAD"),
    mine = (list) =>
      list.filter((p) => can(a, coaView, { projectId: p.project }));
  const usage = withUsage && allUsage(s),
    mappings = withUsage && rows(s, "fin_category_mappings", "name");
  const list = codes.map((r) => ({
    code: r.code,
    name: r.name,
    head: head(r.head_id).code,
    costClass: head(r.head_id).cost_class,
    account: s.find("fin_accounts", r.account_id).code,
    description: r.description ?? "",
    state: r.state,
    ...(usage && {
      usage: mine(usage.get(r.code) ?? []),
      // Shown as the reason why the code cannot be blocked.
      usedText: !usage.has(r.code)
        ? ""
        : mine(usage.get(r.code)).length
          ? usageText(mine(usage.get(r.code)))
          : "Used by a budget of another project",
      examples: mappings
        .filter((m) => m.cost_code_id === r.id)
        .map((m) => ({ name: m.name, words: m.match_words })),
    }),
  }));
  return {
    heads: [
      ...heads.map((h) => ({
        code: h.code,
        name: h.name,
        parent: head(h.parent_id)?.code ?? null,
        costClass: h.cost_class,
        classLabel: costClasses[h.cost_class],
      })),
      ...waiting
        .filter((i) => !i.before)
        .map((i) => ({
          code: i.key,
          name: i.after.name,
          parent: i.after.parent || null,
          costClass: i.after.costClass,
          classLabel: costClasses[i.after.costClass],
          waiting: { reference: i.reference, id: i.changeId },
        })),
    ].sort(inOrder),
    rows: withWaiting(s, "COST_CODE", list, "code", (code, v) => ({
      ...v,
      costClass: row(s, "fin_cost_heads", v.head)?.cost_class ?? null,
      ...(usage && { usage: [], usedText: "", examples: [] }),
    })),
    overheadHeads: overheadHeads(s),
    ...(usage && {
      defaults: {
        codes: defaultList,
        projects: mine(defaultsLeft(s)),
      },
    }),
    counts: {
      heads: heads.filter((h) => !h.parent_id).length,
      codes: codes.length,
    },
    canPropose: can(a, "fin.costcode.edit"),
  };
}
export function similarCodes(deps, a, name) {
  const s = open(deps, a);
  check(valid(name) && name.length <= 120, 422, "Enter a name");
  return { rows: similarTo(s, name) };
}
// Marks the records that wait in a change request, and adds the new ones.
export function withWaiting(s, kind, list, key, show = (k, v) => v) {
  const open = waitingItems(s, kind),
    mark = (i) => ({ reference: i.reference, id: i.changeId }),
    word = (i) => (i.returned ? "Sent back" : "Waiting for approval");
  return [
    ...list.map((r) => {
      const w = open.find((i) => i.key === r[key]);
      return {
        ...r,
        label: w ? word(w) : (r.label ?? recordStates[r.state]),
        waiting: w && mark(w),
      };
    }),
    ...open
      .filter((i) => !i.before)
      .map((i) => ({
        ...show(i.key, i.after),
        [key]: i.key,
        state: "PROPOSED",
        label: word(i),
        waiting: mark(i),
      })),
  ];
}
// How many budget lines each mapping moves to its cost code, by the same rules
// that propose the mapping of a budget.
function linesToMove(deps, a, s, projects) {
  const moves = new Map();
  for (const p of projects) {
    const g = { deps, actor: a, s, projectId: p.code },
      budget = current(g);
    if (!budget) continue;
    const count = Map.groupBy(
      proposeCodes(deps, a, effective(g, budget)).filter(
        (l) => l.changes && l.rule.startsWith("CATEGORY "),
      ),
      (l) => l.rule.slice(9),
    );
    for (const [category, lines] of count)
      moves.set(category, [
        ...(moves.get(category) ?? []),
        { project: p.code, name: p.name, lines: lines.length },
      ]);
  }
  return moves;
}
export function listMappings(deps, a) {
  const s = open(deps, a),
    projects = projectsOf(s).filter((p) =>
      can(a, coaView, { projectId: p.code }),
    ),
    items = itemCategories(
      s,
      projects.map((p) => p.code),
    ),
    moves = linesToMove(deps, a, s, projects);
  const list = rows(s, "fin_category_mappings", "category").map((r) => ({
    category: r.category,
    ...kinds.CATEGORY_MAPPING.read(s, r.category),
    state: "ACTIVE",
  }));
  const linked = new Set(list.flatMap((r) => r.itemCategories));
  // A mapping stands on an expense account, and its cost code on another one.
  const facts = (r) => {
    const code = row(s, "fin_cost_codes", r.costCode),
      account = code && s.find("fin_accounts", code.account_id).code,
      own = items.filter((c) => r.itemCategories.includes(c.code));
    return {
      ...r,
      itemNames: own.map((c) => c.name),
      items: own.reduce((n, c) => n + c.items, 0),
      moves: moves.get(r.category) ?? [],
      warning:
        account && account !== r.expenseAccount
          ? {
              text: "Cost code points to another account",
              costCodeAccount: account,
              expenseAccount: r.expenseAccount,
            }
          : null,
    };
  };
  return {
    rows: withWaiting(
      s,
      "CATEGORY_MAPPING",
      list.map(facts),
      "category",
      (category, v) => facts({ itemCategories: [], ...v, category }),
    ),
    itemCategories: items,
    unmapped: items.filter((c) => !linked.has(c.code)),
    canPropose: can(a, "fin.coa.edit"),
  };
}
// The approval that last changed a record.
const lastChange = (s, kind, key) =>
  s.one(
    "SELECT c.id,c.reference,substr(c.updated_at,1,10) AS day FROM fin_changes c JOIN fin_change_items i ON i.change_id=c.id WHERE c.company_id=? AND i.kind=? AND i.record_key=? AND c.state='APPROVED' AND c.deleted_at IS NULL ORDER BY c.updated_at DESC LIMIT 1",
    s.c,
    kind,
    key,
  ) ?? null;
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
      rows(s, "fin_bank_accounts", "is_main DESC,code").map((r) => ({
        ...bankRow(s, r.code),
        lastChange: lastChange(s, "BANK_ACCOUNT", r.code),
      })),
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
      "SELECT event_name,SUM(state='WAITING') n,SUM(state='FAILED') f FROM core_posting_queue WHERE company_id=? AND state IN ('WAITING','FAILED') GROUP BY event_name ORDER BY event_name",
      s.c,
    ),
    waits = new Map(queue.map((r) => [r.event_name, r])),
    named = (r) => ({
      ...r,
      module: postingEvents.get(r.event)?.module ?? awaitedEvents.get(r.event)?.module ?? r.event.split(".")[0],
      version: r.state === "PROPOSED" ? null : revisionsOf(s, "POSTING_RULE", r.event).length,
      ruleLines: linesOfRule(r).map((l) => ({
        ...l,
        name: names.get(l.account) ?? "",
      })),
      debitName: names.get(r.debit) ?? "",
      creditName: names.get(r.credit) ?? "",
      queued: waits.get(r.event)?.n ?? 0,
      failed: waits.get(r.event)?.f ?? 0,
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
      .map((r) => ({ event: r.event_name, queued: r.n + r.f })),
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
