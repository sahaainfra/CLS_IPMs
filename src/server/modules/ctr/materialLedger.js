import { check } from "../eng/validators.js";
import { costing } from "../rmc/energy.js";
import { issueRows, period } from "./materialIssues.js";
import { percent } from "./financeLedger.js";
const sum = (list, key) => list.reduce((n, x) => n + x[key], 0);
export function recoveryRate(f, rate) {
  if (f.plant_grade) return rate;
  return f.basis === "FIXED"
    ? f.fixed_rate_paise
    : rate +
        (f.basis === "ISSUE_RATE_PLUS_PCT" ? percent(rate, f.markup_bp) : 0);
}
function norm(g, f, wbs, measurements) {
  if (f.per_unit_milli) return f.per_unit_milli;
  if (f.plant_grade || measurements.every((m) => m.unit === f.unit))
    return 1000;
  const b = g.s.one(
    `SELECT sum(l.quantity_milli) planned FROM bud_lines l JOIN bud_documents d ON d.id=l.budget_id WHERE d.state='APPROVED' AND l.company_id=? AND l.project_id=? AND l.item_id=? AND l.wbs_code=? AND l.deleted_at IS NULL AND d.deleted_at IS NULL`,
    g.s.c,
    g.projectId,
    f.item_id,
    wbs,
  );
  const work = g.s.one(
    `SELECT sum(b.quantity_milli) qty FROM proj_boq_lines b JOIN proj_records r ON r.id=b.record_id JOIN proj_wbs w ON w.id=b.wbs_id WHERE b.company_id=? AND b.project_id=? AND w.code=? AND r.state='APPROVED' AND b.deleted_at IS NULL AND r.deleted_at IS NULL`,
    g.s.c,
    g.projectId,
    wbs,
  );
  return b.planned && work.qty
    ? Math.round((b.planned * 1000) / work.qty)
    : null;
}
function deliveries(g, f, measurements) {
  if (!f.plant_grade) return [];
  const { s } = g,
    tickets = new Map(),
    costs = new Map();
  const plain = (t) =>
    String(t)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  // A correction is not a new pour.
  for (const m of measurements.filter((x) => !x.correction_of)) {
    const elements = [
      m.location,
      ...(JSON.parse(m.working || "{}").rows || []).map((r) => r.description),
    ]
      .filter(Boolean)
      .map(plain);
    for (const t of s.all(
      `SELECT t.id,t.number,t.plant_id,t.day,t.accepted_milli,t.quantity_milli,t.returned_milli,p.title FROM rmc_tickets t JOIN rmc_pours p ON p.id=t.pour_id AND p.company_id=t.company_id AND p.project_id=t.project_id WHERE t.company_id=? AND t.project_id=? AND t.grade=? AND t.day BETWEEN ? AND ? AND t.received_at IS NOT NULL AND t.deleted_at IS NULL AND p.deleted_at IS NULL`,
      s.c,
      g.projectId,
      f.plant_grade,
      m.measured_from,
      m.measured_to,
    )) {
      if (!elements.includes(plain(t.title)) || tickets.has(t.id)) continue;
      const month = t.day.slice(0, 7),
        key = t.plant_id + month;
      if (!costs.has(key)) {
        const p = s.find("rmc_plants", t.plant_id);
        costs.set(
          key,
          costing(g, { ...p, projectId: g.projectId }, month).rows.find(
            (x) => x.grade === f.plant_grade,
          )?.ratePaise || 0,
        );
      }
      tickets.set(t.id, {
        id: t.id,
        number: t.number,
        day: t.day,
        element: t.title,
        quantity:
          t.accepted_milli ?? t.quantity_milli - (t.returned_milli || 0),
        rate: costs.get(key),
      });
    }
  }
  return [...tickets.values()];
}
export function terms(g) {
  return g.s.all(
    "SELECT * FROM ctr_wo_free_issue WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL ORDER BY name",
    g.s.c,
    g.o.id,
  );
}
// The checked measurements of a work. A correction counts once it is approved.
const measured = (g, from, to, wbs) =>
  g.s.all(
    `SELECT l.quantity_milli,l.unit,l.working,l.location,l.correction_of,m.measured_from,m.measured_to FROM ctr_measurements m JOIN ctr_measurement_lines l ON l.measurement_id=m.id WHERE m.work_order_id=? AND m.company_id=? AND m.checked_on IS NOT NULL AND m.state NOT IN ('DRAFT','REJECTED','CANCELLED','RETURNED') AND (l.correction_of IS NULL OR m.state IN ('APPROVED','BILLED')) AND m.measured_to BETWEEN ? AND ? AND l.wbs_code=? AND l.deleted_at IS NULL AND m.deleted_at IS NULL`,
    g.o.id,
    g.s.c,
    from,
    to,
    wbs || "",
  );
export function account(g, q = {}, inputs = []) {
  const { s, o } = g,
    { from, to, itemId } = period(q),
    issues = issueRows(g, q);
  const rows = terms(g)
    .filter((f) => !itemId || itemId === f.item_id)
    .map((f) => {
      const slips = issues.filter(
        (x) =>
          (!g.doc || x.claimKind !== "MRC") &&
          x.itemId === f.item_id &&
          (!f.wbs_code || x.wbs === f.wbs_code),
      );
      const wbs = f.wbs_code || slips[0]?.wbs;
      const prior = s.one(
        `SELECT l.* FROM ctr_material_account_lines l JOIN ctr_material_accounts a ON a.id=l.account_id WHERE l.free_issue_id=? AND a.state='APPROVED' AND a.period_to<? AND a.deleted_at IS NULL AND l.deleted_at IS NULL ORDER BY a.period_to DESC LIMIT 1`,
        f.id,
        from,
      );
      const opening = prior
        ? prior.in_hand_milli + (prior.due_milli || 0)
        : Math.max(0, f.issued_milli - f.accounted_milli);
      const measurements = measured(g, from, to, wbs);
      const tickets = deliveries(g, f, measurements);
      // An approved correction takes away. In a later period than its original
      // the work of that period may be below nothing.
      const work = measurements.reduce(
          (n, m) =>
            n + (m.correction_of ? -m.quantity_milli : m.quantity_milli),
          0,
        ),
        perUnit = norm(g, f, wbs, measurements);
      const should = Math.round((work * perUnit) / 1000),
        allowance = percent(should, f.allowance_bp),
        allowed = should + allowance;
      const current = slips.filter((x) => x.inPeriod),
        supply = [...current, ...tickets],
        issued = sum(supply, "quantity"),
        returns = slips.flatMap((x) => x.returns);
      const good = sum(
          returns.filter((x) => x.condition === "GOOD"),
          "quantity",
        ),
        credited = percent(sum(returns, "quantity") - good, f.scrap_credit_bp);
      const returned = good + credited,
        net = opening + issued - returned;
      const input = inputs.find((i) => i.freeId === f.id);
      const inHand = input?.inHand ?? 0,
        pending = sum(slips, "pending");
      check(
        Number.isSafeInteger(inHand) &&
          inHand >= 0 &&
          inHand <= Math.max(0, net - pending),
        422,
        "Check the in-hand quantity",
      );
      // Outstanding loans carry forward separately until the closing account.
      const replaceQty = g.doc?.final ? pending : 0;
      const replacement = Math.round((replaceQty * f.replacement_paise) / 1000);
      const difference = net - allowed - inHand - pending,
        excess = Math.max(0, difference) + replaceQty,
        saving = Math.max(0, -difference);
      const rate = issued
        ? Math.round(
            supply.reduce((n, l) => n + l.quantity * l.rate, 0) / issued,
          )
        : prior?.rate_paise || 0;
      const unitRate = recoveryRate(f, rate),
        recovery =
          replacement + Math.round(((excess - replaceQty) * unitRate) / 1000);
      const mrc = s.all(
        `SELECT h.reference,h.state,l.issued_milli issued,l.excess_milli excess,l.recovery_paise recovery FROM inv_reconciliation_lines l JOIN inv_reconciliations h ON h.id=l.reconciliation_id WHERE h.company_id=? AND h.project_id=? AND l.item_id=? AND h.from_on<=? AND h.to_on>=? AND h.state IN ('APPROVED','DRAFT') AND l.deleted_at IS NULL AND h.deleted_at IS NULL`,
        s.c,
        g.projectId,
        f.item_id,
        to,
        from,
      );
      return {
        freeId: f.id,
        itemId: f.item_id,
        name: f.name,
        wbs,
        unit: f.unit,
        opening,
        issued,
        good,
        credited,
        returned,
        net,
        pending,
        work,
        should,
        perUnit,
        allowance,
        allowanceBp: f.allowance_bp,
        allowed,
        inHand,
        excess,
        saving,
        rate,
        replaceQty,
        replacement,
        replacementRate: f.replacement_paise,
        unitRate,
        recovery,
        photoId: input?.photoId || null,
        seenBy: input?.seenBy || null,
        scrap: sum(
          slips.flatMap((x) => x.scraps),
          "quantity",
        ),
        issueIds: current.map((x) => x.id),
        tickets,
        mrc,
        word: excess ? "Over allowance" : "Within allowance",
      };
    });
  return {
    workOrderId: o.id,
    order: o.reference,
    firm: g.firm.name,
    projectId: g.projectId,
    from,
    to,
    rows,
    issues,
  };
}
// Whether any of a free-issue material was given: what was open before the ERP,
// an issue of Stores, or concrete of the plant.
const wasGiven = (g, f, issues) =>
  f.issued_milli > f.accounted_milli ||
  issues.some((l) => l.itemId === f.item_id) ||
  (!!f.plant_grade &&
    deliveries(g, f, measured(g, "2000-01-01", "9999-12-31", f.wbs_code))
      .length > 0);
export function noDues(g) {
  const issues = issueRows(g),
    pending = issues.filter((l) => l.pending);
  const remaining = terms(g).filter(
    (f) =>
      wasGiven(g, f, issues) &&
      !g.s.one(
        `SELECT a.id FROM ctr_material_accounts a JOIN ctr_material_account_lines l ON l.account_id=a.id LEFT JOIN ctr_bills b ON b.id=a.bill_id WHERE l.free_issue_id=? AND a.final=1 AND a.state='APPROVED' AND l.in_hand_milli=0 AND (a.recovery_paise=0 OR b.state='APPROVED') AND a.deleted_at IS NULL AND l.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM inv_issue_slips h JOIN inv_issues i ON h.id=i.slip_id WHERE h.work_order_id=a.work_order_id AND i.item_id=? AND h.state='POSTED' AND h.day>a.period_to)`,
        f.id,
        f.item_id,
      ),
  );
  return {
    clear: !remaining.length && !pending.length,
    remaining: remaining.map((f) => f.name),
    pending: pending.map((l) => ({
      ...l,
      replacement: Math.round(
        (l.pending *
          (terms(g).find((f) => f.item_id === l.itemId)?.replacement_paise ||
            0)) /
          1000,
      ),
    })),
  };
}
