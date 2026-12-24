import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { instant, today } from "../updates/store.js";
import {
  changeType,
  coaView,
  compareRevisions,
  masterTypes,
} from "../../../shared/finance.js";
import { finScope } from "./access.js";
import { kinds, row } from "./kinds.js";
// The revisions of one finance master: Rev 0 is the record as first approved or
// as copied from the template, and every approved change after it is the next
// one. They are read from the approved change requests, which hold the old and
// the new values, so there is no second copy that could differ.
const tables = {
  ACCOUNT: ["fin_accounts"],
  COST_HEAD: ["fin_cost_heads"],
  COST_CODE: ["fin_cost_codes"],
  CATEGORY_MAPPING: ["fin_category_mappings", "category"],
  BANK_ACCOUNT: ["fin_bank_accounts"],
  GST_SETTING: ["fin_gst_settings", "gstin"],
  POSTING_RULE: ["fin_posting_rules", "event_name"],
  TDS_FORM: ["mdm_tds_forms"],
  PAYMENT_TERM: ["mdm_payment_terms"],
  CURRENCY: ["mdm_currencies"],
  BANK: ["mdm_banks", "ifsc"],
};
const typeOf = (kind) =>
  Object.values(masterTypes).find((t) => t.kinds.includes(kind));
const hide = (kind, values) =>
  values &&
  Object.fromEntries(
    Object.entries(values).filter(([k]) => !kinds[kind].hidden?.includes(k)),
  );
const approved = (s, list, key) =>
  s
    .all(
      `SELECT i.kind,i.old_values,i.new_values,i.rev_no,i.effective_from,c.id AS change,c.reference,c.title,c.reason,c.created_by,c.approved_at
 FROM fin_change_items i JOIN fin_changes c ON c.id=i.change_id WHERE i.company_id=? AND i.record_key=? AND i.kind IN (SELECT value FROM json_each(?))
 AND c.state='APPROVED' AND i.rev_no IS NOT NULL AND i.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY i.rev_no,i.position`,
      s.c,
      key,
      JSON.stringify(list),
    )
    .map((r) => ({
      ...r,
      before: JSON.parse(r.old_values ?? "null"),
      after: JSON.parse(r.new_values),
    }));
const ownDate = (values) => values?.effectiveFrom ?? null;
// A TDS section keeps each dated rate as a row. The rows that no request made
// are the first revisions of the section.
function datedRates(s, key, first) {
  const list = s
    .all(
      "SELECT * FROM mdm_tds_sections WHERE company_id=? AND code=? AND deleted_at IS NULL ORDER BY effective_from",
      s.c,
      key,
    )
    .map((r) => ({ values: kinds.TDS_SECTION.show(r), row: r }));
  if (!first) return list;
  const day = ownDate(first.after),
    older = first.before ? list.filter((r) => r.row.effective_from < day) : [];
  // A correction of the same day replaced the values of its row.
  if (first.before && ownDate(first.before) === day)
    older.push({
      values: first.before,
      row: list.find((r) => r.row.effective_from === day)?.row,
    });
  return older;
}
export function revisionsOf(s, kind, key) {
  const { kinds: list } = typeOf(kind),
    [main] = list,
    items = approved(s, list, key);
  const start = {};
  for (const k of list) {
    const own = items.filter((i) => i.kind === k);
    start[k] = own.length ? own[0].before : kinds[k].read(s, key) || null;
  }
  const revisions = [];
  const first = (values, r) =>
    revisions.push({
      no: revisions.length,
      values,
      effectiveFrom: ownDate(values[main]),
      approvedAt: r?.created_at ?? null,
      maker: r?.created_by ?? null,
      template: true,
    });
  if (main === "TDS_SECTION")
    for (const r of datedRates(s, key, items[0]))
      first({ [main]: r.values }, r.row);
  else if (start[main])
    first({ ...start }, row(s, tables[main][0], key, tables[main][1]));
  let values = { ...start };
  for (const change of Map.groupBy(items, (i) => i.change).values()) {
    for (const i of change) values = { ...values, [i.kind]: i.after };
    const [c] = change;
    revisions.push({
      no: revisions.length,
      values,
      effectiveFrom: c.effective_from,
      approvedAt: c.approved_at,
      maker: c.created_by,
      change: c.change,
      reference: c.reference,
      title: c.title,
      reason: c.reason,
    });
  }
  return revisions;
}
// The revision in force on a day. Before the first dated one, the first counts.
const inForce = (list, day) =>
  list.findLast((r) => !r.effectiveFrom || r.effectiveFrom <= day) ?? null;
// The values a posting or a budget of that day reads, with the revision.
export function valuesOn(s, kind, key, day) {
  const list = revisionsOf(s, kind, key),
    r = inForce(list, day);
  return {
    values: (r ?? list[0])?.values[kind] ?? null,
    revision: r?.no ?? null,
    startsOn: r ? null : (list[0]?.effectiveFrom ?? null),
  };
}
// The revision number and the first day of each record of an approved change. A
// revision never starts before the one it follows, nor before its approval.
export function stamps(deps, s, change, items) {
  const day = [change.effective_from ?? "", today(deps)].sort().at(-1);
  return {
    change: { effective_from: day, approved_at: instant(deps) },
    items: items.map((i) => {
      const list = typeOf(i.kind) ? revisionsOf(s, i.kind, i.key) : [];
      return {
        rev_no: list.length,
        effective_from:
          ownDate(i.after) ??
          [day, list.at(-1)?.effectiveFrom ?? ""].sort().at(-1),
      };
    }),
  };
}
export function checkStart(deps, s, day, items) {
  if (day === undefined || day === null || day === "") return null;
  check(
    valid(day) &&
      /^\d{4}-\d{2}-\d{2}$/.test(day) &&
      !Number.isNaN(Date.parse(day)) &&
      new Date(day).toISOString().startsWith(day) &&
      day >= today(deps),
    422,
    "The change starts today or later",
  );
  for (const i of items) {
    const last =
      typeOf(i.kind) && revisionsOf(s, i.kind, i.key).at(-1)?.effectiveFrom;
    check(
      !last || ownDate(i.after) || day >= last,
      422,
      "Rev in force of " +
        i.key +
        " starts on " +
        last +
        ". Choose a later day",
    );
  }
  return day;
}
// Lines that a cost code mapping moved to this code, per budget revision.
const movedLines = (s, a, code) =>
  s
    .all(
      `SELECT d.id,d.reference,d.revision,d.state,d.project_id AS project,p.name,count(*) AS lines FROM bud_documents d
 JOIN proj_projects p ON p.company_id=d.company_id AND p.code=d.project_id JOIN bud_lines l ON l.budget_id=d.id AND l.deleted_at IS NULL
 JOIN bud_lines o ON o.id=l.source_line_id WHERE d.company_id=? AND d.kind='BUDGET' AND d.reason_type='COST_CODE_MAPPING' AND d.deleted_at IS NULL
 AND d.state IN ('SUBMITTED','RETURNED','APPROVED') AND l.cost_code=? AND o.cost_code<>l.cost_code GROUP BY d.id,d.reference,d.revision,d.state,d.project_id,p.name ORDER BY d.project_id,d.revision`,
      s.c,
      code,
    )
    .filter((r) => can(a, coaView, { projectId: r.project }));
export function masterRevisions(deps, a, type, key) {
  const master = Object.hasOwn(masterTypes, String(type)) && masterTypes[type];
  check(master && valid(key), 404, "Finance master not found");
  const [main] = master.kinds;
  finScope(deps, a, coaView, "ff.mdm.p0605");
  const s = finScope(deps, a, master.right ?? coaView, kinds[main].flag);
  const list = revisionsOf(s, main, key);
  check(list.length, 404, "Finance master not found");
  const day = today(deps),
    now = inForce(list, day);
  const rows = list.map((r) => ({
    no: r.no,
    changeId: r.change ?? null,
    reference: r.reference ?? null,
    title: r.title ?? null,
    reason: r.template ? "Copied from the template" : r.reason,
    template: !!r.template,
    generatedBy: s.person(r.maker)?.name ?? null,
    approvedAt: r.approvedAt,
    effectiveFrom: r.effectiveFrom,
    state:
      r === now ? "IN_FORCE" : !now || r.no > now.no ? "COMING" : "REPLACED",
    approvers: r.change
      ? workflow(deps)
          .protocol(a, { docType: changeType, docId: r.change })
          .steps.filter((x) => x.state === "APPROVED")
          .map((x) => ({ name: x.by, step: x.label, at: x.at }))
      : [],
    values: Object.assign(
      {},
      ...master.kinds.map((k) => hide(k, r.values[k]) ?? {}),
    ),
  }));
  return {
    type,
    key,
    entity: master.entity,
    revisions: rows.map((r, i) => ({
      ...r,
      changes: i ? compareRevisions(rows[i - 1], r) : [],
    })),
    budgets: main === "COST_CODE" ? movedLines(s, a, key) : [],
  };
}
