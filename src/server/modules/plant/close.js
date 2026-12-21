import { registerCloseItem } from "../updates/close.js";
import { deliveries } from "./diesel.js";
import { entries, ledger } from "./entries.js";
import { store, offset } from "../updates/store.js";
import { homeEnabled } from "./service.js";

const common = {
  department: "Plant and Machinery",
  module: "plant",
  ownerDesignation: "PLANTMGR",
  demoOwner: "PM",
  perProject: true,
  requiresComplete: true,
  enabled: (deps, c) => homeEnabled(deps, { companyId: c }),
};
function records({ db, c }, period, p, kind) {
  return db
    .prepare(
      `SELECT r.number,r.meter_milli,r.rental_days,w.status FROM plant_records r
 LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.project_id=r.project_id AND w.doc_id=r.id AND w.doc_type='PLANT_RECORD' AND w.deleted_at IS NULL
 WHERE r.company_id=? AND r.project_id=? AND r.kind=? AND r.due_on LIKE ? AND r.deleted_at IS NULL ORDER BY r.number`,
    )
    .all(c, p, kind, period + "-%");
}
function reconciliation({ db, c }, period, p) {
  return db
    .prepare(
      "SELECT * FROM plant_reconciliations WHERE company_id=? AND project_id=? AND period=? AND deleted_at IS NULL",
    )
    .get(c, p, period);
}
registerCloseItem({
  ...common,
  code: "plant.logs",
  title: "Log sheets and meters",
  check(period, p, ctx) {
    const rows = records(ctx, period, p, "shift");
    const recent = entries(store(ctx, { companyId: ctx.c }), p).filter(
      (e) =>
        e.kind === "logs" &&
        e.day.startsWith(period + "-") &&
        !["WITHDRAWN", "REJECTED"].includes(e.state),
    );
    rows.push(
      ...recent.map((e) => ({
        number: e.number,
        meter_milli: e.closing_milli,
        status: e.state,
      })),
    );
    const lines = rows.length ? [] : ["Log sheets missing"];
    for (const r of rows)
      if (r.status !== "APPROVED" || r.meter_milli == null)
        lines.push(r.number + " · Confirm shift and meter");
    return { lines, logs: rows };
  },
});
registerCloseItem({
  ...common,
  code: "plant.diesel",
  title: "Diesel against dip",
  check(period, p, ctx) {
    const first = period + "-01",
      last = new Date(Date.UTC(+period.slice(0, 4), +period.slice(5), 0))
        .toISOString()
        .slice(0, 10);
    const history = entries(store(ctx, { companyId: ctx.c }), p).filter(
      (e) =>
        e.store_id &&
        e.day <= last &&
        !["WITHDRAWN", "REJECTED"].includes(e.state),
    );
    const fuel = history.filter((e) => e.day >= first);
    const pending = fuel
      .filter((e) => e.state !== "APPROVED")
      .map((e) => e.number + " · Confirm diesel entry");
    const balances = [];
    for (const id of new Set(fuel.map((e) => e.store_id))) {
      const group = [
        ...deliveries(store(ctx, { companyId: ctx.c }), p)
          .filter((r) => r.day <= last)
          .map((r) => ({ ...r, state: "APPROVED" })),
        ...history,
      ].filter((e) => e.store_id === id && e.state === "APPROVED");
      const { movements } = ledger(group);
      const opening = movements.find((d) => d.day === offset(first, -1));
      const closing = movements.find((d) => d.day === last);
      const issued = group
        .filter((e) => e.kind === "fuel-issue" && e.day >= first)
        .reduce((n, e) => n + e.litres_milli, 0);
      balances.push({
        store: id,
        issued,
        consumed:
          opening && closing
            ? opening.litres_milli +
              group
                .filter((e) => e.kind === "receipt" && e.day >= first)
                .reduce((n, e) => n + e.litres_milli, 0) -
              closing.litres_milli
            : null,
      });
      if (movements.some((d) => d.day >= first && d.variance))
        pending.push("Diesel issued and dip consumption differ");
    }
    // Retain imported reconciliations. A complete set of month boundary dips also supplies the check.
    const complete =
      balances.length && balances.every((b) => b.consumed != null);
    const r =
      reconciliation(ctx, period, p) ??
      (complete
        ? {
            issued_milli: balances.reduce((n, b) => n + b.issued, 0),
            dip_consumed_milli: balances.reduce((n, b) => n + b.consumed, 0),
          }
        : null);
    const lines =
      r?.issued_milli == null || r.dip_consumed_milli == null
        ? ["Diesel dip reconciliation missing"]
        : r.issued_milli !== r.dip_consumed_milli
          ? ["Diesel issued and dip consumption differ"]
          : [];
    return {
      lines: [...new Set([...lines, ...pending])],
      balances,
      issuedMilli: r?.issued_milli,
      dipMilli: r?.dip_consumed_milli,
    };
  },
});
registerCloseItem({
  ...common,
  code: "plant.hire",
  title: "Hire bills and internal hire",
  check(period, p, ctx) {
    const r = reconciliation(ctx, period, p),
      rows = records(ctx, period, p, "rent");
    const lines = rows
      .filter((x) => x.status !== "APPROVED")
      .map((x) => x.number + " · Hire certification pending");
    const days = rows.reduce((n, x) => n + x.rental_days, 0);
    if (r?.billed_days !== days)
      lines.push("Hire bills and certified days not matched");
    if (r?.internal_days == null || r.internal_days !== r.allocated_days)
      lines.push("Internal hire days not reconciled");
    return {
      lines,
      days,
      billed: r?.billed_days,
      internal: r?.internal_days,
      allocated: r?.allocated_days,
    };
  },
});
