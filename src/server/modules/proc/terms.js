import {
  blanksOf,
  clauseStates,
  codeLetters,
  itemGroups,
  libraryType,
  ownText,
  placeholders,
  termCategories,
  termOrderTypes,
  termsEdit,
  termsFlag as flag,
  termsPath,
  termsView,
} from "../../../shared/orderTerms.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { atomic, store, today } from "../updates/store.js";
// The clause library. A revision in use is never edited: a new version brings
// its changes as drafts, and its approval puts them in force together.
const everywhere = { projectId: null },
  open = ["SUBMITTED", "RETURNED"],
  values = ["ld_week_bp", "ld_cap_bp", "warranty_months"];
export const termsOn = (deps, companyId) =>
  isEnabled(deps.db, flag, deps.config.mode, companyId);
function scope(deps, actor, right) {
  check(actor?.userId, 401, "Sign in required");
  check(termsOn(deps, actor.companyId), 404, "Page unavailable");
  check(
    can(actor, right, right === termsEdit ? everywhere : undefined),
    403,
    "Procurement access denied",
  );
  return store(deps, actor);
}
export const inUse = (s) =>
  s.all(
    "SELECT * FROM proc_tc_clauses WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
    s.c,
  );
export const libraryNo = (s) =>
  s.one(
    "SELECT max(library_no) n FROM proc_tc_versions WHERE company_id=? AND state='APPROVED' AND deleted_at IS NULL",
    s.c,
  ).n ?? 0;
export const clauseOut = (r) => ({
  id: r.id,
  code: r.code,
  revision: r.revision,
  category: r.category,
  categoryTitle: termCategories[r.category],
  title: r.title,
  text: r.text,
  textTe: r.text_te,
  blanks: blanksOf(r.text),
  mandatory: !!r.mandatory,
  appliesTo: JSON.parse(r.applies_to),
  state: r.state,
  label: clauseStates[r.state],
});
const openVersion = (s) =>
  s.one(
    "SELECT * FROM proc_tc_versions WHERE company_id=? AND state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL",
    s.c,
  );
export function listClauses(deps, actor, { category, q, status, code } = {}) {
  const s = scope(deps, actor, termsView);
  check(
    !category || Object.hasOwn(termCategories, category),
    422,
    "Choose a category",
  );
  check(
    !status || Object.hasOwn(clauseStates, status),
    422,
    "Choose a status of the list",
  );
  const find = String(q ?? "")
      .trim()
      .toLowerCase(),
    rows = s
      .all(
        // Drafts of a version that was refused are no longer on their way.
        "SELECT c.* FROM proc_tc_clauses c JOIN proc_tc_versions v ON v.id=c.version_id WHERE c.company_id=? AND c.state=? AND c.retire=0 AND (c.state<>'DRAFT' OR v.state IN ('SUBMITTED','RETURNED')) AND c.deleted_at IS NULL ORDER BY c.code,c.revision DESC",
        s.c,
        status || "ACTIVE",
      )
      .filter((r) => !code || r.code === code),
    order = Object.keys(termCategories),
    waiting = openVersion(s);
  return {
    libraryNo: libraryNo(s),
    canEdit: can(actor, termsEdit, everywhere),
    open: waiting && {
      id: waiting.id,
      libraryNo: waiting.library_no,
      state: waiting.state,
    },
    counts: order.map((key) => ({
      category: key,
      title: termCategories[key],
      count: rows.filter((r) => r.category === key).length,
    })),
    rows: rows
      .filter(
        (r) =>
          (!category || r.category === category) &&
          (!find ||
            [r.code, r.title, r.text, r.text_te]
              .join(" ")
              .toLowerCase()
              .includes(find)),
      )
      .map(clauseOut)
      .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category)),
  };
}
export const clausesOf = (s, templateId) =>
  s.all(
    "SELECT * FROM proc_tc_template_clauses WHERE company_id=? AND template_id=? AND deleted_at IS NULL ORDER BY position",
    s.c,
    templateId,
  );
export const templatesInUse = (s) =>
  s.all(
    "SELECT * FROM proc_tc_templates WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY project_id IS NOT NULL,order_type,name",
    s.c,
  );
export const templateOut = (s, t, active) => {
  const rows = clausesOf(s, t.id);
  return {
    id: t.id,
    name: t.name,
    orderType: t.order_type,
    itemGroup: t.item_group,
    projectId: t.project_id,
    revision: t.revision,
    ldWeekBp: t.ld_week_bp,
    ldCapBp: t.ld_cap_bp,
    warrantyMonths: t.warranty_months,
    clauses: rows.flatMap((r) => {
      const c = active.get(r.clause_code);
      // A clause that was retired later is no longer given to an order.
      return c
        ? [
            {
              code: c.code,
              title: c.title,
              category: c.category,
              revision: c.revision,
              mandatory: !!c.mandatory,
              on: !!r.starts_on,
            },
          ]
        : [];
    }),
  };
};
export const byCode = (rows) => new Map(rows.map((r) => [r.code, r]));
export function listTemplates(
  deps,
  actor,
  { orderType, itemGroup, projectId } = {},
) {
  const s = scope(deps, actor, termsView);
  check(
    (!orderType || Object.hasOwn(termOrderTypes, orderType)) &&
      (!itemGroup || Object.hasOwn(itemGroups, itemGroup)),
    422,
    "Choose a kind and a status of the list",
  );
  if (projectId && projectId !== "all")
    check(can(actor, termsView, { projectId }), 403, "Procurement access denied");
  const active = byCode(inUse(s));
  return {
    libraryNo: libraryNo(s),
    canEdit: can(actor, termsEdit, everywhere),
    projects: s
      .all(
        "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
        s.c,
      )
      .filter((p) => can(actor, termsView, { projectId: p.code })),
    rows: templatesInUse(s)
      .filter(
        (t) =>
          (!orderType || t.order_type === orderType) &&
          (!itemGroup || t.item_group === itemGroup) &&
          (!t.project_id ||
            (can(actor, termsView, { projectId: t.project_id }) &&
              (!projectId ||
                projectId === "all" ||
                t.project_id === projectId))),
      )
      .map((t) => templateOut(s, t, active)),
  };
}
export const hasTemplates = (g, type) =>
  termsOn(g.deps, g.s.c) &&
  templatesInUse(g.s).some(
    (t) => t.order_type === type && [null, g.projectId].includes(t.project_id),
  );
// The project's own template first, then the company's; the item group first,
// then the general one.
export function templateFor(s, type, group, projectId) {
  const rows = templatesInUse(s).filter((t) => t.order_type === type);
  for (const g of [...new Set([group, "GEN"])])
    for (const p of [projectId, null]) {
      const t = rows.find((x) => x.item_group === g && x.project_id === p);
      if (t) return t;
    }
  return null;
}
const words = (v, least, max, word) => {
  const t = typeof v === "string" ? v.trim() : "";
  check(t.length >= least && t.length <= max, 422, word);
  return t;
};
const wholeUpTo = (v, max, word) => {
  if (v === null || v === undefined || v === "") return null;
  check(Number.isSafeInteger(v) && v >= 0 && v <= max, 422, word);
  return v;
};
export const readValues = (b = {}) => ({
  ld_week_bp: wholeUpTo(b.ldWeekBp, 10000, "Enter a percentage from 0 to 100"),
  ld_cap_bp: wholeUpTo(b.ldCapBp, 10000, "Enter a percentage from 0 to 100"),
  warranty_months: wholeUpTo(b.warrantyMonths, 600, "Enter whole months"),
});
export function checkBlanks(text) {
  const unknown = blanksOf(text).find((k) => !Object.hasOwn(placeholders, k));
  check(!unknown, 422, "Unknown blank in the text: " + unknown);
  check(
    !/\{\{|\}\}/.test(text.replace(/\{\{\w+\}\}/g, "")),
    422,
    "Check the brackets of a blank",
  );
}
function readClause(s, active, taken, c) {
  const old = c?.code ? active.get(c.code) : null;
  if (c?.retire) {
    check(old, 422, "Choose a clause in use");
    const { code, category, title, text, text_te, mandatory, applies_to } = old;
    return {
      code,
      category,
      title,
      text,
      text_te,
      mandatory,
      applies_to,
      retire: 1,
      revision: old.revision,
    };
  }
  check(
    Object.hasOwn(termCategories, c?.category ?? ""),
    422,
    "Choose a category",
  );
  let code = c.code;
  if (code)
    check(
      typeof code === "string" && /^[A-Z]{1,4}-\d{2,3}$/.test(code),
      422,
      "Write the code as Q-01",
    );
  else {
    const start = codeLetters[c.category] + "-";
    let n = 1;
    while (taken.has(start + String(n).padStart(2, "0"))) n++;
    code = start + String(n).padStart(2, "0");
  }
  taken.add(code);
  const title = words(c.title, 3, 120, "Write the title of the clause"),
    text = words(
      c.text,
      ownText,
      4000,
      "Write the clause in 20 letters or more",
    ),
    te = typeof c.textTe === "string" && c.textTe.trim();
  check(!te || te.length <= 4000, 422, "The text is too long");
  checkBlanks(text);
  if (te) checkBlanks(te);
  const applies = [...new Set(Array.isArray(c.appliesTo) ? c.appliesTo : [])];
  check(
    applies.length && applies.every((x) => Object.hasOwn(termOrderTypes, x)),
    422,
    "Choose the kinds of order",
  );
  const row = {
    code,
    category: c.category,
    title,
    text,
    text_te: te || null,
    mandatory: c.mandatory ? 1 : 0,
    applies_to: JSON.stringify(
      Object.keys(termOrderTypes).filter((x) => applies.includes(x)),
    ),
  };
  check(
    !old || Object.entries(row).some(([k, v]) => old[k] !== v),
    422,
    code + " is not changed",
  );
  // A retired code goes on from its last revision.
  const last = s.one(
    "SELECT max(revision) n FROM proc_tc_clauses WHERE company_id=? AND code=? AND state<>'DRAFT' AND deleted_at IS NULL",
    s.c,
    code,
  ).n;
  return { ...row, revision: (last ?? 0) + 1 };
}
// `next` holds the clauses as they will be when this version is approved.
function readTemplate(s, next, t) {
  const old = t?.id
    ? templatesInUse(s).find((x) => x.id === t.id)
    : undefined;
  check(!t?.id || old, 422, "Choose a template in use");
  if (t.retire)
    return { fields: { ...head(old), retire: 1 }, rows: clausesOf(s, old.id) };
  const projectId = old ? old.project_id : t.projectId || null,
    type = old?.order_type ?? t.orderType,
    group = old?.item_group ?? t.itemGroup;
  check(
    Object.hasOwn(termOrderTypes, type ?? "") &&
      Object.hasOwn(itemGroups, group ?? ""),
    422,
    "Choose the kind of order and the item group",
  );
  const same = templatesInUse(s).find(
    (x) =>
      x.order_type === type &&
      x.item_group === group &&
      x.project_id === projectId,
  );
  check(old || !same, 409, "A template for these orders is in use. Change it");
  let base = old?.base_id ?? null;
  if (projectId) {
    check(
      s.one(
        "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
        s.c,
        projectId,
      ),
      422,
      "Choose one project",
    );
    // A project starts from what the company has for the same orders.
    base ??=
      templatesInUse(s).find(
        (x) => x.id === t.baseId && !x.project_id && x.order_type === type,
      )?.id ?? null;
    check(base, 422, "Choose the company template it starts from");
  }
  check(
    Array.isArray(t.clauses) && t.clauses.length > 0 && t.clauses.length <= 200,
    422,
    "Choose the clauses of the template",
  );
  check(
    new Set(t.clauses.map((c) => c?.code)).size === t.clauses.length,
    422,
    "A clause is there twice",
  );
  const rows = t.clauses.map((c, position) => {
    const clause = next.get(c?.code);
    check(clause, 422, (c?.code ?? "A clause") + " is not in the library");
    check(
      JSON.parse(clause.applies_to).includes(type),
      422,
      clause.code + " is not for this kind of order",
    );
    return {
      clause_code: clause.code,
      position,
      starts_on: clause.mandatory || c.on !== false ? 1 : 0,
    };
  });
  const last = s.one(
    "SELECT max(revision) n FROM proc_tc_templates WHERE company_id=? AND order_type=? AND item_group=? AND project_id IS ? AND state<>'DRAFT' AND deleted_at IS NULL",
    s.c,
    type,
    group,
    projectId,
  ).n;
  const fields = {
    project_id: projectId,
    base_id: base,
    name: words(t.name ?? old?.name, 3, 80, "Name the template"),
    order_type: type,
    item_group: group,
    revision: (last ?? 0) + 1,
    ...readValues(t),
  };
  const plain = (list) =>
    JSON.stringify(
      list.map((r) => [r.clause_code, r.starts_on]),
    );
  check(
    !old ||
      old.name !== fields.name ||
      values.some((k) => old[k] !== fields[k]) ||
      plain(clausesOf(s, old.id)) !== plain(rows),
    422,
    fields.name + " is not changed",
  );
  return { fields, rows };
}
const head = (t) =>
  Object.fromEntries(
    [
      "project_id",
      "base_id",
      "name",
      "order_type",
      "item_group",
      "revision",
      ...values,
    ].map((k) => [k, t[k]]),
  );
export function newVersion(deps, actor, b, key) {
  const s = scope(deps, actor, termsEdit),
    flow = workflow(deps);
  const reason = words(
    b?.reason,
    10,
    1000,
    "Give the reason in 10 letters or more",
  );
  const clauses = b.clauses ?? [],
    templates = b.templates ?? [];
  check(
    Array.isArray(clauses) &&
      Array.isArray(templates) &&
      clauses.length + templates.length > 0 &&
      clauses.length <= 500 &&
      templates.length <= 100,
    422,
    "Change a clause or a template first",
  );
  return atomic(deps.db, () => {
    const waiting = openVersion(s);
    // A version that came back is taken back when its next text is sent.
    if (waiting) {
      check(
        waiting.state === "RETURNED" &&
          waiting.created_by === s.me &&
          b.replaces === waiting.id,
        409,
        "Version " + waiting.library_no + " waits for approval",
      );
      const { instanceId } = flow.protocol(actor, {
        docType: libraryType,
        docId: waiting.id,
      });
      flow.transition(actor, instanceId, "withdraw", {}, key + ":back");
    }
    const active = byCode(inUse(s)),
      taken = new Set(
        s
          .all(
            "SELECT DISTINCT code FROM proc_tc_clauses WHERE company_id=? AND state<>'DRAFT' AND deleted_at IS NULL",
            s.c,
          )
          .map((r) => r.code),
      ),
      id = s.save("proc_tc_versions", {
        library_no: libraryNo(s) + 1,
        reason,
        state: "SUBMITTED",
      }),
      next = new Map(active),
      drafts = clauses.map((c) => readClause(s, active, taken, c));
    check(
      new Set(drafts.map((d) => d.code)).size === drafts.length,
      422,
      "A clause is there twice",
    );
    for (const d of drafts) {
      s.save("proc_tc_clauses", { ...d, version_id: id, state: "DRAFT" });
      if (d.retire) next.delete(d.code);
      else next.set(d.code, d);
    }
    for (const t of templates) {
      const { fields, rows } = readTemplate(s, next, t),
        made = s.save("proc_tc_templates", {
          ...fields,
          version_id: id,
          state: "DRAFT",
        });
      for (const r of rows)
        s.save("proc_tc_template_clauses", {
          template_id: made,
          clause_code: r.clause_code,
          position: r.position,
          starts_on: r.starts_on,
        });
    }
    flow.submit(
      actor,
      {
        docType: libraryType,
        docId: id,
        docNo: "Terms library v" + (libraryNo(s) + 1),
        projectId: "COMPANY",
        amount: 0,
      },
      key,
    );
    return oneVersion(deps, actor, id);
  });
}
// What a version changes, with the clause before and after.
function changesOf(s, version) {
  const before = (table, where, row) =>
    s.one(
      `SELECT * FROM ${table} WHERE company_id=? AND state<>'DRAFT' AND deleted_at IS NULL AND ${where} ORDER BY revision DESC LIMIT 1`,
      s.c,
      ...row,
    );
  const clauses = s
    .all(
      "SELECT * FROM proc_tc_clauses WHERE company_id=? AND version_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
      version.id,
    )
    .map((c) => {
      const old = c.retire
        ? c
        : before("proc_tc_clauses", "code=? AND revision<?", [
            c.code,
            c.revision,
          ]);
      return {
        kind: c.retire ? "RETIRED" : old ? "CHANGED" : "NEW",
        before: old ? clauseOut(old) : null,
        after: c.retire ? null : clauseOut(c),
        category: c.category,
        wasCategory: old?.category,
      };
    });
  const templates = s
    .all(
      "SELECT * FROM proc_tc_templates WHERE company_id=? AND version_id=? AND deleted_at IS NULL ORDER BY project_id,name",
      s.c,
      version.id,
    )
    .map((t) => {
      const old = t.retire
          ? t
          : before(
              "proc_tc_templates",
              "order_type=? AND item_group=? AND project_id IS ? AND revision<?",
              [t.order_type, t.item_group, t.project_id, t.revision],
            ),
        list = (x) =>
          x
            ? clausesOf(s, x.id).map((r) => ({
                code: r.clause_code,
                on: !!r.starts_on,
              }))
            : [];
      return {
        kind: t.retire ? "RETIRED" : old ? "CHANGED" : "NEW",
        name: t.name,
        projectId: t.project_id,
        base: t.base_id,
        before: old && { clauses: list(old), ...valuesOut(old) },
        after: t.retire ? null : { clauses: list(t), ...valuesOut(t) },
        // What the form starts with when the version came back.
        draft: {
          ...(old && { id: old.id }),
          ...(t.retire && { retire: true }),
          name: t.name,
          orderType: t.order_type,
          itemGroup: t.item_group,
          projectId: t.project_id,
          baseId: t.base_id,
          ...valuesOut(t),
          clauses: list(t),
        },
      };
    });
  return { clauses, templates };
}
const valuesOut = (t) => ({
  ldWeekBp: t.ld_week_bp,
  ldCapBp: t.ld_cap_bp,
  warrantyMonths: t.warranty_months,
});
// The categories that a version touches decide who approves it.
function touched(s, version) {
  const { clauses, templates } = changesOf(s, version),
    of = new Set(clauses.flatMap((c) => [c.category, c.wasCategory])),
    category = new Map(
      s
        .all(
          "SELECT code,category FROM proc_tc_clauses WHERE company_id=? AND deleted_at IS NULL ORDER BY revision",
          s.c,
        )
        .map((r) => [r.code, r.category]),
    );
  for (const t of templates) {
    const list = (x) => new Set((x?.clauses ?? []).map((c) => c.code + c.on)),
      [a, b] = [list(t.before), list(t.kind === "RETIRED" ? null : t.after)];
    for (const c of [...(t.before?.clauses ?? []), ...(t.after?.clauses ?? [])])
      if (a.has(c.code + c.on) !== b.has(c.code + c.on))
        of.add(category.get(c.code));
  }
  of.delete(undefined);
  return [...of];
}
export function oneVersion(deps, actor, id) {
  const s = scope(deps, actor, termsView),
    v = valid(id) && s.find("proc_tc_versions", id);
  check(v, 404, "Version unavailable");
  const { clauses, templates } = changesOf(s, v);
  return {
    ...versionOut(s, v),
    clauses,
    templates: templates.filter(
      (t) => !t.projectId || can(actor, termsView, { projectId: t.projectId }),
    ),
    canReplace: v.state === "RETURNED" && v.created_by === s.me,
  };
}
const versionOut = (s, v) => ({
  id: v.id,
  docType: libraryType,
  libraryNo: v.library_no,
  reason: v.reason,
  state: v.state,
  label: {
    SUBMITTED: "Waiting for approval",
    RETURNED: "Sent back",
    REJECTED: "Rejected",
    WITHDRAWN: "Withdrawn",
    APPROVED: "Approved",
  }[v.state],
  approvedOn: v.approved_on,
  madeBy: s.find("iam_users", v.created_by)?.name ?? null,
  madeOn: v.created_at,
});
export function listVersions(deps, actor) {
  const s = scope(deps, actor, termsView);
  return {
    rows: s
      .all(
        `SELECT v.*,(SELECT count(*) FROM proc_tc_clauses c WHERE c.version_id=v.id AND c.deleted_at IS NULL) clauses,
         (SELECT count(*) FROM proc_tc_templates t WHERE t.version_id=v.id AND t.deleted_at IS NULL) templates
         FROM proc_tc_versions v WHERE v.company_id=? AND v.deleted_at IS NULL ORDER BY v.created_at DESC,v.rowid DESC`,
        s.c,
      )
      .map((v) => ({
        ...versionOut(s, v),
        clauses: v.clauses,
        templates: v.templates,
      })),
  };
}
export const libraryResolver = (deps) => ({
  chain: libraryType,
  companyWide: true,
  withdrawReturned: true,
  submitContext: (actor, projectId, id) => {
    const s = store(deps, actor);
    return { termCategories: touched(s, s.find("proc_tc_versions", id)) };
  },
  canView: (actor, id, project) =>
    project === "COMPANY" &&
    valid(id) &&
    termsOn(deps, actor.companyId) &&
    can(actor, termsView) &&
    !!store(deps, actor).find("proc_tc_versions", id),
  card(d) {
    const s = store(deps, { companyId: d.company_id }),
      v = s.find("proc_tc_versions", d.doc_id),
      { clauses, templates } = changesOf(s, v);
    return {
      title: "Terms and conditions library",
      items: [
        ...clauses.map((c) => (c.after ?? c.before).title),
        ...templates.map((t) => t.name),
      ],
      reason: v.reason,
      link:
        termsPath + "?" + new URLSearchParams({ id: v.id, tab: "versions" }),
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      v = s.find("proc_tc_versions", d.doc_id);
    if (v.state === d.status) return;
    s.save(
      "proc_tc_versions",
      {
        state: d.status,
        ...(d.status === "APPROVED" && { approved_on: today(deps) }),
      },
      v,
    );
    if (open.includes(d.status)) return;
    const rows = (table) =>
      s.all(
        `SELECT * FROM ${table} WHERE company_id=? AND version_id=? AND state='DRAFT' AND deleted_at IS NULL`,
        s.c,
        v.id,
      );
    if (d.status !== "APPROVED") return;
    const put = (table, row, old) => {
      if (old) s.save(table, { state: "RETIRED" }, old);
      s.save(table, { state: row.retire ? "RETIRED" : "ACTIVE" }, row);
    };
    for (const c of rows("proc_tc_clauses"))
      put(
        "proc_tc_clauses",
        c,
        s.one(
          "SELECT * FROM proc_tc_clauses WHERE company_id=? AND code=? AND state='ACTIVE' AND deleted_at IS NULL",
          s.c,
          c.code,
        ),
      );
    for (const t of rows("proc_tc_templates"))
      put(
        "proc_tc_templates",
        t,
        s.one(
          "SELECT * FROM proc_tc_templates WHERE company_id=? AND order_type=? AND item_group=? AND project_id IS ? AND state='ACTIVE' AND deleted_at IS NULL",
          s.c,
          t.order_type,
          t.item_group,
          t.project_id,
        ),
      );
  },
});
