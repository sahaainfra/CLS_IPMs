import {storesAdjustments} from "./materialClaims.js";
import {accounts,recoveryFor} from "./financeLedger.js";
import {releaseDay} from "./closure.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today } from "../updates/store.js";
import { ctrScope } from "./service.js";
import { pool, pageBounds } from "./jmsPool.js";
import { projectLines } from "./budgetComparison.js";
import { settingOf } from "./values.js";
import { taxLinesFor } from "./taxLines.js";
import { tax } from "./workTerms.js";
import { billVariation } from "./variation.js";
export const flag = "ff.ctr.p1710",
  view = "ctr.subbill.view",
  create = "ctr.subbill.create",
  type = "CTR_SUB_BILL";
const sum = (rows, key) => rows.reduce((n, l) => n + (l[key] ?? 0), 0);
const percent = (amount, bp) => Math.round((amount * bp) / 10000);
const setting = (g, k) => settingOf(g.s, g.projectId, "ctr." + k);
const whole = (n) => Number.isSafeInteger(n) && n >= 0;
const invalid =
  "A bill takes approved measurements or achieved milestones only";
export function compare(g, q = {}, internal = false) {
  const { s, projectId: p } = g;
  const enabled = !!setting(g, "opt.client_compare");
  if (!enabled && !internal) return { enabled, rows: [] };
  const { limit, offset } = pageBounds(q);
  const parts = s.all(
    "SELECT basis FROM proj_payment_parts WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    s.c,
    p,
  );
  const itemOnly =
    parts.length > 0 && parts.every((x) => x.basis === "BOQ item rate");
  const rows = s.all(
    `WITH sub AS (
 SELECT l.work_order_item_id id,sum(l.quantity_milli) qty,sum(l.amount_paise) amt
 FROM ctr_bill_lines l JOIN ctr_bills b ON b.id=l.bill_id WHERE b.company_id=? AND b.project_id=? AND b.state='APPROVED'
 AND b.deleted_at IS NULL AND l.deleted_at IS NULL AND b.id<>? GROUP BY l.work_order_item_id
 ),client AS (
 SELECT l.boq_line_id id,sum(l.certified_milli) qty,sum(l.amount_paise) amt FROM bill_client_lines l
 JOIN bill_client_bills b ON b.id=l.bill_id WHERE b.company_id=? AND b.project_id=? AND l.deleted_at IS NULL AND b.deleted_at IS NULL AND l.certified_milli IS NOT NULL GROUP BY l.boq_line_id
 ), mapped AS (
 SELECT i.id,i.wbs_code wbs,i.description,i.unit,i.boq_line_id explicitId,i.client_boq_code code,o.reference workOrder,
 f.id firmId,c.name party,coalesce(i.boq_line_id,(SELECT b.id FROM proj_boq_lines b JOIN proj_wbs w ON w.id=b.wbs_id JOIN proj_records r ON r.id=b.record_id WHERE b.company_id=i.company_id AND b.project_id=i.project_id AND w.code=i.wbs_code AND b.deleted_at IS NULL AND r.state='APPROVED' AND r.deleted_at IS NULL ORDER BY b.created_at DESC LIMIT 1)) boqId,
 i.certified_milli+coalesce(sub.qty,0) quantity,i.certified_paise+coalesce(sub.amt,0) amount
 FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id LEFT JOIN sub ON sub.id=i.id
 WHERE i.company_id=? AND i.project_id=? AND o.deleted_at IS NULL AND i.deleted_at IS NULL AND o.state IN ('APPROVED','ISSUED','CLOSED'))
 SELECT * FROM (SELECT m.*,b.unit clientUnit,b.item_code itemCode,client.qty clientQty,client.amt clientAmount,
 sum(m.quantity) over(partition by m.boqId,m.unit) subQty,sum(m.amount) over(partition by m.boqId) subAmount
 FROM mapped m LEFT JOIN proj_boq_lines b ON b.id=m.boqId LEFT JOIN client ON client.id=m.boqId WHERE (?='' OR m.boqId=?)) WHERE (?='' OR firmId=?)
 ORDER BY wbs,workOrder,id LIMIT ? OFFSET ?`,
    s.c,
    p,
    internal ? g.bill?.id || "" : "",
    s.c,
    p,
    s.c,
    p,
    q.boqItemId || "",
    q.boqItemId || "",
    q.subcontractorId || "",
    q.subcontractorId || "",
    internal || q.exportAll ? -1 : limit,
    internal ? 0 : offset,
  );
  for (const r of rows) {
    r.itemWise =
      !!r.boqId &&
      r.unit === r.clientUnit &&
      (itemOnly ||
        r.clientQty != null ||
        (!!r.explicitId && parts.some((x) => x.basis === "BOQ item rate")));
    r.margin = r.clientAmount == null ? null : r.clientAmount - r.subAmount;
    r.marginBp = r.clientAmount
      ? Math.round((r.margin * 10000) / r.clientAmount)
      : null;
    r.difference = r.itemWise ? r.subQty - (r.clientQty ?? 0) : null;
    r.word = !r.itemWise
      ? "Not item-wise: no back-to-back check"
      : r.clientQty == null
        ? "Not billed to the client yet"
        : r.difference > 0
          ? "Paid ahead of the client"
          : r.difference < 0
            ? "Behind"
            : "Same";
  }
  return { enabled, rows, limit, offset };
}
export function clientCompare(d, r) {
  return compare(ctrScope(d, r.actor, r.query.projectId, view, flag), {
    ...r.query,
    exportAll: r.exportAll,
  });
}
export function available(g) {
  const rows = [];
  let data;
  do {
    data = pool(
      g.deps,
      g.actor,
      { workOrderId: g.o.id, limit: 100, offset: rows.length },
      false,
      g.bill?.id || "",
    );
    rows.push(...data.rows);
  } while (rows.length < data.total && data.rows.length);
  return rows;
}
function work(g, b) {
  const { s, o, projectId: p } = g,
    ids = b.lineIds;
  check(
    Array.isArray(ids) &&
      // The last sheets can already be on a running bill.
      (ids.length || b.kind === "FINAL") &&
      ids.length <= 200 &&
      ids.every(valid) &&
      new Set(ids).size === ids.length,
    422,
    invalid,
  );
  const chosen = available(g).filter((x) => ids.includes(x.id));
  check(
    chosen.length === ids.length &&
      (b.kind !== "MILESTONE" || chosen.every((l) => l.milestone)) &&
      chosen.every((x) => Number.isSafeInteger(x.amount)),
    422,
    invalid,
  );
  const previous = s.all(
    `SELECT i.*,coalesce(sum(x.quantity_milli),0)+i.certified_milli prevQty,coalesce(sum(x.amount_paise),0)+i.certified_paise prevAmt
 FROM ctr_work_order_items i LEFT JOIN (SELECT l.* FROM ctr_bill_lines l JOIN ctr_bills b ON b.id=l.bill_id
 WHERE b.work_order_id=? AND b.id<>? AND b.state='APPROVED' AND b.deleted_at IS NULL AND l.deleted_at IS NULL) x ON x.work_order_item_id=i.id
 WHERE i.work_order_id=? AND i.deleted_at IS NULL GROUP BY i.id ORDER BY i.position`,
    o.id,
    g.bill?.id || "",
    o.id,
  );
  const comparison = compare(g, {}, true),
    budgets = projectLines(g),
    mode = setting(g, "back_to_back");
  const items = previous
    .filter((i) => chosen.some((l) => l.itemId === i.id))
    .map((i) => {
      const selected = chosen.filter((x) => x.itemId === i.id),
        amount = sum(selected, "amount"),
        quantity = sum(selected, "quantity");
      const c = comparison.rows.find((x) => x.id === i.id),
        budget = budgets.find((x) => x.items.some((y) => y.id === i.id));
      check(c, 422, "Check the work order mapping");
      const same = comparison.rows.filter(
        (x) => x.boqId === c.boqId && x.unit === c.unit,
      );
      const ahead =
        c.itemWise &&
        c.subQty +
          sum(
            chosen.filter((x) => same.some((y) => y.id === x.itemId)),
            "quantity",
          ) >
          (c.clientQty || 0);
      const word = !c.itemWise
        ? c.word
        : mode === "OFF"
          ? "Off"
          : ahead
            ? "Paid ahead of the client"
            : "Within client quantity";
      return {
        id: i.id,
        description: i.description,
        unit: i.unit,
        quantity,
        amount,
        rate: i.rate_paise,
        contract: i.quantity_milli,
        contractAmount: i.amount_paise,
        previous: i.prevQty,
        previousAmount: i.prevAmt,
        cumulative: i.prevQty + quantity,
        cumulativeAmount: i.prevAmt + amount,
        balance: i.amount_paise - i.prevAmt - amount,
        usedBp: i.amount_paise
          ? Math.round((10000 * (i.prevAmt + amount)) / i.amount_paise)
          : 0,
        wbs: i.wbs_code,
        code: i.client_boq_code || c.itemCode || i.wbs_code,
        budgetLine: i.budget_line_id,
        costCode: i.cost_code,
        commitment: i.event_id,
        budget: budget?.budgetPaise,
        budgetWord: budget?.word,
        comparison: comparison.enabled ? c : null,
        word,
        blocked: ahead && mode === "BLOCK",
      };
    });
  return { items, chosen, mode };
}
function adjustments(g, b, gross, day, historical) {
  const { s, o, firm, projectId: p, bill } = g;
  const rows = [],
    old = s.all(
      `SELECT a.code,sum(a.amount_paise) amount FROM ctr_bill_adjustments a JOIN ctr_bills b ON b.id=a.bill_id
 WHERE b.work_order_id=? AND b.state='APPROVED' AND b.id<>? AND a.deleted_at IS NULL AND b.deleted_at IS NULL GROUP BY a.code`,
      o.id,
      bill?.id || "",
    );
  const prior = Object.fromEntries(old.map((x) => [x.code, x.amount]));
  for (const [key, value] of Object.entries({
    RETENTION: o.retention_held_paise,
    SECURITY: o.security_held_paise,
    ADVANCE: o.advance_recovered_paise,
  }))
    prior[key] = (prior[key] || 0) + (value || 0);
  function add(code, name, amount, source = o.reference, extra = {}) {
    if (!amount && !extra.tax) return;
    check(whole(amount), 422, "Check deduction amount");
    const previous = prior[code] || 0;
    rows.push({
      code,
      name,
      amount,
      source,
      kind: "DEDUCT",
      previous,
      cumulative: previous + amount,
      ...extra,
    });
    prior[code] = previous + amount;
  }
  const last = s.one(
    "SELECT * FROM ctr_bills WHERE work_order_id=? AND state='APPROVED' AND id<>? AND deleted_at IS NULL ORDER BY running_no DESC LIMIT 1",
    o.id,
    bill?.id || "",
  );
  if (last?.carried_paise)
    add("CARRY", "Brought forward", last.carried_paise, last.reference, {
      sourceId: last.id,
    });
  add("RETENTION", "Retention", percent(gross, o.retention_bp), o.reference, {
    rateBp: o.retention_bp,
  });
  add(
    "SECURITY",
    "Security deposit",
    percent(gross, o.security_bp),
    o.reference,
    { rateBp: o.security_bp },
  );
  const {left,recovery,source:advanceSource,bp,interest,full}=recoveryFor(g,gross,day,historical,b.kind==="FINAL");
  add("ADVANCE","Advance recovery",recovery,advanceSource,{rateBp:full?null:o.advance_recovery_bp,left:left-recovery});
  add("INTEREST","Advance interest",interest,advanceSource,{rateBp:bp});
  const reserved = new Set(
    s
      .all(
        `SELECT a.source_id FROM ctr_bill_adjustments a JOIN ctr_bills b ON b.id=a.bill_id WHERE b.company_id=? AND b.project_id=? AND b.id<>? AND b.state NOT IN ('CANCELLED','WITHDRAWN','REJECTED') AND b.deleted_at IS NULL AND a.deleted_at IS NULL AND a.source_id IS NOT NULL`,
        s.c,
        p,
        bill?.id || "",
      )
      .map((x) => x.source_id),
  );
  const source = (table) =>
    s
      .all(
        "SELECT * FROM " +
          table +
          " WHERE work_order_id=? AND state='APPROVED' AND deleted_at IS NULL AND (bill_id IS NULL OR bill_id=?) ORDER BY reference",
        o.id,
        bill?.id || "",
      )
      .filter((x) => !reserved.has(x.id));
  storesAdjustments(g,reserved,add);
  for (const x of source("ctr_material_accounts")) {
    const proof = s.all(
      `SELECT l.excess_milli,l.rate_paise,f.item_id itemId,f.name,f.wbs_code,f.unit FROM ctr_material_account_lines l JOIN ctr_wo_free_issue f ON f.id=l.free_issue_id WHERE l.account_id=? AND l.deleted_at IS NULL`,
      x.id,
    );
    for (const l of proof)
      l.cost = Math.round((l.excess_milli * l.rate_paise) / 1000);
    add("MATERIAL", "Free-issue excess", x.recovery_paise, x.reference, {
      sourceId: x.id,
      proof,
      cost: proof.reduce(
        (n, l) => n + Math.round((l.excess_milli * l.rate_paise) / 1000),
        0,
      ),
    });
  }
  for (const l of s.all(
    `SELECT i.*,h.reference,h.id slipId,c.handling_bp FROM inv_issues i JOIN inv_issue_slips h ON h.id=i.slip_id JOIN ctr_wo_chargeable c ON c.item_id=i.item_id AND c.work_order_id=h.work_order_id WHERE h.company_id=? AND h.project_id=? AND h.work_order_id=? AND h.kind='SUBCON' AND h.state='POSTED' AND h.subcontractor_id=? AND h.deleted_at IS NULL AND i.deleted_at IS NULL AND c.deleted_at IS NULL AND i.returnable=0`,
    s.c,
    p,
    o.id,
    firm.partner_id,
  )) {
    if (!reserved.has(l.id)) {
      const cost = Math.round(
        ((l.quantity_milli - (l.returned_milli || 0)) * l.rate_paise) / 1000,
      );
      add(
        "CHARGE",
        "Material on charge",
        cost + percent(cost, l.handling_bp),
        l.reference,
        { sourceId: l.id, slipId: l.slipId, cost, rateBp: l.handling_bp },
      );
    }
  }
  for (const x of source("ctr_debit_notes")) {
    // A dispute is over here: only a note that the managers approved is offered.
    const wage = [
      "WAGE",
      "WAGES",
      "WAGE_SHORTFALL",
      "WAGES_ON_BEHALF",
    ].includes(x.kind);
    add(
      wage ? "WAGES" : "DEBIT",
      wage ? "Wages paid on behalf" : "Debit note",
      x.amount_paise + x.tax_paise,
      x.reference,
      {
        sourceId: x.id,
        note: x.words,
        // The output GST of the note, where Finance has switched it on.
        ...(x.tax_paise > 0 && { taxPaise: x.tax_paise }),
        costCode: x.cost_code,
        budgetLine: x.budget_line_id,
        // The tax on a recovery is not a credit to the cost code.
        ...(x.wbs_code && { wbs: x.wbs_code, cost: x.amount_paise }),
      },
    );
  }
  const taxes = taxLinesFor(
    s,
    { projectId: p, workOrderId: o.id, subcontractor: firm },
    day,
  );
  const gstTax = taxes.find((x) => x.code === "GST"),
    registered = firm.gst_status === "REGISTERED";
  const policy = tax(g, firm, day),
    reverse = registered
      ? policy.gstMode === "REVERSE"
      : !!setting(g, "tax.unregistered_rcm");
  const totalGst = gstTax.active
    ? (gstTax.amountPaise ?? percent(gross, gstTax.rateBp))
    : 0;
  const gst = reverse ? 0 : totalGst;
  const cgst =
    policy.gstSplit === "CGST and SGST" && gstTax.split
      ? Math.round(gst / 2)
      : 0;
  const split = { cgst, sgst: cgst ? gst - cgst : 0, igst: cgst ? 0 : gst };
  for (const t of taxes.filter((x) => x.active)) {
    const base = gross + (t.base === "GROSS_GST" ? gst : 0);
    check(
      t.rateBp != null || t.amountPaise != null,
      422,
      "Check the tax master",
    );
    let amount = t.amountPaise ?? percent(base, t.rateBp);
    if (
      t.code === "TDS" &&
      t.note?.startsWith("Lower deduction certificate") &&
      t.level === "STANDARD"
    ) {
      const used = s.one(
        "SELECT coalesce(sum(b.gross_paise),0) n FROM ctr_bills b JOIN ctr_work_orders o ON o.id=b.work_order_id WHERE o.subcontractor_id=? AND b.state='APPROVED' AND b.billed_on BETWEEN ? AND ? AND b.deleted_at IS NULL AND b.id<>?",
        firm.id,
        firm.lower_tds_from,
        day,
        bill?.id || "",
      ).n;
      const covered = Math.max(
        0,
        Math.min(base, firm.lower_tds_limit_paise - used),
      );
      amount =
        percent(covered, t.rateBp) +
        percent(
          base - covered,
          tax(g, { ...firm, lower_tds_bp: null }, day).tdsBp,
        );
    }
    const meta = {
      kind: t.kind,
      tax: true,
      rateBp: t.rateBp,
      base,
      level: t.level,
      taxId: t.id,
      note: t.note,
      adviser: "Setting: to be confirmed by the tax adviser",
    };
    if (t.code === "GST") {
      if (!reverse)
        for (const [code, val] of Object.entries(split))
          if (val)
            add(code.toUpperCase(), code.toUpperCase(), val, t.name, {
              ...meta,
              rateBp: code === "igst" ? t.rateBp : t.rateBp / 2,
            });
    } else add(t.code, t.name, amount, t.name, meta);
  }
  if (b.otherPaise) add("OTHER", "Other recovery", b.otherPaise, b.reason);
  const cuts = sum(
      rows.filter((x) => x.kind === "DEDUCT"),
      "amount",
    ),
    adds = sum(
      rows.filter((x) => x.kind === "ADD"),
      "amount",
    );
  const net = gross + adds - cuts;
  return {
    rows,
    gst,
    split,
    cuts,
    adds,
    net: Math.max(0, net),
    carry: Math.max(0, -net),
    registered,
    rcm: reverse
      ? registered
        ? totalGst
        : percent(gross, setting(g, "tax.gst_rate_bp"))
      : 0,
    gstNote: registered
      ? reverse
        ? "Reverse charge"
        : ""
      : firm.gst_status === "COMPOSITION"
        ? "No GST: composition"
        : "No GST: subcontractor not registered for GST",
  };
}
export function calculate(g, b, historical=false) {
  check(
    b &&
      Object.keys(b).every((k) =>
        [
          "projectId",
          "workOrderId",
          "kind",
          "lineIds",
          "invoice",
          "otherPaise",
          "reason",
          "version",
          "variation",
          "billedOn",
        ].includes(k),
      ),
    422,
    "Only Other recovery may be entered",
  );
  check(
    !b.otherPaise || (whole(b.otherPaise) && valid(b.reason)),
    422,
    "Give a reason",
  );
  const day = b.billedOn || today(g.deps);
  check(
    date(day) && ["RA", "MILESTONE", "FINAL"].includes(b.kind || "RA"),
    422,
    "Check bill and date",
  );
  const { items, chosen, mode } = work(g, b);
  const variation = b.variation
    ? billVariation(
        g.deps,
        g.actor,
        g.o.id,
        { billed_on: day, id: g.bill?.id, running_no: g.running },
        items.map((x) => ({ id: x.id, qty: x.quantity, amount: x.amount })),
      )
    : null;
  const gross = sum(items, "amount") + (variation?.amountPaise || 0);
  check(whole(gross), 422, "Check bill amount");
  const totals = adjustments(g, b, gross, day,historical),
    invoice = b.invoice || {};
  check(
    Object.keys(invoice).every((k) =>
      ["number", "date", "taxable", "cgst", "sgst", "igst", "fileId"].includes(
        k,
      ),
    ) &&
      (!invoice.date || date(invoice.date)) &&
      (!invoice.number || valid(invoice.number)),
    422,
    "Check the invoice",
  );
  if (invoice.fileId) {
    const f = g.s.find("core_files", invoice.fileId);
    check(
      f?.project_id === g.projectId &&
        (f.created_by === g.actor.userId ||
          (g.bill &&
            JSON.parse(g.bill.bill_json || "{}").input?.invoice?.fileId ===
              f.id)) &&
        (f.mime.startsWith("image/") || f.mime === "application/pdf"),
      422,
      "Check the invoice file",
    );
  }
  const tolerance = setting(g, "invoice_round_tol"),
    checkInvoice = !!setting(g, "opt.invoice_check");
  const comparison = checkInvoice
    ? Object.entries({
        taxable: gross,
        ...(totals.registered ? totals.split : {}),
      }).map(([key, ours]) => {
        const theirs = invoice[key] ?? (ours ? null : 0);
        check(theirs == null || whole(theirs), 422, "Check invoice figures");
        const difference = theirs == null ? null : theirs - ours;
        return {
          key,
          ours,
          theirs,
          difference,
          open: difference === null || Math.abs(difference) > tolerance,
        };
      })
    : [];
  return {
    input: { ...b, projectId: g.projectId, workOrderId: g.o.id },
    // Held until the defects period ends, counted from the day of this bill.
    ...(b.kind === "FINAL" && {
      release: {
        heldPaise:
          accounts(g, g.bill?.id).held +
          (totals.rows.find((x) => x.code === "RETENTION")?.amount ?? 0),
        dueOn: releaseDay(g, day),
      },
    }),
    day,
    items,
    chosen,
    mode,
    variation,
    gross,
    previousGross: sum(items, "previousAmount"),
    cumulativeGross: sum(items, "previousAmount") + gross,
    comparison,
    checkInvoice,
    tolerance,
    ...totals,
  };
}
