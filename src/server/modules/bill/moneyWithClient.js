// How much of our money is with the client, and when it comes back (ERP-140): retention,
// security deposit and milestone money withheld. The figures are those of the ledger of the
// certified bills, less what the client released; the days follow the rule of the contract.
import { guaranteeFlag as flag, homeView } from "../../../shared/bill.js";
import { guaranteeManage, isRelease, releaseKinds, requestOpen } from "../../../shared/billGuarantees.js";
import { check } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import { atomic, store, today } from "../updates/store.js";
import { sum } from "./calc.js";
import { completion, refundInTime } from "./deductions.js";
import { contractDates, contractRow, guaranteeFacts, releasedPaise } from "./guaranteeWords.js";
import { contractRules } from "./options.js";
import { deductedPaise, draftRequest, planOf, requestsOf } from "./securityRequests.js";
import { billProjects, billScope, online } from "./service.js";
// A project whose contract is not approved yet has no guarantee and no money with the client.
export const scopesOf = (deps, actor, asked) =>
  billProjects(deps, actor, asked, homeView, flag)
    .map((p) => billScope(deps, actor, p.code, homeView, flag))
    .filter((g) => contractRow(g)?.approval === "APPROVED");
const withheldRows = (g) =>
  g.s.all(
    `SELECT w.id,w.reference,r.reference code,r.title name,w.amount_paise amountPaise,w.refund_rule rule,w.state FROM bill_withheld w JOIN proj_records r ON r.id=w.milestone_id
     WHERE w.company_id=? AND w.project_id=? AND w.state IN ('WITHHELD','REFUND_ASKED') AND w.deleted_at IS NULL ORDER BY w.reference`,
    g.s.c,
    g.projectId,
  );
// Withheld money that the rule gives back with the completion in time has the last day of
// the contract as its day. Of every other rule nobody knows the day.
function withheldOf(g) {
  const done = completion(g);
  return withheldRows(g).map((w) => {
    const byCompletion = refundInTime(w.rule),
      lost = byCompletion && !!done?.achievedOn && !done.inTime;
    return { ...w, byCompletion, lost, on: byCompletion && !lost ? (done?.achievedOn ?? done?.dueOn ?? null) : null, met: byCompletion && !!done?.inTime };
  });
}
export function moneyOf(g, rules = contractRules(g)) {
  const { contract, terms } = rules,
    dates = contractDates(g, contract),
    kept = (kind, bp, limitPaise) => {
      const deducted = deductedPaise(g, kind),
        released = releasedPaise(g, kind);
      return bp || deducted
        ? { kind, bp: bp || null, limitPaise, deductedPaise: deducted, releasedPaise: released, heldPaise: deducted - released, release: planOf(g, contract, dates, kind) }
        : null;
    },
    retention = kept("RETENTION", terms.retentionBp, terms.retentionLimitPaise),
    security = kept("SECURITY", terms.securityBp, terms.securityLimitPaise),
    withheld = withheldOf(g),
    withheldPaise = sum(withheld);
  return {
    projectId: g.projectId,
    projectName: g.projects[0].name,
    dates,
    retention,
    security,
    withheld,
    withheldPaise,
    totalPaise: (retention?.heldPaise ?? 0) + (security?.heldPaise ?? 0) + withheldPaise,
    // Every part with its day, the earliest first; a part without a day comes last.
    expected: [
      ...[retention, security]
        .filter((x) => x?.heldPaise)
        .flatMap((x) =>
          x.release.known
            ? x.release.parts.filter((p) => p.amountPaise).map((p) => ({ kind: x.kind, part: p.part, bp: p.bp, on: p.on, met: p.met, amountPaise: p.amountPaise, inExchange: x.release.inExchange }))
            : [{ kind: x.kind, part: null, bp: null, on: null, met: false, amountPaise: x.heldPaise, inExchange: false }],
        ),
      ...withheld.map((w) => ({ kind: "WITHHELD", part: null, bp: null, on: w.on, met: w.met, amountPaise: w.amountPaise, no: w.code, rule: w.rule, lost: w.lost })),
    ].sort((a, b) => (a.on ?? "9999").localeCompare(b.on ?? "9999")),
  };
}
export function getMoneyWithClient(deps, { actor, query: q = {} }) {
  const projects = scopesOf(deps, actor, q.projectId).map((g) => moneyOf(g)),
    all = (pick) => projects.reduce((n, p) => n + pick(p), 0);
  return {
    projects,
    retentionPaise: all((p) => p.retention?.heldPaise ?? 0),
    securityPaise: all((p) => p.security?.heldPaise ?? 0),
    withheldPaise: all((p) => p.withheldPaise),
    totalPaise: all((p) => p.totalPaise),
  };
}
// ---------- the requests for a release ----------
export function listReleases(deps, { actor, query: q = {} }) {
  return {
    projects: scopesOf(deps, actor, q.projectId).map((g) => ({
      projectId: g.projectId,
      projectName: g.projects[0].name,
      rows: requestsOf(g).filter((r) => isRelease(r.kind)),
    })),
  };
}
export function requestRelease(deps, r, key) {
  online(r.body);
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, guaranteeManage, flag);
  check(releaseKinds.includes(b.kind), 422, "Choose retention or security deposit");
  return draftRequest(g, b.kind, { guaranteeId: b.guaranteeId, certificateFileId: b.certificateFileId, note: b.note }, key);
}
// ---------- the daily review ----------
// Money whose condition is met gets its draft, and a guarantee of the advance its reduction
// where the option is on. A draft that somebody withdrew does not come back by itself.
const before = (g, kind, guaranteeId, amountPaise) =>
  g.s.one(
    `SELECT 1 FROM bill_security_requests WHERE company_id=? AND project_id=? AND kind=? AND deleted_at IS NULL
     AND (state IN (SELECT value FROM json_each(?)) OR (state='WITHDRAWN' AND amount_paise=?)) AND (? IS NULL OR guarantee_id=?)`,
    g.s.c,
    g.projectId,
    kind,
    JSON.stringify(requestOpen),
    amountPaise,
    guaranteeId,
    guaranteeId,
  );
export function reviewProject(g) {
  const rules = contractRules(g),
    day = g.day,
    made = [];
  for (const x of [moneyOf(g, rules)].flatMap((m) => [m.retention, m.security]))
    if (x?.release.duePaise > 0 && !before(g, x.kind, null, x.release.duePaise))
      made.push(draftRequest(g, x.kind, {}, `release-${g.projectId}-${x.kind}-${x.release.duePaise}-${day}`));
  if (rules.opt("bg_reduction"))
    for (const x of guaranteeFacts(g, rules.contract).facts)
      if (x.word === "CAN_REDUCE" && x.reduceToPaise && !before(g, "REDUCE", x.id, x.reduceToPaise) && !g.s.one("SELECT 1 FROM bill_security_requests WHERE company_id=? AND guarantee_id=? AND state IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL", g.s.c, x.id, JSON.stringify(requestOpen)))
        made.push(draftRequest(g, "REDUCE", { guaranteeId: x.id }, `reduce-${x.id}-${x.reduceToPaise}-${day}`));
  return made;
}
const lastRun = new WeakMap();
export function scheduledReleases(deps) {
  const { db } = deps,
    day = today(deps);
  if (lastRun.get(db) === day) return;
  for (const c of db.prepare("SELECT company_id companyId,project_id projectId FROM proj_contracts WHERE approval='APPROVED' AND deleted_at IS NULL").all()) {
    if (!isEnabled(db, flag, deps.config.mode, c.companyId)) continue;
    const base = store(deps, { companyId: c.companyId }),
      actor = base.person(base.role("BILLMGR", c.projectId)?.id);
    if (!actor) continue;
    atomic(db, () => reviewProject(billScope(deps, actor, c.projectId, guaranteeManage, flag)));
  }
  lastRun.set(db, day);
}
export const routes = [
  ["get", "/bill/money-with-client", homeView, getMoneyWithClient],
  ["get", "/bill/releases", homeView, listReleases],
  ["post", "/bill/releases", guaranteeManage, requestRelease, 201],
];
