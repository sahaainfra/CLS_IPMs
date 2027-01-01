// A Quality Engineer gives the inspections of a period to another one of the project,
// for leave or another site. The approval engine gets a delegation for this project,
// so the steps wait for both; the one who takes an inspection up answers it alone.
//   holds(g, id)      may this person act on what is with `id` (nobody, self, covered)
//   coverSql(holder)  the same for a list, with :me, :c and :now
import { inspectCreate, portalFlag, portalView, requestApprove, requestView, ncrDecide } from "../../../shared/qa.js";
import { can } from "../../platform/authz/index.js";
import { check } from "../eng/validators.js";
import { dayOf, textOf } from "../engg/service.js";
import { may, nameOf, personOf } from "../site/service.js";
import { atomic, instant, offset } from "../updates/store.js";
import { midnight, onlineOnly, qaRecord, qaScope } from "./service.js";
export const handovers = "qa_handovers";
export const coverSql = (holder, project) =>
  `EXISTS(SELECT 1 FROM qa_handovers h WHERE h.company_id=:c AND h.project_id=${project} AND h.from_user=${holder} AND h.to_user=:me
    AND h.ended_at IS NULL AND h.starts_at<=:now AND h.ends_at>:now AND h.deleted_at IS NULL)`;
// The people whose inspections this person has today.
export const coveredBy = (g) => {
  const now = instant(g.deps);
  return g.s
    .all(
      "SELECT from_user FROM qa_handovers WHERE company_id=? AND project_id=? AND to_user=? AND ended_at IS NULL AND starts_at<=? AND ends_at>? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      g.actor.userId,
      now,
      now,
    )
    .map((h) => h.from_user);
};
export const holds = (g, holder) =>
  !holder || holder === g.actor.userId || coveredBy(g).includes(holder);
// Who may take the inspections of this person.
export const inspectorsOf = (g, except) =>
  g.s
    .all(
      "SELECT DISTINCT u.id FROM iam_users u JOIN iam_assignments a ON a.company_id=u.company_id AND a.user_id=u.id AND a.deleted_at IS NULL AND (a.project_id IS NULL OR a.project_id=?) WHERE u.company_id=? AND u.id<>? AND a.role_code='QCE' AND u.deleted_at IS NULL ORDER BY u.name",
      g.projectId,
      g.s.c,
      except,
    )
    .map(({ id }) => g.s.person(id))
    .filter((p) => p && can(p, requestApprove, { projectId: g.projectId }))
    .map((p) => ({ id: p.userId, name: p.name }));
const taskOf = (id) => "qa-handover:" + id;
const view = (g, h) => ({
  id: h.id,
  version: h.version,
  from: nameOf(g.s, h.from_user),
  to: nameOf(g.s, h.to_user),
  fromMe: h.from_user === g.actor.userId,
  toMe: h.to_user === g.actor.userId,
  fromOn: h.from_on,
  toOn: h.to_on,
  reason: h.reason,
  canEnd: h.from_user === g.actor.userId || may(g, ncrDecide),
});
// Those that go on or come. The Quality Manager and the Project Manager see all.
export const openHandovers = (g, all) =>
  g.s
    .all(
      "SELECT * FROM qa_handovers WHERE company_id=? AND project_id=? AND ended_at IS NULL AND ends_at>? AND deleted_at IS NULL AND (? OR ? IN (from_user,to_user)) ORDER BY starts_at,rowid LIMIT 20",
      g.s.c,
      g.projectId,
      instant(g.deps),
      Number(all),
      g.actor.userId,
    )
    .map((h) => view(g, h));
export function giveOver(deps, { actor, body: b = {} }) {
  const g = qaScope(deps, actor, b?.projectId, portalView, portalFlag);
  onlineOnly(b);
  check(may(g, requestApprove) && may(g, inspectCreate), 403, "Quality access denied");
  const first = dayOf(b.from, "Check the date", { needed: true }),
    last = dayOf(b.to, "Check the date", { needed: true }),
    reason = textOf(b.reason, "Give a reason", { needed: true, most: 300 }),
    next = personOf(g, b.toUserId, requestApprove, "Choose a Quality Engineer of this project"),
    now = instant(deps);
  check(first >= g.day, 422, "The first day is over");
  check(first <= last, 422, "The first day is after the last day");
  check(next && inspectorsOf(g, actor.userId).some((p) => p.id === next.userId), 422, "Choose a Quality Engineer of this project");
  const starts = first === g.day ? now : midnight(first),
    ends = midnight(offset(last, 1));
  return atomic(deps.db, () => {
    // Neither of the two gives the same days away twice, so that nothing goes round.
    const other = g.s.one(
      "SELECT 1 FROM qa_handovers WHERE company_id=? AND project_id=? AND from_user IN (?,?) AND ended_at IS NULL AND starts_at<? AND ends_at>? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      actor.userId,
      next.userId,
      ends,
      starts,
    );
    check(!other, 409, "The inspections of these days are handed over already");
    const delegation = g.s.save("wf_delegations", {
        role: "QCE",
        user_id: actor.userId,
        delegate_id: next.userId,
        starts_at: starts,
        ends_at: ends,
        place: g.projectId,
      }),
      id = g.s.save(handovers, {
        project_id: g.projectId,
        from_user: actor.userId,
        to_user: next.userId,
        from_on: first,
        to_on: last,
        starts_at: starts,
        ends_at: ends,
        reason,
        delegation_id: delegation,
      });
    g.s.assign(
      taskOf(id),
      next.userId,
      g.projectId,
      "qa",
      `Inspections of ${actor.name}`,
      `${first} – ${last} · ${reason}`,
      first,
      "/qa/portal?project=" + g.projectId,
      requestView,
    );
    return view(g, g.s.find(handovers, id));
  });
}
// Back before its time. An inspection that the other person took up stays there.
export function takeBack(deps, { actor, params, body: b = {} }) {
  const { row, ...g } = qaRecord(deps, actor, handovers, params?.id, portalView, portalFlag);
  onlineOnly(b);
  check(row.from_user === actor.userId || may(g, ncrDecide), 403, "Quality access denied");
  if (row.ended_at) return view(g, row);
  return atomic(deps.db, () => {
    const at = instant(deps);
    g.s.save(handovers, { ended_at: at, ended_by: actor.userId }, row);
    g.s.save("wf_delegations", { deleted_at: at }, g.s.find("wf_delegations", row.delegation_id));
    g.s.finish(taskOf(row.id));
    return view(g, g.s.find(handovers, row.id));
  });
}
export const routes = [
  ["post", "/qa/portal/handover", portalView, giveOver, 201],
  ["post", "/qa/portal/handover/:id/end", portalView, takeBack],
];
