import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { emit } from "../../platform/events/index.js";
import { moneyView, workOrderView } from "../../../shared/subcontracts.js";
import {
  orderPath,
  createOrderRight,
  orderFlag,
} from "../../../shared/workOrders.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { store, today } from "../updates/store.js";
import { eligibility } from "./registrationLife.js";
import { chainContext } from "./service.js";
import {
  orderScope,
  orders,
  lines,
  readOrder,
  own,
  party,
  evaluated,
} from "./workOrders.js";

function ready(g) {
  const { s, projectId: p, o } = g,
    items = evaluated(g, true);

  const problem = eligibility(
    s,
    party(g, o.subcontractor_id),
    p,
    today(g.deps),
    "order",
    o.amount_paise,
  );
  check(!problem, 409, problem);
  for (const l of items) {
    check(!l.gate.blocked, 409, l.description + " · " + l.gate.result);
    check(
      l.client ||
        (l.notInBoq && l.internalReason && l.wbsCode && l.budgetLineId),
      422,
      "Choose the client BOQ item or explain the internal work",
    );
    check(
      l.milestones.every((m) => m.dueOn >= o.starts_on && m.dueOn <= o.ends_on),
      422,
      "Check milestone dates against the order",
    );
  }
  check(
    items.length && o.title && o.starts_on && o.ends_on,
    422,
    "Enter the scope, dates and items",
  );
  return items;
}
export function submitOrder(deps, a, id, key) {
  const g = orderScope(deps, a, id, createOrderRight),
    { o, s } = g;
  check(own(g, o), 403, "Only the maker can submit");
  check(["DRAFT", "RETURNED"].includes(o.state), 409, "Choose a draft");
  const flow = workflow(deps);
  if (o.state === "RETURNED") {
    const d = s.one(
      "SELECT * FROM wf_instances WHERE company_id=? AND doc_id=? AND status='RETURNED' AND deleted_at IS NULL",
      s.c,
      id,
    );
    flow.transition(a, d.id, "resubmit", {}, key);
  } else {
    s.save(orders, { state: "SUBMITTED" }, o);
    flow.submit(
      a,
      {
        docType: o.route,
        docNo: o.reference,
        docId: id,
        projectId: g.projectId,
        amount: o.amount_paise,
      },
      key,
    );
  }
  return readOrder(deps, a, id);
}
function approve(g, context) {
  const { s, o, projectId: project_id } = g,
    vendor = party(g, o.subcontractor_id).name;
  const items = ready(g);
  check(
    context.negative || !items.some((l) => l.negative),
    409,
    "Margin changed. Send back for Director approval",
  );
  s.save(orders, { state: "APPROVED", approved_on: today(g.deps) }, o);
  for (const l of items) {
    const row = s.find(lines, l.id);
    s.save(
      lines,
      { budget_line_id: l.budgetLineId, cost_code: l.costCode, event_id: l.id },
      row,
    );
    emit(g.deps, g.actor, "ctr.workorder.approved", {
      eventId: l.id,
      projectId: project_id,
      docNo: o.reference,
      wbsCode: l.budgetWbs,
      costCode: l.costCode,
      budgetLine: l.budgetLineId,
      item: l.resource,
      vendor,
      quantityMilli: l.unit === l.budgetUnit ? l.quantityMilli : 0,
      amountPaise: l.openPaise,
    });
    if (l.activityId) {
      const binding = {
        project_id,
        activity_id: l.activityId,
        gate_detail: JSON.stringify({
          workOrderId: o.id,
          workOrderItemId: l.id,
        }),
      };
      s.save("plan_resources", {
        ...binding,
        kind: "Subcontractor",
        item: vendor,
        quantity_milli: l.quantityMilli,
        unit: l.unit,
      });
      if (
        !s.one(
          "SELECT id FROM plan_constraints WHERE company_id=? AND activity_id=? AND title='Subcontractor not mobilised' AND state<>'CLOSED' AND deleted_at IS NULL",
          s.c,
          l.activityId,
        )
      )
        s.save("plan_constraints", {
          ...binding,
          title: "Subcontractor not mobilised",
          kind: "Subcontractor",
          owner: vendor,
          due: o.starts_on,
          state: "OPEN",
        });
    }
  }
}
export function orderResolver(deps, chain) {
  const context = (a, p, id) => {
    const g = orderScope(deps, a, id, createOrderRight),
      o = g.o;
    check(
      own(g, o) &&
        g.projectId === p &&
        (o.state === "RETURNED" ||
          (o.state === "SUBMITTED" && o.route === chain)),
      403,
      "Submit your work order from its draft",
    );
    const negative = ready(g).some((l) => l.negative);
    return chainContext(g.s, p, o.route, {
      amountPaise: o.amount_paise,
      belowCost: negative,
      negative,
    });
  };
  return {
    chain,
    lateHours: 24,
    canView: (a, id, p) =>
      isEnabled(deps.db, orderFlag, deps.config.mode, a.companyId) &&
      can(a, workOrderView, { projectId: p }) &&
      can(a, moneyView, { projectId: p }) &&
      store(deps, a).find(orders, id)?.project_id === p,
    submitContext: context,
    resubmitContext: (a, d) => context(a, d.project_id, d.doc_id),
    resubmitChain: (a, d) => store(deps, a).find(orders, d.doc_id).route,
    resubmitAmount: (a, d) =>
      store(deps, a).find(orders, d.doc_id).amount_paise,
    enrich(a, d, r) {
      if (!["PD", "DIR"].includes(r.waitingWith?.role))
        r.canAct = r.canAct.filter((k) => k !== "reject");
    },
    onDecision(a, d) {
      const g = orderScope(deps, a, d.doc_id);
      if (g.o.state === d.status) return;
      if (d.status === "APPROVED") approve(g, JSON.parse(d.context));
      else g.s.save(orders, { state: d.status }, g.o);
    },
    card(d) {
      const s = store(deps, { companyId: d.company_id }),
        o = s.find(orders, d.doc_id);
      return {
        amountPaise: o.amount_paise,
        vendor: party({ s, projectId: d.project_id }, o.subcontractor_id).name,
        link:
          orderPath +
          "/" +
          o.id +
          "?project=" +
          encodeURIComponent(o.project_id),
      };
    },
  };
}
