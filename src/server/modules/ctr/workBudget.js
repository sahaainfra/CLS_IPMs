import { network } from "../plan/network.js";
import { gate } from "../bud/ledger.js";
import { budgetInForce } from "../proc/service.js";
import { boqOf, note } from "../proc/workRfqs.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";

export function whole(n, max = Number.MAX_SAFE_INTEGER, min = 0) {
  check(
    Number.isSafeInteger(n) && n >= min && n <= max,
    422,
    "Check the quantity, rate or percentage",
  );
  return n;
}
export function price(qty, rate) {
  const amount = Number((BigInt(qty) * BigInt(rate) + 500n) / 1000n);
  return whole(amount);
}
export function sources(g) {
  const { s, projectId: p } = g,
    args = [s.c, p];
  const contract = s.one(
    "SELECT * FROM proj_contracts WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    ...args,
  );
  const boq = boqOf(g).map((l) => ({
    ...l,
    itemCode: l.itemCode || l.description.match(/^\d+\.\d+/)?.[0] || l.wbsCode,
  }));
  const activities = s.all(
    `SELECT a.id,a.code,a.title,a.wbs_code wbsCode,a.starts,a.finish,a.critical,a.schedule_id scheduleId,d.state
     FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id
     WHERE a.company_id=? AND a.project_id=? AND a.deleted_at IS NULL AND d.deleted_at IS NULL
     AND d.state IN ('APPROVED','SUPERSEDED') ORDER BY d.state,a.code`,
    ...args,
  );
  const wbs = s.all(
    `SELECT w.id,w.code,w.name,d.drawing FROM proj_wbs w LEFT JOIN proj_wbs_details d
     ON d.wbs_id=w.id AND d.company_id=w.company_id AND d.project_id=w.project_id AND d.deleted_at IS NULL
     WHERE w.company_id=? AND w.project_id=? AND w.deleted_at IS NULL`,
    ...args,
  );
  const lines = budgetInForce(g).lines.filter((l) =>
    ["LAB-CON", "SUB-CIV", "SUB-MEP"].includes(l.cost_code),
  );
  return { contract, boq, activities, wbs, lines };
}
// Reuse Planning's dependency calculation for the schedules on this order only.
export function scheduleDetails(g, items) {
  const { s, projectId } = g;
  const schedules = new Set(
    items.map((l) => l.activity?.scheduleId).filter(Boolean),
  );
  if (!schedules.size) return;
  const end = s.one(
    "SELECT end_date FROM proj_projects WHERE company_id=? AND code=?",
    s.c,
    projectId,
  ).end_date;
  for (const id of schedules) {
    const args = [s.c, projectId, id];
    const tasks = s.all(
      "SELECT id,code,starts,finish FROM plan_activities WHERE company_id=? AND project_id=? AND schedule_id=? AND deleted_at IS NULL",
      ...args,
    );
    const links = s.all(
      "SELECT predecessor,successor FROM plan_links WHERE company_id=? AND project_id=? AND schedule_id=? AND deleted_at IS NULL",
      ...args,
    );
    const { activities } = network(tasks, links, end);
    for (const l of items) {
      if (l.activity?.scheduleId !== id) continue;
      const { float, critical } = activities.find((t) => t.id === l.activityId);
      l.activity = { ...l.activity, float, critical: !!critical };
    }
  }
}
export function mapItem(src, type, b, opening = false) {
  check(
    b &&
      typeof b === "object" &&
      (b.milestones == null || Array.isArray(b.milestones)),
    422,
    "Check the item and milestones",
  );
  const { lines, boq, wbs, activities, contract } = src;
  const internal = b.notInBoq === true;
  const client = internal
    ? null
    : boq.find(
        (l) =>
          l.id === b.boqLineId ||
          (opening &&
            !b.boqLineId &&
            l.wbsCode === b.wbsCode &&
            l.unit === b.unit),
      );
  check(
    !b.boqLineId || client || opening,
    422,
    "Choose a client BOQ item of this project",
  );
  const code = client?.wbsCode || note(b.wbsCode);
  const node = wbs.find((l) => l.code === code);
  check(
    node || client || lines.some((l) => l.wbs_code === code) || opening,
    422,
    "Choose a WBS code",
  );
  const labour = type === "LABOUR_RATE";
  const possible = lines
    .filter(
      (l) =>
        (l.wbs_code === code || code.startsWith(l.wbs_code + ".")) &&
        (opening ||
          (labour ? l.cost_code === "LAB-CON" : l.cost_code !== "LAB-CON")),
    )
    .sort((a, b) => b.wbs_code.length - a.wbs_code.length);
  const line =
    possible.find((l) => l.id === b.budgetLineId) ||
    possible.find((l) => l.resource === b.resource) ||
    possible[0];
  const activity = activities.find(
    (l) =>
      l.wbsCode === code &&
      (b.activityId ? l.id === b.activityId : l.state === "APPROVED"),
  );
  check(
    !b.activityId || activity || opening,
    422,
    "Choose an activity of this WBS",
  );
  const description = note(b.description || client?.description),
    unit = note(client?.unit || b.unit, 40);
  check(description && unit, 422, "Enter an item and unit");
  const quantityMilli = whole(b.quantityMilli, Number.MAX_SAFE_INTEGER, 1),
    ratePaise = whole(b.ratePaise, Number.MAX_SAFE_INTEGER, 1),
    amountPaise = price(quantityMilli, ratePaise);
  check(amountPaise > 0, 422, "Enter an amount of at least one paisa");
  const basis =
    contract?.contract_type === "ITEM_RATE" && client ? "Client" : "Budget";
  const budgetRatePaise =
    JSON.parse(line?.work_rates || "{}")[client?.itemCode] ??
    (line?.unit === unit ? line.rate_paise : null);
  const reference = basis === "Client" ? client.ratePaise : budgetRatePaise;
  const marginPaise =
    reference == null ? null : price(quantityMilli, reference) - amountPaise;
  const milestones = (b.milestones || []).map((m) => {
    check(
      type === "LUMP_SUM" && m && date(m.dueOn),
      422,
      "Check milestone date",
    );
    return { dueOn: m.dueOn, shareBp: whole(m.shareBp, 10000, 1) };
  });
  if (milestones.length)
    check(
      milestones.reduce((a, m) => a + m.shareBp, 0) === 10000,
      422,
      "Milestone shares must total 100 %",
    );
  return {
    id: b.id,
    description,
    unit,
    quantityMilli,
    ratePaise,
    amountPaise,
    client,
    boqLineId: client?.id || null,
    clientRatePaise: client?.ratePaise ?? null,
    wbsCode: code,
    wbsName: node?.name,
    wbsId: node?.id,
    activity,
    activityId: activity?.id || null,
    costCode:
      line?.cost_code ||
      (labour
        ? "LAB-CON"
        : /MEP|electric|plumbing|HVAC/i.test(node?.name)
          ? "SUB-MEP"
          : "SUB-CIV"),
    budgetLineId: line?.id || null,
    budgetRatePaise,
    budgetWbs: line?.wbs_code || code,
    resource: line?.resource || description,
    budgetUnit: line?.unit,
    basis,
    marginPaise,
    negative: reference != null && ratePaise > reference,
    notInBoq: internal,
    internalReason: note(b.internalReason),
    drawing: note(b.drawing || node?.drawing),
    milestones,
    comparisonLineId: b.comparisonLineId || null,
  };
}
export function mapped(src, o, l) {
  const detail = JSON.parse(l.work_detail || "{}");
  const item = mapItem(
    src,
    o.type,
    {
      ...detail,
      id: l.id,
      boqLineId: l.boq_line_id,
      budgetLineId: l.budget_line_id,
      activityId: l.activity_id,
      wbsCode: l.wbs_code,
      unit: l.unit,
      ratePaise: l.rate_paise,
      quantityMilli: l.quantity_milli,
      description: l.description,
    },
    o.source === "OPENING",
  );
  return {
    ...item,
    extra: !!detail.extraApprovedOn,
    rateBasis: detail.rateBasis,
    variationId: detail.variationId,
    approvedAfterWork: detail.approvedAfterWork,
    lateReason: detail.lateReason,
    certifiedMilli: l.certified_milli,
    certifiedPaise: l.certified_paise,
    openPaise: l.amount_paise - l.certified_paise,
  };
}
// Check the entire split before committing any row. A live order already appears
// in the ledger and must not be deducted a second time when it is displayed.
export function evaluate(g, items, id, record = false, live = false) {
  const { s, projectId } = g;
  const placed = s.all(
    `SELECT l.boq_line_id,l.wbs_code,l.unit,l.quantity_milli,o.source FROM ctr_work_order_items l JOIN ctr_work_orders o ON o.id=l.work_order_id WHERE o.company_id=? AND o.project_id=? AND o.id<>? AND o.state IN ('APPROVED','ISSUED','CLOSED') AND o.deleted_at IS NULL AND l.deleted_at IS NULL`,
    s.c,
    projectId,
    id || "",
  );
  for (const l of items) {
    const same = items.filter(
      (x) =>
        x.budgetWbs === l.budgetWbs &&
        x.resource === l.resource &&
        x.costCode === l.costCode,
    );
    const amountPaise = whole(
      Math.max(
        0,
        same.reduce((a, x) => a + (x.changePaise ?? x.amountPaise), 0),
      ),
    );
    const quantityMilli = Math.max(
      0,
      same.reduce(
        (a, x) =>
          a +
          (x.budgetUnit && x.unit !== x.budgetUnit
            ? 0
            : (x.changeMilli ?? x.quantityMilli)),
        0,
      ),
    );
    const query = {
      stage: "WO",
      wbsCode: l.budgetWbs,
      costCode: l.costCode,
      item: l.resource,
      amountPaise,
      quantityMilli,
    };
    const a = gate(
      g,
      query,
      l.changePaise != null && !amountPaise && !quantityMilli,
      record,
    );
    const usedQty = l.client
      ? placed
          .filter(
            (x) =>
              x.boq_line_id === l.boqLineId ||
              (!x.boq_line_id &&
                x.source === "OPENING" &&
                x.wbs_code === l.wbsCode &&
                x.unit === l.unit),
          )
          .reduce((t, x) => t + x.quantity_milli, 0) +
        items
          .filter((x) => x.boqLineId === l.boqLineId)
          .reduce((t, x) => t + x.quantityMilli, 0)
      : 0;
    // Only a quantity increase in this approved line's lineage can cover a BOQ overrun.
    const beyondBoq = usedQty > l.client?.quantityMilli;
    const extended =
      beyondBoq &&
      l.unit === l.budgetUnit &&
      a.quantityMilli >= usedQty &&
      s.one(
        `WITH RECURSIVE history(id,source_line_id,quantity_milli) AS (
         SELECT id,source_line_id,quantity_milli FROM bud_lines WHERE company_id=? AND project_id=? AND id=?
         UNION SELECT b.id,b.source_line_id,b.quantity_milli FROM bud_lines b
         JOIN history h ON b.id=h.source_line_id WHERE b.company_id=? AND b.project_id=?
       ) SELECT 1 FROM history h JOIN history old ON old.id=h.source_line_id
         WHERE h.quantity_milli>old.quantity_milli AND h.quantity_milli>=? LIMIT 1`,
        s.c,
        projectId,
        l.budgetLineId,
        s.c,
        projectId,
        usedQty,
      );
    const excess = beyondBoq && !extended;
    const missing = !l.budgetLineId || !a.found;
    const result =
      live || (l.changePaise != null && !amountPaise && !quantityMilli)
        ? "Within budget"
        : a.waiting
          ? "Waiting for a revision"
          : missing
            ? "Not in the approved budget"
            : excess || a.result !== "Within budget"
              ? "Over budget: blocked"
              : "Within budget";
    l.gate = {
      ...a,
      query,
      usedQty,
      result,
      blocked: result !== "Within budget",
      reasonType: !missing && excess ? "QUANTITY_CHANGE" : a.reasonType,
      leftAfter: live ? a.balance : a.leftAfter,
      usedPct: a.budget
        ? Math.round(((a.used + (live ? 0 : amountPaise)) * 10000) / a.budget) /
          100
        : null,
    };
  }
  return items;
}
