import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { comparisonCreate } from "../../../shared/procurement.js";
import {
  moneyView,
  workComparisonType as docType,
} from "../../../shared/subcontracts.js";
import { check } from "../eng/validators.js";
import { store, today } from "../updates/store.js";
import { gate } from "../bud/ledger.js";
import { chainContext } from "../ctr/service.js";
import { eligibility } from "../ctr/registrationLife.js";
import { nextNumber, protocolOf, budgetInForce } from "./service.js";
import { boqOf, child, note, scope, workEnabled, workRfq } from "./workRfqs.js";
import { paper } from "./print.js";
import { qty } from "../../../shared/print/format.js";
import { cash } from "../../../shared/rupees.js";

const amount = (milli, rate) => {
  const v = Number((BigInt(milli) * BigInt(rate) + 500n) / 1000n);
  check(Number.isSafeInteger(v), 422, "Amount is too large");
  return v;
};
const total = (values) => {
  const n = values.reduce((a, b) => a + b, 0);
  check(Number.isSafeInteger(n), 422, "Check the total");
  return n;
};
const margin = (client, ours) =>
  client == null || ours == null ? null : client - ours;
const percent = (client, delta) =>
  !client || delta == null ? null : Math.round((delta * 10000) / client) / 100;
function calculate(g, rfq, selected) {
  const { s, projectId: p } = g,
    items = boqOf(g),
    budgets = budgetInForce(g).lines;
  const itemRate =
    s.one(
      "SELECT contract_type FROM proj_contracts WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
      s.c,
      p,
    )?.contract_type === "ITEM_RATE";
  const vendors = rfq.vendors.map((v) => {
    const values = rfq.lines.map((l) =>
      v.quote?.lines.find((x) => x.lineId === l.id),
    );
    return {
      ...v,
      totalPaise: values.every(Boolean)
        ? total(
            values.map((x, i) =>
              amount(rfq.lines[i].quantityMilli, x.ratePaise),
            ),
          )
        : null,
    };
  });
  const complete = vendors
    .filter((v) => v.totalPaise != null)
    .sort((a, b) => a.totalPaise - b.totalPaise);
  const chosen = selected
    ? complete.find((v) => v.id === selected)
    : complete[0];
  check(chosen, 422, "Choose a subcontractor who quoted every line");
  const groups = new Map();
  const lines = rfq.lines.map((l) => {
    const item = items.find((i) => i.id === l.boqLineId);
    check(item, 409, "The approved BOQ changed");
    const previous = l.budgetLineId && s.find("bud_lines", l.budgetLineId);
    const budget =
      budgets.find((b) => b.id === l.budgetLineId) ||
      budgets.find(
        (b) =>
          b.wbs_code === (previous?.wbs_code || l.wbsCode) &&
          b.cost_code === l.costCode &&
          b.resource === previous?.resource,
      );
    const budgetRatePaise = budget
      ? (JSON.parse(budget.work_rates || "{}")[item.itemCode] ??
        budget.rate_paise)
      : null;
    const clientRatePaise = itemRate ? item.ratePaise : null;
    const clientPaise = itemRate
      ? amount(l.quantityMilli, clientRatePaise)
      : null;
    const rates = vendors.map((v) =>
      v.quote?.lines.find((x) => x.lineId === l.id),
    );
    const offers = rates.map((r, i) => ({
      vendorId: vendors[i].id,
      quoteLineId: r?.id ?? null,
      ratePaise: r?.ratePaise ?? null,
      rank: r
        ? 1 + rates.filter((x) => x && x.ratePaise < r.ratePaise).length
        : null,
    }));
    const pick = offers.find((x) => x.vendorId === chosen.id),
      amountPaise = amount(l.quantityMilli, pick.ratePaise);
    const delta = margin(clientPaise, amountPaise);
    const group = budget?.id || l.wbsCode;
    if (!groups.has(group))
      groups.set(group, {
        budget,
        amountPaise: 0,
        wbsCode: budget?.wbs_code || l.wbsCode,
      });
    groups.get(group).amountPaise += amountPaise;
    return {
      ...l,
      group,
      offers,
      pick,
      amountPaise,
      budgetRatePaise,
      budgetPaise: budget ? amount(l.quantityMilli, budgetRatePaise) : null,
      clientRatePaise,
      clientPaise,
      marginPaise: delta,
      marginPct: percent(clientPaise, delta),
      negative: itemRate && pick.ratePaise > clientRatePaise,
    };
  });
  const gates = [...groups.entries()].map(
    ([id, { budget, amountPaise, wbsCode }]) => {
      const query = {
        stage: "WO",
        wbsCode,
        costCode: budget?.cost_code,
        item: budget?.resource,
        amountPaise,
      };
      const preview = gate(g, query, false, false);
      const found = !!budget && preview.found;
      return {
        id,
        query,
        revision: preview.reference,
        waiting: preview.waiting,
        budgetPaise: found ? preview.budget : null,
        balancePaise: found ? preview.balance : null,
        amountPaise,
        usagePct: found ? percent(preview.budget, amountPaise) : null,
        blocked: !found || preview.blocked,
        words: preview.waiting
          ? "Waiting for a revision"
          : !found
            ? "Not in the approved budget"
            : preview.result,
      };
    },
  );
  const clientPaise = itemRate ? total(lines.map((l) => l.clientPaise)) : null;
  const amountPaise = chosen.totalPaise,
    delta = margin(clientPaise, amountPaise);
  const f = s.find("ctr_subcontractors", chosen.id);
  const why = eligibility(s, f, p, today(g.deps), "comparison", amountPaise);
  const registration =
    f.state === "SUBMITTED"
      ? "Waiting for the subcontractor's registration (" +
        f.reference +
        (chosen.waiting.length ? " with " + chosen.waiting.join(", ") : "") +
        ")"
      : why;
  const blocked =
    registration ||
    (!JSON.parse(f.trades).includes(rfq.trade) && "Trade does not match") ||
    (chosen.quote.validTo < today(g.deps) && "Quotation expired") ||
    gates.find((x) => x.blocked)?.words ||
    "";
  return {
    vendors,
    lines,
    chosenId: chosen.id,
    chosen: chosen.name,
    lowest: complete[0].name,
    needsReason: amountPaise > complete[0].totalPaise,
    amountPaise,
    clientPaise,
    marginPaise: delta,
    marginPct: percent(clientPaise, delta),
    negative: lines.some((l) => l.negative),
    gates,
    blocked,
    itemRate,
  };
}
function persist(g, c, calc, reason) {
  const { s, projectId: project_id } = g;
  const old = c ? child(g, "proc_comparison_lines", "comparison_id", c.id) : [];
  const choice = { subcontractorId: calc.chosenId, reason };
  s.save(
    "proc_comparisons",
    { amount_paise: calc.amountPaise, work_choice: JSON.stringify(choice) },
    c,
  );
  for (const l of calc.lines) {
    const preview = calc.gates.find((x) => x.id === l.group);
    s.save(
      "proc_comparison_lines",
      {
        project_id,
        comparison_id: c.id,
        rfq_line_id: l.id,
        quote_line_id: l.pick.quoteLineId,
        quantity_milli: l.quantityMilli,
        rank: l.pick.rank,
        reason,
        gate_result: preview.blocked ? "Blocked" : "Allowed",
        gate_words: preview.words,
      },
      old.find((x) => x.rfq_line_id === l.id),
    );
  }
}
const request = (g, c) => workRfq(g, g.s.find("proc_rfqs", c.rfq_id));
export function createStatement(g, r, key) {
  check(r.state === "CLOSED", 409, "Close the work RFQ first");
  check(
    !child(g, "proc_comparisons", "rfq_id", r.id).some(
      (c) => !["REJECTED", "WITHDRAWN"].includes(c.state),
    ),
    409,
    "A comparison already exists",
  );
  const calc = calculate(g, workRfq(g, r));
  const id = g.s.save("proc_comparisons", {
    project_id: g.projectId,
    reference: nextNumber(g, "CS", key),
    rfq_id: r.id,
    state: "DRAFT",
    work_choice: "{}",
  });
  persist(g, g.s.find("proc_comparisons", id), calc, "");
  return statement(g, g.s.find("proc_comparisons", id));
}
function editable(g, c) {
  check(
    g.has(comparisonCreate) && c.created_by === g.s.me,
    403,
    "Comparison access denied",
  );
  check(["DRAFT", "RETURNED"].includes(c.state), 409, "Not a draft");
}
export function choose(g, c, b) {
  editable(g, c);
  check(b?.version === c.version, 409, "Refresh the comparison");
  check(
    typeof b.subcontractorId === "string" && b.subcontractorId,
    422,
    "Choose a subcontractor",
  );
  const calc = calculate(g, request(g, c), b.subcontractorId),
    reason = note(b.reason);
  check(
    !calc.needsReason || reason.length >= 10,
    422,
    "Give at least 10 characters for a higher quote",
  );
  persist(g, c, calc, reason);
  return statement(g, g.s.find("proc_comparisons", c.id));
}
function ready(g, c) {
  const choice = JSON.parse(c.work_choice),
    rfq = request(g, c);
  const calc = calculate(g, rfq, choice.subcontractorId);
  check(!calc.blocked, 409, calc.blocked);
  check(
    !calc.needsReason || choice.reason.length >= 10,
    422,
    "Give a reason for the higher quote",
  );
  check(calc.amountPaise === c.amount_paise, 409, "The quotation has changed");
  return calc;
}
export function submit(g, c, key) {
  editable(g, c);
  const calc = ready(g, c),
    flow = workflow(g.deps);
  if (c.state === "RETURNED") {
    const protocol = flow.protocol(g.actor, { docType, docId: c.id });
    flow.transition(g.actor, protocol.instanceId, "resubmit", {}, key);
  } else {
    const choice = JSON.parse(c.work_choice);
    g.s.save(
      "proc_comparisons",
      {
        state: "SUBMITTED",
        work_choice: JSON.stringify({ ...choice, snapshot: calc }),
      },
      c,
    );
    flow.submit(
      g.actor,
      {
        docType,
        docId: c.id,
        projectId: g.projectId,
        docNo: c.reference,
        amount: calc.amountPaise,
      },
      key,
    );
  }
  return statement(g, g.s.find("proc_comparisons", c.id));
}
export function statement(g, c) {
  const rfq = request(g, c),
    choice = JSON.parse(c.work_choice);
  const calc =
    choice.snapshot && !["DRAFT", "RETURNED"].includes(c.state)
      ? choice.snapshot
      : calculate(g, rfq, choice.subcontractorId);
  if (!g.cost) {
    for (const k of ["clientPaise", "marginPaise", "marginPct", "negative"])
      delete calc[k];
    for (const l of calc.lines)
      for (const k of [
        "clientPaise",
        "clientRatePaise",
        "marginPaise",
        "marginPct",
        "negative",
      ])
        delete l[k];
    for (const v of calc.vendors) v.loadPaise = null;
  }
  return {
    ...calc,
    rfq,
    reference: c.reference,
    id: c.id,
    projectId: g.projectId,
    kind: "WORK",
    state: c.state,
    version: c.version,
    reason: choice.reason,
    canEdit:
      g.has(comparisonCreate) &&
      c.created_by === g.s.me &&
      ["DRAFT", "RETURNED"].includes(c.state),
    canSeeCost: g.cost,
    protocol: protocolOf(g, docType, c),
  };
}
export const workResolver = (deps) => {
  const context = (a, p, id) => {
    const g = scope(deps, a, p, comparisonCreate),
      c = g.s.find("proc_comparisons", id);
    check(
      c?.work_choice &&
        c.project_id === p &&
        c.created_by === g.s.me &&
        ["SUBMITTED", "RETURNED"].includes(c.state),
      403,
      "Comparison access denied",
    );
    const calc = ready(g, c);
    if (c.state === "RETURNED")
      g.s.save(
        "proc_comparisons",
        {
          work_choice: JSON.stringify({
            ...JSON.parse(c.work_choice),
            snapshot: calc,
          }),
        },
        c,
      );
    return chainContext(g.s, p, docType, {
      amountPaise: calc.amountPaise,
      belowCost: calc.negative,
    });
  };
  return {
    chain: docType,
    withdrawReturned: true,
    canView: (a, id, p) =>
      workEnabled(deps, a, p) &&
      can(a, moneyView, { projectId: p }) &&
      workDoc(a, id, p),
    submitContext: context,
    resubmitAmount: (a, d) =>
      store(deps, a).find("proc_comparisons", d.doc_id).amount_paise,
    resubmitContext: (a, d) => context(a, d.project_id, d.doc_id),
    onDecision(a, d) {
      const s = store(deps, a),
        c = s.find("proc_comparisons", d.doc_id);
      if (c.state !== d.status)
        s.save("proc_comparisons", { state: d.status }, c);
    },
    card(d) {
      const c = store(deps, { companyId: d.company_id }).find(
        "proc_comparisons",
        d.doc_id,
      );
      return {
        amountPaise: c.amount_paise,
        vendor: JSON.parse(c.work_choice).snapshot?.chosen,
        link:
          "/ctr/work-rfqs?q=comparisons&project=" +
          encodeURIComponent(d.project_id) +
          "&id=" +
          d.doc_id,
      };
    },
  };
  function workDoc(a, id, p) {
    const c = store(deps, a).find("proc_comparisons", id);
    return !!c?.work_choice && c.project_id === p;
  }
};
export function printStatement(g, c, q) {
  const data = statement(g, c);
  const lines = data.lines.flatMap((l) =>
    l.offers.map((o, i) => ({
      item: l.description,
      quantity: qty(l.quantityMilli) + " " + l.unit,
      vendor: data.vendors[i].name,
      rate: o.ratePaise,
      rank: o.rank ? String(o.rank) : "Not quoted",
      budget: l.budgetRatePaise,
      client: l.clientRatePaise ?? null,
      margin:
        o.ratePaise == null
          ? null
          : margin(l.clientPaise, amount(l.quantityMilli, o.ratePaise)),
    })),
  );
  return paper(g, {
    q,
    formatNo: "CLS/PUR/F-05",
    reportKey: "ctr-work-comparison",
    filters: { id: c.id },
    docType: data.protocol ? docType : undefined,
    docId: data.protocol ? c.id : undefined,
    data: {
      number: c.reference,
      boxes: [
        [
          {
            title: "WORK COMPARISON",
            region: "number",
            rows: [
              ["Number", c.reference],
              ["Request", data.rfq.reference],
              ["Project", g.projectId],
            ],
          },
          {
            title: "SCOPE",
            region: "shipto",
            rows: [
              ["Work", data.rfq.scope],
              ["Chosen", data.chosen],
            ],
          },
        ],
      ],
      columns: [
        { k: "item", label: "BOQ item" },
        { k: "quantity", label: "Quantity" },
        { k: "vendor", label: "Subcontractor" },
        { k: "rate", label: "Rate ₹", type: "money" },
        { k: "rank", label: "Rank" },
        { k: "budget", label: "Budget ₹", type: "money" },
        ...(data.canSeeCost && data.itemRate
          ? [
              { k: "client", label: "Client ₹", type: "money" },
              { k: "margin", label: "Margin ₹", type: "money" },
            ]
          : []),
      ],
      lines,
      after: [
        {
          title: "Technical points",
          text: data.vendors
            .map((v) =>
              [
                v.name,
                v.band || "New",
                v.compliance,
                "NCR " + (v.openNcrs ?? "—"),
                v.liveOrders + " live orders",
                v.loadPaise != null ? cash(v.loadPaise) : "",
              ].join(" · "),
            )
            .join("\n"),
        },
        {
          title: "Decision",
          text: [
            data.reason,
            data.blocked,
            ...data.gates.map((x) =>
              [
                x.words,
                x.budgetPaise != null && "Budget " + cash(x.budgetPaise),
                x.usagePct != null && x.usagePct + "%",
              ]
                .filter(Boolean)
                .join(" · "),
            ),
            data.clientPaise != null && "Client " + cash(data.clientPaise),
            data.marginPaise != null && "Margin " + cash(data.marginPaise),
            data.marginPct != null && data.marginPct + "%",
            !data.itemRate && "No client rate: against the budget rate",
            data.negative && "Negative margin",
            "Chosen " + cash(data.amountPaise),
          ]
            .filter(Boolean)
            .join(" · "),
        },
      ],
    },
  });
}
