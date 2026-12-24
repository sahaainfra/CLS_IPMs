import { can } from "../../platform/authz/index.js";
import { check, valid } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import {
  budgetMargin,
  budgetScope,
  createBudgetService,
  current,
  documents,
  effective,
  mapping,
  sum,
} from "../bud/service.js";
import { atomic, store } from "../updates/store.js";
import { resourceTypes } from "../../../shared/finance.js";
const flag = "ff.mdm.p0605",
  amend = "bud.budget.amend";
const none = ["CONTINGENCY", "RESERVE"];
const has = (text, words) =>
  new RegExp("(^|[^\\p{L}])(" + words + ")", "iu").test(text);
// The code of a line by its type and the words of its resource, or null when
// nothing in the line tells which one it is.
const byResource = {
  LABOUR: (text) =>
    has(text, "contract labour|labour contract|contractor")
      ? "LAB-CON"
      : has(text, "unskilled|beldar|mazdoor|helper")
        ? "LAB-UNS"
        : has(
              text,
              "skilled|mason|carpenter|bar bender|fitter|welder|electrician|plumber|operator",
            )
          ? "LAB-SKL"
          : null,
  EQUIPMENT: (text, own) =>
    has(text, "diesel|fuel|petrol")
      ? "PLT-FUEL"
      : has(text, "hire|hired|rent")
        ? "PLT-HIRE"
        : own(text),
  SUBCONTRACT: (text) =>
    has(
      text,
      "mep\\b|electrical|electrification|plumbing|sanitary|hvac|air condition|fire fighting|lift\\b|lifts\\b",
    )
      ? "SUB-MEP"
      : "SUB-CIV",
  OVERHEAD: (text) =>
    has(text, "staff|salar")
      ? "SOH-STAFF"
      : has(text, "electricity|water|power")
        ? "SOH-UTIL"
        : null,
  // Other direct costs are never a site overhead.
  OTHER: () => "MAT-OTH",
};
byResource.TRANSPORT = byResource.EQUIPMENT;
const readRules = (s, project) =>
  s
    .all(
      `SELECT r.id,r.section,r.applies_to AS appliesTo,c.code AS costCode,r.position,r.updated_at AS savedAt FROM fin_wbs_costcode_rules r
 JOIN fin_cost_codes c ON c.id=r.cost_code_id WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL ORDER BY r.position`,
      s.c,
      project,
    )
    .map((r) => ({ ...r }));
// Which cost code a budget line should carry. The rules of the project come
// first, then the item category mapping, then the type and words of the
// resource. A line that nothing names keeps its code.
export function proposeCodes(deps, a, lines, { project, rules } = {}) {
  const s = store(deps, a);
  const where = project ?? lines[0]?.project_id;
  const own = rules ?? (where ? readRules(s, where) : []);
  const active = new Set(
    s
      .all(
        "SELECT code FROM fin_cost_codes WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL",
        s.c,
      )
      .map((r) => r.code),
  );
  const mappings = s
    .all(
      `SELECT m.category,m.name,m.match_words AS words,m.item_categories AS items,c.code FROM fin_category_mappings m JOIN fin_cost_codes c ON c.id=m.cost_code_id
 WHERE m.company_id=? AND m.deleted_at IS NULL ORDER BY m.category`,
      s.c,
    )
    .map((m) => ({
      ...m,
      items: JSON.parse(m.items),
      words: m.words
        .split(",")
        .map((w) => w.trim())
        .filter(Boolean),
    }));
  const concrete = mappings.find((m) => m.category === "PLANT_CONCRETE");
  const named = (text) =>
    mappings.find((m) =>
      m.words.some((w) => (" " + text.toLowerCase()).includes(" " + w)),
    );
  // The category of the item decides; without an item, the words do.
  const categoryOf = (l) => {
    const item = l.item_id && s.find("mdm_items", l.item_id),
      prefix = item?.code.split("-")[0];
    return (
      (item && mappings.find((m) => m.items.includes(prefix))) ||
      named(item?.name ?? l.resource)
    );
  };
  const machines = s.all(
    "SELECT code,site_tag AS tag,hired FROM plant_machines WHERE company_id=? AND deleted_at IS NULL AND (? IS NULL OR project_id=?)",
    s.c,
    where ?? null,
    where ?? null,
  );
  // Our own machine is known by its number in the plant register.
  const machine = (text) => {
    const marks = new Set(text.toUpperCase().split(/[^A-Z0-9-]+/));
    const m = machines.find(
      (x) => marks.has(x.code.toUpperCase()) || marks.has(x.tag.toUpperCase()),
    );
    return m ? (m.hired ? "PLT-HIRE" : "PLT-OWN") : null;
  };
  const sections = new Map(
    s
      .all(
        "SELECT code,name FROM proj_wbs WHERE company_id=? AND deleted_at IS NULL",
        s.c,
      )
      .map((r) => [r.code, r.name]),
  );
  const inside = (wbs, section) =>
    section === "*" || wbs === section || !!wbs?.startsWith(section + ".");
  const override = (l, category) =>
    own.find(
      (r) =>
        inside(l.wbs_code, r.section) &&
        // A rule for every line leaves the site overheads alone.
        ((r.appliesTo === "*" && l.category !== "OVERHEAD") ||
          r.appliesTo === l.category ||
          r.appliesTo === "ITEM:" + category?.category),
    );
  return lines.map((l) => {
    let to = l.cost_code,
      rule = "KEEP";
    if (none.includes(l.category)) [to, rule] = ["", "NO_CODE"];
    else {
      const category =
        l.category === "PLANT_CONCRETE"
          ? concrete
          : l.category === "MATERIAL"
            ? categoryOf(l)
            : null;
      const forced = override(l, category);
      const byWords = byResource[l.category]?.(
        l.category === "SUBCONTRACT"
          ? l.resource + " " + (sections.get(l.wbs_code) ?? "")
          : l.resource,
        machine,
      );
      if (forced) [to, rule] = [forced.costCode, "OVERRIDE"];
      else if (category)
        [to, rule] = [category.code, "CATEGORY " + category.category];
      else if (byWords && active.has(byWords))
        [to, rule] = [byWords, "RESOURCE"];
    }
    return {
      id: l.id,
      from: l.cost_code,
      to,
      rule,
      changes: to !== l.cost_code,
    };
  });
}
function mappingScope(deps, a, project, right) {
  const s = store(deps, a);
  check(
    isEnabled(deps.db, flag, deps.config.mode, s.c),
    404,
    "Page unavailable",
  );
  check(valid(project) && project !== "all", 422, "Choose one project");
  check(can(a, "fin.coa.view"), 403, "Finance set-up access denied");
  return budgetScope(deps, a, project, right);
}
// The rules of a request, checked against the masters.
function checkRules(g, list) {
  check(Array.isArray(list) && list.length <= 200, 422, "Check the rules");
  const s = g.s,
    seen = new Set();
  return list.map((r) => {
    const { section, appliesTo, costCode } = r ?? {};
    check(
      section === "*" ||
        s.one(
          "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
          s.c,
          g.projectId,
          String(section ?? ""),
        ),
      422,
      "Choose a WBS section of the project",
    );
    const item = /^ITEM:(.+)$/.exec(String(appliesTo));
    check(
      appliesTo === "*" ||
        Object.hasOwn(resourceTypes, String(appliesTo)) ||
        (item &&
          s.one(
            "SELECT 1 FROM fin_category_mappings WHERE company_id=? AND category=? AND deleted_at IS NULL",
            s.c,
            item[1],
          )),
      422,
      "Choose a resource type or an item category",
    );
    const code = s.one(
      `SELECT c.id,h.cost_class FROM fin_cost_codes c JOIN fin_cost_heads h ON h.id=c.head_id
 WHERE c.company_id=? AND c.code=? AND c.state='ACTIVE' AND c.deleted_at IS NULL`,
      s.c,
      String(costCode ?? ""),
    );
    check(code, 422, "Choose an active cost code");
    // Head office stays out of a project. Site overheads take only their own
    // lines, so a direct cost never hides in them.
    check(
      code.cost_class !== "HEAD_OFFICE" &&
        (code.cost_class === "SITE_OVERHEAD") === (appliesTo === "OVERHEAD"),
      422,
      costCode + " does not fit the resource type",
    );
    const key = section + "|" + appliesTo;
    check(!seen.has(key), 422, "A section has one rule for a resource type");
    seen.add(key);
    return { section, appliesTo, costCode, codeId: code.id };
  });
}
const openStates = ["DRAFT", "SUBMITTED", "RETURNED"];
const openRevision = (g) =>
  documents(g, "BUDGET").find((d) => openStates.includes(d.state));
// A mapping draft of the same person can be written again.
const usable = (g, d) =>
  d?.state === "DRAFT" && d.reason_type === mapping && d.created_by === g.s.me;
const brief = (d) =>
  d && {
    id: d.id,
    reference: d.reference,
    revision: d.revision,
    state: d.state,
    version: d.version,
  };
function totals(g, lines, proposal) {
  const heads = g.s.all(
      `SELECT h.code,h.name,COALESCE(p.code,h.code) AS top,COALESCE(p.name,h.name) AS topName FROM fin_cost_heads h
 LEFT JOIN fin_cost_heads p ON p.id=h.parent_id WHERE h.company_id=? AND h.deleted_at IS NULL`,
      g.s.c,
    ),
    codes = new Map(
      g.s
        .all(
          "SELECT c.code,h.code AS head FROM fin_cost_codes c JOIN fin_cost_heads h ON h.id=c.head_id WHERE c.company_id=? AND c.deleted_at IS NULL",
          g.s.c,
        )
        .map((c) => [c.code, heads.find((h) => h.code === c.head)]),
    );
  const list = new Map();
  const add = (code, category, side, amount) => {
    const head = none.includes(category) ? null : codes.get(code);
    const key = head?.top ?? (none.includes(category) ? category : "NONE");
    const row = list.get(key) ?? {
      head: key,
      name:
        head?.topName ??
        { CONTINGENCY: "Contingency", RESERVE: "Reserve" }[category] ??
        "No cost code",
      beforePaise: 0,
      afterPaise: 0,
    };
    row[side] += amount;
    list.set(key, row);
  };
  for (const [i, l] of lines.entries()) {
    add(l.cost_code, l.category, "beforePaise", l.amount_paise);
    add(proposal[i].to, l.category, "afterPaise", l.amount_paise);
  }
  return [...list.values()].sort((x, y) => x.head.localeCompare(y.head));
}
export function previewMapping(deps, a, b) {
  // Without a project the first one with a budget is shown.
  const { projects, ...all } = budgetScope(deps, a, "all");
  const project =
    b?.projectId ??
    projects.find((p) => current({ ...all, projectId: p.code }))?.code ??
    projects[0].code;
  const g = mappingScope(deps, a, project),
    d = current(g),
    rules = b.rules === undefined ? undefined : checkRules(g, b.rules);
  const saved = readRules(g.s, g.projectId),
    open = openRevision(g);
  const common = {
    project: g.projectId,
    projects: projects.map((p) => ({ code: p.code, name: p.name })),
    rules: rules ?? saved,
    savedAt:
      saved
        .map((r) => r.savedAt)
        .sort()
        .at(-1) ?? null,
    sections: g.s.all(
      "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
      g.s.c,
      g.projectId,
    ),
    itemCategories: g.s.all(
      "SELECT category,name FROM fin_category_mappings WHERE company_id=? AND deleted_at IS NULL ORDER BY name",
      g.s.c,
    ),
    costCodes: g.s.all(
      `SELECT c.code,c.name,h.cost_class AS costClass FROM fin_cost_codes c JOIN fin_cost_heads h ON h.id=c.head_id
 WHERE c.company_id=? AND c.state='ACTIVE' AND h.cost_class<>'HEAD_OFFICE' AND c.deleted_at IS NULL ORDER BY c.code`,
      g.s.c,
    ),
    canApply: can(a, amend, { projectId: g.projectId }),
    open: brief(open),
    draft: null,
  };
  if (!d)
    return {
      ...common,
      budget: null,
      lines: [],
      heads: [],
      codeHeads: [],
      counts: null,
    };
  const lines = effective(g, d),
    proposal = proposeCodes(deps, a, lines, {
      project: g.projectId,
      rules: rules ?? saved,
    }),
    margin = budgetMargin(g, d);
  if (usable(g, open)) {
    const own = budgetMargin(g, open);
    common.draft = {
      ...brief(open),
      totalPaise: own.costPaise,
      marginPct: own.marginPct,
      unchanged:
        own.costPaise === margin.costPaise &&
        own.marginPaise === margin.marginPaise,
    };
  }
  const items = new Map();
  const itemName = (id) => {
    if (!id) return "";
    if (!items.has(id)) items.set(id, g.s.find("mdm_items", id)?.name ?? "");
    return items.get(id);
  };
  const count = (f) => proposal.filter(f).length;
  return {
    ...common,
    budget: brief(d),
    lines: lines.map((l, i) => ({
      ...proposal[i],
      wbs: l.wbs_code ?? "",
      resource: l.resource,
      type: l.category,
      item: itemName(l.item_id),
      amountPaise: l.amount_paise,
    })),
    heads: totals(g, lines, proposal),
    codeHeads: g.s
      .all(
        "SELECT c.code,COALESCE(p.code,h.code) AS head FROM fin_cost_codes c JOIN fin_cost_heads h ON h.id=c.head_id LEFT JOIN fin_cost_heads p ON p.id=h.parent_id WHERE c.company_id=? AND c.deleted_at IS NULL",
        g.s.c,
      )
      .map((r) => [r.code, r.head]),
    codes: [...Map.groupBy(proposal, (p) => p.to)]
      .map(([code, list]) => ({ code, lines: list.length }))
      .sort((x, y) => x.code.localeCompare(y.code)),
    counts: {
      lines: lines.length,
      change: count((p) => p.changes && p.to),
      keep: count((p) => !p.changes && p.to),
      noCode: count((p) => !p.to),
    },
    totalPaise: sum(lines),
    marginPct: margin.marginPct,
  };
}
export function saveRules(deps, a, b) {
  const g = mappingScope(deps, a, b?.projectId, amend),
    rules = checkRules(g, b.rules);
  return atomic(deps.db, () => {
    storeRules(g, rules);
    return { rules: readRules(g.s, g.projectId) };
  });
}
function storeRules(g, rules) {
  const old = g.s.all(
    "SELECT * FROM fin_wbs_costcode_rules WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
  const key = (section, appliesTo) => section + "|" + appliesTo,
    wanted = new Set(rules.map((r) => key(r.section, r.appliesTo)));
  for (const r of old)
    if (!wanted.has(key(r.section, r.applies_to)))
      g.s.save(
        "fin_wbs_costcode_rules",
        { deleted_at: new Date().toISOString() },
        r,
      );
  for (const [position, r] of rules.entries()) {
    const own = old.find(
      (o) => key(o.section, o.applies_to) === key(r.section, r.appliesTo),
    );
    if (own?.cost_code_id === r.codeId && own.position === position) continue;
    g.s.save(
      "fin_wbs_costcode_rules",
      {
        project_id: g.projectId,
        section: r.section,
        applies_to: r.appliesTo,
        cost_code_id: r.codeId,
        position,
      },
      own,
    );
  }
}
// Makes the next draft revision, or takes the mapping draft that is open, and
// writes the proposed codes on all its lines at once. No amount may move.
export function applyMapping(deps, a, b) {
  const g = mappingScope(deps, a, b?.projectId, amend),
    budget = current(g);
  check(budget, 409, "The project has no approved budget");
  const open = openRevision(g);
  check(
    !open || usable(g, open),
    409,
    open &&
      open.reference +
        " Rev " +
        open.revision +
        " is open. Wait until Rev " +
        open.revision +
        " is decided",
  );
  return atomic(deps.db, () => {
    if (b.rules !== undefined) storeRules(g, checkRules(g, b.rules));
    const before = budgetMargin(g, budget),
      service = createBudgetService(g);
    const draft =
      open ??
      service.amend(budget, {
        reasonType: mapping,
        reason: valid(b.reason)
          ? b.reason.trim()
          : "Cost code mapping, total unchanged",
      });
    const lines = effective(g, draft),
      changed = proposeCodes(deps, a, lines, { project: g.projectId }).filter(
        (l) => l.changes,
      );
    // A second run of the same draft starts from its own codes.
    check(open || changed.length, 422, "No line changes its cost code");
    if (changed.length)
      service.mapCodes(
        draft,
        changed.map((l) => ({ id: l.id, costCode: l.to })),
      );
    const done = documents(g, "BUDGET").find((x) => x.id === draft.id),
      after = budgetMargin(g, done);
    check(
      after.costPaise === before.costPaise &&
        after.marginPaise === before.marginPaise,
      409,
      "The total or the margin moved. Nothing is saved",
    );
    return {
      ...brief(done),
      changed: changed.length,
      totalPaise: after.costPaise,
      marginPct: after.marginPct,
    };
  });
}
export function mappingRules(deps, a, project) {
  const g = mappingScope(deps, a, project);
  return { rules: readRules(g.s, g.projectId) };
}
// The lines of a project with their code before and after. A mapping that was
// sent for approval is read from its budget revision, else it is a proposal.
export function mappingOf(deps, a, project) {
  const g = mappingScope(deps, a, project),
    budgets = documents(g, "BUDGET"),
    done = budgets.find(
      (d) =>
        d.reason_type === mapping &&
        ["SUBMITTED", "APPROVED", "SUPERSEDED"].includes(d.state),
    ),
    d = done ?? current(g);
  if (!d) return null;
  let lines = effective(g, d),
    codes;
  if (done) {
    const old = new Map(
      effective(
        g,
        budgets.find((x) => x.id === done.parent_id),
      ).map((l) => [l.id, l.cost_code]),
    );
    codes = lines.map((l) => ({
      from: old.get(l.source_line_id) ?? l.cost_code,
      to: l.cost_code,
    }));
    lines = lines.map((l, i) => ({ ...l, cost_code: codes[i].from }));
  } else codes = proposeCodes(deps, a, lines, { project });
  return {
    done: brief(done),
    lines: lines.map((l, i) => ({
      from: codes[i].from,
      to: codes[i].to,
      wbs: l.wbs_code,
      resource: l.resource,
      type: l.category,
      amountPaise: l.amount_paise,
    })),
    heads: totals(g, lines, codes),
    totalPaise: sum(lines),
    marginPct: budgetMargin(g, d).marginPct,
  };
}
