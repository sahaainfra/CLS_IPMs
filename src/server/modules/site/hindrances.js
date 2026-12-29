// Why work stopped: whose cause it was, from when to when, and the days lost. It
// is the basis for more time from the client and for penalties.
import {
  hindranceApprove,
  hindranceCauses,
  hindranceCreate,
  hindranceFlag as flag,
  hindranceType,
  hindranceView,
} from "../../../shared/site.js";
import { emit } from "../../platform/events/index.js";
import { eachDay, workingDays } from "../core/calendar.js";
import { check } from "../eng/validators.js";
import { checkDrawingRefs } from "../engg/drawingRefs.js";
import { textOf } from "../engg/service.js";
import { atomic, instant, today } from "../updates/store.js";
import { randomUUID } from "node:crypto";
import { optionOf } from "./options.js";
import { sendPaper, sitePaper } from "./papers.js";
import {
  activityOf,
  entryDay,
  may,
  nextNumber,
  offlineFacts,
  orderOf,
  sameVersion,
  siteOf,
  siteRecord,
  siteScope,
  wbsOf,
  wholeOf,
} from "./service.js";
const table = "site_hindrances";
const indiaDay = (at) =>
  new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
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
// Days lost from the first to the last day, both in: every day, as a delay of
// the programme counts, and the working days of the project's calendar.
export function daysLost(g, from, to) {
  const [first, last] = [indiaDay(from), indiaDay(to)];
  return {
    days_lost: eachDay(first, last).length,
    working_days: workingDays(
      g.deps,
      g.s.c,
      { project: g.projectId },
      first,
      last,
    ),
  };
}
const registerOn = (g) =>
  check(
    optionOf(g.s, g.projectId, "site.opt.hindrance"),
    422,
    "The hindrance register is switched off for this project",
  );
export function raiseHindrance(deps, { actor, body: b }, key) {
  const g = siteScope(deps, actor, b?.projectId, hindranceCreate, flag),
    { s } = g;
  registerOn(g);
  check(
    Object.hasOwn(hindranceCauses, b.cause),
    422,
    "Choose whose cause it was",
  );
  const from = timeOf(g, b.from, "Check when the work stopped"),
    to = b.to ? timeOf(g, b.to, "Check when the work started again") : null,
    order = orderOf(g, b.workOrderId),
    activity = activityOf(g, b.activityId);
  check(!to || to >= from, 422, "Check when the work started again");
  entryDay(g, indiaDay(from));
  check(
    (b.cause === "SUBCONTRACTOR") === !!order,
    422,
    "Name the work order of the subcontractor, for a cause of the subcontractor only",
  );
  return atomic(deps.db, () => {
    const id = randomUUID(),
      reference = nextNumber(g, "HND", key),
      refs = checkDrawingRefs({
        deps,
        actor,
        projectId: g.projectId,
        refs: b.drawingRefs ?? [],
        source: {
          module: "site",
          docType: hindranceType,
          docId: id,
          docNo: reference,
        },
      });
    s.save(
      table,
      {
        project_id: g.projectId,
        reference,
        site_id: siteOf(g, b.siteId),
        title: textOf(b.title, "Write why the work stopped", {
          needed: true,
          most: 200,
        }),
        detail: textOf(b.detail, "The text is too long", { most: 1000 }),
        cause: b.cause,
        party_name: textOf(b.partyName, "Check the name"),
        subcontractor_id: order?.subcontractor_id ?? null,
        work_order_id: order?.id ?? null,
        activity_id: activity?.id ?? null,
        wbs_code: wbsOf(g, b.wbsCode ?? activity?.wbs_code),
        location: textOf(b.location, "Check the place"),
        drawing_refs_json: JSON.stringify(refs),
        from_at: from,
        to_at: to,
        ...(to && daysLost(g, from, to)),
        idle_labour_milli:
          wholeOf(b.idleLabourMilli, "Check the idle labour") ?? 0,
        idle_plant_hours_milli:
          wholeOf(b.idlePlantHoursMilli, "Check the idle machines") ?? 0,
        idle_cost_paise: wholeOf(b.idleCostPaise, "Check the idle cost") ?? 0,
        state: "SUBMITTED",
        ...offlineFacts(g, b.offline),
      },
      null,
      id,
    );
    sendPaper(
      g,
      { type: hindranceType, id, number: reference },
      key ? key + "-send" : "send-" + id,
    );
    return id;
  });
}
function sendAgain(deps, { actor, params }, key) {
  const { row, ...g } = siteRecord(
    deps,
    actor,
    table,
    params?.id,
    hindranceCreate,
    flag,
  );
  check(row.state === "DRAFT", 409, "Only a draft can be sent");
  check(row.created_by === actor.userId, 403, "Only the maker can do this");
  return atomic(deps.db, () => {
    g.s.save(table, { state: "SUBMITTED", sent_back: null }, row);
    return sendPaper(
      g,
      { type: hindranceType, id: row.id, number: row.reference },
      key,
    );
  });
}
const facts = (g, row) => ({
  projectId: g.projectId,
  docId: row.id,
  docNo: row.reference,
  cause: row.cause,
  from: row.from_at,
  activityId: row.activity_id,
});
function closed(g, row) {
  emit(g.deps, g.actor, "site.hindrance.closed", {
    ...facts(g, row),
    to: row.to_at,
    days: row.days_lost,
  });
  // Idle labour and plant that the client caused: a memo for the claim.
  if (row.cause === "CLIENT" && row.idle_cost_paise)
    emit(g.deps, g.actor, "site.post.hindrance_claim", {
      projectId: g.projectId,
      docType: hindranceType,
      docId: row.id,
      docNo: row.reference,
      docOn: indiaDay(row.to_at),
      postingDate: today(g.deps),
      wbsCode: row.wbs_code,
      amountPaise: row.idle_cost_paise,
      memo: true,
    });
}
// Approved: it stays open until the work starts again. One that ended before its
// approval is closed with it.
function approved(g, row) {
  const at = instant(g.deps);
  g.s.save(
    table,
    {
      state: row.to_at ? "CLOSED" : "OPEN",
      approved_at: at,
      ...(row.to_at && { closed_at: at }),
    },
    row,
  );
  emit(g.deps, g.actor, "site.hindrance.approved", facts(g, row));
  if (row.to_at) closed(g, row);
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
  const to = timeOf(g, b.to, "Check when the work started again");
  check(to >= row.from_at, 422, "Check when the work started again");
  return atomic(deps.db, () => {
    g.s.save(
      table,
      {
        state: "CLOSED",
        to_at: to,
        closed_at: instant(deps),
        ...daysLost(g, row.from_at, to),
        idle_labour_milli:
          wholeOf(b.idleLabourMilli, "Check the idle labour") ??
          row.idle_labour_milli,
        idle_plant_hours_milli:
          wholeOf(b.idlePlantHoursMilli, "Check the idle machines") ??
          row.idle_plant_hours_milli,
        idle_cost_paise:
          wholeOf(b.idleCostPaise, "Check the idle cost") ??
          row.idle_cost_paise,
      },
      row,
    );
    const now = g.s.find(table, row.id);
    closed(g, now);
    return hindrancePaper(g, now);
  });
}
// An open one counts until today.
export function hindrancePaper(g, row) {
  const { idle_cost_paise, ...rest } = row;
  return {
    ...rest,
    ...(!row.to_at && daysLost(g, row.from_at, instant(g.deps))),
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
    link: (x) => "/site/hindrances?id=" + x.doc_id + "&project=" + x.project_id,
    approved,
    returned: (g, row, words) =>
      g.s.save(table, { state: "DRAFT", sent_back: words }, row),
    send: sendAgain,
  });
// ERP-096 adds the register page, its routes and the draft delay here.
export const routes = [];
