import { register, seedReasons } from "../../platform/revisions/repository.js";
import { emit, eventTypes, on } from "../../platform/events/index.js";
import { instant } from "../updates/store.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import {
  effective,
  own,
  documents,
  budgetMargin,
  describe,
} from "./service.js";
import { todayIST } from "../../../shared/today.js";
eventTypes.define("bud.budget.revision_started", { module: "bud" });
const entity = "bud.budget";
export function syncRevision(g, d, instance = null) {
  const at = instant(g.deps),
    reg = register(g.deps.db, g.actor, at);
  const old = reg.one(
    "SELECT * FROM core_revisions WHERE company_id=? AND entity_type=? AND record_id=?",
    g.s.c,
    entity,
    d.id,
  );
  const parent = d.parent_id && own(g, d.parent_id);
  const base =
    parent &&
    (reg.one(
      "SELECT * FROM core_revisions WHERE company_id=? AND entity_type=? AND record_id=?",
      g.s.c,
      entity,
      parent.id,
    ) ||
      syncRevision(g, parent));
  const status =
    { APPROVED: "APPROVED_IN_FORCE", WITHDRAWN: "CANCELLED" }[d.state] ||
    d.state;
  const type =
    { QUANTITY_CHANGE: "QTY_CHANGE", RATE_ESCALATION: "RATE_CHANGE" }[
      d.reason_type
    ] || d.reason_type;
  if (!old) seedReasons(g.deps.db, g.s.c, at);
  const known = reg.one(
    "SELECT code FROM core_revision_reasons WHERE company_id=? AND code=?",
    g.s.c,
    type || "OTHER",
  );
  const fields = {
    entity_type: entity,
    entity_key: base?.entity_key || d.id,
    record_id: d.id,
    rev_no: d.revision,
    parent_revision_id: base?.id || null,
    project_id: g.projectId,
    reason_type: d.revision && known ? known.code : "OTHER",
    reason: d.revision
      ? "Revision " + d.revision + " · " + d.reason
      : "Baseline",
    status,
    workflow_instance_id: instance?.id || old?.workflow_instance_id || null,
  };
  if (!old) fields.created_by = d.created_by;
  if (status === "APPROVED_IN_FORCE") fields.approved_at = at;
  if (status === "SUPERSEDED") fields.superseded_at = at;
  const lines = new Map();
  for (const l of effective(g, d)) {
    const key = JSON.stringify([
      l.wbs_code,
      l.resource,
      l.unit,
      l.billing_part,
    ]);
    let n = 0;
    while (lines.has(key + n)) n++;
    lines.set(key + n, {
      amount: l.amount_paise,
      quantity: l.quantity_milli,
      rate: l.rate_paise,
      code: l.cost_code,
    });
  }
  const row = reg.capture(old, fields, {
    effectiveFrom: todayIST(at),
    summary: { amount: d.amount_paise, reference: d.reference },
    lines,
  });
  const payload = {
    entityType: entity,
    projectId: g.projectId,
    recordId: d.id,
    revisionId: row.id,
    revNo: d.revision,
    reason: d.reason,
  };
  if (!old && d.revision && status === "DRAFT")
    emit(g.deps, g.actor, "bud.budget.revision_started", payload);
  if (status === "APPROVED_IN_FORCE" && instance)
    emit(g.deps, g.actor, "core.revision.approved", payload);
  return row;
}
on("core.revision.approved", (p, actor, deps) => {
  if (p.entityType !== entity) return;
  const row = register(deps.db, actor, instant(deps)).row(p.revisionId);
  check(
    row?.record_id === p.recordId && row.status === "APPROVED_IN_FORCE",
    409,
    "Unapproved revision",
  );
});
export function history(g) {
  return documents(g)
    .filter((d) => d.kind === "BUDGET" || d.reference.startsWith("BCR-"))
    .map((d) => {
      const r = describe(g, d);
      const m = d.kind === "BUDGET" ? budgetMargin(g, d) : null;
      return {
        ...r,
        details: undefined,
        marginPaise: m?.marginPaise,
        pct: m?.marginPct,
        created: d.created_at,
      };
    })
    .sort(
      (a, b) => a.created.localeCompare(b.created) || a.revision - b.revision,
    );
}
export function changeRates(g, svc, d, b) {
  check(
    d.kind === "BUDGET" &&
      d.parent_id &&
      valid(b.reason) &&
      (!b.from || date(b.from)) &&
      (valid(b.item) || valid(b.resource)),
    422,
    "Choose a revision, resource, rate and reason",
  );
  const lines = effective(g, d)
    .filter((l) => (b.item ? l.item_id === b.item : l.resource === b.resource))
    .map((l) => ({ id: l.id, ratePaise: b.ratePaise }));
  check(
    lines.length && Number.isSafeInteger(b.ratePaise) && b.ratePaise > 0,
    422,
    "Check resource and new rate",
  );
  const saved = svc.adjust(d, {
    lines,
    reason: b.reason + (b.from ? " from " + b.from : ""),
  });
  const m = budgetMargin(g, saved);
  return {
    ...describe(g, saved),
    changed: lines.length,
    lines: m.lines.filter((l) => lines.some((x) => x.id === l.id)),
    total: m.costPaise,
    marginPaise: m.marginPaise,
  };
}
