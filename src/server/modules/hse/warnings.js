// The written warning of a violation (format F-07) and the removal list. A warning has
// no amount. A worker is never charged: who breaks the same rule for the third time
// leaves the site, after the Project Manager agreed, until the Safety Manager takes the
// worker back after a new induction.
import { observationView, penaltyFlag, rulesEdit } from "../../../shared/hse.js";
import { removalAt, removalStates, removalType, warningFormat } from "../../../shared/hsePenalties.js";
import { printPaper } from "../core/documentFormats.js";
import { protocolOf } from "../engg/papers.js";
import { check } from "../eng/validators.js";
import { longDay, longTime } from "../proc/print.js";
import { act, qaPaper, sendForApproval, waitingWith } from "../qa/papers.js";
import { hasRole, may, nameOf } from "../site/service.js";
import { atomic, instant, offset } from "../updates/store.js";
import { option, whilePenaltiesOn } from "./options.js";
import { firmName, hseRecord, hseScope, indiaDay, onlineOnly } from "./service.js";
const letters = "hse_warning_letters",
  removals = "hse_worker_removals";
const rupees = (paise) => "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// ---------- the letter ----------
/** Made with the violation, once. next: what the next time costs, where it is known. */
export function writeLetter(g, row, rule, next) {
  return g.s.save(letters, {
    project_id: g.projectId,
    observation_id: row.id,
    subcontractor_id: row.subcontractor_id,
    rule_code: rule.code,
    rule_words: rule.words,
    instance_no: row.instance_no,
    next_paise: next?.paise ?? null,
    next_demo: Number(!!next?.demoRate),
    day: row.day,
  });
}
export const letterOf = (g, observationId) => {
  const row = g.s.one("SELECT * FROM hse_warning_letters WHERE company_id=? AND observation_id=? AND deleted_at IS NULL", g.s.c, observationId);
  return row ? { id: row.id, day: row.day, format: warningFormat } : null;
};
export function letterPaper(deps, r) {
  const { row, ...g } = hseRecord(deps, r.actor, letters, r.params?.id, observationView, penaltyFlag),
    seen = g.s.find("hse_observations", row.observation_id),
    order = seen.work_order_id ? g.s.find("ctr_work_orders", seen.work_order_id) : null,
    site = g.s.one("SELECT name FROM proj_projects WHERE company_id=? AND code=?", g.s.c, g.projectId),
    maker = g.s.one("SELECT name,designation FROM iam_users WHERE company_id=? AND id=?", g.s.c, seen.created_by);
  return printPaper(deps, r.actor, {
    formatNo: warningFormat,
    docType: "HSE_WARNING",
    docId: row.id,
    projectId: g.projectId,
    issued: true,
    q: r.query,
    data: {
      number: seen.reference,
      date: longDay(row.day),
      to: { name: firmName(g, row.subcontractor_id) },
      details: [
        ["Observation", seen.reference],
        ["Date", longDay(row.day)],
        ["Project", site?.name ?? g.projectId],
        ["Place", seen.location],
        ["Rule", row.rule_code],
        ["Instance", String(row.instance_no)],
        ...(order ? [["Work order", order.reference]] : []),
      ],
      subject: "Written warning: " + row.rule_words,
      paras: [
        `On ${longDay(indiaDay(seen.seen_at))} this was seen at ${seen.location}: ${seen.finding}`,
        ...(seen.action_needed ? ["Action needed: " + seen.action_needed] : []),
        `This breaks rule ${row.rule_code} of the safety rules of this project: ${row.rule_words}. It is a written warning and carries no amount.`,
        ...(row.next_paise
          ? [`The next time the same rule is broken, the penalty of the schedule is ${rupees(row.next_paise)}${row.next_demo ? " (demo rate, not confirmed yet)" : ""}. It is recovered from the bill of your firm and is not to be taken from the wage of a worker.`]
          : []),
        "Explain the rule to your people again and confirm what you have done.",
      ],
      people: maker ? [{ role: "Raised by", name: maker.name, designation: maker.designation ?? "", at: longTime(seen.seen_at), state: "signed" }] : [],
    },
  });
}
// ---------- the removal list ----------
// How often this worker broke this rule within the days of the option, this time too.
const timesOf = (g, workerId, code, day) =>
  g.s.one(
    `SELECT count(*) n FROM hse_observations o WHERE o.company_id=? AND o.project_id=? AND o.rule_code=? AND o.day>? AND o.day<=? AND o.deleted_at IS NULL
       AND EXISTS(SELECT 1 FROM json_each(o.worker_ids_json) w WHERE w.value=?)`,
    g.s.c,
    g.projectId,
    code,
    offset(day, -option(g, "warning_stages").days),
    day,
    workerId,
  ).n;
export function proposeRemovals(g, row, rule, workers, key) {
  for (const w of workers) {
    const n = timesOf(g, w.id, rule.code, row.day);
    if (
      n < removalAt ||
      w.state !== "ACTIVE" ||
      g.s.one("SELECT 1 FROM hse_worker_removals WHERE company_id=? AND worker_id=? AND state='WAITING' AND deleted_at IS NULL", g.s.c, w.id)
    )
      continue;
    const id = g.s.save(removals, {
      project_id: g.projectId,
      worker_id: w.id,
      observation_id: row.id,
      rule_code: rule.code,
      instance_no: n,
    });
    sendForApproval(g, { type: removalType, id, number: w.code }, `${key}-removal-${w.id}`);
  }
}
const removalView = (g, x) => ({
  id: x.id,
  workerId: x.worker_id,
  code: x.code,
  name: x.name,
  party: firmName(g, x.subcontractor_id),
  observationId: x.observation_id,
  rule: x.rule_code,
  times: x.instance_no,
  state: x.state,
  stateWord: removalStates[x.state],
  sentBack: x.sent_back,
  by: nameOf(g.s, x.approved_by),
  on: x.approved_at && indiaDay(x.approved_at),
  with: x.state === "WAITING" ? waitingWith(g, removalType, x.id) : [],
  canDecide: x.state === "WAITING" && !!protocolOf(g, removalType, x.id)?.canAct.includes("approve"),
});
/** Those of one violation, or what waits and who is off the site now. */
export const removalsOf = (g, observationId = null) =>
  g.s
    .all(
      `SELECT r.*,w.code,w.name,w.subcontractor_id FROM hse_worker_removals r JOIN hse_workers w ON w.id=r.worker_id
       WHERE r.company_id=?1 AND r.project_id=?2 AND r.deleted_at IS NULL AND ${observationId ? "r.observation_id=?3" : "r.state IN ('WAITING','APPROVED') AND ?3 IS NULL"} ORDER BY r.created_at DESC,w.code LIMIT 200`,
      g.s.c,
      g.projectId,
      observationId,
    )
    .map((x) => removalView(g, x));
export function decideRemoval(deps, { actor, params, body }, key) {
  const { row, ...g } = hseRecord(deps, actor, removals, params?.id, observationView, penaltyFlag);
  onlineOnly(body);
  return atomic(deps.db, () => {
    act(g, removalType, row.id, { action: body?.action, comment: body?.comment }, key);
    return removalsOf(g, row.observation_id).find((x) => x.id === row.id);
  });
}
export const removalResolver = (deps) =>
  qaPaper(deps, {
    type: removalType,
    table: removals,
    scope: (d, actor, projectId) => hseScope(d, actor, projectId, observationView, penaltyFlag),
    right: observationView,
    flag: penaltyFlag,
    waiting: "WAITING",
    before: whilePenaltiesOn,
    link: (x) => {
      const row = deps.db.prepare("SELECT observation_id FROM hse_worker_removals WHERE id=?").get(x.doc_id);
      return `/hse/observations?id=${row?.observation_id ?? ""}&project=${x.project_id}`;
    },
    // The Project Manager who saw it does not decide it.
    context: (actor, projectId, id) => {
      const { s } = hseScope(deps, actor, projectId, observationView, penaltyFlag),
        maker = s.person(s.find(removals, id).created_by);
      return { makerIsPm: !!maker && hasRole(maker, "PM", projectId) };
    },
    approved(g, row) {
      const worker = g.s.find("hse_workers", row.worker_id);
      g.s.save(removals, { state: "APPROVED", approved_at: instant(deps), approved_by: g.actor.userId }, row);
      // Who left in the meantime stays so.
      if (worker.state === "ACTIVE")
        g.s.save("hse_workers", { state: "REMOVED", removed_reason: `${row.rule_code} · ${row.instance_no} times` }, worker);
    },
    returned: (g, row, words) => g.s.save(removals, { state: "KEPT", sent_back: words }, row),
    send: () => check(false, 409, "The worker stays at work"),
  });
/** Called when the Safety Manager takes a worker off the list: a new induction first. */
export function liftRemoval(g, worker) {
  const row = g.s.one(
    "SELECT * FROM hse_worker_removals WHERE company_id=? AND worker_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY approved_at DESC LIMIT 1",
    g.s.c,
    worker.id,
  );
  if (!row) return;
  check(may(g, rulesEdit), 403, "Only the Safety Manager takes a worker off this list");
  check(
    g.s.one(
      "SELECT 1 FROM hse_inductions WHERE company_id=? AND worker_id=? AND created_at>? AND held_on>=? AND valid_to>=? AND deleted_at IS NULL",
      g.s.c,
      worker.id,
      row.approved_at,
      indiaDay(row.approved_at),
      g.day,
    ),
    422,
    "The worker takes the induction again first",
  );
  g.s.save(removals, { state: "LIFTED", lifted_at: instant(g.deps), lifted_by: g.actor.userId }, row);
}
export const routes = [
  ["get", "/hse/warning-letters/:id/print", observationView, letterPaper],
  ["post", "/hse/worker-removals/:id/decide", observationView, decideRemoval],
];
