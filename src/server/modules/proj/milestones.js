import { can } from "../../platform/authz/index.js";
import { emit, eventTypes } from "../../platform/events/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { rows, track, enabled } from "./provision.js";
import { isEnabled } from "../core/flags.js";
import { validateMilestones, saveMilestones, projectData } from "./setup.js";
import {
  absent,
  plus,
  difference,
  share,
  ldFrom,
  synchronise,
  usualMilestones,
} from "../../../client/modules/proj/contractTerms.js";

for (const name of ["proj.milestone.achieved", "proj.milestones.late"])
  eventTypes.define(name, {
    module: "proj",
    fields: ["projectId", "milestoneId", "planned"],
  });
for (const name of ["proj.milestone.withheld", "proj.milestone.released"])
  eventTypes.define(name, { module: "proj", money: true });

export const bases = {
  TIME: "Time from start",
  VALUE_SHARE: "Share of contract value",
  DELIVERABLE: "Deliverable",
};
const end = (c) => c.revisedCompletion || c.completion;
const microCode = (code) => /^F-\d+$/.test(code);
const right = (g, key) => can(g.actor, key, { projectId: g.projectId });
export function statusFor(m, asOf, progress) {
  const left = difference(asOf, m.planned);
  const varianceDays = m.actual ? difference(m.planned, m.actual) : null;
  const short =
    m.plannedPct != null && progress != null && m.plannedPct - progress > 5;
  const status = m.waived
    ? "Waived"
    : m.actual
      ? "Achieved"
      : left < 0
        ? "Late"
        : left > 30
          ? "Planned"
          : short
            ? "At risk"
            : "Due soon";
  const lateDays = m.waived ? 0 : Math.max(0, varianceDays ?? -left);
  return {
    status,
    left,
    lateDays,
    varianceDays,
    earlyDays: Math.max(0, -varianceDays),
    gap:
      short && !m.actual && !m.waived
        ? { needs: m.plannedPct, at: progress }
        : null,
    due30: !m.actual && !m.waived && left >= 0 && left <= 30,
    toWithholdPaise: m.contractual && lateDays ? m.withheldPaise || 0 : 0,
  };
}
export function moneyTotals(entries) {
  const withheldPaise = entries.reduce((n, r) => n + r.withheld_paise, 0);
  const releasedPaise = entries.reduce((n, r) => n + r.released_paise, 0);
  return {
    withheldPaise,
    releasedPaise,
    heldPaise: withheldPaise - releasedPaise,
  };
}
// Called by an approved bill posting in its transaction. A note is never a deduction.
export function postMilestoneMoney(g, movement) {
  const { projectId, actor } = g;
  check(
    right(g, "bill.control_tower.view") &&
      actor.roles.some(
        (r) =>
          ["ACC", "ACCMGR"].includes(r.code) &&
          (!r.projectId || r.projectId === projectId),
      ),
    403,
    "Accounts permission required",
  );
  return enterMilestoneMoney(g, movement);
}
// Client billing enters the money of an accepted certification itself, and posts
// it with the bill: `posted` says so, and no second event goes to Accounts.
export function enterMilestoneMoney(
  g,
  { id, bill, withheldPaise = 0, releasedPaise = 0, on, reason, posted = false },
) {
  const { s, projectId, deps, actor } = g;
  check(
    deps.db.isTransaction &&
      valid(bill) &&
      valid(reason) &&
      date(on) &&
      [withheldPaise, releasedPaise].every(
        (v) => Number.isSafeInteger(v) && v >= 0,
      ) &&
      Boolean(withheldPaise) !== Boolean(releasedPaise),
    422,
    "Check the bill movement",
  );
  const m = rows(s, "proj_milestones", projectId).find(
    (r) => r.record_id === id,
  );
  check(m?.contractual, 422, "Select a contractual milestone");
  bill = bill.trim();
  reason = reason.trim();
  const entries = rows(s, "proj_milestone_money", projectId).filter(
    (r) => r.record_id === id,
  );
  const prior = entries.find((r) => r.bill === bill);
  if (prior) {
    check(
      prior.withheld_paise === withheldPaise &&
        prior.released_paise === releasedPaise &&
        prior.posted_on === on &&
        prior.reason === reason,
      409,
      "Bill already linked",
    );
    return prior.id;
  }
  const doc = s.find("proj_records", id);
  check(
    !withheldPaise ||
      (doc.progress_state !== "CLOSED" &&
        doc.due_on < on &&
        (!m.actual || m.actual > doc.due_on)),
    422,
    "Only missed contractual milestones can be withheld",
  );
  const balances = moneyTotals(entries);
  check(
    releasedPaise <= balances.heldPaise &&
      balances.withheldPaise + withheldPaise <= m.withheld_paise,
    422,
    "Check held amount",
  );
  const docId = s.save("proj_milestone_money", {
    project_id: projectId,
    record_id: id,
    bill,
    withheld_paise: withheldPaise,
    released_paise: releasedPaise,
    posted_on: on,
    reason,
  });
  if (posted) return docId;
  emit(
    deps,
    actor,
    withheldPaise ? "proj.milestone.withheld" : "proj.milestone.released",
    {
      docType: "PROJ_MILESTONE",
      docId,
      docNo: bill,
      projectId,
      postingDate: on,
      amountPaise: withheldPaise || releasedPaise,
      party: rows(s, "proj_contracts", projectId)[0].client_code,
      costCode: "MILESTONE",
      taxSplit: {},
    },
  );
  return docId;
}
export function controlTower(g) {
  check(right(g, "bill.control_tower.view"), 403, "Billing access required");
  const r = rows(g.s, "proj_progress", g.projectId)[0];
  return {
    projectId: g.projectId,
    asOf: r?.as_of,
    billedPct: r?.billed ?? null,
    billedPaise:
      r?.billed == null ? null : share(g.projects[0].value_paise, r.billed),
    ...moneyTotals(rows(g.s, "proj_milestone_money", g.projectId)),
  };
}
export function fortnight(asOf, completion, used) {
  const codes = new Set(used.map((m) => m.code)),
    dates = new Set(
      used.filter((m) => microCode(m.code)).map((m) => m.planned),
    );
  let number = Math.max(
    0,
    ...[...codes].filter(microCode).map((c) => +c.slice(2)),
  );
  const proposals = [];
  for (let d = plus(asOf, 0, 15); d && d <= completion; d = plus(d, 0, 15)) {
    if (dates.has(d)) continue;
    const code = "F-" + String(++number).padStart(2, "0");
    proposals.push({
      code,
      planned: d,
      name: "",
      basis: bases.TIME,
      contractual: false,
      paymentLinked: false,
    });
  }
  return proposals;
}
function exposure(c) {
  const ld = ldFrom(c.ldSummary);
  return ld.unit
    ? {
        ...ld,
        ratePaise: share(c.valuePaise, ld.rate),
        capPaise: share(c.valuePaise, ld.cap),
      }
    : null;
}
function stageOf(m, stages, code) {
  if (!m.paymentLinked) return null;
  if (code) return stages.find((r) => r.item === code);
  const words = m.name.toLowerCase();
  const match = stages.find((r) => words.includes(r.Name.toLowerCase()));
  if (match) return match;
  if (m.plannedPct === 100) return stages.at(-1);
  if (m.plannedPct != null) {
    let weight = 0;
    return stages.find((r) => (weight += Number(r.Weight)) >= m.plannedPct);
  }
  return stages.length === 1 ? stages[0] : null;
}
export function register(g, p, asOf = today(g.deps)) {
  const { s, projectId } = g,
    c = p.contract;
  const list = (t) => rows(s, t, projectId);
  const docs = list("proj_records"),
    payments = list("proj_milestone_payments"),
    tracking = list("proj_milestone_tracking"),
    changes = list("proj_milestone_dates"),
    money = list("proj_milestone_money");
  const canBill = right(g, "bill.control_tower.view"),
    billed = canBill ? controlTower(g) : null;
  const snapshots = docs
    .filter((d) => d.kind === "SETUP" && d.state === "APPROVED" && d.setup)
    .map((d) => JSON.parse(d.setup));
  const stages =
    ["EPC", "LUMP_SUM"].includes(c.contractType) &&
    Array.isArray(p.terms["Payment stages"])
      ? p.terms["Payment stages"].filter((s) => !s.Parent)
      : [];
  const forecasts=new Map(list("proj_milestones").map(m=>[m.record_id,m]));
  const linked = right(g, "ctr.contract.view") ? list("ctr_milestones") : [];
  const canManage =
    p.approval === "APPROVED" &&
    right(g, "proj.milestone.manage") &&
    p.lifecycle !== "Closed";
  const ld = exposure(c);
  const files =
    right(g, "core.file.view") &&
    isEnabled(g.deps.db, "ff.core.files", g.deps.config.mode, s.c);
  const data = p.milestones.map((m) => {
    const doc = docs.find((r) => r.id === m.id),
      info = tracking.find((r) => r.record_id === m.id);
    const source = info?.value_source ?? "WORK",
      byBill = source === "BILLED";
    const progress = byBill ? billed?.billedPct : p.done;
    const snapshot = m.actual && snapshots.find((r) => r.asOf === m.actual);
    const pct = snapshot?.[byBill ? "billed" : "done"];
    const actualPaise =
      byBill && !canBill
        ? null
        : (info?.actual_paise ??
          (pct != null ? share(c.valuePaise, pct) : null));
    const facts = statusFor(
      { ...m, waived: doc.progress_state === "CLOSED" },
      asOf,
      progress,
    );
    const entries = money.filter((r) => r.record_id === m.id);
    const balances = moneyTotals(entries);
    const stage = stageOf(m, stages, info?.stage_code);
    const payment = canBill && payments.find((r) => r.record_id === m.id);
    const client = linked.find((r) => r.id === info?.ctr_milestone_id);
    return {
      ...m,
      ...facts,
      forecastDate:forecasts.get(m.id)?.forecast_date,forecastAt:forecasts.get(m.id)?.forecast_at,
      version: doc.version,
      micro: microCode(m.code),
      basis: Object.keys(bases).find((k) => bases[k] === m.basis),
      timeFromStartDays: difference(c.start, m.planned),
      actualPaise,
      valueSource: source,
      variancePaise:
        actualPaise == null || m.plannedPaise == null
          ? null
          : actualPaise - m.plannedPaise,
      note: info?.note || "",
      money: balances,
      toWithholdPaise: Math.max(
        0,
        facts.toWithholdPaise - balances.withheldPaise,
      ),
      bills: entries.map((r) => ({
        bill: r.bill,
        on: r.posted_on,
        reason: r.reason,
        withheldPaise: r.withheld_paise,
        releasedPaise: r.released_paise,
      })),
      history: changes
        .filter((r) => r.record_id === m.id)
        .map((r) => ({
          from: r.previous_on,
          to: r.planned_on,
          reason: r.reason,
          at: r.created_at,
          by: s.person(r.created_by)?.name,
        })),
      stage: stage
        ? { code: stage.item, name: stage.Name, weight: stage.Weight }
        : null,
      // An explicit project payment takes precedence over the linked contract default.
      paysPct: payment?.share_bp ? payment.share_bp / 100 : null,
      paysPaise:
        payment?.amount_paise ??
        (payment?.share_bp
          ? share(c.valuePaise, payment.share_bp / 100)
          : (client?.amount_paise ?? null)),
      ctrMilestoneId: client?.id,
      ld: facts.lateDays && m.contractual ? ld : null,
    };
  });
  const micro = data.filter((m) => m.micro);
  return {
    rows: data,
    today: asOf,
    canManage,
    canBill,
    files,
    canAttach: files && canManage && right(g, "core.file.attach"),
    totals: moneyTotals(money),
    micro: {
      count: micro.length,
      kept: micro.filter((m) => m.actual).length,
      missed: micro.filter((m) => m.status === "Late").length,
      penalty: p.terms["Micro milestones"]?.Penalty,
    },
    stages,
    completion: end(c),
    ld,
    workPct: p.done,
  };
}

function refreshTerms(g, p) {
  const { s, projectId } = g;
  const contract = rows(s, "proj_contracts", projectId)[0],
    title = "Milestone terms";
  const terms = { ...p.terms, [title]: synchronise(p)[title] };
  if (JSON.stringify(p.terms[title]) === JSON.stringify(terms[title])) return;
  // The live schedule may move after signature. Preserve the signed clauses.
  s.save("proj_contracts", { terms: JSON.stringify(terms) }, contract);
}
function notifyLate(deps, actor, s, doc, info) {
  if (info?.late_notified_on === doc.due_on) return;
  s.save(
    "proj_milestone_tracking",
    {
      project_id: doc.project_id,
      record_id: doc.id,
      late_notified_on: doc.due_on,
    },
    info,
  );
  emit(deps, actor, "proj.milestones.late", {
    projectId: doc.project_id,
    milestoneId: doc.id,
    planned: doc.due_on,
  });
}
export function scheduledMilestones(deps) {
  const { db, config } = deps;
  const due = db
    .prepare(
      `SELECT d.* FROM proj_records d JOIN proj_milestones m ON m.company_id=d.company_id AND m.record_id=d.id
 LEFT JOIN proj_milestone_tracking t ON t.company_id=d.company_id AND t.record_id=d.id
 WHERE d.state IN ('ACTIVE','APPROVED') AND d.progress_state <> 'CLOSED' AND d.deleted_at IS NULL AND m.deleted_at IS NULL
 AND m.actual IS NULL AND d.due_on<? AND (t.late_notified_on IS NULL OR t.late_notified_on<>d.due_on)`,
    )
    .all(today(deps));
  for (const doc of due) {
    const actor = { companyId: doc.company_id, userId: "scheduler" },
      s = store(deps, actor);
    if (enabled(deps, s.c) && isEnabled(db, "ff.proj.p1001", config.mode, s.c))
      atomic(db, () =>
        notifyLate(
          deps,
          actor,
          s,
          doc,
          rows(s, "proj_milestone_tracking", doc.project_id).find(
            (r) => r.record_id === doc.id,
          ),
        ),
      );
  }
}
function input(b, start) {
  check(
    b &&
      valid(b.name) &&
      typeof b.code === "string" &&
      /^[A-Z][A-Z0-9-]{0,25}-\d{1,6}$/.test(b.code),
    422,
    "Enter a milestone code and name",
  );
  const basis = Object.hasOwn(bases, b.basis)
    ? bases[b.basis]
    : b.basis || bases.TIME;
  const days = b.timeFromStartDays ?? b.days;
  const offset = [days, b.months].some((v) => v != null && v !== "");
  const targetDate =
    offset && plus(start, Number(b.months || 0), Number(days || 0));
  const planned = b.planned || b.plannedDate || targetDate;
  check(
    planned && (!offset || targetDate === planned),
    422,
    "Check target date and time from start",
  );
  check(
    [b.plannedBp, b.withheldBp].every(
      (v) => v == null || (Number.isSafeInteger(v) && v >= 0 && v <= 10000),
    ),
    422,
    "Check basis points",
  );
  const plannedPct = b.plannedBp != null ? b.plannedBp / 100 : b.plannedPct;
  const withheldPct = b.withheldBp != null ? b.withheldBp / 100 : b.withheldPct;
  check(
    basis !== bases.VALUE_SHARE || (+plannedPct > 0 && +plannedPct <= 100),
    422,
    "Enter a share of contract value",
  );
  check(
    !microCode(b.code) || (!b.contractual && !b.paymentLinked),
    422,
    "Micro milestones are site work",
  );
  check(
    !b.actual && !b.actualDate && (!b.status || b.status === "PLANNED"),
    422,
    "Mark achieved after saving",
  );
  return {
    code: b.code,
    name: b.name.trim(),
    planned,
    days: offset ? days : difference(start, planned),
    months: b.months,
    basis,
    target: b.target || b.name,
    contractual: b.contractual ?? false,
    paymentLinked: b.paymentLinked ?? false,
    plannedPct,
    plannedPaise: b.plannedPaise,
    withheldPct: withheldPct || absent,
    release: b.release,
  };
}
function updateInfo(g, p, m, b, waive = false) {
  const { s, projectId } = g,
    prior = rows(s, "proj_milestone_tracking", projectId).find(
      (r) => r.record_id === m.id,
    );
  if (b.paysPaise != null || b.paysPct != null) {
    check(right(g, "bill.control_tower.view"), 403, "Billing access required");
    const bp = b.paysPct == null ? null : Math.round(100 * b.paysPct);
    check(
      m.paymentLinked &&
        (bp == null
          ? Number.isSafeInteger(b.paysPaise) &&
            b.paysPaise > 0 &&
            b.paysPaise <= p.contract.valuePaise
          : b.paysPaise == null &&
            bp > 0 &&
            bp <= 10000 &&
            bp / 100 === b.paysPct),
      422,
      "Choose one payment amount or percentage",
    );
    s.save(
      "proj_milestone_payments",
      {
        project_id: projectId,
        record_id: m.id,
        amount_paise: b.paysPaise ?? null,
        share_bp: bp,
      },
      rows(s, "proj_milestone_payments", projectId).find(
        (r) => r.record_id === m.id,
      ),
    );
  }
  const source = b.valueSource ?? prior?.value_source ?? "WORK";
  check(["WORK", "BILLED"].includes(source), 422, "Check value basis");
  if (b.valueSource === "BILLED")
    check(right(g, "bill.control_tower.view"), 403, "Billing access required");
  const stage = b.stageCode ?? prior?.stage_code;
  check(
    !stage ||
      (m.paymentLinked &&
        Array.isArray(p.terms["Payment stages"]) &&
        p.terms["Payment stages"].some((r) => r.item === stage)),
    422,
    "Check payment stage",
  );
  const link = b.ctrMilestoneId ?? prior?.ctr_milestone_id;
  if (b.ctrMilestoneId != null) {
    check(right(g, "ctr.contract.view"), 403, "Contract access required");
    check(
      !link ||
        (m.paymentLinked &&
          rows(s, "ctr_milestones", projectId).some(
            (r) =>
              r.id === link &&
              r.contract_id === rows(s, "proj_contracts", projectId)[0].id,
          )),
      422,
      "Check contract milestone",
    );
  }
  check(
    !link || m.paymentLinked,
    422,
    "Keep linked contract milestones payment-linked",
  );
  const note = b.note ?? (waive ? b.reason : undefined) ?? prior?.note ?? "";
  check(
    typeof note === "string" && note.length <= 1000,
    422,
    "Check milestone note",
  );
  let actualPaise = prior?.actual_paise ?? null;
  if (m.actual && m.actual === today(g.deps) && actualPaise == null) {
    const progress = source === "BILLED" ? controlTower(g).billedPct : p.done;
    if (progress != null) actualPaise = share(p.contract.valuePaise, progress);
  }
  s.save(
    "proj_milestone_tracking",
    {
      record_id: m.id,
      project_id: projectId,
      note,
      stage_code: stage || null,
      ctr_milestone_id: link || null,
      value_source: source,
      actual_paise: actualPaise,
    },
    prior,
  );
}
export function writeMilestones(g, p, key, b, params) {
  const { s, projectId, actor, deps } = g,
    c = p.contract,
    now = today(deps);
  check(
    right(g, "proj.milestone.manage"),
    403,
    "Milestone permission required",
  );
  check(
    p.approval === "APPROVED" && p.lifecycle !== "Closed",
    409,
    "Project must be active",
  );
  const list = (t) => rows(s, "proj_" + t, projectId);
  const reserved = s.all(
    "SELECT reference AS code,due_on AS planned FROM proj_records WHERE company_id=? AND project_id=?",
    s.c,
    projectId,
  );
  let added = [],
    changed = null;
  if (["milestone", "micro", "usual"].includes(key)) {
    if (key === "micro") {
      const proposals = fortnight(
        now < c.start ? c.start : now,
        end(c),
        reserved,
      );
      if (b.preview) return { rows: proposals };
      check(
        Array.isArray(b.rows) && b.rows.length,
        422,
        "Name the proposed milestones",
      );
      for (const r of b.rows) {
        if (
          reserved.some((d) => d.code === r?.code && d.planned === r?.planned)
        )
          continue;
        const item = proposals.find(
          (a) => a.code === r?.code && a.planned === r?.planned,
        );
        check(item, 409, "Refresh the fortnight list");
        added.push(
          input(
            { ...item, name: r.name, days: difference(c.start, item.planned) },
            c.start,
          ),
        );
      }
    } else if (key === "usual") {
      added = usualMilestones(p).filter(
        (m) => !reserved.some((d) => d.code === m.code),
      );
    } else {
      const m = input(b, c.start);
      check(
        !reserved.some((d) => d.code === m.code),
        409,
        "Duplicate milestone",
      );
      added = [m];
    }
    if (!added.length) return { rows: [] };
    p.milestones.push(...added);
  } else {
    changed = p.milestones.find((m) =>
      key === "achieve"
        ? m.code === params.code || m.id === params.code
        : m.id === params.id,
    );
    check(changed, 404, "Milestone not found");
    const m = changed,
      d = s.find("proj_records", m.id);
    check(
      (key === "achieve" && b.version == null) || b.version === d.version,
      409,
      "Milestone changed",
    );
    const locked = m.actual || d.progress_state === "CLOSED";
    if (key === "removeMilestone") {
      check(
        !locked &&
          !m.contractual &&
          !m.paymentLinked &&
          !list("milestone_tracking").some(
            (r) => r.record_id === d.id && r.ctr_milestone_id,
          ) &&
          !list("milestone_money").some((r) => r.record_id === d.id) &&
          !s.one(
            "SELECT id FROM core_record_files WHERE company_id=? AND entity_type='proj_milestones' AND entity_id=? AND deleted_at IS NULL",
            s.c,
            d.id,
          ),
        409,
        "Protected milestone",
      );
      const detail = list("milestones").find((r) => r.record_id === d.id);
      s.save("proj_milestones", { deleted_at: instant(deps) }, detail);
      s.save("proj_records", { deleted_at: instant(deps) }, d);
      if (d.featured) s.finish(d.id);
      p.milestones = p.milestones.filter((r) => r !== m);
      refreshTerms(g, p);
      return { id: m.id, deleted: true };
    }
    check(
      !locked ||
        (Object.keys(b).every((k) =>
          ["note", "version", "projectId"].includes(k),
        ) &&
          b.note != null),
      409,
      "Milestone is closed",
    );
    const actual = b.actual || b.actualDate;
    const status = b.status || (actual ? "ACHIEVED" : "PLANNED");
    check(
      ["ACHIEVED", "PLANNED", "WAIVED"].includes(status) &&
        (!actual || status === "ACHIEVED") &&
        (key !== "achieve" || actual),
      422,
      "Check milestone status",
    );
    const planned = b.planned ?? b.plannedDate ?? m.planned;
    if (planned !== m.planned) {
      check(
        valid(b.reason) && date(planned) && status === "PLANNED",
        422,
        "Enter a reason for moving the date",
      );
      const prior = list("milestone_dates").filter((r) => r.record_id === m.id);
      const eot = m.contractual
        ? list("eot").find(
            (r) =>
              r.status === "APPROVED" &&
              !prior.some((h) => h.eot_id === r.id) &&
              planned > m.planned &&
              difference(m.planned, planned) <= r.granted_days,
          )
        : null;
      check(
        !m.contractual || eot,
        422,
        "Contract dates require an approved extension of time",
      );
      s.save("proj_milestone_dates", {
        project_id: projectId,
        record_id: m.id,
        previous_on: m.planned,
        planned_on: planned,
        reason: b.reason,
        eot_id: eot?.id || null,
      });
      m.planned = planned;
      m.days = difference(c.start, planned);
      m.months = null;
    }
    if (status === "ACHIEVED") {
      check(
        date(actual) && actual <= now,
        422,
        "Enter the actual date through today",
      );
      m.actual = actual;
    }
    if (status === "WAIVED")
      check(valid(b.reason), 422, "Enter a waiver reason");
    if (b.name != null) m.name = b.name;
    if (b.contractual != null) {
      check(
        !m.contractual || b.contractual,
        422,
        "Contractual terms are protected",
      );
      m.contractual = b.contractual;
    }
    if (b.paymentLinked != null) m.paymentLinked = b.paymentLinked;
    check(
      !microCode(m.code) || (!m.contractual && !m.paymentLinked),
      422,
      "Micro milestones are site work",
    );
    validateMilestones(c, p.milestones);
    const state =
      status === "WAIVED" ? "CLOSED" : m.actual ? "DONE" : d.progress_state;
    s.save(
      "proj_records",
      { progress_state: state, due_on: m.planned, title: m.name },
      d,
    );
    track(s, { ...d, progress_state: state, due_on: m.planned, title: m.name });
    updateInfo(g, p, m, b, status === "WAIVED");
    if (status === "ACHIEVED")
      emit(deps, actor, "proj.milestone.achieved", {
        projectId,
        milestoneId: m.id,
        planned: m.planned,
        actual: m.actual,
      });
  }
  validateMilestones(c, p.milestones);
  saveMilestones(g, p, p.approval);
  refreshTerms(g, p);
  const docs = list("records");
  for (const m of added) {
    m.id = docs.find((d) => d.reference === m.code).id;
    if (key === "milestone") updateInfo(g, p, m, b);
  }
  const result = register(g, projectData(g), now).rows.filter(
    (r) => r.id === changed?.id || added.some((m) => m.id === r.id),
  );
  for (const r of result.filter((m) => m.status === "Late"))
    notifyLate(
      deps,
      actor,
      s,
      docs.find((d) => d.id === r.id),
      list("milestone_tracking").find((t) => t.record_id === r.id),
    );
  return ["micro", "usual"].includes(key) ? { rows: result } : result[0];
}
