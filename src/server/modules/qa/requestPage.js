// One request as its page reads it: the work, the drawings, the checklist with what
// the inspector found, the photos, the requests before and after it, and what people
// wrote. Nothing is decided on this page's messages.
import { cardRelease, ncrCreate, ncrView, requestCreate, requestFlag, requestView } from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { textOf } from "../engg/service.js";
import { photosOf as shownPhotos } from "../site/desk.js";
import { may, offlineFacts } from "../site/service.js";
import { atomic } from "../updates/store.js";
import { decisionViews, inspectForm, noShowFrom } from "./inspect.js";
import { inspectionOf, inspectionPage } from "./inspections.js";
import { optionOf } from "./options.js";
import { whoseWork } from "./requestForm.js";
import { dueAt, quantities, requestPage, requests } from "./requests.js";
import { qaRecord } from "./service.js";
// What people write on a request stands in the record thread (ui/comments.js).
const comments = "ui_record_comments";
export const quantitiesOf = (g, ids) =>
  Map.groupBy(
    g.s.all(
      "SELECT * FROM qa_request_quantities WHERE company_id=? AND request_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY request_id,length(element),element,rowid",
      g.s.c,
      JSON.stringify(ids),
    ),
    (x) => x.request_id,
  );
export const quantityView = (x) => ({
  key: x.allocation,
  element: x.element,
  wbsCode: x.wbs_code,
  material: x.material,
  grade: x.grade,
  unit: x.unit,
  milli: x.quantity_milli,
  sheet: x.sheet_no,
  basis: x.basis,
  drawing: x.drawing,
  gap: x.gap,
});
const short = (r) =>
  r && { id: r.id, reference: r.reference, state: r.state, remark: r.remark, issuedOn: r.issued_on };
// A draft belongs to the person who wrote it.
export function openRequest(deps, actor, id, right = requestView) {
  const found = qaRecord(deps, actor, requests, id, right, requestFlag);
  check(
    found.row.state !== "DRAFT" || found.row.created_by === actor.userId,
    404,
    "Record not found",
  );
  return found;
}
function fullPage(g, row) {
  const page = requestPage(g, row),
    { s } = g,
    item = row.work_item_id && s.find("site_work_items", row.work_item_id),
    orderItem = row.work_order_item_id
      ? {
          item: s.find("ctr_work_order_items", row.work_order_item_id),
          order: s.one(
            "SELECT o.* FROM ctr_work_orders o JOIN ctr_work_order_items i ON i.work_order_id=o.id WHERE i.id=? AND o.company_id=?",
            row.work_order_item_id,
            s.c,
          ),
        }
      : null,
    activity = row.activity_id && s.find("plan_activities", row.activity_id),
    itp = s.find("qa_itps", row.itp_id),
    list = row.checklist_id && s.find("qa_checklists", row.checklist_id),
    inspection = inspectionOf(g, row.id),
    found = inspection ? inspectionPage(g, inspection) : null,
    after = s.one(
      "SELECT * FROM qa_inspection_requests WHERE company_id=? AND reinspection_of_id=? AND state<>'DRAFT' AND deleted_at IS NULL ORDER BY attempt DESC LIMIT 1",
      s.c,
      row.id,
    ),
    creator = may(g, requestCreate),
    look = inspectForm(g, row),
    decisions = decisionViews(g, row);
  return {
    ...page,
    workItem: item ? { id: item.id, reference: item.reference, title: item.title } : null,
    whose: whoseWork(g, { item, orderItem }),
    activity: activity ? { id: activity.id, code: activity.code, title: activity.title } : null,
    wbsName:
      s.one(
        "SELECT name FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        s.c,
        g.projectId,
        row.wbs_code,
      )?.name ?? null,
    itp: itp.reference,
    checklistTitle: list ? list.title : null,
    checklistNo: list ? list.reference + " Rev " + list.revision : null,
    inspection: found && {
      id: found.id,
      startedAt: found.startedAt,
      state: found.state,
      lines: found.lines,
    },
    quantities: (quantitiesOf(g, [row.id]).get(row.id) ?? []).map(quantityView),
    before: short(row.reinspection_of_id && s.find(requests, row.reinspection_of_id)),
    after: short(after),
    dueAt: row.state === "DRAFT" ? null : dueAt(g, row),
    noticeHours: optionOf(s, g.projectId, "qa.opt.rfi_notice_hours"),
    photosNeeded: optionOf(s, g.projectId, "qa.opt.rfi_min_photos").raise,
    photos: shownPhotos(g, [
      ...page.photoIds,
      ...page.decisionPhotoIds,
      ...(found?.photoIds ?? []),
      ...(found?.lines.flatMap((l) => l.photoIds) ?? []),
      ...decisions.flatMap((d) => [...d.photoIds, ...d.lines.flatMap((l) => l.photoIds)]),
    ]),
    comments: s
      .all(
        `SELECT c.*,u.name FROM ${comments} c JOIN iam_users u ON u.id=c.created_by WHERE c.company_id=? AND c.entity_type=? AND c.entity_id=? AND c.deleted_at IS NULL ORDER BY c.created_at,c.rowid`,
        s.c,
        requests,
        row.id,
      )
      .map((c) => ({ id: c.id, by: c.name, at: c.made_at ?? c.created_at, words: c.body })),
    decisions,
    can: {
      send: row.state === "DRAFT" && creator,
      // Elements that were asked for again already are not asked for twice.
      reinspect:
        row.state === "REJECTED" && creator && page.lines.some((l) => l.state === "REJECTED"),
      // A rejection that has no NCR may still get one.
      raiseNcr:
        may(g, ncrCreate) &&
        may(g, ncrView) &&
        row.state !== "CLOSED" &&
        decisions.some((x) => x.result === "REJECTED" && !x.ncr),
      comment: row.state !== "DRAFT",
      inspect: look.canInspect,
      handOver: look.canHandOver,
      // Nobody of the client came: from this moment on the Project Manager says so.
      noShow: row.state === "WITNESS" && may(g, cardRelease),
    },
    noShowFrom: row.state === "WITNESS" ? noShowFrom(g, row) : null,
    // The page of the inspection, and who may take the request over.
    look,
  };
}
export function getRequest(deps, { actor, params }) {
  const { row, ...g } = openRequest(deps, actor, params?.id);
  return fullPage(g, row);
}
export function addComment(deps, { actor, params, body: b = {} }) {
  const { row, ...g } = openRequest(deps, actor, params?.id);
  check(row.state !== "DRAFT", 409, "Send the request first");
  const words = textOf(b.words, "The text is too long", { needed: true, most: 1000 });
  return atomic(deps.db, () => {
    g.s.save(comments, {
      project_id: g.projectId,
      entity_type: requests,
      entity_id: row.id,
      body: words,
      ...offlineFacts(g, b.offline),
    });
    return fullPage(g, g.s.find(requests, row.id));
  });
}
export const routes = [
  ["get", "/qa/inspection-requests/:id", requestView, getRequest],
  ["post", "/qa/inspection-requests/:id/comments", requestView, addComment, 201],
];
