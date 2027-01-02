import {accounts} from "./financeLedger.js";
import { credit } from "./billSources.js";
import { settleSource } from "./debitSources.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { store, today, offset, instant } from "../updates/store.js";
import { workflow } from "../../platform/workflow/service.js";
import { emit } from "../../platform/events/index.js";
import { files } from "../core/files/service.js";
import {
  ctrScope,
  chooseProject,
  chainContext,
  nextNumber,
} from "./service.js";
import { party } from "./workOrders.js";
import { holdWords } from "./payCheck.js";
import { finalBillGate } from "./closure.js";
import { settingOf } from "./values.js";
import { pageBounds } from "./jmsPool.js";
import {
  flag,
  view,
  create,
  type,
  calculate,
  available,
} from "./billFigures.js";
const bills = "ctr_bills";
const parse = (b) => JSON.parse(b.bill_json || "{}");
const doc = (b) => ({ docId: b.id, docType: type });
export function scope(d, a, id, right = view, orderId) {
  const s = store(d, a);
  const find = (table, key) =>
    s.one(
      "SELECT * FROM " +
        table +
        " WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
      s.c,
      key || "",
      key || "",
    );
  const bill = id ? find(bills, id) : null;
  check(!id || bill, 404, "Bill unavailable");
  const o = find("ctr_work_orders", bill?.work_order_id || orderId);
  check(o, 422, "Choose an approved work order");
  const g = ctrScope(d, a, o.project_id, right, flag);
  if (right === create) {
    check(
      ["ISSUED", "APPROVED"].includes(o.state),
      422,
      "Choose an approved work order",
    );
    check(
      !bill || bill.created_by === a.userId,
      403,
      "Only the maker can do this",
    );
    check(!bill || bill.state === "DRAFT", 409, "Choose a draft bill");
  }
  const highest = s.one(
    "SELECT max(running_no) n FROM ctr_bills WHERE work_order_id=?",
    o.id,
  ).n;
  return {
    ...g,
    o,
    bill,
    firm: party(g, o.subcontractor_id),
    running:
      bill?.running_no ||
      1 +
        Math.max(highest || 0, Number(o.last_bill_no?.match(/\d+$/)?.[0] || 0)),
  };
}
function hold(g) {
  const day = today(g.deps),
    { s, bill: b, firm, o } = g;
  return [
    b.hold_words,
    holdWords(g, firm),
    o.guarantee_to &&
    o.guarantee_to < day &&
    accounts(g).left > 0
      ? "Guarantee expired"
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
const instance = (g) =>
  g.s.one(
    "SELECT * FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    g.s.c,
    type,
    g.bill.id,
  );
export const invoiceFiles = (d) => (a, id) => {
  const g = scope(d, a, id);
  return {
    projectId: g.projectId,
    canView: parse(g.bill).input?.invoice?.fileId != null,
    attachmentKinds: ["INVOICE"],
    canRemove: false,
    canAttach:
      g.bill.created_by === a.userId &&
      g.bill.state === "DRAFT" &&
      can(a, create, { projectId: g.projectId }),
  };
};
export function detail(g) {
  const { deps: d, actor: a, bill: b, s, o, firm, projectId } = g;
  const protocol = instance(g) ? workflow(d).protocol(a, doc(b)) : null;
  let figures = parse(b),
    updated = false,
    warning = "";
  check(figures.input, 409, "Bill figures unavailable");
  const editable =
    b.state === "DRAFT" &&
    b.created_by === a.userId &&
    can(a, create, { projectId });
  if (editable && figures.input) {
    try {
      const fresh = calculate(g, figures.input);
      updated = JSON.stringify(fresh.rows) !== JSON.stringify(figures.rows);
      figures = { ...fresh, remark: figures.remark };
    } catch (e) {
      if (!e.status && !e.statusCode) throw e;
      warning = e.message;
    }
  }
  const fileId = figures.input?.invoice?.fileId;
  const reason = hold(g);
  return {
    id: b.id,
    reference: b.reference,
    projectId,
    order: o.reference,
    workOrderId: o.id,
    party: firm.name,
    running: b.running_no,
    state: b.state,
    day: b.billed_on,
    version: b.version,
    approved: b.approved_on,
    due: b.due_on,
    msme: b.msme_on,
    hold: reason,
    paid: b.paid_paise,
    posting: b.paid_paise
      ? b.paid_paise >= b.net_paise
        ? "Paid"
        : "Paid in part"
      : "Not posted yet",
    editable,
    updated,
    warning,
    figures,
    protocol,
    invoiceUrl: fileId ? files(d).get(a, fileId).downloadUrl : null,
    ...(editable && {
      available: available(g),
      variation: !!JSON.parse(o.order_detail || "{}").pv,
    }),
  };
}
export function listBills(d, r) {
  const a = r.actor,
    q = r.query,
    { project: p, projects } = chooseProject(d, a, q.projectId, view),
    g = ctrScope(d, a, p, view, flag),
    { s } = g;
  const { limit, offset: skip } = pageBounds(q),
    status = q.status || "",
    id = q.workOrderId || "",
    day = today(d);
  const orders = s.all(
    "SELECT id,reference,title FROM ctr_work_orders WHERE company_id=? AND project_id=? AND state IN ('APPROVED','ISSUED') AND deleted_at IS NULL ORDER BY reference",
    s.c,
    p,
  );
  const allowed = can(a, create, { projectId: p });
  if (q.entry) {
    check(allowed, 403, "Only the quantity surveyor can enter a bill");
    const order =
      orders.find((x) => x.id === id || x.reference === id) ||
      (!id && orders[0]);
    check(!id || order, 422, "Choose an approved work order");
    const own = order && scope(d, a, null, create, order.id);
    return {
      project: p,
      projects,
      orders,
      order,
      available: own ? available(own) : [],
      variation: !!(own && JSON.parse(own.o.order_detail || "{}").pv),
    };
  }
  const held = new Map(
    s
      .all(
        "SELECT DISTINCT f.* FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id WHERE o.company_id=? AND o.project_id=? AND o.deleted_at IS NULL",
        s.c,
        p,
      )
      .map((f) => [f.id, holdWords(g, f)]),
  );
  const holdIds = JSON.stringify(
    [...held].filter(([, v]) => v).map(([id]) => id),
  );
  const roles = JSON.stringify(
    a.roles.filter((x) => !x.projectId || x.projectId === p).map((x) => x.code),
  );
  const expired = new Set(s.all("SELECT * FROM ctr_work_orders WHERE company_id=? AND project_id=? AND guarantee_to<? AND deleted_at IS NULL",s.c,p,day)
    .filter(o=>accounts({...g,o}).left>0).map(o=>o.id));
  const filter = {
    WAITING:
      "w.status='SUBMITTED' AND (t.assignee IS NULL OR t.assignee=$me) AND t.role IN (SELECT value FROM json_each($roles))",
    DUE: "b.state='APPROVED' AND b.paid_paise<b.net_paise AND b.due_on<=$day",
    HOLD: "b.state='APPROVED' AND (length(b.hold_words)>0 OR f.id IN (SELECT value FROM json_each($held)) OR o.id IN (SELECT value FROM json_each($expired)))",
    RETURNED: "w.status='RETURNED' AND b.state='DRAFT'",
  };
  const test = Object.hasOwn(filter, status)
    ? filter[status]
    : "($status='' OR b.state=$status)";
  const sql = `SELECT b.id,b.reference,b.running_no running,b.gross_paise gross,b.net_paise net,b.due_on due,b.hold_words,b.state,b.paid_paise paid,o.reference workOrder,o.id workOrderId,f.id firm,c.name party,t.role,w.status workflow,o.guarantee_to,o.advance_paid_paise,o.advance_recovered_paise,count(*) over() total
 FROM ctr_bills b JOIN ctr_work_orders o ON o.id=b.work_order_id JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
 LEFT JOIN wf_instances w ON w.doc_id=b.id AND w.doc_type='CTR_SUB_BILL' AND w.deleted_at IS NULL LEFT JOIN wf_tasks t ON t.instance_id=w.id AND t.action IS NULL AND t.deleted_at IS NULL AND t.cycle=w.cycle
 WHERE b.company_id=$company AND b.project_id=$project AND b.deleted_at IS NULL AND ($order='' OR o.id=$order OR o.reference=$order) AND (${test}) ORDER BY b.running_no DESC,b.reference DESC LIMIT $limit OFFSET $skip`;
  const parameters = {
    company: s.c,
    project: p,
    order: id,
    limit,
    skip,
    roles,
    me: a.userId,
    day,
    held: holdIds,
    expired: JSON.stringify([...expired]),
    status,
  };
  const rows = s
    .all(
      sql,
      Object.fromEntries(
        Object.entries(parameters).filter(([k]) => sql.includes("$" + k)),
      ),
    )
    .map((x) => ({
      ...x,
      hold: [
        x.hold_words,
        held.get(x.firm),
        expired.has(x.workOrderId)
          ? "Guarantee expired"
          : "",
      ]
        .filter(Boolean)
        .join(" · "),
    }));
  return {
    project: p,
    projects,
    orders,
    allowed,
    rows,
    limit,
    offset: skip,
    total: rows[0]?.total || 0,
  };
}
export function writeLines(g, id, f) {
  const { s, projectId: project_id } = g;
  const common = { bill_id: id, project_id };
  for (const table of ["ctr_bill_lines", "ctr_bill_adjustments"]) {
    for (const old of s.all(
      "SELECT * FROM " + table + " WHERE bill_id=? AND deleted_at IS NULL",
      id,
    ))
      s.save(table, { deleted_at: instant(g.deps) }, old);
  }
  for (const x of f.chosen)
    s.save("ctr_bill_lines", {
      ...common,
      measurement_id: x.measurementId,
      work_order_item_id: x.itemId,
      quantity_milli: x.quantity,
      rate_paise: x.rate,
      amount_paise: x.amount,
    });
  for (const [position, x] of f.rows.entries())
    s.save("ctr_bill_adjustments", {
      ...common,
      position,
      code: x.code,
      name: x.name,
      kind: x.kind,
      amount_paise: x.amount,
      source_id: x.sourceId || null,
      source_type: x.source,
      rate_bp: x.rateBp ?? null,
      base_paise: x.base || f.gross,
      level: x.level || null,
      note: x.note || null,
    });
  // The unique bill link survives toggling variation off and back on.
  const period = s.one(
    "SELECT * FROM ctr_pv_periods WHERE bill_id=? AND company_id=?",
    id,
    s.c,
  );
  if (f.variation)
    s.save(
      "ctr_pv_periods",
      {
        deleted_at: null,
        ...common,
        work_order_id: g.o.id,
        month: f.variation.month,
        working: JSON.stringify({ ...f.variation, billId: id }),
      },
      period,
    );
  else if (period && !period.deleted_at)
    s.save("ctr_pv_periods", { deleted_at: instant(g.deps) }, period);
}
function code(g, key) {
  for (let n = 0; ; n++) {
    const reference = nextNumber(g, "SRA", key + "-" + n);
    if (
      !g.s.one(
        "SELECT 1 FROM ctr_bills WHERE company_id=? AND reference=?",
        g.s.c,
        reference,
      )
    )
      return reference;
  }
}
function save(g, b, key) {
  const { bill, s, o, projectId } = g;
  check(
    !bill || b.version === bill.version,
    409,
    "Draft changed or already submitted",
  );
  check(
    !s.one(
      "SELECT 1 FROM ctr_bills WHERE work_order_id=? AND state IN ('DRAFT','SUBMITTED') AND deleted_at IS NULL AND id<>?",
      o.id,
      bill?.id || "",
    ),
    409,
    "There is already an open bill for this work order",
  );
  // An order placed before the ERP was accepted on paper.
  check(
    o.source === "OPENING" || o.accepted_at,
    409,
    "Not billed until the subcontractor accepts the work order",
  );
  check(
    !s.one(
      "SELECT 1 FROM ctr_bills WHERE work_order_id=? AND final=1 AND state='APPROVED' AND deleted_at IS NULL AND id<>?",
      o.id,
      bill?.id || "",
    ),
    409,
    "The final bill of this work order is approved",
  );
  const f = calculate(g, b);
  const id = s.save(
    bills,
    {
      project_id: projectId,
      work_order_id: o.id,
      reference: bill?.reference || code(g, key),
      running_no: g.running,
      billed_on: f.day,
      period_to: f.day,
      invoice_no: b.invoice?.number || null,
      invoice_on: b.invoice?.date || null,
      gross_paise: f.gross,
      net_paise: f.net,
      final: Number(b.kind === "FINAL"),
      carried_paise: f.carry,
      state: "DRAFT",
      bill_json: JSON.stringify(f),
    },
    bill,
  );
  writeLines(g, id, f);
  if (
    b.invoice?.fileId &&
    (!bill || parse(bill).input?.invoice?.fileId !== b.invoice.fileId)
  )
    files(g.deps).attach(
      g.actor,
      {
        fileId: b.invoice.fileId,
        entityType: bills,
        entityId: id,
        kind: "INVOICE",
      },
      key + "-invoice",
    );
  return scope(g.deps, g.actor, id, create);
}
export function entry(d, r, key, preview = false) {
  const { billId, ...b } = r.body || {};
  const g = scope(
    d,
    r.actor,
    preview ? billId : r.params.id,
    create,
    b.workOrderId,
  );
  check(
    (!b.projectId || b.projectId === g.projectId) &&
      (!b.workOrderId || [g.o.id, g.o.reference].includes(b.workOrderId)),
    403,
    "Wrong project",
  );
  return preview ? calculate(g, b) : detail(save(g, b, key));
}
export function submit(g, key) {
  const { bill: b, deps: d, actor: a, s } = g;
  const f = parse(b);
  check(!f.items.some((x) => x.blocked), 422, "Paid ahead of the client");
  const old = instance(g),
    flow = workflow(d);
  s.save(bills, { state: "SUBMITTED" }, b);
  if (old) flow.transition(a, old.id, "resubmit", {}, key);
  else
    flow.submit(
      a,
      {
        ...doc(b),
        docNo: b.reference,
        projectId: g.projectId,
        amount: b.net_paise,
      },
      key,
    );
  return detail(scope(d, a, b.id));
}
export function submitBill(d, r, key) {
  const g = scope(d, r.actor, r.params.id, create);
  const bill = g.bill;
  const b = { ...parse(bill).input, version: r.body?.version ?? bill.version };
  if (b.kind === "FINAL") finalBillGate(g, bill, b.lineIds);
  return submit(save(g, b, key + "-refresh"), key);
}
export function paymentCheck(g) {
  check(
    g.bill.state === "APPROVED" && g.bill.paid_paise < g.bill.net_paise,
    409,
    "No approved amount due",
  );
  const reason = hold(g);
  check(!reason, 409, reason);
  return {
    amountPaise: g.bill.net_paise - g.bill.paid_paise,
    posting: "Not posted yet",
  };
}
const eventCodes = {
  RETENTION: "retention_held",
  SECURITY: "security_deposit_held",
  ADVANCE: "advance_recovered",
  INTEREST: "other_recovery",
  DEBIT: "debit_note",
  WAGES: "wages_on_behalf",
  MATERIAL: "material_recovered",
  CHARGE: "material_on_charge",
  TDS: "tds_deducted",
  CESS: "labour_cess",
  OTHER: "other_recovery",
};
function approve(g) {
  const { s, bill: b, firm, o, projectId: p, actor: a, deps: d } = g,
    f = parse(b),
    day = today(d);
  const due = offset(day, settingOf(s, p, "ctr.payment_days")),
    msme = ["MICRO", "SMALL", "MEDIUM"].includes(firm.msme_category)
      ? offset(day, settingOf(s, p, "ctr.msme_days"))
      : null;
  s.save(
    bills,
    {
      state: "APPROVED",
      approved_on: day,
      msme_on: msme,
      due_on: msme && msme < due ? msme : due,
    },
    b,
  );
  const base = {
    projectId: p,
    docNo: b.reference,
    docId: b.id,
    docType: type,
    docOn: b.billed_on,
    postingDate: day,
    workOrderId: o.id,
    subcontractorId: firm.id,
    party: firm.name,
    gst: f.gst,
    tds: f.rows.find((x) => x.code === "TDS")?.amount || 0,
  };
  for (const i of f.items) {
    const parent = s.one(
      "SELECT * FROM bud_cost_entries WHERE company_id=? AND event_id=?",
      s.c,
      i.commitment,
    );
    check(parent, 409, "Work order commitment unavailable");
    const row = {
      ...base,
      eventId: b.id + "-" + i.id,
      wbsCode: parent.wbs_code,
      costCode: parent.cost_code,
      budgetLine: i.budgetLine,
      item: parent.item,
      consumes: i.commitment,
      amountPaise: i.amount,
      quantityMilli: 0,
      vendor: firm.name,
      lines: f.items.map((l) => ({
        wbsCode: l.wbs,
        budgetLine: l.budgetLine,
        costCode: l.costCode,
        amountPaise: l.amount,
      })),
    };
    emit(d, a, "bill.sub.approved", row);
    const pv = f.variation?.rows.find((l) => l.itemId === i.id)?.paidPaise;
    // Escalation is a separate actual, outside the base commitment.
    if (pv)
      emit(d, a, "bill.sub.approved", {
        ...row,
        eventId: row.eventId + "-pv",
        consumes: null,
        amountPaise: pv,
      });
  }
  // A step on the whole bill names the budget lines of its work. A recovery
  // names the lines that it goes back to. One line alone is the line of the step.
  const work = f.items.map((i) => ({
    wbsCode: i.wbs,
    budgetLineId: i.budgetLine,
    costCode: i.costCode,
    amountPaise: i.amount,
  }));
  const post = (name, amountPaise, line = {}) => {
    const lines = line.places?.length ? line.places : work,
      only = lines.length === 1 ? lines[0] : {};
    emit(d, a, "ctr.post." + name, {
      ...base,
      amountPaise,
      wbsCode: line.wbs || only.wbsCode || null,
      budgetLineId: line.budgetLine || only.budgetLineId || null,
      costCode: line.costCode || only.costCode || null,
      lines,
      source: line.source || null,
      atCost: line.atCost ?? null,
      aboveCost: line.aboveCost ?? null,
      recoveryTaxPaise: line.taxPaise ?? 0,
      interstate: f.split.igst > 0,
      taxSplit: { ...f.split, tds: base.tds, rcm: f.rcm },
    });
  };
  post(b.final ? "final_bill" : "bill_approved", b.gross_paise);
  for (const x of f.rows) {
    const { posted: atCost, places } = ["MATERIAL", "DEBIT"].includes(x.code)
      ? credit(g, x)
      : { posted: 0, places: [] };
    if (eventCodes[x.code])
      post(eventCodes[x.code], x.amount, {
        ...x,
        places,
        atCost,
        aboveCost: x.amount - atCost - (x.taxPaise ?? 0),
      });
    const table =
      x.code === "MATERIAL"
        ? "ctr_material_accounts"
        : ["DEBIT", "WAGES"].includes(x.code)
          ? "ctr_debit_notes"
          : null;
    if (table && x.sourceId && !x.claim) {
      const old = s.find(table, x.sourceId);
      check(
        !old.bill_id || old.bill_id === b.id,
        409,
        "Recovery already taken",
      );
      s.save(table, { bill_id: b.id }, old);
      if (table === "ctr_debit_notes") settleSource(s, old);
    }
  }
  if (f.variation) post("price_variation", f.variation.amountPaise);
  post("net_payable", f.net);
}
export function billResolver(d) {
  const context = (a, p, id) => {
    const g = scope(d, a, id),
      b = g.bill;
    check(
      g.projectId === p &&
        b.created_by === a.userId &&
        b.state === "SUBMITTED" &&
        !!b.bill_json,
      403,
      "Submit your bill from its draft",
    );
    return chainContext(g.s, p, type, {
      amountPaise: b.net_paise,
      final: !!b.final,
      siteAccountant: !!g.s.role("SACC", p),
    });
  };
  return {
    chain: type,
    lateHours: 24,
    submitContext: context,
    resubmitContext: (a, x) => context(a, x.project_id, x.doc_id),
    resubmitAmount: (a, x) => scope(d, a, x.doc_id).bill.net_paise,
    canView: (a, id, p) =>
      isEnabled(d.db, flag, d.config.mode, a.companyId) &&
      can(a, view, { projectId: p }) &&
      store(d, a).find(bills, id)?.project_id === p,
    card: (x) => ({
      link: "/ctr/sub-bills?id=" + x.doc_id + "&project=" + x.project_id,
    }),
    enrich(a, x, result) {
      result.canAct = result.canAct.filter((k) => k !== "reject");
    },
    beforeAction(a, x, t, action, body) {
      const g = scope(d, a, x.doc_id),
        b = g.bill,
        f = parse(b);
      check(
        b.state === "SUBMITTED" && ["approve", "return"].includes(action),
        409,
        "Choose a submitted bill",
      );
      if (action === "return") {
        check(valid(body.comment), 422, "Give a reason");
        f.remark = body.comment;
        g.s.save(bills, { bill_json: JSON.stringify(f) }, b);
      } else if (t.role === "ACCMGR") {
        check(
          !f.registered || (b.invoice_no && b.invoice_on),
          422,
          "Enter the tax invoice number and date",
        );
        if (f.comparison.some((l) => l.open)) {
          check(
            body.acceptDifference === true && valid(body.comment),
            422,
            "Accept the invoice difference with a reason",
          );
          f.acceptance = { by: a.name, reason: body.comment, day: today(d) };
          g.s.save(bills, { bill_json: JSON.stringify(f) }, b);
        }
      }
    },
    onDecision(a, x) {
      const g = scope(d, a, x.doc_id);
      if (x.status === "APPROVED" && g.bill.state !== "APPROVED") approve(g);
      else if (["RETURNED", "WITHDRAWN"].includes(x.status))
        g.s.save(bills, { state: "DRAFT" }, g.bill);
    },
  };
}
