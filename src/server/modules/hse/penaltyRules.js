// The penalty schedule: the standard of the company, the rules of a project and the
// table of a work order. Every amount is entered by the company and is only in force
// when the Project Director approved it; for one project or order the Project Manager
// says yes first. A changed rule is a new revision, so that the working of an older
// violation still finds its amount. demo_rate marks a rate that nobody has confirmed.
import { penaltyFlag, penaltyView, rulesEdit, ruleUnits, severities } from "../../../shared/hse.js";
import { changeStates, rulesType, ruleScopes, schedulePath } from "../../../shared/hsePenalties.js";
import { penaltyTable } from "../ctr/debitWorking.js";
import { protocolOf } from "../engg/papers.js";
import { everywhere, listOf, textOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { act, qaPaper, sendForApproval, waitingWith } from "../qa/papers.js";
import { may, nameOf, wholeOf } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { option } from "./options.js";
import { firmName, hseProjects, hseRecord, hseScope, indiaDay, oneOf, onlineOnly } from "./service.js";
const rules = "hse_penalty_rules",
  changes = "hse_penalty_rule_changes";
// ---------- the rule in force ----------
// Where a rule is from: the order first, then the project, then the company.
const rank = "(work_order_id IS NULL)+(project_id IS NULL)";
const mineSql = "company_id=?1 AND code=?2 AND (work_order_id=?4 OR (work_order_id IS NULL AND (project_id=?3 OR project_id IS NULL))) AND deleted_at IS NULL";
export const ruleOf = (g, code, orderId = null) =>
  g.s.one(
    `SELECT * FROM hse_penalty_rules WHERE ${mineSql} AND state='ACTIVE' ORDER BY ${rank} LIMIT 1`,
    g.s.c,
    String(code ?? ""),
    g.projectId,
    orderId ?? "",
  );
// The rule as it was at the moment of a violation. A violation from before the first
// schedule is measured with the schedule of today.
export const ruleAt = (g, code, at, orderId = null) =>
  g.s.one(
    `SELECT * FROM hse_penalty_rules WHERE ${mineSql} AND created_at<=?5 AND (state='ACTIVE' OR updated_at>?5) ORDER BY ${rank},revision DESC LIMIT 1`,
    g.s.c,
    String(code ?? ""),
    g.projectId,
    orderId ?? "",
    at,
  ) ?? ruleOf(g, code, orderId);
// Every rule that is in force for the project, each once. Those of the orders are apart.
export const rulesIn = (g) =>
  g.s
    .all(
      "SELECT DISTINCT code FROM hse_penalty_rules WHERE company_id=? AND work_order_id IS NULL AND (project_id=? OR project_id IS NULL) AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
      g.s.c,
      g.projectId,
    )
    .map((x) => ruleOf(g, x.code));
const ruleView = (r) => ({
  id: r.id,
  projectId: r.project_id,
  workOrderId: r.work_order_id,
  code: r.code,
  revision: r.revision,
  words: r.words,
  te: r.words_te,
  unit: r.unit,
  severity: r.severity,
  warns: !!r.warns,
  removes: !!r.removes,
  firstPaise: r.first_paise,
  secondPaise: r.second_paise,
  thirdPaise: r.third_paise,
  demoRate: !!r.demo_rate,
});
// ---------- a change through its approval ----------
// One line of a change, as it will stand in the schedule. end: not used any more.
function lineOf(l) {
  const code = textOf(l?.code, "Give the rule a code", { needed: true, most: 20 }).toUpperCase();
  if (l.end) return { code, end: true };
  const [first, second, third] = ["first", "second", "third"].map((k) =>
    wholeOf(l[k + "Paise"], "Check the amount", { needed: true }),
  );
  check(l.warns ? !first : first > 0, 422, "A warning has no amount, and every other first time has one");
  check(second >= first && third >= second && second > 0, 422, "The amount does not fall the next time");
  return {
    code,
    words: textOf(l.words, "Write the rule", { needed: true, most: 300 }),
    te: textOf(l.te, "Write the rule", { most: 300 }),
    unit: oneOf(l.unit, ruleUnits, "Choose what is counted"),
    severity: oneOf(l.severity ?? "MEDIUM", severities, "Choose the severity"),
    warns: !!l.warns,
    removes: !!l.removes,
    firstPaise: first,
    secondPaise: second,
    thirdPaise: third,
    demoRate: !!l.demoRate,
  };
}
// The rules of one scope alone, as they stand now.
const ownRules = (g, scope, orderId = null) =>
  g.s.all(
    `SELECT * FROM hse_penalty_rules WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL
       AND ${{ COMPANY: "project_id IS NULL AND work_order_id IS NULL AND ? IS NOT NULL", PROJECT: "project_id=? AND work_order_id IS NULL", WORK_ORDER: "work_order_id=?" }[scope]} ORDER BY code LIMIT 300`,
    g.s.c,
    scope === "WORK_ORDER" ? orderId : g.projectId,
  );
const waitingFor = (g) =>
  g.s.all(
    "SELECT * FROM hse_penalty_rule_changes WHERE company_id=? AND (project_id=? OR scope='COMPANY') AND state='SUBMITTED' AND deleted_at IS NULL ORDER BY created_at,rowid LIMIT 50",
    g.s.c,
    g.projectId,
  );
/** The Safety Manager asks; nothing counts before the last step. */
export function requestRules(deps, { actor, body: b }, key) {
  // A standard of every project goes to the Project Director of the project it is asked from.
  const project = b?.projectId || hseProjects(deps, actor, null, rulesEdit, penaltyFlag)[0].code,
    g = hseScope(deps, actor, project, rulesEdit, penaltyFlag),
    scope = oneOf(b.scope, ruleScopes, "Choose where the rules count"),
    order = scope === "WORK_ORDER" ? g.s.find("ctr_work_orders", String(b.workOrderId ?? "")) : null,
    lines = listOf(b.rules, "Check the rules", 60).map(lineOf),
    reason = textOf(b.reason, "Give a reason", { needed: true, most: 300 });
  onlineOnly(b);
  check(scope !== "COMPANY" || everywhere(g.s, actor, rulesEdit), 403, "Safety access denied");
  check(
    scope !== "WORK_ORDER" || (order?.project_id === g.projectId && ["APPROVED", "ISSUED"].includes(order.state)),
    422,
    "Choose an approved work order",
  );
  check(lines.length && new Set(lines.map((l) => l.code)).size === lines.length, 422, "Check the rules");
  const now = new Set(ownRules(g, scope, order?.id).map((r) => r.code));
  check(lines.every((l) => !l.end || now.has(l.code)), 422, "Choose a rule of the schedule");
  const waits = waitingFor(g).filter((c) => c.scope === scope && c.work_order_id === (order?.id ?? null));
  check(
    !waits.some((c) => JSON.parse(c.rules_json).some((x) => lines.some((l) => l.code === x.code))),
    409,
    "A change of this rule waits for approval already",
  );
  return atomic(deps.db, () => {
    const id = g.s.save(changes, {
      project_id: g.projectId,
      scope,
      work_order_id: order?.id ?? null,
      rules_json: JSON.stringify(lines),
      reason,
    });
    sendForApproval(g, { type: rulesType, id, number: lines.length > 3 ? `${lines[0].code} +${lines.length - 1}` : lines.map((l) => l.code).join(", ") }, key);
    return changeView(g, g.s.find(changes, id));
  });
}
export function decideRules(deps, { actor, params, body }, key) {
  const { row, ...g } = hseRecord(deps, actor, changes, params?.id, penaltyView, penaltyFlag);
  onlineOnly(body);
  return atomic(deps.db, () => {
    act(g, rulesType, row.id, { action: body?.action, comment: body?.comment }, key);
    return changeView(g, g.s.find(changes, row.id));
  });
}
// The approved lines take the place of the older ones, each with its next revision.
function enter(g, c) {
  for (const l of JSON.parse(c.rules_json)) {
    const project = c.scope === "COMPANY" ? null : c.project_id,
      all = g.s.all(
        "SELECT * FROM hse_penalty_rules WHERE company_id=? AND code=? AND coalesce(project_id,'')=? AND coalesce(work_order_id,'')=? AND deleted_at IS NULL ORDER BY revision DESC",
        g.s.c,
        l.code,
        project ?? "",
        c.work_order_id ?? "",
      ),
      old = all.find((r) => r.state === "ACTIVE");
    if (old) g.s.save(rules, { state: "REPLACED" }, old);
    if (l.end) continue;
    g.s.save(rules, {
      project_id: project,
      work_order_id: c.work_order_id,
      code: l.code,
      revision: all.length ? all[0].revision + 1 : 0,
      words: l.words,
      words_te: l.te,
      unit: l.unit,
      severity: l.severity,
      warns: Number(l.warns),
      removes: Number(l.removes),
      first_paise: l.firstPaise,
      second_paise: l.secondPaise,
      third_paise: l.thirdPaise,
      demo_rate: Number(l.demoRate),
    });
  }
}
export const rulesResolver = (deps) =>
  qaPaper(deps, {
    type: rulesType,
    table: changes,
    scope: (d, actor, projectId) => hseScope(d, actor, projectId, penaltyView, penaltyFlag),
    right: penaltyView,
    flag: penaltyFlag,
    waiting: "SUBMITTED",
    link: (x) => `${schedulePath}?id=${x.doc_id}&project=${x.project_id}`,
    context: (actor, projectId, id) => ({
      companyWide: hseScope(deps, actor, projectId, penaltyView, penaltyFlag).s.find(changes, id).scope === "COMPANY",
    }),
    approved(g, row) {
      g.s.save(changes, { state: "APPROVED", approved_at: instant(deps), approved_by: g.actor.userId }, row);
      enter(g, row);
    },
    returned: (g, row, words) => g.s.save(changes, { state: "REFUSED", sent_back: words }, row),
    send: () => check(false, 409, "Ask for a new change"),
  });
// ---------- the page ----------
const changeView = (g, c) => {
  const here = c.state === "SUBMITTED" && c.project_id === g.projectId,
    order = c.work_order_id ? g.s.find("ctr_work_orders", c.work_order_id) : null;
  return {
    id: c.id,
    version: c.version,
    scope: c.scope,
    workOrderId: c.work_order_id,
    workOrder: order?.reference ?? null,
    party: firmName(g, order?.subcontractor_id),
    projectId: c.project_id,
    // Beside each new line the one that it replaces.
    rules: JSON.parse(c.rules_json).map((l) => {
      const old = c.state === "SUBMITTED" ? ownRules(g, c.scope, c.work_order_id).find((r) => r.code === l.code) : null;
      return { ...l, before: old ? ruleView(old) : null };
    }),
    reason: c.reason,
    by: nameOf(g.s, c.created_by),
    on: indiaDay(c.created_at),
    state: c.state,
    stateWord: changeStates[c.state],
    sentBack: c.sent_back,
    approvedBy: nameOf(g.s, c.approved_by),
    approvedOn: c.approved_at && indiaDay(c.approved_at),
    with: here ? waitingWith(g, rulesType, c.id) : [],
    canDecide: here && !!protocolOf(g, rulesType, c.id)?.canAct.includes("approve"),
  };
};
export function listRules(deps, { actor, query }) {
  const g = hseScope(deps, actor, query?.projectId, penaltyView, penaltyFlag),
    company = ownRules(g, "COMPANY").map(ruleView),
    orders = g.s.all(
      `SELECT o.* FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE o.company_id=? AND o.project_id=? AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL ORDER BY c.name,o.reference LIMIT 200`,
      g.s.c,
      g.projectId,
    );
  return {
    projectId: g.projectId,
    on: option(g, "penalties"),
    stages: option(g, "warning_stages"),
    // The amounts are the company's own when the Project Director approved every one.
    confirmed: company.length > 0 && company.every((r) => !r.demoRate),
    rows: rulesIn(g).map(ruleView),
    company,
    project: ownRules(g, "PROJECT").map(ruleView),
    orders: orders.map((o) => ({
      workOrderId: o.id,
      reference: o.reference,
      party: firmName(g, o.subcontractor_id),
      rules: ownRules(g, "WORK_ORDER", o.id).map(ruleView),
      // The lines of the order's own terms (Subcontracts): one amount for every time.
      terms: penaltyTable(o),
    })),
    waiting: waitingFor(g).map((c) => changeView(g, c)),
    changes: g.s
      .all(
        "SELECT * FROM hse_penalty_rule_changes WHERE company_id=? AND (project_id=? OR scope='COMPANY') AND state<>'SUBMITTED' AND deleted_at IS NULL ORDER BY updated_at DESC,rowid DESC LIMIT 20",
        g.s.c,
        g.projectId,
      )
      .map((c) => changeView(g, c)),
    can: { change: may(g, rulesEdit), company: everywhere(g.s, actor, rulesEdit) },
  };
}
export const routes = [
  ["get", "/hse/penalty-rules", penaltyView, listRules],
  ["post", "/hse/penalty-rules", rulesEdit, requestRules, 201],
  ["post", "/hse/penalty-rules/:id/decide", penaltyView, decideRules],
];
