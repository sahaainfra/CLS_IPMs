import { register, seedReasons } from "../../platform/revisions/repository.js";
import { emit } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { instant, offset } from "../updates/store.js";
import { current, effective } from "../bud/service.js";
import { days } from "./network.js";
import { exposure, projectMilestones } from "./milestones.js";
import { rows, protocol } from "./service.js";
import { todayIST } from "../../../shared/today.js";

const entity = "plan.baseline";
export const kinds = {
  ORIGINAL: "Original",
  EOT: "Time extension (EOT)",
  RESEQUENCE: "Re-sequencing",
  SCOPE: "Scope change",
  OTHER: "Other",
};
const open = (d) => ["DRAFT", "SUBMITTED", "RETURNED"].includes(d.state);
const allowed = (g, right) => can(g.actor, right, { projectId: g.projectId });
export const visible = (g) =>
  allowed(g, "plan.baseline.view") &&
  isEnabled(g.deps.db, "ff.plan.p1303", g.deps.config.mode, g.s.c);
const registry = (g) => register(g.deps.db, g.actor, instant(g.deps));
const registered = (g, id) =>
  g.s.one(
    "SELECT * FROM core_revisions WHERE company_id=? AND project_id=? AND entity_type=? AND record_id=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    entity,
    id,
  );
const payload = (d) => JSON.parse(d.payload);
const project = (g) =>
  g.s.one(
    "SELECT * FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
const documents = (g) =>
  rows(g, "documents")
    .filter((d) => d.kind === "BASELINE")
    .sort((a, b) => a.baseline_no - b.baseline_no);
const scheduleOf = (g, p) =>
  rows(g, "documents").find(
    (d) => d.kind === "SCHEDULE" && d.id === p.schedule,
  );
const live = (ds) => ds.find((d) => d.state === "APPROVED");
// Abandoned originals retain their document numbers. Only the first approved plan starts the series.
export const nextBaselineNo = (ds) =>
  live(ds) ? 1 + Math.max(...ds.map((d) => d.baseline_no)) : 0;
const root = (g, d) => {
  if (d.baseline_no === 0) return d.id;
  const original = documents(g).find(
    (r) => r.baseline_no === 0 && ["APPROVED", "SUPERSEDED"].includes(r.state),
  );
  return original?.id || d.id;
};
function projection(g, d) {
  const p = payload(d),
    end = project(g).end_date;
  return new Map(
    rows(g, "activities")
      .filter((t) => t.schedule_id === p.schedule)
      .map((t) => {
        const completion = !!t.milestone && t.contract_date === end;
        const finish = completion
          ? d.finish_date
          : (p.milestoneDates?.[t.milestone] ??
            (p.useSchedule ? t.finish : t.baseline_date || t.finish));
        return [
          t.code,
          {
            code: t.code,
            title: t.title,
            starts: t.milestone ? finish : t.starts,
            finish,
            critical: t.critical,
            milestone: t.milestone,
            contract_date: t.contract_date,
            wbs_code: t.wbs_code,
            completion,
          },
        ];
      }),
  );
}
export function frozen(g, d) {
  if (!d) return new Map();
  const row = registered(g, d.id);
  return row ? registry(g).materialize(row.id) : projection(g, d);
}
export function syncBaseline(g, d, instance = null, edit = false) {
  const reg = registry(g),
    prior = registered(g, d.id),
    at = instant(g.deps),
    p = payload(d);
  const status =
    { APPROVED: "APPROVED_IN_FORCE", WITHDRAWN: "CANCELLED" }[d.state] ||
    d.state;
  const fields = {
    status,
    workflow_instance_id: instance?.id || prior?.workflow_instance_id || null,
  };
  if (status === "APPROVED_IN_FORCE")
    fields.approved_at = instance?.updated_at || d.updated_at;
  if (status === "SUPERSEDED") fields.superseded_at = d.updated_at;
  let row;
  if (prior && !edit) row = reg.save(prior, fields);
  else {
    seedReasons(g.deps.db, g.s.c, at);
    const parent = p.parentId && registered(g, p.parentId);
    const type = p.revisionType;
    const key = { SCOPE: "SCOPE_CHANGE", ORIGINAL: "OTHER" }[type] || type;
    row = reg.capture(
      prior,
      {
        ...fields,
        entity_type: entity,
        entity_key: root(g, d),
        record_id: d.id,
        rev_no: d.baseline_no,
        parent_revision_id: parent?.id || null,
        project_id: g.projectId,
        reason_type: key,
        reason: d.baseline_no
          ? "Revision " + d.baseline_no + " · " + d.title
          : "Baseline",
        created_by: d.created_by,
      },
      {
        effectiveFrom: todayIST(d.created_at),
        summary: {
          reference: d.reference,
          finish: d.finish_date,
          schedule: p.schedule,
          kind: type,
        },
        lines: projection(g, d),
      },
    );
  }
  if (status === "APPROVED_IN_FORCE" && instance && !edit)
    emit(g.deps, g.actor, "core.revision.approved", {
      entityType: entity,
      projectId: g.projectId,
      recordId: d.id,
      revisionId: row.id,
      revNo: d.baseline_no,
      reason: d.title,
    });
  return row;
}
function differences(left, right, by = "activity", only = "all") {
  check(
    ["activity", "milestone"].includes(by),
    422,
    "Choose activity or milestone",
  );
  if (by === "milestone") {
    // The WBS activity code can change between editions while the contractual milestone stays the same.
    const milestones = (entries) =>
      new Map(
        [...entries.values()]
          .filter((t) => t.milestone)
          .map((t) => [t.milestone, t]),
      );
    left = milestones(left);
    right = milestones(right);
  }
  const list = [];
  for (const code of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(code),
      b = right.get(code),
      t = b || a;
    const delta = a && b ? days(b.finish, a.finish) : null;
    const changed = !!(
      a &&
      b &&
      (delta ||
        a.starts !== b.starts ||
        a.title !== b.title ||
        a.wbs_code !== b.wbs_code ||
        a.milestone !== b.milestone)
    );
    list.push({
      code,
      activityCode: t.code,
      title:
        by === "milestone" && t.title.startsWith(t.milestone + " ")
          ? t.title.slice(t.milestone.length + 1)
          : t.title,
      oldDate: a?.finish ?? null,
      newDate: b?.finish ?? null,
      delta,
      word: !a
        ? "Added"
        : !b
          ? "Removed"
          : delta < 0
            ? "Earlier"
            : delta > 0
              ? "Later"
              : changed
                ? "Changed"
                : "Unchanged",
      flags: {
        added: !a,
        removed: !b,
        changed,
        earlier: delta < 0,
        later: delta > 0,
        slipped: delta > 0,
        critical: !!t.critical,
        milestones: !!t.milestone,
      },
    });
  }
  const counts = { all: list.length };
  for (const key of [
    "added",
    "removed",
    "changed",
    "earlier",
    "later",
    "slipped",
    "critical",
    "milestones",
  ])
    counts[key] = list.filter((t) => t.flags[key]).length;
  check(
    typeof only === "string" && Object.hasOwn(counts, only),
    422,
    "Unknown comparison filter",
  );
  return {
    counts,
    rows: only === "all" ? list : list.filter((t) => t.flags[only]),
  };
}
export function compareBaselines(g, q) {
  check(
    valid(q.a) && valid(q.b) && q.a !== q.b,
    422,
    "Choose two different baselines",
  );
  const ds = documents(g),
    a = ds.find((r) => r.id === q.a),
    b = ds.find((r) => r.id === q.b);
  check(a && b, 404, "Baseline unavailable");
  return {
    a: a.baseline_no,
    b: b.baseline_no,
    oldFinish: a.finish_date,
    newFinish: b.finish_date,
    versions: [a.version, b.version],
    ...differences(frozen(g, a), frozen(g, b), q.by, q.only),
  };
}
export function delayContext(g, d) {
  const p = payload(d);
  if (!p.impactDays) return { money: false, impactDays: 0 };
  const schedule = scheduleOf(g, p),
    parent = live(documents(g));
  const previous = parent?.finish_date || project(g).end_date;
  const before = frozen(g, parent);
  const after = new Map(
    [...before].map(([k, v]) => [
      k,
      { ...v, finish: offset(v.finish, p.impactDays) },
    ]),
  );
  const context = impact(
    g,
    {
      payload: JSON.stringify({
        ...p,
        revisionType: "EOT",
        parentId: parent?.id || null,
      }),
      finish_date: offset(previous, p.impactDays),
    },
    before,
    after,
  );
  const contract = g.s.one(
    "SELECT ld_bp,ld_cap_bp FROM proj_contracts WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
  const terms = contract && {
    ...contract,
    value_paise: project(g).value_paise,
  };
  const late = days(schedule.finish_date, previous);
  return {
    ...context,
    impactDays: p.impactDays,
    exposedPaise:
      (exposure(terms, late)?.amount || 0) -
      (exposure(terms, late - p.impactDays)?.amount || 0),
    money: true,
  };
}
export function financeCard(g, flow) {
  if (
    flow?.waitingWith?.role !== "ACCMGR" ||
    !flow.canAct.includes("approve") ||
    !allowed(g, "bud.budget.view") ||
    !isEnabled(g.deps.db, "ff.bud.p1201", g.deps.config.mode, g.s.c)
  )
    return null;
  const context = JSON.parse(
    g.s.one(
      "SELECT context FROM wf_instances WHERE id=? AND company_id=?",
      flow.instanceId,
      g.s.c,
    ).context,
  );
  const { savedPaise, overheadPaise, payments, budgetRef, exposedPaise } =
    context;
  const budget = current(g);
  return {
    savedPaise,
    overheadPaise,
    payments,
    budgetRef,
    exposedPaise,
    budgetId: budget?.id,
    needsRevision: overheadPaise > 0 && budget?.reference === budgetRef,
  };
}
function impact(g, d, before, after) {
  const p = payload(d);
  if (!["EOT", "SCOPE"].includes(p.revisionType)) return {};
  const proj = project(g),
    contract = g.s.one(
      "SELECT ld_summary,ld_bp,ld_cap_bp FROM proj_contracts WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
    );
  const parent = p.parentId && g.s.find("plan_documents", p.parentId);
  const forecast = scheduleOf(g, p).finish_date;
  const previous = parent?.finish_date || proj.end_date,
    extra = Math.max(0, days(d.finish_date, previous));
  const terms = contract && { ...contract, value_paise: proj.value_paise };
  const cost = (finish) => exposure(terms, days(forecast, finish))?.amount || 0;
  const budget = current(g);
  const overheads =
    budget &&
    effective(g, budget)
      .filter((l) => l.category === "OVERHEAD")
      .reduce((v, l) => v + l.amount_paise, 0);
  // Budget phasing uses 30-day months. Clamp month ends to day 30.
  const ordinal = (s) => {
    const [year, month, day] = s.split("-").map(Number);
    return year * 360 + month * 30 + Math.min(day, 30);
  };
  const span = ordinal(proj.end_date) - ordinal(proj.start_date);
  const milestones = projectMilestones(g);
  const payments = differences(
    before,
    after,
    "milestone",
    "changed",
  ).rows.flatMap((r) => {
    const m = milestones.find((x) => x.code === r.code);
    if (!m?.payment_linked || !r.delta) return [];
    return [
      {
        code: r.code,
        oldDate: r.oldDate,
        newDate: r.newDate,
        amountPaise:
          m.payment ??
          (m.share_bp
            ? Math.round((proj.value_paise * m.share_bp) / 10000)
            : m.contractPayment),
      },
    ];
  });
  return {
    savedPaise:
      terms?.ld_bp == null || terms.ld_cap_bp == null
        ? null
        : Math.max(0, cost(previous) - cost(d.finish_date)),
    savedDays: Math.min(extra, Math.max(0, days(forecast, previous))),
    overheadPaise:
      budget && span > 0 ? Math.round((overheads * extra) / span) : null,
    budgetRef: budget?.reference,
    payments,
  };
}
export function submission(g, d) {
  check(
    allowed(g, "plan.baseline.create") && visible(g) && d.created_by === g.s.me,
    403,
    "Baseline maker required",
  );
  const p = payload(d),
    parent = live(documents(g));
  check(
    (parent?.id ?? null) === (p.parentId ?? null),
    409,
    "The approved baseline changed",
  );
  const info = impact(g, d, frozen(g, parent), frozen(g, d));
  const update = { ...p, ...info };
  g.s.save("plan_documents", { payload: JSON.stringify(update) }, d);
  return workflowFields(update);
}
function workflowFields(p) {
  return {
    revisionType: p.revisionType,
    impactDays: p.days || 0,
    savedPaise: p.savedPaise,
    overheadPaise: p.overheadPaise,
    payments: p.payments,
    budgetRef: p.budgetRef,
    money: ["EOT", "SCOPE"].includes(p.revisionType),
  };
}
export function adopt(g, dates, ref) {
  // Upgrade the pre-register demo in chronological order without replaying decisions.
  let parent;
  for (const d of documents(g)) {
    if (!registered(g, d.id)) {
      const p = {
        ...payload(d),
        parentId: parent?.id,
        reference: d.baseline_no ? ref : d.reference,
        summary: d.title,
        milestoneDates: dates[d.baseline_no] || {},
      };
      d.payload = JSON.stringify(p);
      const wf = g.s.one(
        "SELECT * FROM wf_instances WHERE company_id=? AND doc_type='PLAN_BASELINE' AND doc_id=?",
        g.s.c,
        d.id,
      );
      Object.assign(p, impact(g, d, frozen(g, parent), projection(g, d)));
      d.payload = JSON.stringify(p);
      g.s.save("plan_documents", { payload: d.payload }, d);
      if (wf)
        g.s.save(
          "wf_instances",
          {
            context: JSON.stringify({
              ...JSON.parse(wf.context),
              ...workflowFields(p),
            }),
          },
          wf,
        );
      syncBaseline(g, d, wf, true);
    }
    if (["APPROVED", "SUPERSEDED"].includes(d.state)) parent = d;
  }
}
function redact(g, p) {
  const copy = { ...p };
  if (
    !allowed(g, "bud.budget.view") ||
    !isEnabled(g.deps.db, "ff.bud.p1201", g.deps.config.mode, g.s.c)
  ) {
    delete copy.overheadPaise;
    delete copy.budgetRef;
  }
  if (
    !allowed(g, "ctr.contract.view") ||
    !allowed(g, "proj.project.view") ||
    !isEnabled(g.deps.db, "ff.proj.p1001", g.deps.config.mode, g.s.c) ||
    !isEnabled(g.deps.db, "ff.ctr.p2101", g.deps.config.mode, g.s.c)
  ) {
    delete copy.savedPaise;
    delete copy.savedDays;
    delete copy.payments;
  }
  if (copy.overheadPaise > 0) {
    const budget = current(g);
    copy.budgetId = budget?.id;
    copy.needsRevision = budget?.reference === copy.budgetRef;
    copy.canAmend = allowed(g, "bud.budget.amend");
  }
  return copy;
}
export function revisionInfo(g, docs, schedule, history = false) {
  if (!visible(g)) return {};
  const ds = docs
    .filter((d) => d.kind === "BASELINE")
    .sort(
      (a, b) =>
        b.baseline_no - a.baseline_no ||
        Number(open(b)) - Number(open(a)) ||
        b.reference.localeCompare(a.reference),
    );
  const current = live(ds),
    pending = ds.find(open);
  const canCreate = allowed(g, "plan.baseline.create");
  const result = {
    canCreate,
    edition: schedule && payload(schedule).edition,
    activeSchedule: schedule?.id,
    completion: current?.finish_date || schedule?.finish_date,
  };
  const decorate = (d) => {
    const saved = payload(d),
      p = redact(g, saved),
      flow = ["DRAFT", "CANCELLED"].includes(d.state) ? null : protocol(g, d);
    Object.assign(p, financeCard(g, flow));
    const final = flow?.steps.filter((s) => s.state === "APPROVED").at(-1);
    const waiting = flow?.waitingWith?.names.join(", ");
    const maker = d.created_by === g.s.me;
    const successor =
      d.state === "SUPERSEDED" &&
      ds.find(
        (r) =>
          ["APPROVED", "SUPERSEDED"].includes(r.state) &&
          payload(r).parentId === d.id,
      );
    return {
      ...d,
      payload: p,
      protocol: flow,
      maker,
      kindLabel: kinds[p.revisionType],
      label: {
        APPROVED: "In force",
        DRAFT: "Draft",
        SUBMITTED: "Waiting with " + (waiting || "reviewer"),
        RETURNED: "Returned for correction",
        WITHDRAWN: "Withdrawn",
        CANCELLED: "Cancelled",
        REJECTED: "Rejected",
        SUPERSEDED:
          "Superseded" + (successor ? " by Rev " + successor.baseline_no : ""),
      }[d.state],
      is_current: d.state === "APPROVED",
      generatedBy: flow?.generatedBy.name || g.s.person(d.created_by)?.name,
      approvedBy: final?.by,
      approvedAt: final?.at,
      waiting,
    };
  };
  const a = current && decorate(current),
    b = pending && decorate(pending);
  result.banner = {
    live: a && {
      baseline_no: a.baseline_no,
      kindLabel: a.kindLabel,
      since: a.approvedAt || a.updated_at,
    },
    open: b && {
      baseline_no: b.baseline_no,
      kindLabel:
        b.payload.revisionType === "EOT"
          ? "EOT " + b.payload.days + " days"
          : b.kindLabel,
      waiting: b.waiting,
      state: b.state,
    },
  };
  if (history) {
    result.rows = ds.map(decorate);
    result.editId = b?.maker && canCreate ? b.id : null;
    const dates =
      current && payload(current).schedule === schedule?.id
        ? frozen(g, current)
        : new Map();
    const end = project(g).end_date;
    result.milestones = schedule
      ? rows(g, "activities")
          .filter((t) => t.schedule_id === schedule.id && t.milestone)
          .map((t) => ({
            code: t.milestone,
            title: t.title,
            finish: dates.get(t.code)?.finish || t.finish,
            completion: t.contract_date === end,
          }))
      : [];
  }
  return result;
}
export function baselineAction(g, path, b, svc) {
  const { s } = g,
    ds = documents(g),
    pending = ds.find(open),
    base = live(ds);
  check(
    visible(g) && allowed(g, "plan.baseline.create"),
    403,
    "Baseline access denied",
  );
  check(path !== "baselines" || !b.id, 422, "Use amend to edit a revision");
  const old = b.id && ds.find((d) => d.id === b.id);
  if (b.id || !["baselines", "baselines/preview"].includes(path)) {
    check(old, 404, "Baseline unavailable");
    check(old.created_by === s.me, 403, "Maker only");
    check(
      old.version === b.version && old.id === pending?.id,
      409,
      "Refresh the current draft",
    );
    if (
      path === "baselines/withdraw" ||
      (path === "baselines/cancel" && old.state === "RETURNED")
    ) {
      const flow = protocol(g, old);
      check(
        flow && (flow.canWithdraw || flow.canResubmit),
        409,
        "Cannot withdraw after a decision",
      );
      return svc.withdraw(flow.instanceId, old);
    }
    check(
      ["DRAFT", "RETURNED"].includes(old.state),
      409,
      "Waiting for approval",
    );
    if (path === "baselines/submit") return svc.submit(old.id);
    if (path === "baselines/cancel") {
      s.save("plan_documents", { state: "CANCELLED" }, old);
      syncBaseline(g, { ...old, state: "CANCELLED" });
      return { id: old.id };
    }
  } else check(!pending, 409, "A revision is already open");
  const schedule = rows(g, "documents").find(
    (r) => r.kind === "SCHEDULE" && r.state === "APPROVED",
  );
  check(
    schedule && schedule.id === b.scheduleId,
    409,
    "Choose the approved schedule",
  );
  const type = b.revisionType;
  check(
    typeof type === "string" &&
      Object.hasOwn(kinds, type) &&
      (base ? type !== "ORIGINAL" : type === "ORIGINAL"),
    422,
    "Check revision kind",
  );
  check(
    date(b.finish) && b.finish >= project(g).start_date,
    422,
    "Check the completion date",
  );
  const delta = base ? days(b.finish, base.finish_date) : 0;
  check(
    type !== "EOT" || delta > 0,
    422,
    "Extend the completion date for an EOT",
  );
  check(
    valid(b.reason) && valid(b.reference) && valid(b.summary),
    422,
    "Enter the reason, reference and change summary",
  );
  const dates = b.milestoneDates ?? {};
  const tasks = rows(g, "activities").filter(
    (t) => t.schedule_id === schedule.id,
  );
  check(
    dates &&
      typeof dates === "object" &&
      !Array.isArray(dates) &&
      Object.entries(dates).every(
        ([key, value]) =>
          tasks.some(
            (t) =>
              t.milestone === key && t.contract_date !== project(g).end_date,
          ) &&
          date(value) &&
          value <= b.finish &&
          value >= project(g).start_date,
      ),
    422,
    "Check milestone dates",
  );
  const p = {
    revisionType: type,
    days: delta,
    reason: b.reason.trim(),
    summary: b.summary.trim(),
    reference: b.reference.trim(),
    schedule: schedule.id,
    parentId: base?.id,
    curve: base ? payload(base).curve : [],
    useSchedule: true,
    milestoneDates: dates,
  };
  const fields = {
    title: p.reason,
    finish_date: b.finish,
    payload: JSON.stringify(p),
  };
  const before = frozen(g, base),
    after = projection(g, fields);
  if (path === "baselines/preview") {
    const changes = differences(before, after);
    return {
      oldFinish: base?.finish_date,
      newFinish: b.finish,
      counts: changes.counts,
      milestones: differences(before, after, "milestone").rows.filter(
        (r) => r.word !== "Unchanged",
      ),
      ...redact(g, impact(g, fields, before, after)),
    };
  }
  if (old) {
    s.save("plan_documents", fields, old);
    syncBaseline(g, { ...old, ...fields }, null, true);
    return { id: old.id };
  }
  return {
    id: svc.create("BASELINE", fields.title, p, b.finish, nextBaselineNo(ds)),
  };
}
