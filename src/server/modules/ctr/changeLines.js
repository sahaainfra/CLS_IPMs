import { clause } from "./variation.js";
import { randomUUID } from "node:crypto";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { note } from "../proc/workRfqs.js";
import { mapItem, sources, evaluate, whole, price } from "./workBudget.js";
import { standards, termsOf } from "./workTerms.js";
import { evaluated } from "./workOrders.js";
import { ctrOption } from "./values.js";
import { today } from "../updates/store.js";

export const changeFlag = "ff.ctr.p1707",
  changeType = "CTR_WO_CHANGE",
  amendRight = "ctr.workorder.amend",
  closeRight = "ctr.workorder.close";
export const changeTable = "ctr_wo_revisions";
export function baseOrder(g) {
  const { o } = g,
    meta = JSON.parse(o.order_detail || "{}");
  const terms = {
    ...standards(g, sources(g).contract),
    retentionBp: o.retention_bp,
    advanceBp: o.advance_bp,
    securityBp: o.security_bp,
    toleranceBp: o.tolerance_bp,
    ...meta.terms,
  };
  if (o.payment_days != null) terms.paymentDays = o.payment_days;
  return {
    amountPaise: o.amount_paise,
    endsOn: o.ends_on,
    terms,
    pv: meta.pv ?? null,
    items: evaluated(g).map(({ gate, ...l }) => l),
  };
}
export function options(g) {
  const { s, projectId: p } = g;
  const list = (q, ...a) => s.all(q, s.c, p, ...a);
  return {
    delays: list(
      "SELECT id,reference,title FROM plan_documents WHERE company_id=? AND project_id=? AND kind='DELAY' AND state='APPROVED' AND deleted_at IS NULL",
    ),
    variations: list(
      "SELECT id,reference,title FROM proj_records WHERE company_id=? AND project_id=? AND kind='CHANGE' AND state='APPROVED' AND deleted_at IS NULL",
    ),
    analyses: list(
      "SELECT id,code,title,rate_paise ratePaise,unit FROM est_items WHERE company_id=? AND project_id=? AND analysis_id IS NOT NULL AND rate_paise>0 AND deleted_at IS NULL",
    ),
    quotes: list(
      "SELECT f.id,f.name FROM core_record_files r JOIN core_files f ON f.id=r.file_id WHERE r.company_id=? AND f.project_id=? AND r.entity_type='ctr_work_orders' AND r.kind='QUOTE' AND f.deleted_at IS NULL AND r.deleted_at IS NULL AND r.entity_id=?",
      g.o.id,
    ),
  };
}
function extra(g, src, b, choices) {
  const basis = b.rateBasis;
  check(
    ["CLIENT", "ANALYSIS", "MARKET"].includes(basis),
    422,
    "Choose an extra item rate basis",
  );
  let rate = b.ratePaise;
  if (basis === "CLIENT")
    rate = src.boq.find((l) => l.id === b.boqLineId)?.ratePaise;
  const analysis = choices.analyses.find((l) => l.id === b.analysisId);
  if (basis === "ANALYSIS") rate = analysis?.ratePaise;
  if (basis === "MARKET")
    check(
      Array.isArray(b.quoteIds) &&
        new Set(b.quoteIds).size === 3 &&
        b.quoteIds.every((id) => choices.quotes.some((q) => q.id === id)),
      422,
      "Attach three different market quotes",
    );
  const row = mapItem(src, g.o.type, {
    ...b,
    ratePaise: rate,
    id: randomUUID(),
  });
  check(
    row.client || (row.notInBoq && row.internalReason),
    422,
    "Choose BOQ or give the internal work reason",
  );
  check(
    !analysis || analysis.unit === row.unit,
    422,
    "Rate analysis unit does not match",
  );
  const workFrom = b.workFrom || null;
  if (workFrom) check(date(workFrom), 422, "Check work date");
  return {
    ...row,
    rateBasis: basis,
    analysisId: analysis?.id,
    quoteIds: b.quoteIds,
    workFrom,
    lateReason: note(b.lateReason),
    extra: true,
  };
}
export function measurementTotal(g, id) {
  return g.s.one(
    `SELECT coalesce(sum(CASE WHEN l.correction_of IS NULL THEN l.quantity_milli WHEN m.state IN ('APPROVED','BILLED') THEN -l.quantity_milli ELSE 0 END),0) qty FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id WHERE l.company_id=? AND m.work_order_id=? AND l.work_order_item_id=? AND m.state NOT IN ('REJECTED','CANCELLED','WITHDRAWN') AND m.deleted_at IS NULL AND l.deleted_at IS NULL`,
    g.s.c,
    g.o.id,
    id,
  ).qty;
}
export function checkMeasurement(g, b) {
  const line = g.s.one(
    "SELECT * FROM ctr_work_order_items WHERE company_id=? AND work_order_id=? AND id=? AND deleted_at IS NULL",
    g.s.c,
    g.o.id,
    b.itemId || "",
  );
  if (b.periodStart) check(date(b.periodStart), 422, "Check work date");
  const detail = JSON.parse(line?.work_detail || "{}"),
    prior = ctrOption(g.s, g.projectId, "ctr.opt.extra_item_prior_approval");
  const late =
    detail.extraApprovedOn &&
    (!b.periodStart || b.periodStart < detail.extraApprovedOn);
  check(
    line && (!late || !prior),
    422,
    prior
      ? "Extra item not approved before the work: start an amendment"
      : "Waiting for an amendment",
  );
  const used = line.certified_milli + measurementTotal(g, line.id),
    ask = whole(b.quantityMilli, Number.MAX_SAFE_INTEGER, 1),
    limit =
      line.quantity_milli +
      Math.floor((line.quantity_milli * g.o.tolerance_bp) / 10000);
  const fmt = (q) => (q / 1000).toFixed(3);
  if (used + ask > limit)
    throw Object.assign(
      new Error(
        "Needs an amendment: " +
          fmt(used) +
          " + " +
          fmt(ask) +
          " " +
          line.unit +
          " would pass " +
          fmt(limit) +
          " " +
          line.unit,
      ),
      {
        status: 422,
        fieldErrors: { itemId: line.id, quantityMilli: used + ask },
      },
    );
  return {
    itemId: line.id,
    usedMilli: used,
    allowedMilli: limit,
    late: !!late,
  };
}
export function prepare(g, b, previous, kind) {
  const before = previous?.before ?? baseOrder(g),
    old = previous?.after ?? before;
  const src = sources(g),
    opts = options(g);
  const endsOn = b.endsOn ?? old.endsOn,
    delayId = b.delayId ?? old.delayId;
  if (endsOn !== before.endsOn) {
    check(
      date(endsOn) && endsOn >= g.o.starts_on,
      422,
      "Check the new end date",
    );
    check(
      !opts.delays.length || opts.delays.some((d) => d.id === delayId),
      422,
      "Select the delay record",
    );
  }
  const edits = b.items || [];
  check(
    Array.isArray(edits) &&
      edits.every((l) => l && old.items.some((x) => x.id === l.id)) &&
      new Set(edits.map((l) => l.id)).size === edits.length,
    422,
    "Choose existing work items",
  );
  const items = old.items.map((l) => {
    const patch = edits.find((x) => x.id === l.id) || {};
    const quantityMilli = whole(
        patch.quantityMilli ?? l.quantityMilli,
        Number.MAX_SAFE_INTEGER,
        1,
      ),
      ratePaise = whole(
        patch.ratePaise ?? l.ratePaise,
        Number.MAX_SAFE_INTEGER,
        1,
      );
    const variationId = patch.variationId ?? l.variationId;
    if (variationId)
      check(
        opts.variations.some((x) => x.id === variationId),
        422,
        "Select an approved client variation",
      );
    if (l.extra && l.rateBasis !== "MARKET")
      check(
        ratePaise === l.ratePaise,
        422,
        "Use the rate from the selected basis",
      );
    const ref = l.basis === "Client" ? l.clientRatePaise : l.budgetRatePaise,
      amountPaise = price(quantityMilli, ratePaise);
    return {
      ...l,
      quantityMilli,
      ratePaise,
      amountPaise,
      variationId,
      negative: ref != null && ratePaise > ref,
      marginPaise: ref == null ? null : price(quantityMilli, ref) - amountPaise,
    };
  });
  check(
    Array.isArray(b.extraItems ?? []) &&
      items.length + (b.extraItems?.length || 0) <= 500,
    422,
    "Check extra items",
  );
  for (const x of b.extraItems || []) {
    check(x && typeof x === "object", 422, "Check the extra item");
    const l = extra(g, src, x, opts);
    if (x.variationId) {
      check(
        opts.variations.some((v) => v.id === x.variationId),
        422,
        "Select an approved client variation",
      );
      l.variationId = x.variationId;
    }
    items.push(l);
  }
  const terms = termsOf(
    before.terms,
    before.terms,
    { ...old.terms, ...b.terms },
    b.reason,
  ).terms;
  return {
    kind,
    before,
    after: {
      endsOn,
      delayId,
      items,
      terms,
      pv: b.pv === undefined ? old.pv : clause(g, b.pv),
      amountPaise: whole(items.reduce((n, l) => n + l.amountPaise, 0)),
    },
  };
}
export function differences(g, data, record = false, historical = false) {
  const { before, after, kind } = data;
  const lines = after.items.map((l) => {
    const was = before.items.find((x) => x.id === l.id);
    const changePaise = l.amountPaise - (was?.amountPaise ?? 0),
      changeMilli = l.quantityMilli - (was?.quantityMilli ?? 0);
    return { ...l, before: was ?? null, changeMilli, changePaise };
  });
  const terms = Object.keys(after.terms).filter(
    (k) => after.terms[k] !== before.terms[k],
  );
  const changePaise = after.amountPaise - before.amountPaise;
  const pvChanged = JSON.stringify(after.pv) !== JSON.stringify(before.pv);
  const full =
    kind !== "AMEND" ||
    terms.length ||
    pvChanged ||
    lines.some(
      (l) =>
        !l.before ||
        l.changeMilli > 0 ||
        l.ratePaise !== l.before.ratePaise ||
        l.variationId !== l.before.variationId,
    );
  const negative = lines.some((l) => l.negative && !l.before?.negative);
  const late = lines.filter(
    (l) => !l.before && l.extra && l.workFrom && l.workFrom < today(g.deps),
  );
  if (historical && data.gates)
    lines.forEach((l, i) => {
      l.gate = data.gates[i];
    });
  else if (kind === "AMEND") evaluate(g, lines, g.o.id, record);
  return {
    lines,
    changePaise,
    terms,
    pvChanged,
    late,
    negative,
    route: full ? "CTR_WO" : "CTR_WO_RELEASE",
    changed: !!(
      full ||
      before.endsOn !== after.endsOn ||
      lines.some((l) => l.changeMilli)
    ),
  };
}
