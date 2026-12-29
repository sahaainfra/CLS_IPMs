import {
  auditObjects,
  traceFlag,
  traceView,
} from "../../../shared/finTrace.js";
import { audit, mask } from "../../platform/audit/index.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { offset } from "../updates/store.js";
import { finScope } from "./access.js";
import { salaryFree } from "./salary.js";
// The edit log of the books: every change of a journal, of the masters that move
// a posting, and of a period, with the old and the new value. The platform writes
// it in the save itself. No option, flag or route stops that, and the database
// refuses every change of a line of the log.
const partnerRight = "mdm.partner.edit",
  tables = {
    journals: ["fin_journals", "fin_journal_lines"],
    accounts: [
      "fin_accounts",
      "fin_dimension_rules",
      "fin_cost_heads",
      "fin_cost_codes",
      "fin_category_mappings",
      "fin_wbs_costcode_rules",
    ],
    rules: ["fin_posting_rules", "fin_replays"],
    taxes: [
      "fin_gst_settings",
      "core_gst_items",
      "mdm_tax_terms",
      "mdm_tds_sections",
    ],
    banks: ["fin_bank_accounts"],
    partners: ["mdm_partner_banks", "mdm_partner_ids", "mdm_partner_changes"],
    periods: ["core_financial_years"],
    settings: ["fin_options", "fin_changes", "fin_change_items"],
  },
  rights = {
    banks: ["fin.bank.view"],
    partners: ["fin.bank.view", partnerRight],
  };
const standard = new Set([
  "id",
  "company_id",
  "created_at",
  "created_by",
  "updated_at",
  "updated_by",
  "version",
]);
const names = [
  "reference",
  "number",
  "code",
  "event_name",
  "year_code",
  "key",
  "partner_code",
  "record_key",
];
const read = (json) => {
  const row = JSON.parse(json ?? "null");
  return row && typeof row === "object" ? row : {};
};
// What changed between two rows. A sealed number shows only that it changed: its
// last four digits stand beside it.
function changed(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(
      (k) =>
        !standard.has(k) &&
        !k.endsWith("_sealed") &&
        JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null),
    )
    .map((field) => ({
      field,
      old: mask(before[field] ?? null, field),
      new: mask(after[field] ?? null, field),
    }));
}
const size = 100;
export function auditTrail(deps, a, q = {}) {
  const s = finScope(deps, a, traceView, traceFlag),
    open = Object.keys(auditObjects).filter(
      (o) => !rights[o] || rights[o].some((r) => can(a, r)),
    ),
    object = q.object || null,
    // The log is of the company, so the right in the whole company opens it.
    company = can(a, traceView, { projectId: null });
  check(company, 403, "Finance access denied");
  check(!object || Object.hasOwn(tables, object), 422, "Choose what to read");
  check(!object || open.includes(object), 403, "Finance access denied");
  check(
    (!q.from || date(q.from)) &&
      (!q.to || date(q.to)) &&
      (!q.from || !q.to || q.from <= q.to),
    422,
    "Choose the first and the last day",
  );
  const of = new Map(
      (object ? [object] : open).flatMap((o) => tables[o].map((t) => [t, o])),
    ),
    page = Math.max(1, Number.parseInt(q.page, 10) || 1),
    // A day of India begins at 18:30 of the day before in the log.
    starts = q.from ? offset(q.from, -1) + "T18:30:00" : "",
    ends = q.to ? q.to + "T18:30:00" : "9999",
    rows = s.all(
      `SELECT l.id,l.entity,l.record_id,l.before_json,l.after_json,l.created_at,l.created_by,l.channel,l.ip,l.device,k.action,k.seq,u.name FROM core_audit l
       LEFT JOIN core_audit_chain k ON k.audit_id=l.id LEFT JOIN iam_users u ON u.company_id=l.company_id AND u.id=l.created_by
       WHERE l.company_id=? AND l.entity IN (SELECT value FROM json_each(?)) AND l.created_at>=? AND l.created_at<? AND (? IS NULL OR l.record_id=?)
       ORDER BY l.created_at DESC,k.seq DESC LIMIT ? OFFSET ?`,
      s.c,
      JSON.stringify([...of.keys()]),
      starts,
      ends,
      q.id ?? null,
      q.id ?? null,
      size + 1,
      (page - 1) * size,
    );
  return {
    // It is said, not chosen: there is no switch.
    on: true,
    objects: open,
    from: q.from || null,
    to: q.to || null,
    page,
    more: rows.length > size,
    rows: rows.slice(0, size).map((r) => {
      const before = read(r.before_json),
        after = read(r.after_json),
        row = { ...before, ...after },
        module = r.entity === "fin_journals" ? row.module : payLine(row),
        free = salaryFree(a, module, row.project_id ?? null);
      return {
        id: r.id,
        seq: r.seq,
        at: r.created_at,
        who: r.name ?? r.created_by,
        object: of.get(r.entity),
        table: r.entity,
        record: r.record_id,
        no: names.map((k) => row[k]).find(Boolean) ?? null,
        action: r.action,
        channel: r.channel,
        ip: r.ip,
        device: r.device,
        changes: free
          ? changed(before, after)
          : changed(before, after).filter(
              (c) =>
                !/_paise$|employee|partner|narration|source_no/.test(c.field),
            ),
      };
    }),
  };
}
const payLine = (row) =>
  String(row.event_name ?? "").startsWith("pay.") ? "pay" : "fin";
/** A try to change or delete a posted journal. It changes nothing and stays in
 * the log. */
export function refuseJournal(deps, a, id, method) {
  const s = finScope(deps, a, traceView, traceFlag),
    j = s.find("fin_journals", String(id));
  check(j, 404, "Journal not found");
  audit(deps.db)(a, {
    entity: "fin_journals",
    entityId: j.id,
    action: method === "DELETE" ? "delete refused" : "change refused",
    before: { number: j.number, project_id: j.project_id, module: j.module },
    after: {
      number: j.number,
      project_id: j.project_id,
      module: j.module,
      tried: method,
    },
  });
  check(false, 409, "A posted journal is never changed. Reverse it");
}
