import { can } from "../../platform/authz/index.js";
import { settingsEdit, moneyView } from "../../../shared/subcontracts.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { instant } from "../updates/store.js";
import { ctrOption } from "./values.js";
import { orderScope, evaluated } from "./workOrders.js";
import { whole, price } from "./workBudget.js";

const qs = "ctr.subbill.create",
  flag = "ff.ctr.p1707";
const validMonth = (m) =>
  typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export const indexKey = "ctr.pv.indices";
export function clause(g, b) {
  check(
    ctrOption(g.s, g.projectId, "ctr.opt.price_variation"),
    409,
    "Price variation is off",
  );
  check(b && typeof b === "object", 422, "Check the price variation clause");
  const free = g.s.all(
    "SELECT item_id,name FROM ctr_wo_free_issue WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL",
    g.s.c,
    g.o.id,
  );
  function policy(p, ours) {
    check(
      p &&
        date(p.baseDate) &&
        Array.isArray(p.components) &&
        p.components.length > 0,
      422,
      "Set a base date and components",
    );
    const components = p.components.map((c) => {
      check(
        ["Labour", "Steel", "Cement", "Fuel", "Others"].includes(c?.name) &&
          valid(c.index),
        422,
        "Select a component and index",
      );
      const excluded =
        ours &&
        (c.freeIssue === true ||
          free.some(
            (f) =>
              f.item_id === c.materialId ||
              f.name.toLowerCase().includes(c.name.toLowerCase()) ||
              (c.name === "Steel" && /tmt|rebar/i.test(f.name)),
          ));
      const baseMonth = c.baseMonth || p.baseDate.slice(0, 7);
      check(validMonth(baseMonth), 422, "Check base month");
      return {
        name: c.name,
        index: c.index.trim(),
        baseMonth,
        shareBp: whole(c.shareBp, 10000, 1),
        excluded,
      };
    });
    check(
      new Set(components.map((c) => c.name)).size === components.length &&
        components.reduce((n, c) => n + c.shareBp, 0) <= 10000,
      422,
      "Check the shares, up to 100 %",
    );
    return {
      components,
      baseDate: p.baseDate,
      thresholdPaise: whole(p.thresholdPaise ?? 0),
      thresholdBp: whole(p.thresholdBp ?? 0, 10000),
    };
  }
  const contract = g.s.one(
    "SELECT terms,settings FROM proj_contracts WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
  const terms = JSON.parse(contract?.terms || "{}")["Price escalation"];
  const client = JSON.parse(contract?.settings || "{}").escalation || b.client;
  if (terms?.Applies === "Yes")
    check(client, 422, "Confirm the client escalation components and shares");
  if (client)
    check(
      terms?.Applies !== "No" &&
        (!terms?.["Base month"] ||
          (typeof client.baseDate === "string" &&
            client.baseDate.slice(0, 7) === terms["Base month"])),
      422,
      "Match the client contract base month",
    );
  return { ...policy(b, true), client: client ? policy(client, false) : null };
}
function access(deps, a, id, right) {
  const g = orderScope(deps, a, id, right);
  check(
    isEnabled(deps.db, flag, deps.config.mode, g.s.c) &&
      ctrOption(g.s, g.projectId, "ctr.opt.price_variation"),
    404,
    "Price variation is off",
  );
  check(
    can(a, moneyView, { projectId: g.projectId }),
    403,
    "Commercial access required",
  );
  const pv = JSON.parse(g.o.order_detail || "{}").pv;
  check(pv, 409, "No price variation clause");
  return { ...g, pv };
}
const indices = (g) =>
  g.s.all(
    "SELECT id,name,month,value_milli valueMilli,source,checked_at checkedAt FROM ctr_pv_indices WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY month,name",
    g.s.c,
    g.projectId,
  );
export function saveIndex(deps, a, id, b) {
  const verify = !!b.indexId;
  const g = access(deps, a, id, verify ? settingsEdit : qs),
    { s, projectId } = g;
  if (verify) {
    const v = s.find("ctr_pv_indices", b.indexId);
    check(
      v?.project_id === projectId && !v.checked_at && v.created_by !== s.me,
      409,
      "Choose an unchecked index entered by another person",
    );
    s.save(
      "ctr_pv_indices",
      { checked_at: instant(deps), checked_by: s.me },
      v,
    );
  } else {
    check(
      valid(b.name) && validMonth(b.month) && valid(b.source),
      422,
      "Enter the index, month and source document",
    );
    const prev = s.one(
      "SELECT * FROM ctr_pv_indices WHERE company_id=? AND project_id=? AND name=? AND month=?",
      s.c,
      projectId,
      b.name.trim(),
      b.month,
    );
    check(!prev?.checked_at, 409, "Index already checked");
    s.save(
      "ctr_pv_indices",
      {
        project_id: projectId,
        name: b.name.trim(),
        month: b.month,
        source: b.source.trim(),
        value_milli: whole(b.valueMilli, Number.MAX_SAFE_INTEGER, 1),
      },
      prev,
    );
  }
  return indices(g);
}
export function working(policy, value, month, list) {
  if (!policy) return { components: [], total: 0 };
  const index = (name, m) => {
    const i = list.find((x) => x.name === name && x.month === m);
    check(i?.checkedAt, 409, "Finance must check " + name + " · " + m);
    return i.valueMilli;
  };
  const components = policy.components.map((c) => {
    if (c.excluded) return { ...c, amountPaise: 0 };
    const base = index(c.index, c.baseMonth),
      current = index(c.index, month);
    const numerator =
        BigInt(value) * BigInt(c.shareBp) * BigInt(current - base),
      denominator = BigInt(base) * 10000n;
    const abs = numerator < 0n ? -numerator : numerator;
    const amountPaise =
      whole(Number((abs + denominator / 2n) / denominator)) *
      (numerator < 0n ? -1 : 1);
    return { ...c, base, current, value, amountPaise };
  });
  const raw = components.reduce((n, c) => n + c.amountPaise, 0);
  return { components, raw, value, total: raw };
}
// The threshold is for the period. Allocate the qualifying amounts back to each BOQ item.
function applyThreshold(policy, parts) {
  if (!policy) return;
  const total = parts.reduce((n, v) => n + v.raw, 0);
  const value = parts.reduce((n, v) => n + v.value, 0);
  if (
    Math.abs(total) <=
    Math.max(policy.thresholdPaise, (value * policy.thresholdBp) / 10000)
  )
    for (const part of parts) part.total = 0;
}
export function billVariation(deps,a,workOrderId,bill,lines){
 const g=access(deps,a,workOrderId,qs);
 const month=bill.billed_on.slice(0,7);
 check(validMonth(month)&&month>=g.pv.baseDate.slice(0,7),422,"Check the bill month");
 return dataFor(g,bill,month,lines);
}
function dataFor(g, bill, month, selected) {
  const { s, projectId, o, pv } = g;
  const list = indices(g),
    items = evaluated(g);
  const lines = selected??s.all(
    "SELECT work_order_item_id id,sum(quantity_milli) qty,sum(amount_paise) amount FROM ctr_bill_lines WHERE company_id=? AND project_id=? AND bill_id=? AND deleted_at IS NULL GROUP BY work_order_item_id",
    s.c,
    projectId,
    bill.id,
  );
  check(lines.length, 422, "Add bill items first");
  const cap = ctrOption(s, projectId, "ctr.pv.back_to_back_cap") && !!pv.client;
  const previous = s
    .all(
      "SELECT p.working FROM ctr_pv_periods p JOIN ctr_bills b ON b.id=p.bill_id WHERE p.company_id=? AND p.work_order_id=? AND b.state='APPROVED' AND b.running_no<? AND b.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY b.running_no",
      s.c,
      o.id,
      bill.running_no,
    )
    .flatMap((p) => JSON.parse(p.working).rows);
  const calculated = lines.map((l) => {
    const item = items.find((i) => i.id === l.id);
    check(item && l.qty > 0 && l.amount >= 0, 422, "Check bill item");
    const expected = working(
      pv.client,
      item.clientRatePaise ? price(l.qty, item.clientRatePaise) : 0,
      month,
      list,
    );
    const sub = working(pv, l.amount, month, list);
    return { l, item, sub, expected };
  });
  applyThreshold(
    pv,
    calculated.map((x) => x.sub),
  );
  applyThreshold(
    pv.client,
    calculated.map((x) => x.expected),
  );
  const rows = calculated.map(({ l, item, sub, expected }) => {
    const earlier = previous.filter((r) => r.itemId === l.id);
    const carry = earlier.at(-1)?.heldPaise || 0;
    // Client billing supplies the certified receipt for this BOQ and period when available.
    const received = g.deps.clientEscalation?.({
      companyId: s.c,
      projectId,
      workOrderId: o.id,
      billId: bill.id,
      itemId: l.id,
      boqLineId: item.boqLineId,
    });
    const clientPaise = received ?? expected.total;
    const wanted = sub.total + carry;
    const paidPaise = cap ? Math.min(wanted, Math.max(0, clientPaise)) : wanted;
    return {
      itemId: l.id,
      description: item.description,
      boq: item.client?.itemCode,
      quantityMilli: l.qty,
      unit: item.unit,
      sub,
      expected,
      clientPaise,
      source: received == null ? "Expected" : "Received",
      carry,
      paidPaise,
      heldPaise: wanted - paidPaise,
      marginPaise: clientPaise - paidPaise,
    };
  });
  return {
    month,
    billId: bill.id,
    rows,
    amountPaise: rows.reduce((n, l) => n + l.paidPaise, 0),
  };
}
export function variation(deps, a, b, save = false) {
  check(valid(b?.workOrderId), 422, "Choose a work order");
  if (save || b.billId != null)
    check(valid(b.billId), 422, "Choose a bill of this work order");
  const g = access(deps, a, b.workOrderId, save ? qs : "ctr.subbill.view"),
    { s, o, projectId } = g;
  const master = {
    key: indexKey,
    clause: g.pv,
    indices: indices(g),
    canEnter: can(a, qs, { projectId }),
    canCheck: can(a, settingsEdit, { projectId }),
  };
  if (!b.billId && !save) return master;
  const bill = s.find("ctr_bills", b.billId || "");
  check(
    bill?.work_order_id === o.id && bill.project_id === projectId,
    422,
    "Choose a bill of this work order",
  );
  const existing = s.one(
    "SELECT * FROM ctr_pv_periods WHERE company_id=? AND bill_id=? AND deleted_at IS NULL",
    s.c,
    bill.id,
  );
  if (existing) {
    check(
      !b.month || b.month === existing.month,
      409,
      "This bill already has a variation",
    );
    return { ...master, ...JSON.parse(existing.working) };
  }
  check(!save || !bill.bill_json,409,"Use bill entry for price variation");
  const month = b.month || (bill.period_to || bill.billed_on)?.slice(0, 7);
  check(
    validMonth(month) &&
      month >= g.pv.baseDate.slice(0, 7) &&
      (!bill.period_to || month === bill.period_to.slice(0, 7)),
    422,
    "Check the bill month",
  );
  const data = dataFor(g, bill, month);
  if (save) {
    check(
      ["DRAFT", "RETURNED"].includes(bill.state),
      409,
      "Choose a draft bill",
    );
    const id = s.save("ctr_pv_periods", {
      work_order_id: o.id,
      project_id: projectId,
      bill_id: bill.id,
      month,
      working: JSON.stringify(data),
    });
    s.save("ctr_bill_adjustments", {
      project_id: projectId,
      bill_id: bill.id,
      code: "PRICE_VARIATION",
      name: "Price variation",
      kind: data.amountPaise < 0 ? "DEDUCT" : "ADD",
      base_paise: bill.gross_paise,
      amount_paise: Math.abs(data.amountPaise),
      source_type: "ctr_pv_periods",
      source_id: id,
      note: month,
    });
    s.save(
      "ctr_bills",
      { net_paise: whole(bill.net_paise + data.amountPaise) },
      bill,
    );
  }
  return { ...master, ...data };
}
