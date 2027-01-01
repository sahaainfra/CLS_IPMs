// The third-party quality agency of the client: its visits, the samples that it took with
// its own numbers, and its findings. A finding ends with our action and its photos and
// the word of the Quality Manager, or it becomes an NCR. A serious finding past its day
// may hold the payment: the Quality pages and the checklist of the bill say so.
import { contractFlag, ncrFlag, ncrCreate } from "../../../shared/qa.js";
import { externalView, findingSeverities, findingStates, mayBeHeld, tpqaPath, tpqaRecord } from "../../../shared/qaContract.js";
import { lotApprove } from "../../../shared/qaTests.js";
import { check, valid } from "../eng/validators.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { may, nameOf, photosOf, sameVersion } from "../site/service.js";
import { isEnabled } from "../core/flags.js";
import { atomic, instant, store } from "../updates/store.js";
import { rulesOf } from "./contractRules.js";
import { raiseNcr } from "./ncrWork.js";
import { linkPhotos, nextNumber, oneOf, onlineOnly, qaProjects, qaRecord, qaScope } from "./service.js";
import { photosShown } from "./testFiles.js";
export const visits = "qa_tpqa_visits",
  findings = "qa_tpqa_findings";
// The serious findings that are open past their day.
export const heldBy = (g) =>
  g.s.all(
    "SELECT reference,finding,due_on FROM qa_tpqa_findings WHERE company_id=? AND project_id=? AND severity='SERIOUS' AND state<>'CLOSED' AND due_on<? AND deleted_at IS NULL ORDER BY due_on,reference",
    g.s.c,
    g.projectId,
    g.day,
  );
// Whether the agency is at work here: the contract says so, or it has been.
export const hasAgency = (g) =>
  rulesOf(g).tpqa.engaged ||
  !!g.s.one("SELECT 1 FROM qa_tpqa_visits WHERE company_id=? AND project_id=? AND deleted_at IS NULL LIMIT 1", g.s.c, g.projectId);
function findingView(g, f) {
  const late = f.state !== "CLOSED" && f.due_on < g.day,
    records = may(g, tpqaRecord);
  return {
    id: f.id,
    version: f.version,
    projectId: f.project_id,
    reference: f.reference,
    finding: f.finding,
    place: f.place,
    severity: f.severity,
    dueOn: f.due_on,
    state: f.state,
    stateWord: findingStates[f.state],
    late,
    held: late && f.severity === "SERIOUS" ? mayBeHeld : null,
    action: f.action,
    actedBy: nameOf(g.s, f.acted_by),
    actedAt: f.acted_at,
    photos: photosShown(g, JSON.parse(f.photo_ids_json)),
    closedBy: nameOf(g.s, f.closed_by),
    closedAt: f.closed_at,
    closeNote: f.close_note,
    sentBack: f.sent_back,
    ncrNo: f.ncr_id ? g.s.find("qa_ncrs", f.ncr_id)?.reference : null,
    canAct: records && f.state === "OPEN",
    canClose: f.state === "ACTED" && f.acted_by !== g.actor.userId && may(g, lotApprove),
    canRaise: f.state !== "CLOSED" && !f.ncr_id && may(g, ncrCreate) && records,
  };
}
const visitView = (g, v) => ({
  id: v.id,
  projectId: v.project_id,
  reference: v.reference,
  visitedOn: v.visited_on,
  agency: v.agency,
  people: v.people,
  checked: v.checked,
  samples: JSON.parse(v.samples_json).map((s) => ({
    ...s,
    lot: s.lotId ? (g.s.find("qa_material_lots", s.lotId)?.reference ?? null) : null,
  })),
  findings: g.s
    .all("SELECT * FROM qa_tpqa_findings WHERE company_id=? AND visit_id=? AND deleted_at IS NULL ORDER BY reference", g.s.c, v.id)
    .map((f) => findingView(g, f)),
});
export function listVisits(deps, { actor, query: q = {} }) {
  const projects = qaProjects(deps, actor, q.projectId, externalView, contractFlag),
    s = store(deps, actor),
    start = Number(q.offset ?? 0),
    limit = 20;
  check(Number.isSafeInteger(start) && start >= 0, 422, "Check the page");
  const codes = JSON.stringify(projects.map((p) => p.code)),
    scope = (code) => qaScope(deps, actor, code, externalView, contractFlag),
    where = "FROM qa_tpqa_visits WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL";
  return {
    projects: projects.map((p) => {
      const g = scope(p.code),
        { tpqa } = rulesOf(g);
      return { ...p, engaged: tpqa.engaged, agency: tpqa.agency, note: tpqa.note, held: heldBy(g).map((f) => f.reference), canRecord: may(g, tpqaRecord) };
    }),
    total: s.one("SELECT count(*) n " + where, s.c, codes).n,
    offset: start,
    limit,
    rows: s
      .all("SELECT * " + where + " ORDER BY visited_on DESC,reference DESC LIMIT ? OFFSET ?", s.c, codes, limit, start)
      .map((v) => visitView(scope(v.project_id), v)),
  };
}
const findingFields = (g, b, visit) => ({
  project_id: g.projectId,
  visit_id: visit.id,
  finding: textOf(b?.finding, "Write what the agency found", { needed: true, most: 1000 }),
  place: textOf(b.place, "The text is too long"),
  severity: oneOf(b.severity, findingSeverities, "Choose the severity"),
  due_on: due(b.dueOn, visit),
});
const due = (value, visit) => {
  const day = dayOf(value, "Check the day until which it is put right", { needed: true });
  check(day >= visit.visited_on, 422, "Check the day until which it is put right");
  return day;
};
const addOne = (g, b, visit, key) =>
  g.s.save(findings, { ...findingFields(g, b, visit), reference: nextNumber(g, "TPF", key) });
export function addVisit(deps, { actor, body: b }, key) {
  const g = qaScope(deps, actor, b?.projectId, tpqaRecord, contractFlag),
    { tpqa } = rulesOf(g);
  onlineOnly(b);
  return atomic(deps.db, () => {
    const samples = listOf(b.samples, "Check the samples of the agency", 30).map((s) => {
        const lot = s?.lotId ? valid(s.lotId) && g.s.find("qa_material_lots", s.lotId) : null;
        check(!s?.lotId || lot?.project_id === g.projectId, 422, "Choose a lot of this project");
        return {
          number: textOf(s?.number, "Enter the number of the agency", { needed: true, most: 60 }),
          what: textOf(s.what, "Write what was sampled", { needed: true }),
          element: textOf(s.element, "The text is too long"),
          lotId: lot?.id ?? null,
        };
      }),
      id = g.s.save(visits, {
        project_id: g.projectId,
        reference: nextNumber(g, "TPV", key),
        visited_on: dayOf(b.visitedOn, "Check the date of the visit", { needed: true, latest: g.day }),
        agency: textOf(b.agency ?? tpqa.agency, "Write the name of the agency", { needed: true }),
        people: textOf(b.people, "Write who came", { needed: true, most: 300 }),
        checked: textOf(b.checked, "Write what was checked", { needed: true, most: 1000 }),
        samples_json: JSON.stringify(samples),
      }),
      visit = g.s.find(visits, id);
    listOf(b.findings, "Check the findings", 30).forEach((f, n) => addOne(g, f, visit, key && key + "-f" + n));
    return visitView(g, visit);
  });
}
export function addFinding(deps, { actor, body: b }, key) {
  const { row: visit, ...g } = qaRecord(deps, actor, visits, b?.visitId, tpqaRecord, contractFlag);
  onlineOnly(b);
  return atomic(deps.db, () => findingView(g, g.s.find(findings, addOne(g, b, visit, key))));
}
const mine = (deps, r, right) => {
  const { row, ...g } = qaRecord(deps, r.actor, findings, r.params?.id, right, contractFlag);
  onlineOnly(r.body);
  sameVersion(row, r.body ?? {}, () => findingView(g, row));
  check(row.state !== "CLOSED", 409, "This finding is closed");
  return { row, g };
};
const after = (g, id) => findingView(g, g.s.find(findings, id));
export function actOn(deps, r) {
  const { row, g } = mine(deps, r, tpqaRecord),
    b = r.body;
  check(row.state === "OPEN", 409, "The action of this finding is recorded already");
  const kept = JSON.parse(row.photo_ids_json),
    photos = photosOf(g, b.photoIds, kept),
    action = textOf(b.action, "Write what was done, in 10 letters or more", { needed: true, most: 1000 });
  check(action.length >= 10, 422, "Write what was done, in 10 letters or more");
  check(photos.length, 422, "Add a photo of the work after it");
  return atomic(deps.db, () => {
    g.s.save(
      findings,
      { state: "ACTED", action, photo_ids_json: JSON.stringify(photos), acted_by: r.actor.userId, acted_at: instant(deps), sent_back: null },
      row,
    );
    linkPhotos(g, findings, row.id, photos.filter((f) => !kept.includes(f)));
    return after(g, row.id);
  });
}
// The Quality Manager closes it, or sends it back. Not the one who did the work.
export function closeFinding(deps, r) {
  const { row, g } = mine(deps, r, lotApprove),
    b = r.body;
  check(row.state === "ACTED", 409, "Record the action first");
  check(row.acted_by !== r.actor.userId, 403, "Another person closes this finding");
  check(typeof b.ok === "boolean", 422, "Choose Close or Send back");
  const note = textOf(b.note, "Give a reason", { needed: !b.ok, most: 500 });
  return atomic(deps.db, () => {
    g.s.save(
      findings,
      b.ok
        ? { state: "CLOSED", closed_by: r.actor.userId, closed_at: instant(deps), close_note: note }
        : { state: "OPEN", sent_back: note },
      row,
    );
    return after(g, row.id);
  });
}
export function toNcr(deps, r, key) {
  const { row, g } = mine(deps, r, tpqaRecord),
    b = r.body;
  check(may(g, ncrCreate), 403, "Quality access denied");
  check(isEnabled(deps.db, ncrFlag, deps.config.mode, r.actor.companyId), 404, "Page unavailable");
  check(!row.ncr_id, 409, "This finding has its NCR already");
  return atomic(deps.db, () => {
    const ncr = raiseNcr(
      g,
      {
        origin_kind: "AUDIT",
        origin_id: row.id,
        kind: b.kind ?? "WORKMANSHIP",
        severity: row.severity === "SERIOUS" ? "MAJOR" : "MINOR",
        defect: `${row.reference}: ${row.finding}`,
        location: row.place ?? row.reference,
      },
      key,
    );
    g.s.save(findings, { ncr_id: ncr.id }, row);
    return after(g, row.id);
  });
}
export const findingPage = (row) => tpqaPath + "?id=" + row.visit_id + "&project=" + row.project_id;
export const routes = [
  ["get", "/qa/tpqa/visits", externalView, listVisits],
  ["post", "/qa/tpqa/visits", tpqaRecord, addVisit, 201],
  ["post", "/qa/tpqa/findings", tpqaRecord, addFinding, 201],
  ["post", "/qa/tpqa/findings/:id/action", tpqaRecord, actOn],
  ["post", "/qa/tpqa/findings/:id/close", lotApprove, closeFinding],
  ["post", "/qa/tpqa/findings/:id/ncr", tpqaRecord, toNcr, 201],
];
