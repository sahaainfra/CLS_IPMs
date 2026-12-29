// The figures of Drawings, counted once here for the dashboard, the reports and
// the checks of the step. Every function takes the scope of one project.
import { offset } from "../updates/store.js";
import { copies } from "./copies.js";
import { optionOf } from "./options.js";
import { inUseSql, toProofSql } from "./service.js";
import { withWhom } from "./submittals.js";
import { refusedIn } from "./uses.js";
const count = (g, sql, ...args) =>
  g.s.one("SELECT count(*) n FROM " + sql, g.s.c, g.projectId, ...args).n;
// What the look-ahead or the programme waits for: the drawing has no revision in
// use, or not yet the one that is named. The day comes from the constraint or
// the activity of the programme in force, so a change there is seen here at once.
export function neededDrawings(g, until = null) {
  const rows = g.s
    .all(
      `SELECT l.drawing_id AS drawingId,d.drawing_no AS drawingNo,d.title,l.kind,l.code,l.name,l.needed_revision AS neededRevision,
        CASE l.kind WHEN 'CONSTRAINT' THEN c.due ELSE a.starts END AS neededOn,
        (SELECT r.revision FROM engg_drawing_revisions r WHERE r.drawing_id=d.id AND ${inUseSql} ORDER BY r.sequence DESC LIMIT 1) AS inUse
       FROM engg_drawing_links l JOIN engg_drawings d ON d.id=l.drawing_id
        LEFT JOIN plan_constraints c ON l.kind='CONSTRAINT' AND c.id=l.code AND c.company_id=l.company_id AND c.deleted_at IS NULL
        LEFT JOIN plan_activities a ON l.kind='ACTIVITY' AND a.code=l.code AND a.company_id=l.company_id AND a.project_id=l.project_id AND a.deleted_at IS NULL
         AND EXISTS(SELECT 1 FROM plan_documents p WHERE p.id=a.schedule_id AND p.kind='SCHEDULE' AND p.state='APPROVED' AND p.deleted_at IS NULL)
       WHERE l.company_id=? AND l.project_id=? AND l.needed=1 AND l.deleted_at IS NULL AND d.deleted_at IS NULL
        AND (l.kind<>'CONSTRAINT' OR c.state<>'CLOSED')
        AND NOT EXISTS(SELECT 1 FROM engg_drawing_revisions r WHERE r.drawing_id=d.id AND ${inUseSql}
         AND (l.needed_revision IS NULL OR r.revision=l.needed_revision OR r.sequence>(SELECT n.sequence FROM engg_drawing_revisions n WHERE n.drawing_id=d.id AND n.revision=l.needed_revision AND n.deleted_at IS NULL)))
       ORDER BY neededOn,d.drawing_no`,
      g.s.c,
      g.projectId,
    )
    .filter((r) => !until || r.neededOn <= until);
  // One line for a drawing that several places wait for: the earliest day.
  return [...new Map(rows.toReversed().map((r) => [r.drawingId, r])).values()].toReversed();
}
// The revisions that went out for approval and have no answer yet.
export const withClient = (g) =>
  g.s.all(
    `SELECT d.drawing_no AS drawingNo,d.title,r.revision,r.id AS revisionId,t.id AS transmittalId,t.reference,t.party_name AS party,t.sent_on AS sentOn,t.due_on AS dueOn
     FROM engg_transmittal_items i JOIN engg_transmittals t ON t.id=i.transmittal_id JOIN engg_drawing_revisions r ON r.id=i.revision_id JOIN engg_drawings d ON d.id=r.drawing_id
     WHERE t.company_id=? AND t.project_id=? AND t.direction='OUT' AND t.purpose='APPROVAL' AND t.state='SENT' AND i.response_code IS NULL AND r.superseded_at IS NULL AND NOT ${toProofSql}
      AND t.deleted_at IS NULL AND i.deleted_at IS NULL AND r.deleted_at IS NULL ORDER BY t.sent_on`,
    g.s.c,
    g.projectId,
  );
export const pendingSubmittals = (g) =>
  optionOf(g.s, g.projectId, "engg.opt.design_submittals")
    ? g.s
        .all(
          "SELECT * FROM engg_design_submittals WHERE company_id=? AND project_id=? AND stage<>'IFC' AND deleted_at IS NULL ORDER BY reference",
          g.s.c,
          g.projectId,
        )
        .map((d) => ({
          id: d.id,
          reference: d.reference,
          stage: d.stage,
          cycle: d.cycle,
          since: d.since_on,
          dueOn: d.due_on,
          with: withWhom(g, d),
        }))
    : null;
// The figures of one project. submittals is null where the option is off.
export function enggFigures(g) {
  const month = g.day.slice(0, 7) + "-01",
    next = offset(month, 32).slice(0, 7) + "-01",
    // The month of India, as the times are kept.
    start = (day) => new Date(day + "T00:00:00+05:30").toISOString();
  return {
    drawings: count(g, "engg_drawings WHERE company_id=? AND project_id=? AND deleted_at IS NULL"),
    inUse: count(
      g,
      `engg_drawing_revisions r WHERE r.company_id=? AND r.project_id=? AND ${inUseSql}`,
    ),
    waiting: count(
      g,
      "engg_drawing_revisions WHERE company_id=? AND project_id=? AND state='SUBMITTED' AND deleted_at IS NULL",
    ),
    withClient: withClient(g).length,
    needed: neededDrawings(g).length,
    copiesOpen: count(
      g,
      copies + " WHERE company_id=? AND project_id=? AND state='SENT' AND deleted_at IS NULL",
    ),
    queriesOpen: count(
      g,
      "engg_rfis WHERE company_id=? AND project_id=? AND state NOT IN ('DRAFT','CLOSED','WITHDRAWN') AND deleted_at IS NULL",
    ),
    refused: refusedIn(g, start(month), start(next)),
    toRelease: count(
      g,
      "engg_drawing_revisions WHERE company_id=? AND project_id=? AND state='APPROVED' AND source='RECEIVED' AND released_at IS NULL AND superseded_at IS NULL AND deleted_at IS NULL",
    ),
    submittals: pendingSubmittals(g)?.length ?? null,
  };
}
// ERP-082 adds the dashboard here.
export const routes = [];
