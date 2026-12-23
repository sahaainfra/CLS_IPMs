import { check, valid } from "../eng/validators.js";
import {
  budgetMargin,
  documents,
  own,
  current,
  required,
  effective,
} from "./service.js";
import { percent } from "../../../client/modules/bud/saleByWbs.js";
import { wbsRef } from "../../../client/modules/bud/budgetSplit.js";
export const reasons = (g) =>
  g.s.all(
    "SELECT code,name FROM bud_reason_codes WHERE company_id=? AND active=1 AND deleted_at IS NULL ORDER BY name",
    g.s.c,
  );
export function reason(g, b) {
  check(
    valid(b.reason) && reasons(g).some((r) => r.code === b.reasonType),
    422,
    "Choose a reason code and give details",
  );
  return b.reasonType;
}
export const tier = (amount, base) => Math.ceil((amount * 10000) / base);
export function effect(g, b) {
  required(g, "bud.change.create");
  const d = current(g);
  check(
    d &&
      ["TRANSFER", "DRAWDOWN", "REVISION", "VARIATION"].includes(b.kind) &&
      Number.isSafeInteger(b.amountPaise) &&
      b.amountPaise > 0,
    422,
    "Check budget and amount",
  );
  const m = budgetMargin(g, d),
    from = m.lines.find((l) => l.id === b.from),
    to = m.lines.find((l) => l.id === b.to);
  const revision = ["REVISION", "VARIATION"].includes(b.kind);
  check(
    to?.wbs_code &&
      (revision ||
        (from &&
          from !== to &&
          from.amount_paise >= b.amountPaise &&
          (b.kind === "DRAWDOWN"
            ? from.category === "CONTINGENCY"
            : from.wbs_code))),
    422,
    "Check source, balance and destination",
  );
  if (revision) required(g, "bud.budget.amend");
  const amount = revision ? b.amountPaise * (b.decrease ? -1 : 1) : 0,
    after = m.marginPaise - amount;
  check(
    to.amount_paise + amount >= 0 &&
      Number.isSafeInteger(amount + d.amount_paise),
    422,
    "Check revised cost",
  );
  const bp = tier(b.amountPaise, d.amount_paise);
  const chain =
    b.kind === "DRAWDOWN"
      ? ["PM", "ACCMGR", "PD"]
      : [
          "PCMGR",
          "PM",
          "ACCMGR",
          ...(bp > 200 ? ["PD"] : []),
          ...(bp > 500 ? ["DIR"] : []),
        ];
  return {
    parentId: d.id,
    percent: percent(b.amountPaise, d.amount_paise),
    bp,
    from: revision ? null : from.id,
    to: to.id,
    source: revision ? to.resource : from.wbs_code || from.resource,
    target: to.wbs_code,
    delta: amount,
    before: d.amount_paise,
    after: d.amount_paise + amount,
    marginBefore: m.marginPaise,
    marginAfter: after,
    pctBefore: m.marginPct,
    pctAfter: percent(after, m.salePaise),
    targetPct: m.targetPct,
    contingency: m.contingency - (b.kind === "DRAWDOWN" ? b.amountPaise : 0),
    approvers: chain.map((role) => ({
      role,
      name: g.s.role(role, g.projectId, g.s.me)?.name,
    })),
  };
}
export function compare(g, q) {
  const docs = documents(g, "BUDGET");
  const find = (id) => docs.find((x) => x.id === id || x.reference === id);
  const a = find(q.from),
    b = find(q.to);
  check(a && b && a.id !== b, 422, "Choose two different versions");
  const by = q.by || "wbs";
  check(
    ["line", "resource", "wbs", "cost_head"].includes(by),
    422,
    "Choose comparison",
  );
  const collect = (d) => {
    const rows = new Map();
    for (const l of effective(g, own(g, d.id))) {
      const key =
        by === "wbs"
          ? wbsRef(l)
          : by === "cost_head"
            ? l.category
            : by === "resource"
              ? l.resource
              : [wbsRef(l), l.resource, l.unit, l.billing_part]
                  .filter(Boolean)
                  .join(" · ");
      const old = rows.get(key);
      rows.set(key, {
        amount: (old?.amount || 0) + l.amount_paise,
        reason: l.reason || old?.reason,
      });
    }
    return rows;
  };
  const before = collect(a),
    after = collect(b);
  const rows = [...new Set([...before.keys(), ...after.keys()])].map((key) => {
    const x = before.get(key)?.amount || 0,
      y = after.get(key)?.amount || 0;
    return {
      key,
      before: x,
      after: y,
      difference: y - x,
      pct: x ? percent(y - x, x) : null,
      reason: y !== x ? after.get(key)?.reason || b.reason : "",
    };
  });
  const label = (d) => d.reference + " Rev " + d.revision;
  return {
    from: label(a),
    to: label(b),
    difference: b.amount_paise - a.amount_paise,
    rows,
  };
}
