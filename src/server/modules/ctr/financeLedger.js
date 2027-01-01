import { can } from "../../platform/authz/index.js";
import { store, today, offset } from "../updates/store.js";
import { check } from "../eng/validators.js";
import { ctrScope, chooseProject } from "./service.js";
import { settingOf } from "./values.js";
import { pageBounds } from "./jmsPool.js";
export const flag = "ff.ctr.p1711",
  advance = "ctr.advance.view",
  retention = "ctr.retention.view",
  advTable = "ctr_advances",
  relTable = "ctr_retention_releases",
  bgTable = "ctr_sub_guarantees",
  partsTable = "ctr_defect_parts";
export const setting = (g, k) => settingOf(g.s, g.projectId, "ctr." + k);
export const percent = (n, bp) => Math.round((n * bp) / 10000);
export const days = (from, to) =>
  to ? Math.round((Date.parse(to) - Date.parse(from)) / 86400000) : null;
export const terms = (o) => JSON.parse(o.order_detail || "{}").terms || {};
export const role = (g, ...roles) =>
  g.actor.roles.some(
    (r) =>
      roles.includes(r.code) && (!r.projectId || r.projectId === g.projectId),
  );
export function endOfPeriod(from, months) {
  const d = new Date(from + "T00:00:00Z"),
    end = new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months + 1, 0),
    );
  const originalEnd = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  );
  if (originalEnd.getUTCDate() !== d.getUTCDate())
    end.setUTCDate(Math.min(d.getUTCDate(), end.getUTCDate()));
  return end.toISOString().slice(0, 10);
}
export function find(s, table, key) {
  return s.one(
    "SELECT * FROM " +
      table +
      " WHERE company_id=? AND deleted_at IS NULL AND (id=?" +
      ([bgTable, partsTable].includes(table) ? ")" : " OR reference=?)"),
    s.c,
    key || "",
    ...([bgTable, partsTable].includes(table) ? [] : [key || ""]),
  );
}
export function scope(d, a, right, orderId, table = null, id = null) {
  const s = store(d, a),
    paper = table ? find(s, table, id) : null;
  check(!table || paper, 404, "Record unavailable");
  const o = find(s, "ctr_work_orders", paper?.work_order_id || orderId);
  check(o, 422, "Choose a work order");
  const g = ctrScope(d, a, o.project_id, right, flag);
  check(!paper || paper.project_id === o.project_id, 403, "Wrong project");
  return { ...g, o, paper, day: today(d) };
}
export function accounts(g, excludeBillId = "") {
  const { o, s } = g;
  const values = s.one(
    `SELECT coalesce(sum(gross_paise),0) gross,max(approved_on) latest FROM ctr_bills WHERE work_order_id=? AND id<>? AND state='APPROVED' AND deleted_at IS NULL`,
    o.id,
    excludeBillId,
  );
  const adjustments = Object.fromEntries(
    s
      .all(
        `SELECT a.code,sum(a.amount_paise) n FROM ctr_bill_adjustments a JOIN ctr_bills b ON b.id=a.bill_id
 WHERE b.work_order_id=? AND b.id<>? AND b.state='APPROVED' AND a.deleted_at IS NULL AND b.deleted_at IS NULL GROUP BY a.code`,
        o.id,
        excludeBillId,
      )
      .map((x) => [x.code, x.n]),
  );
  const approved = s.one(
    "SELECT coalesce(sum(amount_paise),0) total FROM ctr_advances WHERE work_order_id=? AND state='APPROVED' AND deleted_at IS NULL",
    o.id,
  );
  const given = o.advance_paid_paise + approved.total,
    recovered = o.advance_recovered_paise + (adjustments.ADVANCE || 0);
  const opening = s.one(
    "SELECT coalesce(sum(certified_paise),0) n FROM ctr_work_order_items WHERE work_order_id=? AND deleted_at IS NULL",
    o.id,
  ).n;
  const certified = opening + values.gross;
  return {
    given,
    recovered,
    left: Math.max(0, given - recovered),
    certified,
    latest: values.latest,
    held: o.retention_held_paise + (adjustments.RETENTION || 0),
    security: o.security_held_paise + (adjustments.SECURITY || 0),
  };
}
// Historical certificates are imported at their actual recoveries. The threshold
// applies to new certificates, including the first one after an opening balance.
export function recoveryFor(g, gross, day, historical = false, final = false) {
  const { s, o } = g,
    // A reissued certificate must not count its own gross or deductions twice.
    totals = accounts(g, g.bill?.id),
    { left, certified } = totals;
  const records = s.all(
    "SELECT reference,amount_paise,approved_on FROM ctr_advances WHERE work_order_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY approved_on,id",
    o.id,
  );
  const full =
    !historical &&
    (final ||
      certified + gross >=
        percent(o.amount_paise, setting(g, "advance_full_by_pct")));
  const recovery = full
    ? left
    : Math.min(left, percent(gross, o.advance_recovery_bp));
  const bp = setting(g, "advance_interest_pct");
  let paid = totals.recovered,
    interest = 0;
  for (const x of [
    { amount_paise: o.advance_paid_paise, approved_on: o.advance_paid_on },
    ...records,
  ]) {
    const used = Math.min(paid, x.amount_paise);
    paid -= used;
    const from =
      [x.approved_on, totals.latest].filter(Boolean).sort().at(-1) || day;
    interest += Math.round(
      ((x.amount_paise - used) * bp * Math.max(0, days(from, day))) / 3650000,
    );
  }
  return {
    left,
    recovery,
    full,
    interest,
    bp,
    source: records.map((r) => r.reference).join(", ") || o.reference,
  };
}
export function outstanding(g) {
  const { s, o } = g;
  const ncr = !!s.one(
    `SELECT 1 FROM qa_ncrs n WHERE n.company_id=? AND n.project_id=? AND n.responsible_type='WORK_ORDER' AND n.responsible_id=? AND n.deleted_at IS NULL AND n.status NOT IN ('CLOSED','CONCESSION_APPROVED')
 UNION SELECT 1 FROM qa_ncrs n JOIN ctr_work_order_items i ON i.id=n.ctr_wo_item_id WHERE i.work_order_id=? AND n.deleted_at IS NULL AND n.status NOT IN ('CLOSED','CONCESSION_APPROVED')
 UNION SELECT 1 FROM qa_ncrs n WHERE n.work_order_id=? AND n.deleted_at IS NULL AND n.status NOT IN ('CLOSED','CONCESSION_APPROVED')
 UNION SELECT 1 FROM ctr_jms_ncrs n JOIN ctr_measurement_lines l ON l.id=n.line_id JOIN ctr_work_order_items i ON i.id=l.work_order_item_id WHERE i.work_order_id=? AND n.status NOT IN ('CLOSED','CONCESSION_APPROVED') LIMIT 1`,
    s.c,
    o.project_id,
    o.id,
    o.id,
    o.id,
    o.id,
  );
  const pending = (table, key) =>
    !!s.one(
      "SELECT 1 FROM " +
        table +
        " a WHERE work_order_id=? AND deleted_at IS NULL AND " +
        key +
        ">0 AND state NOT IN ('REJECTED','CANCELLED','WITHDRAWN') AND NOT EXISTS (SELECT 1 FROM ctr_bills b WHERE b.id=a.bill_id AND b.state='APPROVED' AND b.deleted_at IS NULL)",
      o.id,
    );
  return {
    ncr,
    material: pending("ctr_material_accounts", "recovery_paise"),
    debit: pending("ctr_debit_notes", "amount_paise"),
    advance: accounts(g).left > 0,
  };
}
export function guarantees(g) {
  const { s, o, day } = g,
    warn = setting(g, "bg_warn_days");
  return s
    .all(
      "SELECT * FROM ctr_sub_guarantees WHERE work_order_id=? AND deleted_at IS NULL ORDER BY valid_to DESC,id",
      o.id,
    )
    .map((r) => {
      const left = days(day, r.valid_to);
      return {
        id: r.id,
        version: r.version,
        bank: r.bank,
        number: "•••• " + r.last_four,
        purpose: r.purpose,
        validTo: r.valid_to,
        amount: r.amount_paise,
        checked: r.checked_on,
        days: left,
        word: r.returned_on
          ? "Returned"
          : left < 0
            ? "Expired"
            : left <= warn
              ? "Ends in " + left + " days"
              : "Valid",
        decision: r.decision,
        returned: r.returned_on,
        history: JSON.parse(r.history),
      };
    });
}
export function portions(g, kind = "RETENTION") {
  const { s, o, day } = g,
    t = terms(o),
    totals = accounts(g);
  const amount = kind === "SECURITY" ? totals.security : totals.held;
  const parts = s.all(
    "SELECT * FROM ctr_defect_parts WHERE work_order_id=? AND deleted_at IS NULL ORDER BY part",
    o.id,
  );
  const assigned = parts.reduce((n, r) => n + r.share_bp, 0);
  if (assigned < 10000)
    parts.push({
      id: null,
      part: "Work order",
      share_bp: 10000 - assigned,
      months: t.defectsMonths ?? 0,
      basis: t.defectsFrom || "Completion certificate",
      start_on: !parts.length ? o.closed_on : null,
      end_on: !parts.length ? o.retention_due_on : null,
    });
  const releases = s.all(
    "SELECT * FROM ctr_retention_releases WHERE work_order_id=? AND kind=? AND deleted_at IS NULL AND state NOT IN ('CANCELLED','REJECTED','WITHDRAWN')",
    o.id,
    kind,
  );
  let allocated = 0,
    share = 0;
  return parts.map((r) => {
    share += r.share_bp;
    const held = percent(amount, share) - allocated;
    allocated += held;
    const lines = releases.filter((x) => x.part_id === r.id),
      sum = (rows) => rows.reduce((n, l) => n + l.amount_paise, 0);
    const released = sum(lines.filter((l) => l.state === "APPROVED")),
      reserved = sum(lines.filter((l) => l.state !== "APPROVED"));
    const rule =
        o.retention_rule || t.retentionRule || "After the defects period",
      half = rule.startsWith("Half") ? Math.floor(held / 2) : 0;
    const due = half > released ? r.start_on : r.end_on,
      balance = held - released;
    const dueAmount =
      r.end_on && day >= r.end_on
        ? balance
        : r.start_on && day >= r.start_on
          ? Math.max(0, half - released)
          : 0;
    return {
      kind,
      part: r.part,
      partId: r.id,
      version: r.version,
      months: r.months,
      basis: r.basis,
      start: r.start_on,
      end: r.end_on,
      days: days(day, r.end_on),
      held,
      released,
      reserved,
      balance,
      available: Math.max(0, balance - reserved),
      due,
      dueAmount,
      next: dueAmount || (half > released ? half - released : balance),
      rule,
      extensions: JSON.parse(r.extensions || "[]"),
    };
  });
}
export function orderData(g) {
  const { s, o } = g,
    party = s.one(
      "SELECT c.name FROM ctr_subcontractors f JOIN mdm_catalog c ON c.id=f.partner_id WHERE f.id=?",
      o.subcontractor_id,
    );
  return {
    id: o.id,
    reference: o.reference,
    party: party.name,
    state: o.state,
    extensionMonths: terms(o).extensionMonths || 0,
    defectsFrom: terms(o).defectsFrom || "Completion certificate",
    value: o.amount_paise,
    ends: o.ends_on,
    rate: o.advance_recovery_bp,
    limits: {
      MOBILISATION: percent(o.amount_paise, o.advance_bp),
      MACHINERY: percent(o.amount_paise, terms(o).machineryAdvanceBp || 0),
      MATERIAL: percent(o.amount_paise, terms(o).materialAdvanceBp || 0),
    },
  };
}
export function register(d, r, page) {
  const isAdvance = ["advances", "sub-guarantees"].includes(page),
    right = isAdvance ? advance : retention;
  const { project, projects } = chooseProject(
      d,
      r.actor,
      r.query.projectId,
      right,
    ),
    g = ctrScope(d, r.actor, project, right, flag),
    { s } = g,
    day = today(d);
  const { limit, offset: skip } = pageBounds(r.query);
  const orders = s.all(
    "SELECT *,count(*) over() total FROM ctr_work_orders WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND state IN ('SUBMITTED','ISSUED','APPROVED','CLOSED') ORDER BY reference DESC LIMIT ? OFFSET ?",
    s.c,
    project,
    limit,
    skip,
  );
  const rows = orders.map((o) => {
    const scope = { ...g, o, day },
      totals = accounts(scope);
    const papers = s.all(
      "SELECT id,reference,kind,state,amount_paise amount FROM " +
        (isAdvance ? advTable : relTable) +
        " WHERE work_order_id=? AND deleted_at IS NULL ORDER BY reference DESC",
      o.id,
    );
    const parts = isAdvance
      ? []
      : [
          ...portions(scope),
          ...(totals.security ? portions(scope, "SECURITY") : []),
        ];
    return {
      ...orderData(scope),
      ...(isAdvance ? totals : {}),
      papers,
      guarantees: guarantees(scope),
      parts,
    };
  });
  const summary = s.one(
    `SELECT coalesce(sum(o.retention_held_paise),0)+
 (SELECT coalesce(sum(l.amount_paise),0) FROM ctr_bill_adjustments l JOIN ctr_bills b ON b.id=l.bill_id WHERE b.company_id=? AND b.project_id=? AND b.state='APPROVED' AND l.code='RETENTION' AND l.deleted_at IS NULL AND b.deleted_at IS NULL) held,
 (SELECT coalesce(sum(r.amount_paise),0) FROM ctr_retention_releases r WHERE r.company_id=? AND r.project_id=? AND r.state='APPROVED' AND r.kind='RETENTION' AND r.deleted_at IS NULL) released
 FROM ctr_work_orders o WHERE o.company_id=? AND o.project_id=? AND o.deleted_at IS NULL AND o.state IN ('SUBMITTED','APPROVED','ISSUED','CLOSED')`,
    s.c,
    project,
    s.c,
    project,
    s.c,
    project,
  );
  summary.balance = summary.held - summary.released;
  return {
    project,
    projects,
    summary,
    rows,
    limit,
    offset: skip,
    total: orders[0]?.total || 0,
    day,
    soon: offset(day, 30),
    create: can(
      r.actor,
      isAdvance ? "ctr.advance.create" : "ctr.retention.release",
      { projectId: project },
    ),
    finance: role(g, "ACCMGR"),
    pm: role(g, "PM"),
    director: role(g, "PD"),
    warn: setting(g, "bg_warn_days"),
    against: setting(g, "opt.retention_against_bg"),
    fullBy: setting(g, "advance_full_by_pct"),
    interest: setting(g, "advance_interest_pct"),
  };
}
