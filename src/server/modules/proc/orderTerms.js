import { createHash } from "node:crypto";
import {
  blanksOf,
  clauseWord,
  fillText,
  itemGroups,
  numberClauses,
  orderTermsEdit,
  ownText,
  percent,
  placeholders,
  termCategories,
} from "../../../shared/orderTerms.js";
import {
  orderCreate,
  orderFlag,
  orderView,
  priceBases,
} from "../../../shared/procurement.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { atomic, instant } from "../updates/store.js";
import { orderLines } from "./gate.js";
import { changing, openRevision, titleOf } from "./orderRevisions.js";
import { orderScope } from "./orders.js";
import { categoryOf, usualCredit } from "./rfqs.js";
import {
  byCode,
  checkBlanks,
  clausesOf,
  inUse,
  libraryNo,
  readValues,
  templateFor,
  templatesInUse,
  termsOn,
} from "./terms.js";
import { acceptanceOf } from "./vendorLinks.js";
// The terms of one order. Its clauses are copied when it is made, so a later
// version of the library changes nothing on it.
const editable = ["DRAFT", "RETURNED"],
  table = "proc_po_tc",
  // The blanks whose value stands on the head of the order.
  held = ["creditDays", "ldPctPerWeek", "ldCapPct", "warrantyMonths"];
export const rowsOf = (g, orderId, revisionId = null) =>
  g.s.all(
    `SELECT * FROM ${table} WHERE company_id=? AND order_id=? AND revision_id IS ? AND deleted_at IS NULL ORDER BY position,rowid`,
    g.s.c,
    orderId,
    revisionId,
  );
// The terms in force: those of the last approved amendment that has terms.
export function termsInForce(g, order) {
  const last = g.s.one(
    `SELECT t.revision_id id FROM ${table} t JOIN proc_order_revisions r ON r.id=t.revision_id
     WHERE t.company_id=? AND t.order_id=? AND r.state='APPROVED' AND t.deleted_at IS NULL ORDER BY t.amendment_no DESC LIMIT 1`,
    g.s.c,
    order.id,
  );
  return rowsOf(g, order.id, last?.id ?? null);
}
const included = (rows) => rows.filter((r) => r.included);
// The template that fits every line, or the general one for an order of
// several groups.
export function groupOf(g, type, lines) {
  if (type === "HIRE") return "HIR";
  if (type === "SERVICE") return "SRV";
  const found = new Set(
    lines.map((l) => {
      const code = l.item_id ? categoryOf(g, l) : "";
      return Object.hasOwn(itemGroups, code) ? code : "GEN";
    }),
  );
  return found.size === 1 ? [...found][0] : "GEN";
}
const projectOf = (g) =>
  g.s.one(
    "SELECT name,place FROM proj_projects WHERE company_id=? AND code=?",
    g.s.c,
    g.projectId,
  );
// What the blanks say for this head, and what the vendor master and the
// template have where the order has less.
function valuesOf(g, order, head) {
  const project = projectOf(g),
    term =
      head.payment_term_id &&
      g.s.find("mdm_payment_terms", head.payment_term_id),
    template =
      order.tc_template_id &&
      g.s.find("proc_tc_templates", order.tc_template_id),
    own = {
      creditDays: term?.days ?? null,
      ldPctPerWeek: head.ld_week_bp ?? null,
      ldCapPct: head.ld_cap_bp ?? null,
      warrantyMonths: head.warranty_months ?? null,
    },
    standard = {
      creditDays: usualCredit(g)(order.vendor_id),
      ldPctPerWeek: template?.ld_week_bp ?? null,
      ldCapPct: template?.ld_cap_bp ?? null,
      warrantyMonths: template?.warranty_months ?? null,
    },
    less = held.filter(
      (k) => own[k] !== null && standard[k] !== null && own[k] < standard[k],
    );
  const words = (v) => ({
      ...v,
      ldPctPerWeek: percent(v.ldPctPerWeek),
      ldCapPct: percent(v.ldCapPct),
    }),
    now = {
      ...words(own),
      vendor: g.s.find("mdm_catalog", order.vendor_id).name,
      project: project.name,
      deliverySite: [project.name, project.place].filter(Boolean).join(", "),
      priceBasis: priceBases[head.price_basis] ?? null,
      poNo: order.reference,
    },
    better = words(standard);
  return {
    own,
    standard,
    less,
    now,
    usual: { ...now, ...Object.fromEntries(less.map((k) => [k, better[k]])) },
  };
}
// Writes the words of every clause again from the head of the order. The head
// and the clauses then never say two different things.
export function refreshTerms(g, order, head, rows) {
  if (!rows.length) return rows;
  const { now, usual, less } = valuesOf(g, order, head);
  return rows.map((r) => {
    const clause = r.clause_id && g.s.find("proc_tc_clauses", r.clause_id),
      next = {
        printed: fillText(r.text, now),
        standard: clause ? fillText(clause.text, usual) : null,
        deviation: !r.included
          ? null
          : r.source === "OWN"
            ? "OWN"
            : r.edited
              ? "EDITED"
              : blanksOf(r.text).some((k) => less.includes(k))
                ? "VALUE"
                : null,
      };
    if (Object.entries(next).every(([k, v]) => r[k] === v)) return r;
    g.s.save(table, next, r);
    return g.s.find(table, r.id);
  });
}
// Copies the terms into a new order: what the vendor quoted on, or the
// template of the order type, the item group and the project.
export function startTerms(g, order, { template, rfq, exceptions = [] } = {}) {
  if (!termsOn(g.deps, g.s.c)) return;
  const asked = rfq?.terms_json ? JSON.parse(rfq.terms_json) : null,
    chosen =
      template ??
      (asked && g.s.find("proc_tc_templates", asked.templateId)) ??
      templateFor(
        g.s,
        order.type,
        groupOf(g, order.type, orderLines(g, order.id)),
        g.projectId,
      );
  if (!chosen) return;
  const clauses = asked && !template ? asked.clauses : snapshot(g, chosen);
  g.s.save(
    "proc_orders",
    {
      tc_template_id: chosen.id,
      tc_library_no: asked && !template ? asked.libraryNo : libraryNo(g.s),
      ld_week_bp: chosen.ld_week_bp,
      ld_cap_bp: chosen.ld_cap_bp,
      warranty_months: chosen.warranty_months,
    },
    g.s.find("proc_orders", order.id),
  );
  const vendor = g.s.find("mdm_catalog", order.vendor_id).name;
  clauses.forEach(({ clauseId, on }, position) => {
    const c = g.s.find("proc_tc_clauses", clauseId),
      exception = exceptions.find((x) => x.clause_code === c.code);
    g.s.save(table, {
      ...columnsOf(g, order, c),
      position,
      included: on || exception ? 1 : 0,
      source: "TEMPLATE",
      ...(exception && {
        edited: 1,
        text: c.text + "\n" + exceptionWords + " " + exception.words,
        reason: "Exception in the quotation of " + vendor,
      }),
    });
  });
  const now = g.s.find("proc_orders", order.id);
  refreshTerms(g, now, now, rowsOf(g, now.id));
}
const exceptionWords = "Exception of the vendor:";
// The clauses of a template with the revisions in use now.
export function snapshot(g, template) {
  const active = byCode(inUse(g.s));
  return clausesOf(g.s, template.id).flatMap((r) => {
    const c = active.get(r.clause_code);
    return c ? [{ clauseId: c.id, on: !!r.starts_on || !!c.mandatory }] : [];
  });
}
const columnsOf = (g, order, c) => ({
  project_id: g.projectId,
  order_id: order.id,
  clause_id: c.id,
  clause_code: c.code,
  clause_revision: c.revision,
  category: c.category,
  title: c.title,
  mandatory: c.mandatory,
  text: c.text,
  printed: c.text,
});
// The terms of an amendment start as those in force.
export function copyTerms(g, order, revision) {
  if (!termsOn(g.deps, g.s.c)) return;
  for (const r of termsInForce(g, order)) {
    const {
      id,
      company_id,
      created_at,
      created_by,
      updated_at,
      updated_by,
      version,
      ...fields
    } = r;
    g.s.save(table, {
      ...fields,
      revision_id: revision.id,
      amendment_no: revision.rev_no,
    });
  }
}
const missingOf = (rows) =>
  numberClauses(rows).flatMap((group) =>
    group.clauses
      .filter((c) => c.included && blanksOf(c.printed).length)
      .map((c) => ({
        id: c.id,
        no: c.no,
        title: c.title,
        blanks: blanksOf(c.printed).map((k) => placeholders[k] ?? k),
      })),
  );
export function mustHaveValues(rows) {
  const [first] = missingOf(rows);
  check(
    !first,
    422,
    first &&
      "Clause " +
        first.no +
        " " +
        first.title +
        " needs a value: " +
        first.blanks.join(", "),
  );
}
// The changes that an approver decides: for an amendment those that the order
// in force does not have.
export function openDeviations(rows, before = []) {
  const known = new Map(before.map((r) => [r.clause_code, r]));
  return included(rows).filter((r) => {
    const was = known.get(r.clause_code);
    return (
      r.deviation && !(was?.deviation && was.included && was.printed === r.printed)
    );
  });
}
// The clauses that an approver has to read, for the card of the approval.
export function cardTerms(g, order, revision = null) {
  if (!termsOn(g.deps, g.s.c)) return {};
  const changed = openDeviations(
    rowsOf(g, order.id, revision?.id ?? null),
    revision ? termsInForce(g, order) : [],
  );
  return changed.length ? { changedTerms: changed.map((r) => r.title) } : {};
}
// What the approval matrix reads. A value, like shorter credit, is a change of
// the terms; the text of a clause also names its category.
export function termsContext(g, order, revision = null) {
  if (!termsOn(g.deps, g.s.c)) return {};
  const rows = rowsOf(g, order.id, revision?.id ?? null),
    changed = openDeviations(rows, revision ? termsInForce(g, order) : []);
  return {
    termsDeviation: changed.length > 0,
    termCategories: [
      ...new Set(
        changed.filter((r) => r.deviation !== "VALUE").map((r) => r.category),
      ),
    ],
  };
}
// The words that approvers sign for. An older order has none here.
export const signedTerms = (g, orderId, revisionId = null) => {
  const rows = included(rowsOf(g, orderId, revisionId));
  return rows.length
    ? [rows.map((r) => [r.clause_code, r.title, r.printed])]
    : [];
};
const same = (a, b) =>
  !!a &&
  !!b &&
  a.included === b.included &&
  a.printed === b.printed &&
  a.title === b.title;
// Clause by clause: what an amendment changes.
export function changedTerms(before, after) {
  const was = new Map(before.map((r) => [r.clause_code, r])),
    now = new Map(after.map((r) => [r.clause_code, r])),
    numbers = (rows) =>
      new Map(
        numberClauses(rows).flatMap((x) => x.clauses.map((c) => [c.id, c.no])),
      ),
    [oldNo, newNo] = [numbers(before), numbers(after)];
  return [...new Set([...was.keys(), ...now.keys()])].flatMap((code) => {
    const a = was.get(code),
      b = now.get(code);
    if (same(a, b) || (!a?.included && !b?.included)) return [];
    return [
      {
        code,
        no: (b && newNo.get(b.id)) ?? (a && oldNo.get(a.id)) ?? null,
        title: (b ?? a).title,
        kind: !a?.included ? "Added" : !b?.included ? "Removed" : "Changed",
        before: a?.included ? a.printed : null,
        after: b?.included ? b.printed : null,
        reason: b?.reason ?? null,
      },
    ];
  });
}
export const termsHash = (rows) =>
  createHash("sha256")
    .update(
      JSON.stringify(
        numberClauses(included(rows)).flatMap((x) =>
          x.clauses.map((c) => [c.no, c.title, c.printed]),
        ),
      ),
    )
    .digest("hex");
// The order, or its open amendment, with the head that its clauses read.
function current(g, order) {
  const revision = openRevision(g, order.id),
    amending = revision?.kind === "AMEND" ? revision : null;
  return amending
    ? { revision: amending, head: JSON.parse(amending.data).head }
    : { revision: null, head: order };
}
const deviationOut = (r) => ({
  id: r.id,
  no: r.no,
  code: r.clause_code,
  category: r.category,
  title: r.title,
  kind: r.deviation,
  word: clauseWord(r),
  standard: r.standard,
  text: r.printed,
  reason: r.reason,
});
const numbered = (rows) =>
  numberClauses(rows).flatMap((group) => group.clauses);
function readScope(deps, actor, id) {
  const found = orderScope(deps, actor, id, orderView);
  check(termsOn(deps, actor.companyId), 404, "Page unavailable");
  return found;
}
// Who decides the change is read from the approval matrix, never from here.
function decidedBy(g, order, revision) {
  const context = termsContext(g, order, revision);
  return context.termsDeviation
    ? workflow(g.deps).deciders(g.actor, {
        chain: (revision ?? order).route,
        projectId: g.projectId,
        maker: (revision ?? order).created_by,
        fields: ["termsDeviation", "termCategories"],
        context,
      })
    : [];
}
// The rows that a reader of the page sees, and the document they belong to.
function shownRows(g, order, amendment) {
  if (["0", "inforce"].includes(String(amendment ?? "")))
    return { rows: termsInForce(g, order), revision: null, head: order };
  const now = current(g, order);
  if (!now.revision)
    return { rows: termsInForce(g, order), revision: null, head: order };
  return { ...now, rows: rowsOf(g, order.id, now.revision.id) };
}
export function orderDeviations(deps, actor, id) {
  const { g, order } = readScope(deps, actor, id),
    { rows, revision } = shownRows(g, order),
    open = new Set(
      openDeviations(rows, revision ? termsInForce(g, order) : []).map(
        (r) => r.id,
      ),
    );
  return {
    word: open.size ? "Terms deviation" : "All terms standard",
    deviations: numbered(rows)
      .filter((r) => open.has(r.id))
      .map(deviationOut),
    needs: decidedBy(g, order, revision),
  };
}
// In a few figures, for the page of the order.
export function termsSummary(g, order) {
  if (!termsOn(g.deps, g.s.c)) return null;
  const { rows, revision } = shownRows(g, order);
  if (!rows.length) return null;
  return {
    clauses: included(rows).length,
    deviations: openDeviations(rows, revision ? termsInForce(g, order) : [])
      .length,
    missing: missingOf(rows).length,
    acceptance: acceptanceOf(g, order, termsInForce(g, order)),
  };
}
export function orderTerms(deps, actor, id, { amendment } = {}) {
  const { g, order } = readScope(deps, actor, id),
    { rows, revision, head } = shownRows(g, order, amendment),
    force = revision ? termsInForce(g, order) : [],
    { own, standard } = valuesOf(g, order, head),
    template =
      order.tc_template_id &&
      g.s.find("proc_tc_templates", order.tc_template_id),
    may = can(actor, orderTermsEdit, { projectId: g.projectId }),
    edit =
      may &&
      (revision
        ? editable.includes(revision.state) && revision.created_by === g.s.me
        : editable.includes(order.state) && order.created_by === g.s.me),
    open = new Set(openDeviations(rows, force).map((r) => r.id)),
    term =
      head.payment_term_id &&
      g.s.find("mdm_payment_terms", head.payment_term_id);
  return {
    id: order.id,
    reference: order.reference,
    type: order.type,
    project: order.project_id,
    projectName: projectOf(g).name,
    vendor: g.s.find("mdm_catalog", order.vendor_id).name,
    state: order.state,
    version: (revision ?? order).version,
    amendment: revision && {
      title: titleOf(revision),
      revNo: revision.rev_no,
      state: revision.state,
    },
    template: template && { id: template.id, name: template.name },
    libraryNo: order.tc_library_no,
    canEdit: edit,
    canSend:
      order.state === "ISSUED" &&
      can(actor, orderCreate, { projectId: g.projectId }),
    hasTerms: rows.length > 0,
    // An order of before the library keeps its own text.
    oldText: rows.length ? null : order.terms,
    templates:
      edit && !rows.length && !revision
        ? templatesInUse(g.s)
            .filter(
              (t) =>
                t.order_type === order.type &&
                [null, g.projectId].includes(t.project_id),
            )
            .map((t) => ({ id: t.id, name: t.name }))
        : [],
    values: {
      paymentTerm: term?.name ?? null,
      creditDays: own.creditDays,
      ldWeekBp: own.ldPctPerWeek,
      ldCapBp: own.ldCapPct,
      warrantyMonths: own.warrantyMonths,
      standard: {
        creditDays: standard.creditDays,
        ldWeekBp: standard.ldPctPerWeek,
        ldCapBp: standard.ldCapPct,
        warrantyMonths: standard.warrantyMonths,
      },
    },
    groups: numberClauses(rows).map((x) => ({
      category: x.category,
      title: x.title,
      no: x.no,
      clauses: x.clauses.map((r) => ({
        id: r.id,
        version: r.version,
        code: r.clause_code,
        revision: r.clause_revision,
        no: r.no,
        title: r.title,
        text: r.text,
        printed: r.printed,
        standard: r.standard,
        word: clauseWord(r),
        mandatory: !!r.mandatory,
        included: !!r.included,
        source: r.source,
        edited: !!r.edited,
        reason: r.reason,
        deviation: open.has(r.id) ? r.deviation : null,
      })),
    })),
    counts: {
      included: included(rows).length,
      library: included(rows).filter((r) => r.source !== "OWN").length,
      own: included(rows).filter((r) => r.source === "OWN").length,
      off: rows.length - included(rows).length,
    },
    missing: missingOf(rows),
    deviations: numbered(rows)
      .filter((r) => open.has(r.id))
      .map(deviationOut),
    needs: decidedBy(g, order, revision),
    changes: revision ? changedTerms(force, rows) : [],
    acceptance: rows.length
      ? acceptanceOf(g, order, revision ? force : rows)
      : null,
    history: termsHistory(g, order),
  };
}
const reasonOf = (v) => {
  const t = typeof v === "string" ? v.trim() : "";
  check(
    t.length >= 10 && t.length <= 500,
    422,
    "Give the reason in 10 letters or more",
  );
  return t;
};
const textOf = (v) => {
  const t = typeof v === "string" ? v.trim() : "";
  check(
    t.length >= ownText && t.length <= 4000,
    422,
    "Write the clause in 20 letters or more",
  );
  checkBlanks(t);
  return t;
};
// The order while its maker writes it, or the open amendment of its maker.
function editing(deps, actor, id) {
  const found = orderScope(deps, actor, id, orderTermsEdit, orderFlag);
  check(termsOn(deps, actor.companyId), 404, "Page unavailable");
  if (["APPROVED", "ISSUED"].includes(found.order.state)) {
    const { g, order, rev } = changing(deps, actor, found.order.id);
    return { g, order, revision: rev, head: JSON.parse(rev.data).head };
  }
  check(
    found.order.created_by === found.g.s.me,
    403,
    "Only the person who made the order can change it",
  );
  check(
    editable.includes(found.order.state),
    409,
    "Only a draft or an order sent back can be changed",
  );
  return { ...found, revision: null, head: found.order };
}
// One change of the terms of an order: { action, version, ... }. `version` is
// that of the clause, or of the order for its values.
export function changeTerms(deps, actor, id, b) {
  const at = editing(deps, actor, id),
    { g, order, revision } = at,
    { s } = g;
  return atomic(deps.db, () => {
    const rows = rowsOf(g, order.id, revision?.id ?? null),
      act = Object.hasOwn(actions, b?.action ?? "") && actions[b.action];
    check(act, 422, "Choose what to change");
    if (b.action !== "template")
      check(rows.length, 409, "Choose a template first");
    const row = b.id ? rows.find((r) => r.id === b.id) : null;
    if (["switch", "edit", "restore", "remove"].includes(b.action)) {
      check(row, 404, "Clause unavailable");
      check(b.version === row.version, 409, "Record changed");
    }
    act({ ...at, rows, row, b, s });
    const now = s.find("proc_orders", order.id),
      head = revision
        ? JSON.parse(s.find("proc_order_revisions", revision.id).data).head
        : now;
    refreshTerms(g, now, head, rowsOf(g, order.id, revision?.id ?? null));
    return orderTerms(deps, actor, order.id);
  });
}
const actions = {
  switch({ row, b, s }) {
    const on = b.included === true;
    check(
      on || !row.mandatory,
      422,
      row.title + " is mandatory and stays on the order",
    );
    check(on !== !!row.included, 409, "Record changed");
    s.save(
      table,
      on
        ? { included: 1, reason: row.edited || row.source === "OWN" ? row.reason : null }
        : { included: 0, reason: reasonOf(b.reason) },
      row,
    );
  },
  add({ g, order, revision, rows, b, s }) {
    const c = inUse(s).find((x) => x.code === b.code);
    check(
      c && JSON.parse(c.applies_to).includes(order.type),
      422,
      "Choose a clause of the library for this kind of order",
    );
    check(
      !rows.some((r) => r.clause_code === c.code),
      409,
      "This clause is on the order already",
    );
    s.save(table, {
      ...columnsOf(g, order, c),
      revision_id: revision?.id ?? null,
      amendment_no: revision?.rev_no ?? 0,
      position: after(rows),
      source: "ADDED",
    });
  },
  own({ g, order, revision, rows, b, s }) {
    check(
      Object.hasOwn(termCategories, b.category ?? ""),
      422,
      "Choose a category",
    );
    const title = typeof b.title === "string" ? b.title.trim() : "",
      text = textOf(b.text),
      reason = reasonOf(b.reason);
    check(
      title.length >= 3 && title.length <= 120,
      422,
      "Write the title of the clause",
    );
    // The number of a removed clause is not used again on the same paper.
    const n = s.one(
      `SELECT count(*) n FROM ${table} WHERE company_id=? AND order_id=? AND source='OWN' AND revision_id IS ?`,
      s.c,
      order.id,
      revision?.id ?? null,
    ).n;
    let code = n + 1;
    while (rows.some((r) => r.clause_code === "OWN-" + code)) code++;
    s.save(table, {
      project_id: g.projectId,
      order_id: order.id,
      revision_id: revision?.id ?? null,
      amendment_no: revision?.rev_no ?? 0,
      clause_code: "OWN-" + code,
      category: b.category,
      title,
      text,
      printed: text,
      position: after(rows),
      source: "OWN",
      reason,
    });
  },
  edit({ row, b, s }) {
    const text = textOf(b.text),
      reason = reasonOf(b.reason);
    check(row.included, 409, "Switch the clause on first");
    const clause = row.clause_id && s.find("proc_tc_clauses", row.clause_id);
    if (!clause) {
      const title =
        typeof b.title === "string" && b.title.trim()
          ? b.title.trim()
          : row.title;
      check(
        title.length >= 3 && title.length <= 120,
        422,
        "Write the title of the clause",
      );
      return s.save(table, { text, printed: text, title, reason }, row);
    }
    // The value stays on the head of the order, so the text keeps its blank.
    const lost = blanksOf(clause.text).find(
      (k) => held.includes(k) && !blanksOf(text).includes(k),
    );
    check(
      !lost,
      422,
      lost &&
        "Keep {{" + lost + "}} in the text: the order holds " + placeholders[lost],
    );
    const edited = text === clause.text.trim() ? 0 : 1,
      next = edited ? text : clause.text;
    s.save(
      table,
      { text: next, printed: next, edited, reason: edited ? reason : null },
      row,
    );
  },
  restore({ row, s }) {
    check(row.edited, 409, "This clause has its standard text");
    const { text } = s.find("proc_tc_clauses", row.clause_id);
    s.save(
      table,
      {
        text,
        printed: text,
        edited: 0,
        reason: null,
      },
      row,
    );
  },
  remove({ g, row, s }) {
    check(
      row.source !== "TEMPLATE",
      422,
      "A clause of the template is switched off, not removed",
    );
    s.save(table, { deleted_at: instant(g.deps) }, row);
  },
  values({ order, revision, head, rows, b, s }) {
    const next = readValues(b),
      reason = reasonOf(b.reason);
    check(b.version === (revision ?? order).version, 409, "Record changed");
    const moved = Object.entries({
      ldPctPerWeek: "ld_week_bp",
      ldCapPct: "ld_cap_bp",
      warrantyMonths: "warranty_months",
    })
      .filter(([, k]) => (head[k] ?? null) !== next[k])
      .map(([blank]) => blank);
    check(moved.length, 422, "Nothing is changed");
    // The clauses that read the value keep the reason.
    for (const r of rows)
      if (!r.edited && blanksOf(r.text).some((k) => moved.includes(k)))
        s.save(table, { reason }, r);
    if (!revision) return s.save("proc_orders", next, order);
    const data = JSON.parse(revision.data);
    s.save(
      "proc_order_revisions",
      { data: JSON.stringify({ ...data, head: { ...data.head, ...next } }) },
      revision,
    );
  },
  template({ g, order, revision, rows, b, s }) {
    check(!revision && !rows.length, 409, "This order has its terms already");
    const template =
      valid(b.templateId) &&
      templatesInUse(s).find(
        (t) =>
          t.id === b.templateId &&
          t.order_type === order.type &&
          [null, g.projectId].includes(t.project_id),
      );
    check(template, 422, "Choose a template of this kind of order");
    startTerms(g, order, { template });
  },
};
const after = (rows) => 1 + Math.max(-1, ...rows.map((r) => r.position));
// Every change of the terms: who, when and why. It reads the audit trail.
function termsHistory(g, order) {
  const name = new Map(),
    who = (id) => {
      if (!name.has(id)) name.set(id, g.s.find("iam_users", id)?.name ?? null);
      return name.get(id);
    },
    seen = g.s.all(
      `SELECT a.created_at,a.created_by,a.before_json,a.after_json FROM core_audit a JOIN ${table} t ON t.id=a.record_id
       WHERE a.company_id=? AND a.entity='${table}' AND t.order_id=? ORDER BY a.created_at,a.rowid`,
      g.s.c,
      order.id,
    ),
    out = [];
  for (const a of seen) {
    const now = JSON.parse(a.after_json),
      was = a.before_json && JSON.parse(a.before_json),
      say = (words, more = {}) =>
        out.push({
          at: now.updated_at,
          by: who(a.created_by),
          amendmentNo: now.amendment_no,
          clause: now.title,
          words,
          reason: now.reason,
          ...more,
        });
    // The copy from the template, or from the order in force, is no change.
    if (!was) {
      if (now.edited && !now.revision_id) say("Exception of the vendor");
      else if (now.source === "ADDED" && !now.revision_id) say("Clause added");
      else if (now.source === "OWN" && !now.revision_id)
        say("Own clause added", { after: now.printed });
      else if (now.revision_id && now.created_at !== firstOf(seen, now))
        say(now.source === "OWN" ? "Own clause added" : "Clause added", {
          after: now.printed,
        });
      continue;
    }
    if (now.deleted_at && !was.deleted_at) say("Clause removed");
    else if (was.included !== now.included)
      say(now.included ? "Switched on" : "Switched off");
    else if (was.text !== now.text)
      say(now.edited || now.source === "OWN" ? "Text changed" : "Standard text again", {
        before: was.text,
        after: now.text,
      });
    else if (was.printed !== now.printed && !blanksOf(was.printed).length)
      say("Value changed", { before: was.printed, after: now.printed });
  }
  return out.reverse();
}
// When the rows of an amendment were copied.
const firstOf = (seen, row) =>
  seen
    .map((a) => JSON.parse(a.after_json))
    .find((r) => r.revision_id === row.revision_id)?.created_at;
// The clauses as the paper prints them. Only the office copy says which ones
// are not standard.
export function printedTerms(g, order, revisionId) {
  const rows =
    revisionId === undefined
      ? termsInForce(g, order)
      : rowsOf(g, order.id, revisionId);
  if (!termsOn(g.deps, g.s.c) || !included(rows).length) return null;
  const template = g.s.find("proc_tc_templates", order.tc_template_id);
  return {
    terms: numberClauses(included(rows)).map((x) => ({
      title: x.title,
      clauses: x.clauses.map((c) => ({
        title: c.title,
        text: c.printed,
        office:
          c.source === "OWN"
            ? "Own clause of this order"
            : c.edited
              ? "Edited for this order"
              : undefined,
      })),
    })),
    termsSource:
      "Terms: " + template.name + ", library version " + order.tc_library_no,
  };
}
