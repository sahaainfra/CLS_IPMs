import { can } from "../../platform/authz/index.js";
import { instant, today } from "../updates/store.js";
import { days } from "./network.js";
import { milestoneLink } from "../../../shared/milestoneLink.js";
import { isEnabled } from "../core/flags.js";

export function projectMilestones({ s, projectId }) {
  return s.all(
    `SELECT m.*, r.reference code,r.title,r.due_on,r.version recordVersion,r.progress_state,
 t.ctr_milestone_id,c.amount_paise contractPayment,p.amount_paise payment,p.share_bp
 FROM proj_milestones m JOIN proj_records r ON r.id=m.record_id AND r.company_id=m.company_id AND r.project_id=m.project_id
 LEFT JOIN proj_milestone_tracking t ON t.record_id=r.id AND t.company_id=r.company_id AND t.deleted_at IS NULL
 LEFT JOIN ctr_milestones c ON c.id=t.ctr_milestone_id AND c.company_id=r.company_id AND c.project_id=r.project_id AND c.deleted_at IS NULL
 LEFT JOIN proj_milestone_payments p ON p.record_id=r.id AND p.company_id=r.company_id AND p.deleted_at IS NULL
 WHERE m.company_id=? AND m.project_id=? AND m.deleted_at IS NULL AND r.deleted_at IS NULL ORDER BY r.due_on,r.reference`,
    s.c,
    projectId,
  );
}
export function writeForecast(g, tasks) {
  const ms = projectMilestones(g);
  for (const a of tasks.filter((t) => t.project_milestone_id)) {
    const m = milestoneLink(a, ms);
    if (!m) continue;
    const update = { forecast_date: a.finish, forecast_at: instant(g.deps) };
    g.s.save("proj_milestones", update, m);
    const c =
      m.ctr_milestone_id && g.s.find("ctr_milestones", m.ctr_milestone_id);
    if (c?.project_id === g.projectId) g.s.save("ctr_milestones", update, c);
  }
}
export function terms(g) {
  const { s, projectId, actor, deps } = g;
  const enabled = (key) => isEnabled(deps.db, key, deps.config.mode, s.c);
  if (
    !can(actor, "proj.project.view", { projectId }) ||
    !can(actor, "ctr.contract.view", { projectId }) ||
    !enabled("ff.proj.p1001") ||
    !enabled("ff.ctr.p2101")
  )
    return null;
  return s.one(
    "SELECT c.ld_summary,c.ld_bp,c.ld_cap_bp,p.value_paise FROM proj_contracts c JOIN proj_projects p ON c.company_id=p.company_id AND c.project_id=p.code WHERE c.company_id=? AND c.project_id=? AND c.deleted_at IS NULL",
    s.c,
    projectId,
  );
}
export function exposure(c, late) {
  if (!c || late <= 0 || c.ld_bp == null || c.ld_cap_bp == null) return null;
  const rate = Math.round((c.value_paise * c.ld_bp) / 10000),
    cap = Math.round((c.value_paise * c.ld_cap_bp) / 10000),
    weekly = /week/i.test(c.ld_summary),
    units = weekly ? Math.ceil(late / 7) : late;
  return {
    rate,
    cap,
    units,
    unit: weekly ? "weeks" : "days",
    amount: Math.min(units * rate, cap),
  };
}
export function summary(g, n, base) {
  const contract = g.projects.find((p) => p.code === g.projectId).end_date;
  return {
    contract,
    forecast: n.finish,
    baseline: base?.finish_date,
    contractDelta: days(n.finish, contract),
    baselineDelta: base ? days(n.finish, base.finish_date) : null,
    criticalDays: n.length,
    float: days(contract, n.finish),
  };
}
export function milestoneRows(g, tasks, base) {
  const { projectId, actor } = g,
    canView =
      can(actor, "proj.project.view", { projectId }) &&
      isEnabled(g.deps.db, "ff.proj.p1001", g.deps.config.mode, g.s.c),
    ms = canView ? projectMilestones(g) : [],
    c = terms(g);
  const list = tasks.filter((t) => t.milestone),
    linked = new Set(),
    end = g.projects.find((p) => p.code === projectId).end_date;
  function row(m, a) {
    if (m) linked.add(m.id);
    const contract = m?.due_on || a?.contract_date,
      forecast = a?.finish,
      achieved = m?.actual,
      micro = m?.code.startsWith("F-"),
      asOf = today(g.deps);
    const delta =
      contract && (achieved || forecast || micro)
        ? days(
            achieved || forecast || (asOf > contract ? asOf : contract),
            contract,
          )
        : null;
    const risk = !achieved && delta > 0 && !!m?.payment_linked;
    const status = achieved
      ? "Achieved"
      : delta == null
        ? "—"
        : !delta
          ? "On track"
          : Math.abs(delta) +
            " days " +
            (delta < 0 ? "early" : risk ? "late · At risk" : "late");
    const amount =
      c && m?.payment_linked
        ? (m.payment ??
          (m.share_bp
            ? Math.round((c.value_paise * m.share_bp) / 10000)
            : (m.contractPayment ?? null)))
        : null;
    return {
      id: a?.id || m.id,
      activityId: a?.id,
      version: a?.version,
      code: m?.code || a.milestone,
      title: m?.title || a.title,
      recordId: m?.record_id,
      closed: m?.progress_state === "CLOSED",
      recordVersion: m?.recordVersion,
      project_milestone_id: m?.id,
      micro,
      contractual: !!m?.contractual,
      paymentLinked: !!m?.payment_linked,
      contract,
      forecast,
      baseline:
        a &&
        (contract === end ? base?.finish_date : a.planned || a.baseline_date),
      achieved,
      delta,
      status,
      risk,
      value: amount,
      payment: risk ? amount : null,
      ld: contract === end && !achieved ? exposure(c, delta) : null,
      unlinked: !a
        ? "Not in the schedule"
        : !m
          ? "Not a contract milestone"
          : null,
    };
  }
  const data = list.map((a) => row(milestoneLink(a, ms), a));
  for (const m of ms) if (!linked.has(m.id)) data.push(row(m, null));
  data.sort(
    (a, b) =>
      (a.contract || "").localeCompare(b.contract || "") ||
      a.code.localeCompare(b.code),
  );
  const result = data.filter((r) => !r.micro);
  for (const m of data.filter((r) => r.micro)) {
    const parent =
      result.find((r) => r.contractual && r.contract >= m.contract) ||
      result.at(-1);
    if (parent) (parent.children ??= []).push(m);
    else result.push(m);
  }
  return {
    rows: result,
    canLink: canView,
    canAchieve:
      canView &&
      can(actor, "proj.milestone.manage", { projectId }) &&
      g.s.one(
        "SELECT approval FROM proj_contracts WHERE company_id=? AND project_id=? AND COALESCE(lifecycle,'')<>'Closed' AND deleted_at IS NULL",
        g.s.c,
        projectId,
      )?.approval === "APPROVED",
    options: ms.map((m) => ({ id: m.id, code: m.code, title: m.title })),
  };
}
