// Why work stopped: whose cause it was, from when to when, and the days lost. It
// is the basis for more time from the client and for penalties. This file writes;
// the pages read through hindrancePages.js.
import { randomUUID } from "node:crypto";
import {
  hindranceApprove,
  hindranceCauses,
  hindranceCreate,
  hindranceFlag as flag,
  hindranceType,
  hindranceView,
} from "../../../shared/site.js";
import {
  evidenceKinds,
  fullDayOption,
  indiaDay,
  stopDays,
  sumDays,
} from "../../../shared/siteHindrance.js";
import { emit } from "../../platform/events/index.js";
import { files } from "../core/files/service.js";
import { calendarFor } from "../core/calendar.js";
import { check } from "../eng/validators.js";
import { checkDrawingRefs } from "../engg/drawingRefs.js";
import { textOf } from "../engg/service.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { idleCost, idleLines, idleTable } from "./hindranceIdle.js";
import { draftDelay } from "./hindranceLinks.js";
import { optionOf } from "./options.js";
import { sendPaper, sitePaper } from "./papers.js";
import {
  activityOf,
  entryDay,
  may,
  nextNumber,
  offlineFacts,
  orderOf,
  photosOf,
  sameVersion,
  siteOf,
  siteRecord,
  siteScope,
  wbsOf,
} from "./service.js";
import { openItem } from "./workItems.js";
export const table = "site_hindrances",
  worksTable = "site_hindrance_works";
function timeOf(g, value, message) {
  const at = typeof value === "string" ? Date.parse(value) : NaN;
  check(
    Number.isFinite(at) &&
      /T.+(Z|[+-]\d\d:\d\d)$/.test(value) &&
      at <= Date.parse(instant(g.deps)) + 300000,
    422,
    message,
  );
  return new Date(at).toISOString();
}
/**
 * The days of one stop, day by day, and those of them that are working days of the
 * project's calendar. Without an end it runs to today. A scope keeps its calendar,
 * so that a list reads it once.
 */
export function daysOf(g, row) {
  g.calendar ??= calendarFor(g.deps, g.s.c);
  g.fullDay ??= optionOf(g.s, g.projectId, fullDayOption);
  const days = stopDays(
    { from: row.from_at, to: row.to_at, today: today(g.deps) },
    // The days of a closed one are final, also when the setting changes later.
    row.full_day_hours ?? g.fullDay,
  );
  return {
    days,
    working: days.filter(([day]) =>
      g.calendar.isWorkingDay({ project: g.projectId }, day),
    ),
  };
}
// Days lost: every day of the stop, as a delay of the programme counts, and the
// working days among them. The milli fields know half days, the others say how
// many days the stop touches.
export function daysLost(g, from, to) {
  const { days, working } = daysOf(g, { from_at: from, to_at: to });
  return {
    days_lost: days.length,
    working_days: working.length,
    days_milli: sumDays(days),
    working_milli: sumDays(working),
  };
}
// With the option off there is no register for this project: no page, no route.
export const registerOn = (g) =>
  check(
    optionOf(g.s, g.projectId, "site.opt.hindrance"),
    404,
    "The hindrance register is switched off for this project",
  );
// ---------- writing ----------
// The work that stopped: activities, WBS lines, or both.
function worksOf(g, b, item) {
  const list =
    b.works ??
    (b.activityId || b.wbsCode
      ? [{ activityId: b.activityId, wbsCode: b.wbsCode }]
      : item && (item.activity_id || item.wbs_code)
        ? [{ activityId: item.activity_id, wbsCode: item.wbs_code }]
        : []);
  check(
    Array.isArray(list) && list.length <= 30,
    422,
    "Check the work that stopped",
  );
  const seen = new Set();
  return list.flatMap((x) => {
    const activity = activityOf(g, x?.activityId),
      wbs = wbsOf(g, x?.wbsCode || activity?.wbs_code),
      key = activity?.id ?? wbs;
    check(key, 422, "Check the work that stopped");
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ activity_id: activity?.id ?? null, wbs_code: wbs }];
  });
}
function evidenceOf(g, list = []) {
  check(
    Array.isArray(list) &&
      list.length <= 20 &&
      list.every((x) => Object.hasOwn(evidenceKinds, x?.kind)),
    422,
    "Check the evidence",
  );
  return list.map((x) => {
    if (x.kind !== "TECHNICAL_QUERY")
      return {
        kind: x.kind,
        number: textOf(x.number, "Write the number of the evidence", {
          needed: true,
          most: 80,
        }),
      };
    const query =
      may(g, "engg.rfi.view") && g.s.find("engg_rfis", String(x.id ?? ""));
    check(
      query?.project_id === g.projectId,
      422,
      "Choose a technical query of this project",
    );
    return { kind: x.kind, id: query.id, number: query.reference };
  });
}
const clientOf = (g) =>
  g.s.one(
    "SELECT client FROM proj_projects WHERE company_id=? AND code=?",
    g.s.c,
    g.projectId,
  ).client;
function fieldsOf(g, b, old = null) {
  check(
    Object.hasOwn(hindranceCauses, b.cause),
    422,
    "Choose whose cause it was",
  );
  const from = timeOf(g, b.from, "Check when the work stopped"),
    to = b.to ? timeOf(g, b.to, "Check when the work started again") : null,
    order = orderOf(g, b.workOrderId);
  check(!to || to > from, 422, "Check when the work started again");
  // A draft that came back keeps the day that it was entered for.
  if (from !== old?.from_at) entryDay(g, indiaDay(from));
  check(
    (b.cause === "SUBCONTRACTOR") === !!order,
    422,
    "Name the work order of the subcontractor, for a cause of the subcontractor only",
  );
  const itemId = b.workItemId ?? old?.work_item_id,
    item = itemId ? openItem(g.deps, g.actor, itemId).item : null;
  check(
    !item || item.project_id === g.projectId,
    422,
    "Choose planned work of this project",
  );
  const works = worksOf(g, b, item);
  return {
    works,
    idle: idleLines(g, b.idle ?? (old ? undefined : [])),
    row: {
      project_id: g.projectId,
      site_id: siteOf(g, b.siteId),
      title: textOf(b.title, "Write why the work stopped", {
        needed: true,
        most: 200,
      }),
      detail: textOf(b.detail, "The text is too long", { most: 1000 }),
      cause: b.cause,
      party_name: order
        ? null
        : (textOf(b.partyName, "Check the name", { most: 120 }) ??
          (b.cause === "CLIENT" ? clientOf(g) : null)),
      subcontractor_id: order?.subcontractor_id ?? null,
      work_order_id: order?.id ?? null,
      work_item_id: item?.id ?? null,
      activity_id: works.find((x) => x.activity_id)?.activity_id ?? null,
      wbs_code: works[0]?.wbs_code ?? null,
      location: textOf(b.location, "Check the place") ?? item?.location ?? null,
      evidence_json: JSON.stringify(evidenceOf(g, b.evidence)),
      idle_note: textOf(b.idleNote, "The text is too long", { most: 300 }),
      from_at: from,
      to_at: to,
      ...(to
        ? daysLost(g, from, to)
        : {
            days_lost: null,
            working_days: null,
            days_milli: null,
            working_milli: null,
          }),
    },
  };
}
// The lines of a record are written anew with every save.
function writeLines(g, name, id, lines) {
  for (const old of g.s.all(
    `SELECT * FROM ${name} WHERE company_id=? AND hindrance_id=? AND deleted_at IS NULL`,
    g.s.c,
    id,
  ))
    g.s.save(name, { deleted_at: instant(g.deps) }, old);
  lines.forEach((line, position) =>
    g.s.save(name, {
      project_id: g.projectId,
      hindrance_id: id,
      position,
      ...line,
    }),
  );
}
// Photos are evidence. They keep the time and the place at which they were taken.
export function keepPhotos(g, id, ids, key) {
  photosOf(g, ids).forEach((fileId, i) =>
    files(g.deps).attach(
      g.actor,
      { entityType: table, entityId: id, fileId, kind: "PROGRESS" },
      (key ?? randomUUID()) + "-photo-" + i,
    ),
  );
}
const paperOf = (id, number) => ({ type: hindranceType, id, number });
const drawingsOf = (g, id, reference, refs) =>
  JSON.stringify(
    checkDrawingRefs({
      deps: g.deps,
      actor: g.actor,
      projectId: g.projectId,
      refs: refs ?? [],
      source: {
        module: "site",
        docType: hindranceType,
        docId: id,
        docNo: reference,
      },
    }),
  );
export function raiseHindrance(deps, { actor, body: b = {} }, key) {
  const g = siteScope(deps, actor, b.projectId, hindranceCreate, flag);
  registerOn(g);
  return atomic(deps.db, () => {
    const { row, works, idle } = fieldsOf(g, b),
      id = randomUUID(),
      reference = nextNumber(g, "HND", key),
      send = b.send !== false;
    g.s.save(
      table,
      {
        ...row,
        reference,
        drawing_refs_json: drawingsOf(g, id, reference, b.drawingRefs),
        state: send ? "SUBMITTED" : "DRAFT",
        ...offlineFacts(g, b.offline),
      },
      null,
      id,
    );
    writeLines(g, worksTable, id, works);
    writeLines(g, idleTable, id, idle);
    keepPhotos(g, id, b.photoIds, key);
    if (send)
      sendPaper(g, paperOf(id, reference), key ? key + "-send" : "send-" + id);
    return id;
  });
}
const own = (deps, actor, id) => {
  const { row, ...g } = siteRecord(
    deps,
    actor,
    table,
    id,
    hindranceCreate,
    flag,
  );
  registerOn(g);
  check(row.created_by === actor.userId, 403, "Only the maker can do this");
  return { g, row };
};
export function editHindrance(deps, { actor, params, body: b = {} }, key) {
  const { g, row } = own(deps, actor, params?.id);
  sameVersion(row, b, () => hindrancePaper(g, g.s.find(table, row.id)));
  check(row.state === "DRAFT", 409, "Only a draft can be changed");
  return atomic(deps.db, () => {
    const { row: next, works, idle } = fieldsOf(g, b, row);
    g.s.save(
      table,
      {
        ...next,
        ...(b.drawingRefs && {
          drawing_refs_json: drawingsOf(g, row.id, row.reference, b.drawingRefs),
        }),
      },
      row,
    );
    writeLines(g, worksTable, row.id, works);
    if (idle) writeLines(g, idleTable, row.id, idle);
    keepPhotos(g, row.id, b.photoIds, key);
    if (b.send) sendAgain(deps, { actor, params }, key);
    return row.id;
  });
}
export function sendAgain(deps, { actor, params }, key) {
  const { g, row } = own(deps, actor, params?.id);
  check(row.state === "DRAFT", 409, "Only a draft can be sent");
  return atomic(deps.db, () => {
    g.s.save(table, { state: "SUBMITTED", sent_back: null }, row);
    return sendPaper(g, paperOf(row.id, row.reference), key);
  });
}
// More photos as long as the hindrance is not closed.
export function addPhotos(deps, { actor, params, body: b = {} }, key) {
  const { row, ...g } = siteRecord(
    deps,
    actor,
    table,
    params?.id,
    hindranceView,
    flag,
  );
  registerOn(g);
  check(
    may(g, hindranceCreate) || may(g, hindranceApprove),
    403,
    "Site work access denied",
  );
  check(row.state !== "CLOSED", 409, "This hindrance is closed");
  check(b.photoIds?.length, 422, "Check the photos");
  atomic(deps.db, () => keepPhotos(g, row.id, b.photoIds, key));
  return row.id;
}
const facts = (g, row) => ({
  projectId: g.projectId,
  docId: row.id,
  docNo: row.reference,
  cause: row.cause,
  from: row.from_at,
  activityId: row.activity_id,
});
// The work goes on. The days are final now, and so are the rates and the cost of
// what stood still.
function closed(g, row) {
  // Counted once more: the calendar or the hours of a full day may have changed
  // since a hindrance that ended before its approval was written.
  const days = daysLost(g, row.from_at, row.to_at),
    idle = idleCost(g, row, indiaDay(row.from_at), days.working_milli);
  for (const x of idle.lines)
    g.s.save(
      idleTable,
      {
        days_milli: x.days || null,
        rate_source: x.rate?.source ?? null,
        rate_id: x.rate?.id ?? null,
        rate_paise: x.rate?.paise ?? null,
        amount_paise: x.amount,
      },
      g.s.find(idleTable, x.id),
    );
  g.s.save(
    table,
    {
      state: "CLOSED",
      ...days,
      closed_at: instant(g.deps),
      full_day_hours: optionOf(g.s, g.projectId, fullDayOption),
      idle_cost_paise: idle.amount,
    },
    row,
  );
  draftDelay(g, g.s.find(table, row.id));
  emit(g.deps, g.actor, "site.hindrance.closed", {
    ...facts(g, row),
    to: row.to_at,
    days: days.days_milli / 1000,
  });
  // Idle labour and plant that the client caused: a memo for the claim, once.
  if (row.cause === "CLIENT" && idle.amount)
    emit(g.deps, g.actor, "site.post.hindrance_claim", {
      projectId: g.projectId,
      docType: hindranceType,
      docId: row.id,
      docNo: row.reference,
      docOn: indiaDay(row.to_at),
      postingDate: today(g.deps),
      wbsCode: row.wbs_code,
      amountPaise: idle.amount,
      memo: true,
    });
}
// Approved: it stays open until the work starts again. One that ended before its
// approval is closed with it.
function approved(g, row) {
  g.s.save(table, { state: "OPEN", approved_at: instant(g.deps) }, row);
  const now = g.s.find(table, row.id);
  emit(g.deps, g.actor, "site.hindrance.approved", facts(g, now));
  if (now.to_at) closed(g, now);
  else draftDelay(g, now);
}
export function closeHindrance(deps, { actor, params, body: b = {} }) {
  const { row, ...g } = siteRecord(
    deps,
    actor,
    table,
    params?.id,
    hindranceView,
    flag,
  );
  registerOn(g);
  check(
    may(g, hindranceCreate) || may(g, hindranceApprove),
    403,
    "Site work access denied",
  );
  sameVersion(row, b, () => hindrancePaper(g, g.s.find(table, row.id)));
  check(row.state === "OPEN", 409, "Only an open hindrance can be closed");
  // What was approved goes into the claim. Another count needs the approver.
  check(
    b.idle === undefined || may(g, hindranceApprove),
    403,
    "Only the approver changes the idle labour now",
  );
  const to = timeOf(g, b.to, "Check when the work started again");
  check(to > row.from_at, 422, "Check when the work started again");
  return atomic(deps.db, () => {
    if (b.idle) writeLines(g, idleTable, row.id, idleLines(g, b.idle));
    g.s.save(table, { to_at: to, ...daysLost(g, row.from_at, to) }, row);
    closed(g, g.s.find(table, row.id));
    return hindrancePaper(g, g.s.find(table, row.id));
  });
}
// An open one counts until today.
export function hindrancePaper(g, row) {
  const { idle_cost_paise, ...rest } = row;
  return {
    ...rest,
    ...(!row.to_at && daysLost(g, row.from_at, null)),
    ...(may(g, "bud.ledger.view") && { idle_cost_paise }),
    drawingRefs: JSON.parse(row.drawing_refs_json),
  };
}
export const hindranceResolver = (deps) =>
  sitePaper(deps, {
    type: hindranceType,
    table,
    right: hindranceView,
    flag,
    // The Project Manager also decides on a cause of the client.
    context: (actor, projectId, id) => ({
      cause: store(deps, actor).find(table, id).cause,
    }),
    link: (x) => "/site/hindrances?id=" + x.doc_id + "&project=" + x.project_id,
    approved,
    returned: (g, row, words) =>
      g.s.save(table, { state: "DRAFT", sent_back: words }, row),
    send: sendAgain,
  });
