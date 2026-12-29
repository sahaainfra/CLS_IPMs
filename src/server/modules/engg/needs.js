// What Drawings puts on My work and My day, read from the records each time:
// copies to acknowledge, late copies, what the client sent back, answers that
// are late, and queries that wait for a person. Nothing is stored for it, so a
// line goes as soon as its reason goes.
import {
  movementFlag,
  queryAnswer,
  queryClose,
  queryFlag,
  transmittalCreate,
  transmittalFlag,
  transmittalView,
  responses,
} from "../../../shared/engg.js";
import {
  copyPath,
  queryPath,
  recordLink,
  transmittalPath,
} from "../../../shared/enggMovement.js";
import { drawingPath } from "../../../shared/enggRegister.js";
import { say } from "../../../shared/words/say.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { store, today } from "../updates/store.js";
import { openCopies } from "./copyPages.js";
import { withClient } from "./home.js";
import { optionOf } from "./options.js";
import { returnedRevisions } from "./transmittals.js";
const scopeOf = (deps, actor, projectId) => ({
    deps,
    actor,
    s: store(deps, actor),
    projectId,
    day: today(deps),
  }),
  enabled = (deps, actor, ...flags) =>
    flags.every((flag) => isEnabled(deps.db, flag, deps.config.mode, actor.companyId)),
  drawing = (x) => (x.number ?? x.drawingNo) + " Rev " + x.revision;
// The copies that this person has to do something about: the own ones, and for
// the Document Controller every late one and those of the firms.
function copyNeeds(g) {
  if (!can(g.actor, transmittalView, { projectId: g.projectId })) return [];
  const list = new Map(openCopies(g, { mine: true }).map((c) => [c.id, c]));
  if (can(g.actor, transmittalCreate, { projectId: g.projectId }))
    for (const c of openCopies(g))
      if (c.word === "Late" || c.firm) list.set(c.id, c);
  return [...list.values()];
}
export function enggNeeds(deps, actor, projectId) {
  if (!enabled(deps, actor, movementFlag, transmittalFlag)) return [];
  const g = scopeOf(deps, actor, projectId),
    has = (right) => can(actor, right, { projectId }),
    out = [],
    need = (id, title, detail, due, link, at) =>
      out.push({
        id: "engg-" + id,
        project: projectId,
        module: "engg",
        kind: "task",
        title,
        detail,
        due,
        since: at,
        updatedAt: at,
        link,
      }),
    hours = optionOf(g.s, projectId, "engg.copy_ack_hours");
  for (const c of copyNeeds(g))
    need(
      "copy-" + c.id,
      drawing(c) + " · " + (c.word === "Late" ? "Late copy" : "Copy to acknowledge"),
      [c.holder, c.place, c.title].filter(Boolean).join(" · "),
      new Date(Date.parse(c.sentAt) + hours * 3600000).toISOString(),
      recordLink(copyPath, c.id, projectId),
      c.sentAt,
    );
  if (has(transmittalCreate)) {
    for (const x of returnedRevisions(g))
      need(
        "returned-" + x.id,
        drawing(x) + " · Sent back by the client",
        [x.code + " " + responses[x.code], x.note].filter(Boolean).join(": "),
        x.on,
        recordLink(drawingPath, x.drawingId, projectId),
        x.updated_at,
      );
    const late = new Map(
      withClient(g)
        .filter((x) => x.dueOn && x.dueOn < g.day)
        .map((x) => [x.transmittalId, x]),
    );
    for (const x of late.values())
      need(
        "answer-" + x.transmittalId,
        x.reference + " · The answer is overdue",
        x.party,
        x.dueOn,
        recordLink(transmittalPath, x.transmittalId, projectId),
        x.sentOn,
      );
  }
  if (enabled(deps, actor, queryFlag)) {
    if (has(queryAnswer) || has(queryClose))
      for (const q of g.s.all(
        "SELECT id,reference,question,state,due_on,answered_on,updated_at FROM engg_rfis WHERE company_id=? AND project_id=? AND ((state='WITH_DESIGNER' AND due_on<?) OR state='ANSWERED') AND deleted_at IS NULL ORDER BY due_on,reference LIMIT 100",
        g.s.c,
        projectId,
        g.day,
      )) {
        const verify = q.state === "ANSWERED";
        if (!has(verify ? queryClose : queryAnswer)) continue;
        need(
          "query-" + q.id,
          q.reference + " · " + (verify ? "Answer to verify" : "The answer is overdue"),
          q.question,
          verify ? q.answered_on : q.due_on,
          recordLink(queryPath, q.id, projectId),
          q.updated_at,
        );
      }
  }
  return out;
}
registerMyDaySection("enggCopies", (deps, actor, projectId) => {
  if (!enabled(deps, actor, movementFlag, transmittalFlag)) return null;
  const rows = copyNeeds(scopeOf(deps, actor, projectId));
  return (
    rows.length && {
      title: "Drawing copies to acknowledge",
      permission: transmittalView,
      rows: rows.map((c) => ({
        id: c.id,
        title: drawing(c) + " · " + c.title,
        project: projectId,
        detail: [say(actor.language, c.word), c.holder, c.place].filter(Boolean).join(" · "),
        link: recordLink(copyPath, c.id, projectId),
      })),
    }
  );
});
