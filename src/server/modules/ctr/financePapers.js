import { advanceType, retentionType } from "../../../shared/subcontracts.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { emit } from "../../platform/events/index.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { longDay } from "../proc/print.js";
import { chainContext, nextNumber } from "./service.js";
import {
  advance,
  advTable,
  retention,
  relTable,
  flag,
  scope,
  guarantees,
  orderData,
  outstanding,
  portions,
  bgTable,
  setting,
} from "./financeLedger.js";
import { cover, early } from "./guarantees.js";
import { closureFlag } from "../../../shared/closure.js";
import { paperOf, switchedOn } from "./closureFacts.js";
import { itemsOf } from "./openingOrders.js";
export const sad = {
  type: advanceType,
  table: advTable,
  view: advance,
  make: "ctr.advance.create",
  prefix: "SAD",
  path: "/ctr/advances",
};
export const rtr = {
  type: retentionType,
  table: relTable,
  view: retention,
  make: "ctr.retention.release",
  prefix: "RTR",
  path: "/ctr/retention",
};
const waiting = "Waiting for the bank guarantee";
const closureOn = (g) =>
  isEnabled(g.deps.db, closureFlag, g.deps.config.mode, g.s.c) &&
  switchedOn(g);
function number(g, k, key) {
  for (let attempt = 0; ; attempt++) {
    const ref = nextNumber(g, k.prefix, key + "-" + attempt);
    if (
      !g.s.one(
        "SELECT 1 FROM " + k.table + " WHERE company_id=? AND reference=?",
        g.s.c,
        ref,
      )
    )
      return ref;
  }
}
function review(g, k, b) {
  const { day, o } = g;
  if (k === sad) {
    const limits = orderData(g).limits;
    const limit = Object.hasOwn(limits, b.kind) ? limits[b.kind] : 0;
    const used = g.s.one(
      "SELECT coalesce(sum(amount_paise),0) amount FROM ctr_advances WHERE work_order_id=? AND kind=? AND id<>? AND state NOT IN ('REJECTED','CANCELLED','WITHDRAWN') AND deleted_at IS NULL",
      o.id,
      b.kind,
      b.id || "",
    ).amount;
    const opening = b.kind === "MOBILISATION" ? o.advance_paid_paise : 0;
    const enough = cover(
      g,
      "ADVANCE",
      b.guarantee_id,
      b.amount_paise,
      o.ends_on || day,
    );
    return {
      limit,
      available: Math.max(0, limit - used - opening),
      approved: ["APPROVED", "ISSUED"].includes(o.state),
      covered: !!enough,
      checked: !!enough?.checked_on,
      rate: o.advance_recovery_bp,
      fullBy: setting(g, "advance_full_by_pct"),
      interest: setting(g, "advance_interest_pct"),
    };
  }
  const part = portions(g, b.kind).find(
    (x) => x.partId === (b.part_id || null),
  );
  check(part, 422, "Choose a handover");
  const due = part.next < b.amount_paise ? part.end : part.due;
  const problems = outstanding(g),
    against = early(g, part, b.kind, b.guarantee_id, b.amount_paise);
  const other = g.s.one(
    "SELECT coalesce(sum(amount_paise),0) n FROM ctr_retention_releases WHERE work_order_id=? AND kind=? AND part_id IS ? AND id<>? AND state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL",
    o.id,
    b.kind,
    b.part_id || null,
    b.id || "",
  ).n;
  const dues = paperOf(g, "NO_DUES");
  return {
    ...part,
    ...problems,
    // A closed order gives its retention back only after every department.
    noDues: {
      needed: o.state === "CLOSED" && closureOn(g),
      reference: dues?.reference ?? null,
      approved: dues?.state === "APPROVED",
    },
    due,
    available: Math.max(0, part.balance - other),
    recovery: problems.advance || problems.material || problems.debit,
    ready: part.dueAmount >= b.amount_paise,
    against,
  };
}
function validate(g, k, b, action) {
  const c = review(g, k, b);
  check(
    Number.isSafeInteger(b.amount_paise) &&
      b.amount_paise > 0 &&
      b.amount_paise <= c.available,
    422,
    k === sad
      ? "Advance exceeds work order terms"
      : "Release exceeds the available balance",
  );
  if (k === sad) {
    check(
      b.kind === "MOBILISATION" || valid(b.site_evidence),
      422,
      "Record the items brought to site",
    );
    if (action !== "draft") {
      check(c.covered, 409, waiting);
      check(c.approved, 409, "Waiting for work order approval");
      if (action === "finish") check(c.checked, 409, waiting);
    }
  } else {
    check(c.due || c.against, 409, "Waiting for completion");
    if (b.guarantee_id) check(c.against, 409, "Check the retention guarantee");
    if (action !== "draft") {
      check(!c.ncr, 409, "Open NCR on this work order");
      check(!c.recovery, 409, "Recovery pending");
      if (["finish", "manager"].includes(action))
        check(
          !c.noDues.needed || c.noDues.approved,
          409,
          "Waiting for the no-dues",
        );
      if (action === "finish" && !c.ready && !c.against)
        check(false, 409, "Defect liability period ends " + longDay(c.due));
    }
  }
  return c;
}
const doc = (k, b) => ({ docId: b.id, docType: k.type });
const instance = (g, k) =>
  g.s.one(
    "SELECT * FROM wf_instances WHERE company_id=? AND doc_id=? AND doc_type=? AND deleted_at IS NULL",
    g.s.c,
    g.paper.id,
    k.type,
  );
function detail(g, k) {
  const { paper: b, actor: a, projectId } = g;
  const checklist =
    b.state === "APPROVED" && k === rtr && b.checklist
      ? JSON.parse(b.checklist)
      : review(g, k, b);
  return {
    id: b.id,
    reference: b.reference,
    kind: b.kind,
    amount: b.amount_paise,
    reason: b.reason || b.site_evidence,
    state: b.state,
    version: b.version,
    approved: b.approved_on,
    madeAt: b.created_at,
    remark: b.remark,
    projectId,
    order: orderData(g),
    checklist,
    guaranteeId: b.guarantee_id,
    guarantees: guarantees(g).filter(
      (l) => l.purpose === (k === sad ? "ADVANCE" : b.kind),
    ),
    editable:
      b.created_by === a.userId &&
      b.state === "DRAFT" &&
      can(a, k.make, { projectId }),
    protocol: instance(g, k) ? workflow(g.deps).protocol(a, doc(k, b)) : null,
  };
}
function read(d, a, k, id, right = k.view) {
  return scope(d, a, right, null, k.table, id);
}
export const getPaper = (k) => (d, r) =>
  detail(read(d, r.actor, k, r.params.id), k);
export function draft(g, k, input, key, reference) {
  const { s, o, projectId } = g;
  check(
    !input.projectId || input.projectId === projectId,
    403,
    "Wrong project",
  );
  check(
    k === sad
      ? ["SUBMITTED", "ISSUED", "APPROVED"].includes(o.state)
      : ["CLOSED", "ISSUED", "APPROVED"].includes(o.state),
    409,
    "Choose an approved work order",
  );
  const b = {
    work_order_id: o.id,
    project_id: projectId,
    kind: input.kind || (k === sad ? "MOBILISATION" : "RETENTION"),
    amount_paise: input.amountPaise,
    guarantee_id: input.guaranteeId || null,
    state: "DRAFT",
  };
  if (b.guarantee_id)
    check(
      s.find(bgTable, b.guarantee_id)?.work_order_id === o.id,
      422,
      "Check the bank guarantee",
    );
  if (k === sad)
    Object.assign(b, {
      site_evidence: input.evidence || null,
      recovery_bp: o.advance_recovery_bp,
    });
  else {
    check(["RETENTION", "SECURITY"].includes(b.kind), 422, "Choose a release");
    Object.assign(b, {
      part_id: input.partId || null,
      reason: input.reason || null,
    });
  }
  const c = validate(g, k, b, "draft");
  if (k === rtr)
    Object.assign(b, { due_on: c.due, checklist: JSON.stringify(c) });
  return s.save(k.table, { ...b, reference: reference || number(g, k, key) });
}
export const createPaper = (k) => (d, r, key) => {
  check(typeof r.body?.workOrderId === "string", 422, "Choose a work order");
  const g = scope(d, r.actor, k.make, r.body.workOrderId),
    id = draft(g, k, r.body, key);
  return detail(read(d, r.actor, k, id), k);
};
export const submitPaper = (k) => (d, r, key) => {
  const g = read(d, r.actor, k, r.params.id, k.make),
    { s, paper: b, o } = g;
  check(b.created_by === r.actor.userId, 403, "Only the maker can do this");
  check(
    b.state === "DRAFT" && (!r.body?.version || r.body.version === b.version),
    409,
    "Draft changed or already submitted",
  );
  if (Object.hasOwn(r.body || {}, "guaranteeId"))
    b.guarantee_id = r.body.guaranteeId || null;
  const c = validate(g, k, b, "submit"),
    flow = workflow(d),
    old = instance(g, k);
  s.save(
    k.table,
    {
      state: "SUBMITTED",
      guarantee_id: b.guarantee_id,
      ...(k === rtr && { due_on: c.due, checklist: JSON.stringify(c) }),
    },
    s.find(k.table, b.id),
  );
  if (old) flow.transition(r.actor, old.id, "resubmit", {}, key);
  else
    flow.submit(
      r.actor,
      {
        ...doc(k, b),
        docNo: b.reference,
        amount: b.amount_paise,
        projectId: o.project_id,
      },
      key,
    );
  return detail(read(d, r.actor, k, b.id), k);
};
function approve(g, k) {
  const { s, day, paper: b, o, actor: a, deps: d } = g;
  const c = validate(g, k, b, "finish");
  s.save(
    k.table,
    {
      state: "APPROVED",
      approved_on: day,
      ...(k === rtr && { checklist: JSON.stringify(c) }),
    },
    b,
  );
  if (k === sad) {
    const bg = s.find(bgTable, b.guarantee_id);
    s.save(
      "ctr_work_orders",
      { guarantee_no: "•••• " + bg.last_four, guarantee_to: bg.valid_to },
      o,
    );
  }
  const event = {
    projectId: o.project_id,
    docNo: b.reference,
    docId: b.id,
    docType: k.type,
    docOn: b.created_at.slice(0, 10),
    postingDate: day,
    workOrderId: o.id,
    subcontractorId: o.subcontractor_id,
    amountPaise: b.amount_paise,
    kind: b.kind,
    lines: itemsOf(s, o.id).map((i) => ({
      wbsCode: i.wbs_code,
      budgetLineId: i.budget_line_id,
      costCode: i.cost_code,
      amountPaise: i.amount_paise,
    })),
    wbsCode: null,
    costCode: null,
    budgetLineId: null,
    gst: 0,
    tds: 0,
  };
  emit(
    d,
    a,
    k === sad ? "ctr.advance.approved" : "ctr.retention.released",
    event,
  );
  // A release authorises payment. Payment of an advance is recorded by Accounts.
  if (k === rtr)
    emit(
      d,
      a,
      b.kind === "SECURITY"
        ? "ctr.post.security_deposit_released"
        : "ctr.post.retention_released",
      event,
    );
}
export function resolver(d, k) {
  const context = (a, p, id) => {
    const g = read(d, a, k, id, k.make),
      b = g.paper;
    check(
      g.projectId === p && b.created_by === a.userId && b.state === "SUBMITTED",
      403,
      "Submit your draft",
    );
    const ctx = chainContext(g.s, p, k.type, { amountPaise: b.amount_paise });
    if (k === rtr && b.guarantee_id) ctx.limits.PD = 0;
    return ctx;
  };
  return {
    chain: k.type,
    lateHours: 24,
    submitContext: context,
    resubmitContext: (a, x) => context(a, x.project_id, x.doc_id),
    canView: (a, id, p) =>
      isEnabled(d.db, flag, d.config.mode, a.companyId) &&
      can(a, k.view, { projectId: p }) &&
      store(d, a).find(k.table, id)?.project_id === p,
    card: (x) => ({
      link: k.path + "?id=" + x.doc_id + "&project=" + x.project_id,
    }),
    enrich(a, x, result) {
      result.canAct = result.canAct.filter((v) => v !== "reject");
    },
    beforeAction(a, x, task, action, body) {
      const g = read(d, a, k, x.doc_id),
        { paper: b, s } = g;
      check(
        b.state === "SUBMITTED" && ["approve", "return"].includes(action),
        409,
        "Choose a submitted document",
      );
      if (action === "return") {
        check(valid(body.comment), 422, "Give a reason");
        s.save(k.table, { remark: body.comment }, b);
        return;
      }
      const c = validate(
        g,
        k,
        b,
        ["ACCMGR", "PD"].includes(task.role)
          ? "finish"
          : task.role === "PM"
            ? "manager"
            : "step",
      );
      if (k === sad && task.role === "ACC") {
        const bg = s.find(bgTable, b.guarantee_id);
        s.save(bgTable, { checked_by: a.userId, checked_on: g.day }, bg);
      }
      if (k === rtr && task.role === "ACCMGR" && b.guarantee_id)
        check(c.against, 409, "Check the retention guarantee");
    },
    onDecision(a, x) {
      const g = read(d, a, k, x.doc_id);
      if (x.status === "APPROVED" && g.paper.state !== "APPROVED")
        approve(g, k);
      else if (["RETURNED", "WITHDRAWN"].includes(x.status))
        g.s.save(k.table, { state: "DRAFT" }, g.paper);
    },
  };
}
