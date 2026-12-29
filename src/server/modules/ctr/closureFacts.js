// What is still open on a work order. The checklist and each department of the
// no-dues read the same facts; nobody types them.
import { check } from "../eng/validators.js";
import { store, today } from "../updates/store.js";
import {
  checklist,
  closureFlag as flag,
  closureOption,
  closureView,
} from "../../../shared/closure.js";
import { measurementTotal } from "./changeLines.js";
import { ncrOrder, partnerOrder } from "./debitWorking.js";
import { accounts, guarantees } from "./financeLedger.js";
import { noDues } from "./materialLedger.js";
import { issueRows } from "./materialIssues.js";
import { reasonsOf } from "./payCheck.js";
import { itemsOf } from "./openingOrders.js";
import { ctrScope } from "./service.js";
import { ctrOption } from "./values.js";
import { party } from "./workOrders.js";
export const papers = "ctr_closures",
  dead = "'REJECTED','CANCELLED','WITHDRAWN'";
const units = (milli) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
export function orderScope(d, a, id, right = closureView) {
  check(a?.userId, 401, "Sign in required");
  const s = store(d, a),
    o = s.one(
      "SELECT * FROM ctr_work_orders WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
      s.c,
      String(id || ""),
      String(id || ""),
    );
  check(o, 404, "Work order not found");
  const g = ctrScope(d, a, o.project_id, right, flag);
  return { ...g, o, firm: party(g, o.subcontractor_id), day: today(d) };
}
export const switchedOn = (g) => ctrOption(g.s, g.projectId, closureOption);
export const paperOf = (g, kind) =>
  g.s.one(
    `SELECT * FROM ctr_closures WHERE company_id=? AND work_order_id=? AND kind=? AND deleted_at IS NULL AND state NOT IN (${dead}) ORDER BY created_at DESC LIMIT 1`,
    g.s.c,
    g.o.id,
    kind,
  );
const list = (g, sql, ...args) => g.s.all(sql, g.s.c, g.o.id, ...args);
const measurements = (g) =>
  list(
    g,
    `SELECT id,reference,state FROM ctr_measurements WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL AND state NOT IN ('APPROVED','BILLED',${dead}) ORDER BY reference`,
  ).map((m) => ({
    id: m.id,
    reference: m.reference,
    words: "Not approved",
  }));
// Approved work that no bill holds. Work held by an NCR is part of it.
export const unbilled = (g, billId = "") =>
  g.s
    .all(
      `SELECT m.id,l.id line_id,m.reference,l.description,l.unit,l.quantity_milli,l.amount_paise,l.correction_of,l.balance_of,x.qty FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id
     LEFT JOIN (SELECT b.measurement_id,b.work_order_item_id,sum(abs(b.quantity_milli)) qty FROM ctr_bill_lines b JOIN ctr_bills h ON h.id=b.bill_id WHERE h.id<>? AND h.state NOT IN (${dead}) AND h.deleted_at IS NULL AND b.deleted_at IS NULL GROUP BY b.measurement_id,b.work_order_item_id) x
      ON x.measurement_id=m.id AND x.work_order_item_id=l.work_order_item_id
     WHERE m.company_id=? AND m.work_order_id=? AND m.state IN ('APPROVED','BILLED') AND m.deleted_at IS NULL AND l.deleted_at IS NULL
      AND (l.quantity_milli>coalesce(x.qty,0) OR (l.balance_of IS NOT NULL AND x.qty IS NULL)) ORDER BY m.reference,l.position`,
      billId,
      g.s.c,
      g.o.id,
    )
    .map((l) => {
      const left = l.quantity_milli - (l.qty ?? 0),
        amount =
          l.quantity_milli > 0
            ? Math.round((l.amount_paise * left) / l.quantity_milli)
            : l.amount_paise;
      return {
        id: l.id,
        lineId: l.line_id,
        reference: l.reference,
        words: l.description,
        amountPaise: l.correction_of ? -amount : amount,
      };
    });
const noteWords = {
  DRAFT: "Draft",
  SENT: "Waiting for the answer",
  SUBMITTED: "Waiting for a decision",
};
export const openNotes = (g) =>
  list(
    g,
    "SELECT id,reference,state,answer,amount_paise FROM ctr_debit_notes WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL AND state IN ('DRAFT','SENT','SUBMITTED') ORDER BY reference",
  ).map((n) => ({
    id: n.id,
    reference: n.reference,
    words: n.answer === "DISPUTED" ? "Disputed" : noteWords[n.state],
    amountPaise: n.amount_paise,
  }));
// The material that the last account left with the subcontractor, what was
// given after it, and an account that is not decided.
function material(g) {
  const undecided = list(
      g,
      `SELECT id,reference,state,bill_id,recovery_paise FROM ctr_material_accounts WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL AND state NOT IN (${dead}) AND (state<>'APPROVED' OR (recovery_paise>0 AND bill_id IS NULL)) ORDER BY reference`,
    ).map((a) => ({
      id: a.id,
      reference: a.reference,
      words:
        a.state === "APPROVED" ? "Not taken on a bill yet" : "Not approved",
      ...(a.state === "APPROVED" && { amountPaise: a.recovery_paise }),
    })),
    issues = issueRows(g);
  const held = list(
    g,
    "SELECT * FROM ctr_wo_free_issue WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL ORDER BY name",
  ).flatMap((f) => {
    const last = g.s.one(
        "SELECT l.in_hand_milli,l.due_milli,a.period_to FROM ctr_material_account_lines l JOIN ctr_material_accounts a ON a.id=l.account_id WHERE l.free_issue_id=? AND a.state='APPROVED' AND a.deleted_at IS NULL AND l.deleted_at IS NULL ORDER BY a.period_to DESC LIMIT 1",
        f.id,
      ),
      before = last
        ? last.in_hand_milli + (last.due_milli || 0)
        : Math.max(0, f.issued_milli - f.accounted_milli),
      after = issues
        .filter(
          (l) =>
            l.itemId === f.item_id &&
            !l.returnable &&
            (!last || l.day > last.period_to),
        )
        .reduce((n, l) => n + l.quantity - l.returned, 0),
      left = before + after;
    return left > 0
      ? [
          {
            reference: f.name,
            words: units(left) + " " + f.unit + " to account for",
            key: "{n} to account for",
            n: units(left) + " " + f.unit,
          },
        ]
      : [];
  });
  return [...undecided, ...held];
}
const recovered = (g) =>
  list(
    g,
    "SELECT DISTINCT b.reference FROM ctr_material_accounts a JOIN ctr_bills b ON b.id=a.bill_id WHERE a.company_id=? AND a.work_order_id=? AND a.state='APPROVED' AND a.recovery_paise>0 AND a.deleted_at IS NULL AND b.deleted_at IS NULL ORDER BY b.reference DESC LIMIT 1",
  )[0]?.reference;
const pending = (g, tools) =>
  issueRows(g)
    .filter((l) => l.pending > 0 && !!l.returnable === tools)
    .map((l) => ({
      id: l.id,
      reference: l.reference,
      words:
        (g.s.find("mdm_items", l.itemId)?.name ?? "") +
        " " +
        units(l.pending) +
        " " +
        l.unit,
    }));
const closedNcr = ["CLOSED", "CONCESSION_APPROVED"];
export function openNcrs(g) {
  const rows = new Map();
  for (const n of g.s.all(
    "SELECT * FROM qa_ncrs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY reference",
    g.s.c,
    g.projectId,
  )) {
    if (closedNcr.includes(n.status)) continue;
    const own =
      ncrOrder(g, n)?.id === g.o.id ||
      // After the last order is closed its firm still owns the defect.
      (n.responsible_type === "SUBCONTRACTOR" &&
        !n.ctr_wo_item_id &&
        n.responsible_id === g.firm.partner_id &&
        !partnerOrder(g, n.responsible_id));
    if (own) rows.set(n.id, n);
  }
  for (const n of g.s.all(
    "SELECT n.* FROM ctr_jms_ncrs n JOIN ctr_measurement_lines l ON l.id=n.line_id JOIN ctr_work_order_items i ON i.id=l.work_order_item_id WHERE i.work_order_id=?",
    g.o.id,
  ))
    if (!closedNcr.includes(n.status)) rows.set(n.id, n);
  return [...rows.values()].map((n) => ({
    id: n.id,
    reference: n.reference,
    words: n.defect,
  }));
}
export const monthsMissing = (g) =>
  reasonsOf(g, g.firm)
    .filter((x) => x.month)
    .map((x) => ({ id: g.firm.id, reference: x.month, words: x.words }));
export const penalties = (g) =>
  g.s
    .all(
      "SELECT id,reference,finding FROM hse_observations WHERE company_id=? AND project_id=? AND responsible_id=? AND penalty_paise>0 AND coalesce(recovery_status,'PENDING')<>'POSTED' AND deleted_at IS NULL ORDER BY reference",
      g.s.c,
      g.projectId,
      g.firm.partner_id,
    )
    .map((x) => ({ id: x.id, reference: x.reference, words: x.finding }));
const toReturn = (g) =>
  guarantees(g)
    .filter(
      (b) =>
        b.purpose === "ADVANCE" &&
        !b.returned &&
        b.decision !== "Invoke approved",
    )
    .map((b) => ({
      id: b.id,
      reference: b.bank + " " + b.number,
      words: "To return",
      amountPaise: b.amount,
    }));
// The checklist: one row for each kind of thing that can be open.
export function openThings(g) {
  const { left } = accounts(g),
    found = {
      MEASUREMENTS: measurements(g),
      UNBILLED: unbilled(g),
      NOTES: openNotes(g),
      ADVANCE: left
        ? [
            {
              reference: g.o.reference,
              words: "Advance left",
              amountPaise: left,
            },
          ]
        : [],
      MATERIAL: [...material(g), ...pending(g, false)],
      TOOLS: pending(g, true),
      NCRS: openNcrs(g),
      LABOUR: monthsMissing(g),
      GUARANTEES: toReturn(g),
    };
  return Object.entries(checklist).map(([code, { label, path }]) => {
    const lines = found[code],
      amounts = lines.filter((l) => l.amountPaise != null),
      bill = code === "MATERIAL" && !lines.length && recovered(g);
    return {
      code,
      label,
      path,
      open: lines.length > 0,
      word: lines.length ? "Open" : "Clear",
      note: bill ? "Recovered on " + bill : "",
      count: lines.length,
      amountPaise: amounts.length
        ? amounts.reduce((n, l) => n + l.amountPaise, 0)
        : null,
      lines,
    };
  });
}
// What stops a department from confirming nil. An amount can still be named.
export function departmentFacts(g, code) {
  if (code === "SK") {
    const { remaining } = noDues(g);
    return [
      ...material(g),
      ...pending(g, false),
      ...remaining.map((name) => ({
        reference: name,
        words: "Final material reconciliation is missing",
      })),
    ];
  }
  if (code === "PMSUP") return pending(g, true);
  if (code === "HSEE") return penalties(g);
  if (code === "HRMGR") return monthsMissing(g);
  if (code === "QCE") return openNcrs(g);
  return code === "FIN" ? openNotes(g) : [];
}
export const finalSheet = (g) =>
  list(
    g,
    `SELECT * FROM ctr_measurements WHERE company_id=? AND work_order_id=? AND final=1 AND deleted_at IS NULL AND state NOT IN (${dead}) ORDER BY created_at DESC,reference DESC LIMIT 1`,
  )[0];
// Ordered and measured to date for each item, with the saving or the excess.
export const finalItems = (g) =>
  itemsOf(g.s, g.o.id).map((i) => {
    const final = i.certified_milli + measurementTotal(g, i.id),
      difference = final - i.quantity_milli;
    return {
      id: i.id,
      description: i.description,
      unit: i.unit,
      orderedMilli: i.quantity_milli,
      finalMilli: final,
      differenceMilli: difference,
      differencePaise: Math.round((difference * i.rate_paise) / 1000),
      word: difference > 0 ? "Excess" : difference < 0 ? "Saving" : "Same",
    };
  });
// A final measurement speaks for every item of the order.
export function checkFinal(g, words = "") {
  const items = finalItems(g),
    over = items.find((i) => i.differenceMilli > 0),
    none = items.filter((i) => i.finalMilli <= 0);
  check(
    !over,
    409,
    "The final quantity is above the order. Amend the work order first",
  );
  check(
    !none.length || (typeof words === "string" && words.trim().length >= 10),
    422,
    "Say why the items without a measurement were not done",
  );
}
