import { scheduleWeights } from "../plan/phasing.js";
import { check, valid } from "../eng/validators.js";
import { list, permitted } from "../proj/commercial.js";
import {
  monthAt,
  profiles,
  spread,
  cashFlow,
} from "../../../client/modules/bud/cashFlow.js";
import { distribute } from "../../../client/modules/bud/saleByWbs.js";
import { financials } from "./views.js";
import { budgetMargin, phases, required, own } from "./service.js";
const validMonth = (m) =>
  typeof m === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(m);
const sum = (values) => values.reduce((a, b) => a + b, 0);
export function phasing(g, d) {
  const m = budgetMargin(g, d);
  const payments = phases(g, d).sort((a, b) => a.month.localeCompare(b.month));
  const months = payments.map((p) => ({
    month: p.month,
    profile: p.profile,
    amount: p.cost_paise,
    items: JSON.parse(p.line_amounts || "{}"),
  }));
  const weights = months.map((x) => x.amount);
  for (const l of m.lines) {
    const values = distribute(l.amount_paise, weights);
    months.forEach((r, i) => {
      r.items[l.id] ??= values[i];
    });
  }
  // A drawdown or transfer moves money between lines, keeping the approved monthly envelope intact.
  const accounts = m.lines.map((l) => ({
    id: l.id,
    balance: sum(months.map((x) => x.items[l.id])) - l.amount_paise,
  }));
  for (const from of accounts.filter((a) => a.balance > 0)) {
    for (const to of accounts.filter((a) => a.balance < 0)) {
      const moved = Math.min(from.balance, -to.balance);
      const parts = distribute(
        moved,
        months.map((x) => x.items[from.id]),
      );
      months.forEach((x, i) => {
        x.items[from.id] -= parts[i];
        x.items[to.id] += parts[i];
      });
      from.balance -= moved;
      to.balance += moved;
    }
  }
  const phasedTotal = sum(weights);
  const unphasedLines = m.lines
    .filter((l) => sum(months.map((x) => x.items[l.id])) !== l.amount_paise)
    .map((l) => l.resource);
  return {
    months,
    profiles,
    phasedTotal,
    unphasedLines,
    reconciled:
      !!months.length &&
      !unphasedLines.length &&
      phasedTotal === d.amount_paise,
  };
}
export function cashInput(g, d, live = true) {
  const m = financials(g, d, budgetMargin(g, d)),
    c = list(g, "proj_contracts")[0];
  const { months } = phasing(g, d),
    info = JSON.parse(d.payload);
  const deductions = JSON.parse(c.terms || "{}")["Deductions from bills"] || [];
  const percent = (name) =>
    Number(deductions.find((x) => x.item === name)?.Percent || 0);
  const received = list(g, "bill_advances").filter(
    (x) => x.direction === "received",
  );
  const terms = {
    advance: Math.round((m.salePaise * c.advance_bp) / 10000),
    advanceMonth: monthAt(info.start, 1),
    retention: c.retention_bp || 0,
    days: c.payment_days || 0,
    gst: c.gst_bp || 0,
    tds: percent("Income tax TDS"),
    gstTds: percent("GST TDS"),
  };
  const actual = {},
    actualPaid = {};
  if (live && permitted(g, "fin.payment.view"))
    for (const r of list(g, "fin_payments")) {
      const month = r.posted_on.slice(0, 7);
      actualPaid[month] = (actualPaid[month] || 0) + r.amount_paise;
    }
  if (live)
    for (const r of [
      ...(permitted(g, "fin.receipt.view") ? list(g, "fin_receipts") : []),
      ...(permitted(g, "bill.advance.view") ? received : []),
    ]) {
      const month = (r.posted_on || r.received_on).slice(0, 7);
      actual[month] = (actual[month] || 0) + r.amount_paise;
    }
  const stages = list(g, "proj_payment_stages"),
    records = list(g, "proj_records");
  const milestones = list(g, "proj_milestone_payments");
  const parts = m.parts.map((p) => ({
    name: p.name,
    amount: p.sale,
    boq: /BOQ/i.test(p.basis),
    names: m.lines
      .filter(
        (l) =>
          l.billing_part === p.name ||
          stages.some(
            (s) =>
              s.part === p.name &&
              s.wbs &&
              s.wbs.split(",").includes(l.wbs_code),
          ),
      )
      .map((l) => l.id),
    events:
      /Milestone/i.test(p.basis) && milestones.length
        ? milestones
            .map((x) => ({
              month: records
                .find((r) => r.id === x.record_id)
                ?.due_on?.slice(0, 7),
              amount:
                x.amount_paise ?? Math.round((p.sale * x.share_bp) / 10000),
            }))
            .filter((e) => e.month)
        : stages
            .filter(
              (s) =>
                s.part === p.name &&
                s.target_on &&
                s.amount_paise &&
                !stages.some(
                  (t) => t.part === p.name && t.parent_code === s.code,
                ),
            )
            .map((s) => ({
              month: s.target_on.slice(0, 7),
              amount: s.amount_paise,
            })),
  }));
  if (!parts.length)
    parts.push({
      name: "Contract",
      amount: m.salePaise,
      boq: true,
      names: [],
      events: [],
    });
  const saved = live ? billingRows(g, d) : [];
  return {
    months,
    lines: m.lines.map((l, i) => ({
      id: l.id,
      name: l.resource,
      type: l.category,
      amount: l.amount_paise,
      credit: m.credit.rows[i].credit,
      term: info.lagSettings?.[l.category]?.term || "STANDARD",
    })),
    terms,
    parts,
    actual,
    actualPaid,
    lags: Object.values(info.lagSettings || {}),
    saved: live && saved.length ? saved : null,
  };
}
// An untouched amendment inherits the approved plan until it is edited or submitted.
export function billingRows(g, d) {
  const plans = list(g, "bud_billing_plan");
  const rows = plans.filter((r) => r.budget_id === d.id);
  if (
    rows.length ||
    !d.parent_id ||
    d.state !== "DRAFT" ||
    !phases(g, d).length
  )
    return rows;
  return plans
    .filter((r) => r.budget_id === d.parent_id)
    .map((r) => ({
      budget_id: d.id,
      month: r.month,
      billing_paise: r.billing_paise,
      receipt_paise: r.receipt_paise,
    }));
}
export function saveBilling(g, d, rows) {
  const old = list(g, "bud_billing_plan").filter((r) => r.budget_id === d.id);
  check(
    Array.isArray(rows) &&
      rows.length &&
      rows.length <= 1200 &&
      rows.every(
        (r) =>
          r &&
          validMonth(r.month) &&
          [r.billed, r.received].every(
            (v) => Number.isSafeInteger(v) && v >= 0,
          ),
      ) &&
      new Set(rows.map((r) => r.month)).size === rows.length &&
      sum(rows.map((r) => r.billed)) === JSON.parse(d.payload).salePaise,
    422,
    "Check monthly values and contract total",
  );
  for (const r of rows)
    g.s.save(
      "bud_billing_plan",
      {
        budget_id: d.id,
        project_id: g.projectId,
        month: r.month,
        billing_paise: r.billed,
        receipt_paise: r.received,
      },
      old.find((x) => x.month === r.month),
    );
  for (const o of old)
    if (!rows.some((r) => r.month === o.month))
      g.s.save("bud_billing_plan", { billing_paise: 0, receipt_paise: 0 }, o);
  return d;
}
export function phaseBudget(g, d, b, lineId = null) {
  required(g, "bud.budget.edit");
  check(d.kind === "BUDGET" && d.state === "DRAFT", 409, "Start a revision");
  check(d.created_by === g.s.me, 403, "Maker only");

  const { start, end, salePaise } = JSON.parse(d.payload);
  const first = b.from || start.slice(0, 7),
    last = b.to || end.slice(0, 7);
  check(
    validMonth(first) &&
      validMonth(last) &&
      first <= last &&
      first >= start.slice(0, 7) &&
      last <= end.slice(0, 7),
    422,
    "Check contract months",
  );
  const dates = [];
  for (let i = 0; monthAt(first, i) <= last; i++) dates.push(monthAt(first, i));
  const lines = budgetMargin(g, d).lines;
  const old = phases(g, d);
  const weights =
    !lineId && b.method === "FROM_SCHEDULE" ? scheduleWeights(g, dates) : null;
  const profile = lineId ? "MANUAL" : weights ? "FROM_SCHEDULE" : b.profile;
  check(
    lineId || weights || Object.hasOwn(profiles, profile),
    422,
    "Choose a phasing profile",
  );
  const allocations = {};
  if (lineId) {
    check(
      Array.isArray(b.months) &&
        b.months.length &&
        b.months.every(
          (r) =>
            r &&
            dates.includes(r.month) &&
            Number.isSafeInteger(r.amount) &&
            r.amount >= 0,
        ) &&
        new Set(b.months.map((x) => x.month)).size === b.months.length,
      422,
      "Check month amounts",
    );
    check(
      lines.some((l) => l.id === lineId) &&
        old.length === dates.length &&
        dates.every((m) => old.some((r) => r.month === m)),
      422,
      "Phase all lines first",
    );
  }
  for (const l of lines) {
    const values = lineId
      ? lineId === l.id
        ? dates.map(
            (month) => b.months.find((x) => x.month === month)?.amount || 0,
          )
        : dates.map(
            (month) =>
              JSON.parse(
                old.find((r) => r.month === month).line_amounts || "{}",
              )[l.id] || 0,
          )
      : weights
        ? distribute(l.amount_paise, weights(l.wbs_code,l.resource))
        : spread(l.amount_paise, dates.length, profile);
    check(sum(values) === l.amount_paise, 422, "Line total must match");
    allocations[l.id] = values;
  }
  const sales = weights
    ? distribute(salePaise, weights("all"))
    : spread(salePaise, dates.length, profile);
  dates.forEach((month, i) => {
    const items = Object.fromEntries(
      lines.map((l) => [l.id, allocations[l.id][i]]),
    );
    g.s.save(
      "bud_phases",
      {
        budget_id: d.id,
        project_id: g.projectId,
        month,
        profile,
        cost_paise: sum(Object.values(items)),
        sale_paise: sales[i],
        line_amounts: JSON.stringify(items),
      },
      old.find((r) => r.month === month),
    );
  });
  for (const r of old)
    if (!dates.includes(r.month))
      g.s.save("bud_phases", { deleted_at: new Date().toISOString() }, r);
  return saveBilling(g, d, cashFlow(cashInput(g, d, false)).rows);
}
export function setLag(g, d, b) {
  required(g, "bud.budget.edit");
  check(
    d.state === "DRAFT" && d.kind === "BUDGET" && d.created_by === g.s.me,
    409,
    "Choose your own draft",
  );
  check(
    valid(b.term) &&
      Number.isInteger(b.days) &&
      b.days >= 0 &&
      b.days <= 365 &&
      budgetMargin(g, d).lines.some((l) => l.category === b.type),
    422,
    "Check type, term and days",
  );
  g.s.save(
    "bud_payment_lags",
    {
      project_id: g.projectId,
      term: b.term,
      resource_type: b.type,
      days: b.days,
    },
    list(g, "bud_payment_lags").find(
      (r) => r.term === b.term && r.resource_type === b.type,
    ),
  );
  // Keep the selected terms on this version even if a project setting later changes.
  const info = JSON.parse(d.payload);
  info.lagSettings = {
    ...info.lagSettings,
    [b.type]: { resource_type: b.type, term: b.term, days: b.days },
  };
  g.s.save("bud_documents", { payload: JSON.stringify(info) }, d);
  return own(g, d.id);
}
