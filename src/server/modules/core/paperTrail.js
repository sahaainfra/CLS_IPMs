// What the history of a paper says besides its steps, for every module that sends
// papers through the approval engine: on the web or on a phone, entered without signal,
// every save with the fields before and after, and the prints.
import { writeAudit } from "../../platform/audit/index.js";
import { can } from "../../platform/authz/index.js";
import { valid } from "../eng/validators.js";
import { store } from "../updates/store.js";
// Adds to each line of the history the designation of the person, where it was done, and
// what offline(line, i, all) answers of an entry without signal.
export function markHistory(s, d, history, offline = () => ({})) {
  const told = s.all(
      "SELECT json_extract(after_json,'$.event.ordinal') n,channel FROM core_audit WHERE company_id=? AND entity='wf_instances' AND record_id=? AND json_extract(after_json,'$.event.ordinal') IS NOT NULL",
      s.c,
      d.id,
    ),
    channels = new Map(told.map((a) => [a.n, a.channel])),
    ordinals = s.all(
      "SELECT ordinal FROM wf_history WHERE instance_id=? ORDER BY ordinal",
      d.id,
    );
  const titles = new Map();
  history.forEach((h, i) => {
    if (!titles.has(h.userId))
      titles.set(h.userId, s.person(h.userId)?.designation ?? null);
    h.designation = titles.get(h.userId);
    h.channel = channels.get(ordinals[i]?.ordinal) ?? null;
    Object.assign(h, offline(h, i, history));
  });
}
export const offlineMark = (x) =>
  x?.entered_offline ? { offline: true, madeAt: x.made_at } : {};
// A paper was entered without signal when its entry of that round says so.
export function entryMarks(s, entity, d) {
  const saves = s.all(
    `SELECT json_extract(after_json,'$.updated_at') at,coalesce(json_extract(after_json,'$.entered_offline'),json_extract(after_json,'$.raised_offline')) entered_offline,json_extract(after_json,'$.made_at') made_at FROM core_audit
     WHERE company_id=? AND entity=? AND record_id=? AND json_extract(after_json,'$.made_at') IS NOT NULL ORDER BY at,rowid`,
    s.c,
    entity,
    d.doc_id,
  );
  const shown = new Set();
  return (h) => {
    if (!["submit", "resubmit"].includes(h.action)) return {};
    const last = saves.findLast((x) => x.at <= h.at);
    if (!last || shown.has(last.made_at)) return {};
    shown.add(last.made_at);
    return offlineMark(last);
  };
}
// Every save with the fields before and after, the approval, its lines and the
// prints, for the shared history of a record. Nothing is ever deleted there.
// papers: { docType: { entity } }, lines: { entity: [table, key] }.
export function withTrail(deps, papers, lines = {}) {
  for (const entity of new Set(Object.values(papers).map((p) => p.entity))) {
    const types = Object.keys(papers).filter(
        (type) => papers[type].entity === entity,
      ),
      own = deps.fileResolvers[entity];
    deps.fileResolvers[entity] = (actor, id) => {
      const s = store(deps, actor),
        row = valid(id) && s.find(entity, id);
      if (!row) return null;
      const open = types.some(
          (type) =>
            deps.workflowResolvers[type].canView(actor, id, row.project_id) ===
            true,
        ),
        rule = own
          ? own(actor, id)
          : { projectId: row.project_id, canView: open, canAttach: false };
      return (
        rule && {
          ...rule,
          canAudit: open,
          hides: !can(actor, "bud.ledger.view", { projectId: row.project_id }),
          get related() {
            const [table, key] = lines[entity] ?? [];
            return [
              ...s
                .all(
                  "SELECT id FROM wf_instances WHERE company_id=? AND doc_type IN (SELECT value FROM json_each(?)) AND doc_id=?",
                  s.c,
                  JSON.stringify(types),
                  id,
                )
                .map((w) => ["wf_instances", w.id]),
              ...(table
                ? s
                    .all(
                      `SELECT id FROM ${table} WHERE company_id=? AND ${key}=? ORDER BY created_at LIMIT 100`,
                      s.c,
                      id,
                    )
                    .map((l) => [table, l.id])
                : []),
            ];
          },
        }
      );
    };
  }
}
// A paper that was opened to print or taken as a file stays in its history. An
// answer without pages and without a file is no paper.
export const noted = (entity, paper) => (deps, r) => {
  const note = (made) => {
      if (made?.pages || made?.fileName)
        writeAudit(
          deps.db,
          r.actor.companyId,
          entity,
          r.params.id,
          null,
          {
            event: made.pages
              ? { action: "print" }
              : { action: "download", name: made.fileName },
          },
          r.actor.userId,
        );
      return made;
    },
    made = paper(deps, r);
  return made instanceof Promise ? made.then(note) : note(made);
};
