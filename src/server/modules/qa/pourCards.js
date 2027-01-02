// Pour cards: no concrete before the OK. The points that a pour waits for come
// from the ITP; why a card is held is worked out at every read and at every step,
// so that a card can never say more than its requests do.
import {
  cardCheck,
  cardCreate,
  cardRelease,
  cardType,
  cardView,
  cardWords,
  cubeSets,
  pointKinds,
  pourChecks,
  pourFlag,
  requestType,
} from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { attachDrawingRefs, shownRefs } from "../engg/drawingRefs.js";
import { listOf, textOf } from "../engg/service.js";
import {
  activityOf,
  nameOf,
  offlineFacts,
  photosOf,
  sameVersion,
  wbsOf,
  wholeOf,
} from "../site/service.js";
import { pourGate, stopPour } from "../hse/permitGate.js";
import { atomic, instant } from "../updates/store.js";
import { weatherDone, weatherGate } from "./weather.js";
import { randomUUID } from "node:crypto";
import { curingFields } from "./curing.js";
import { tell } from "./events.js";
import { pointsAt } from "./itps.js";
import { loadsOf, waitsForRequest } from "./pourLoads.js";
import { pourLines, standardChecks } from "./lineSettings.js";
import { optionOf } from "./options.js";
import { notCast } from "./notCast.js";
import { act, qaPaper, sendForApproval, waitingWith } from "./papers.js";
import {
  budgetLineOf,
  linkPhotos,
  momentOf,
  nextNumber,
  onlineOnly,
  qaRecord,
  qaScope,
} from "./service.js";
export const cards = "qa_pour_cards";
const cardPoints = "qa_pour_card_points";
export const pointsOf = (g, id) =>
  g.s.all(
    `SELECT p.*,r.reference request_no,r.state request_state,r.requested_for FROM qa_pour_card_points c JOIN qa_planned_points p ON p.id=c.point_id
      LEFT JOIN qa_inspection_requests r ON r.id=p.request_id AND p.state<>'PLANNED'
     WHERE c.company_id=? AND c.pour_card_id=? AND c.deleted_at IS NULL ORDER BY p.sequence`,
    g.s.c,
    id,
  );
// What still stands before the pour: one entry for each point that is not cleared.
export const holdsOf = (g, card) =>
  pointsOf(g, card.id)
    .filter((p) => !["DONE", "WAIVED"].includes(p.state))
    .map((p) => ({
      pointId: p.id,
      kind: p.kind,
      what: pointKinds[p.kind],
      title: p.title,
      request: p.request_no,
      requestId: p.request_id,
      state: p.request_state ?? "PLANNED",
      why: !p.request_no
        ? "Not inspected yet"
        : p.request_state === "REJECTED"
          ? "Rejected"
          : p.request_state === "WITNESS"
            ? "Waiting for the client's witness"
            : "Waiting for inspection",
      waitingWith: p.request_no ? waitingWith(g, requestType, p.request_id) : [],
    }));
// "Shuttering RFI-0144, Sunitha K". One line, for a refusal and for the plant.
export const holdWords = (holds, word = (x) => x) =>
  holds
    .map((h) =>
      [word(h.what) + (h.request ? " " + h.request : ""), h.waitingWith.join(", ")]
        .filter(Boolean)
        .join(", "),
    )
    .join("; ");
// "Shuttering RFI-0144 waiting with Sunitha K": the same for the plant, in one sentence.
export const plantWords = (holds) =>
  holds
    .map((h) =>
      h.request
        ? `${h.what} ${h.request}` +
          (h.state === "REJECTED"
            ? " rejected"
            : h.waitingWith.length
              ? " waiting with " + h.waitingWith.join(", ")
              : "")
        : `${h.what} not inspected yet`,
    )
    .join("; ");
// Where the card stands. An open hold point comes before everything else until the pour
// is over.
export const cardWord = (row, holds) =>
  row.state === "POURED"
    ? "POURED"
    : holds.length && row.state !== "POURING"
      ? "HELD"
      : ["RELEASED", "POURING"].includes(row.state)
        ? row.state
        : row.state === "SUBMITTED" && row.checked_by
          ? "TO_RELEASE"
          : "TO_CHECK";
function clear(g, card) {
  const holds = holdsOf(g, card);
  check(!holds.length, 409, `Pour card ${card.reference} is held: ${holdWords(holds)}`);
}
export const isExempt = (g, grade) =>
  optionOf(g.s, g.projectId, "qa.opt.pour_card_exempt").some(
    (x) => x.replace(/\s/g, "").toLowerCase() === String(grade).replace(/\s/g, "").toLowerCase(),
  );
function requisitionOf(g, id, grade) {
  if (!id) return null;
  const row = g.s.find("rmc_pours", String(id));
  check(row?.project_id === g.projectId, 422, "Choose a concrete request of this project");
  check(
    !g.s.one(
      "SELECT 1 FROM qa_pour_cards WHERE company_id=? AND rmc_requisition_id=? AND deleted_at IS NULL",
      g.s.c,
      row.id,
    ),
    409,
    "This concrete request has a pour card already",
  );
  check(
    row.grade.replace(/\s/g, "") === grade.replace(/\s/g, ""),
    422,
    "The concrete request is for another grade",
  );
  return row;
}
export function raiseCard(deps, { actor, body: b }, key) {
  const g = qaScope(deps, actor, b?.projectId, cardCreate, pourFlag),
    activity = activityOf(g, b.activityId),
    wbs = wbsOf(g, b.wbsCode ?? activity?.wbs_code),
    location = textOf(b.location, "Name the place", { needed: true }),
    grade = textOf(b.grade, "Choose the grade of the concrete", { needed: true, most: 40 }),
    volume = wholeOf(b.volumeMilli, "Check the volume", { needed: true });
  check(wbs, 422, "Check the WBS code");
  check(volume > 0, 422, "Check the volume");
  check(!isExempt(g, grade), 422, grade + " needs no pour card");
  return atomic(deps.db, () => {
    const requisition = requisitionOf(g, b.requisitionId, grade),
      waits = pointsAt(g, { location, activityId: activity?.id }).filter(
        (p) => p.clears_pour,
      );
    // Without a planned hold point nothing would hold the pour.
    check(
      waits.length,
      422,
      "The approved ITP has no hold point at this place. Plan the points first",
    );
    const id = randomUUID(),
      reference = nextNumber(g, "PC", key),
      refs = attachDrawingRefs({
        deps,
        actor,
        projectId: g.projectId,
        work: { wbsCode: wbs, activityId: activity?.id, locationId: location },
        refs: b.drawingRefs,
        removed: b.removedDrawings,
        source: { module: "qa", docType: cardType, docId: id, docNo: reference, fresh: true },
      });
    g.s.save(
      cards,
      {
        project_id: g.projectId,
        reference,
        title: textOf(b.title, "Write the title", { needed: true }),
        element: textOf(b.element, "Check the element"),
        grade,
        volume_milli: volume,
        wbs_code: wbs,
        budget_line_id: budgetLineOf(g, wbs),
        activity_id: activity?.id ?? null,
        location,
        drawing_refs_json: JSON.stringify(refs),
        rmc_requisition_id: requisition?.id ?? null,
        planned_at: momentOf(b.plannedAt, "Check the time of the pour"),
        cube_sets_planned: cubeSets(
          volume,
          optionOf(g.s, g.projectId, "qa.opt.cube_sampling"),
        ),
        // The checks of this card stay as they are today.
        check_lines_json: JSON.stringify(pourLines(g, wbs)),
        state: "DRAFT",
        ...offlineFacts(g, b.offline),
      },
      null,
      id,
    );
    for (const p of waits)
      g.s.save(cardPoints, {
        project_id: g.projectId,
        pour_card_id: id,
        point_id: p.id,
      });
    return cardPage(g, g.s.find(cards, id));
  });
}
// Lighting is asked for only when the pour is planned between 6 PM and 6 AM.
export const checkLinesOf = (card) => {
  const hour = Number(
    new Date(card.planned_at).toLocaleString("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hourCycle: "h23",
    }),
  );
  return (card.check_lines_json ? JSON.parse(card.check_lines_json) : standardChecks).filter(
    (l) => l.key !== "LIGHTING" || hour >= 18 || hour < 6,
  );
};
export const checksFor = (card) => checkLinesOf(card).map((l) => l.key);
// What was ticked: a key, or a key with its value and its photos. A line with a
// limit is ticked only when the value is inside.
function ticksOf(g, row, list) {
  const lines = checkLinesOf(row),
    ticks = listOf(list, "Tick the checks", 60).map((x) => (typeof x === "string" ? { key: x } : x)),
    kept = Object.values(JSON.parse(row.check_answers_json)).flatMap((x) => x.photoIds ?? []),
    answers = {};
  for (const x of ticks) {
    const line = lines.find((l) => l.key === x?.key);
    check(line || Object.hasOwn(pourChecks, String(x?.key)), 422, "Tick the checks");
    if (!line) continue;
    const photoIds = photosOf(g, x.photoIds, kept),
      value = x.valueMilli ?? null;
    if (line.kind === "VALUE")
      check(
        Number.isSafeInteger(value) &&
          (line.least === null || value >= line.least) &&
          (line.most === null || value <= line.most),
        422,
        "Outside the limit: " + line.text,
      );
    check(!line.photo || photoIds.length, 422, "Add a photo to: " + line.text);
    if (photoIds.length || line.kind === "VALUE")
      answers[line.key] = { ...(line.kind === "VALUE" && { valueMilli: value }), photoIds };
  }
  return { keys: [...new Set(ticks.map((x) => x.key))], answers, kept };
}
// The steps of the ITP that the card itself answers: its permission and the pour.
function settle(g, row, kind) {
  const at = instant(g.deps);
  for (const p of pointsAt(g, { location: row.location, activityId: row.activity_id }))
    if (p.kind === kind && p.state === "PLANNED")
      g.s.save("qa_planned_points", { state: "DONE", done_at: at }, p);
}
const mine = (deps, r, right) => qaRecord(deps, r.actor, cards, r.params?.id, right, pourFlag);
const page = (g, id) => cardPage(g, g.s.find(cards, id));
export function sendCard(deps, r, key) {
  const { row, ...g } = mine(deps, r, cardCreate);
  onlineOnly(r.body);
  check(row.state === "DRAFT", 409, "Only a draft can be sent");
  check(row.created_by === r.actor.userId, 403, "Only the maker can do this");
  clear(g, row);
  return atomic(deps.db, () => {
    g.s.save(cards, { state: "SUBMITTED", sent_back: null }, row);
    sendForApproval(g, { type: cardType, id: row.id, number: row.reference }, key);
    return page(g, row.id);
  });
}
// The Quality Engineer ticks the checks at the element and sends the card on.
export function checkCard(deps, r, key) {
  const { row, ...g } = mine(deps, r, cardCheck),
    b = r.body;
  onlineOnly(b);
  sameVersion(row, b, () => page(g, row.id));
  check(row.state === "SUBMITTED", 409, "This pour card is not being checked");
  return atomic(deps.db, () => {
    const { keys, answers, kept } = ticksOf(g, row, b.checks);
    linkPhotos(
      g,
      cards,
      row.id,
      Object.values(answers).flatMap((x) => x.photoIds).filter((x) => !kept.includes(x)),
    );
    g.s.save(
      cards,
      {
        checks_json: JSON.stringify(keys),
        check_answers_json: JSON.stringify(answers),
        checked_by: r.actor.userId,
        checked_at: instant(deps),
      },
      row,
    );
    act(g, cardType, row.id, { action: "approve", comment: b.comment }, key);
    return page(g, row.id);
  });
}
// The pouring permission of the Project Manager. At this moment every request is
// read again.
// The permits of the pour (work at height, excavation) are a line that the server fills: until
// the pour begins it speaks of the planned time, or of now when that is over.
const pourTime = (g, row) => {
  const now = instant(g.deps);
  return row.planned_at > now ? row.planned_at : now;
};
export const permitLine = (g, row) => {
  const { pass, needed, permits, words } = pourGate(g, row, row.poured_from ?? pourTime(g, row));
  return needed.length ? { pass, needed, permits, words } : null;
};
export function releaseCard(deps, r, key) {
  const { row, ...g } = mine(deps, r, cardRelease);
  onlineOnly(r.body);
  sameVersion(row, r.body, () => page(g, row.id));
  check(row.state === "SUBMITTED", 409, "This pour card is not being checked");
  check(row.checked_by, 409, "The Quality Engineer has not checked this card yet");
  clear(g, row);
  return atomic(deps.db, () => {
    act(g, cardType, row.id, { action: "approve", comment: r.body?.comment }, key);
    return page(g, row.id);
  });
}
export function returnCard(deps, r, key) {
  const { row, ...g } = mine(deps, r, cardView);
  onlineOnly(r.body);
  act(g, cardType, row.id, { action: "return", comment: r.body?.comment }, key);
  return page(g, row.id);
}
export function startPour(deps, r) {
  const { row, ...g } = mine(deps, r, cardCreate);
  check(row.state === "RELEASED", 409, "The pour is not permitted yet");
  clear(g, row);
  const at = momentOf(r.body?.at, "Check the time of the pour");
  check(at >= row.released_at && at <= instant(deps), 422, "Check the time of the pour");
  stopPour(g, row, at);
  return atomic(deps.db, () => {
    g.s.save(cards, { state: "POURING", poured_from: at }, row);
    return page(g, row.id);
  });
}
// The volume of a pour with a concrete request is what its tickets brought: nobody
// types it a second time.
export function finishPour(deps, r) {
  const { row, ...g } = mine(deps, r, cardCreate),
    b = r.body;
  sameVersion(row, { version: b?.version ?? row.version }, () => page(g, row.id));
  check(row.state === "POURING", 409, "This pour is not going on");
  const at = momentOf(b?.at, "Check the time of the pour"),
    loads = loadsOf(g, row),
    volume = loads
      ? loads.acceptedMilli
      : wholeOf(b.volumeMilli, "Check the volume", { needed: true });
  check(!loads?.open, 409, "Receive the open tickets first");
  check(volume > 0, 422, loads ? "No load was received for this pour" : "Check the volume");
  check(at >= row.poured_from && at <= instant(deps), 422, "Check the time of the pour");
  return atomic(deps.db, () => {
    g.s.save(
      cards,
      { state: "POURED", poured_to: at, actual_milli: volume, curing_from: curingAt(g, b.curingAt, row), ...curingFields(g, b.cement) },
      row,
    );
    settle(g, row, "POUR");
    const now = g.s.find(cards, row.id);
    notCast(g, now, setsTaken(g, row.id));
    tell(g, "pourcard.poured", now, {
      volumeMilli: volume,
      ticketsReceived: loads?.received ?? 0,
      ticketsRejected: loads?.rejected ?? 0,
      cubeSets: setsTaken(g, row.id),
    });
    return page(g, row.id);
  });
}
function curingAt(g, value, row) {
  if (!value) return null;
  const at = momentOf(value, "Check when the curing began");
  check(at >= row.poured_from && at <= instant(g.deps), 422, "Check when the curing began");
  return at;
}
export function startCuring(deps, r) {
  const { row, ...g } = mine(deps, r, cardCreate);
  check(["POURING", "POURED"].includes(row.state), 409, "The pour did not begin yet");
  check(!row.curing_from, 409, "The curing is entered already");
  check(r.body?.at, 422, "Check when the curing began");
  g.s.save(cards, { curing_from: curingAt(g, r.body.at, row) }, row);
  return page(g, row.id);
}
// A request that was made before or after the card is put on it.
export function putRequest(deps, r) {
  const { row, ...g } = mine(deps, r, cardCreate);
  sameVersion(row, r.body, () => page(g, row.id));
  check(row.state !== "POURED", 409, "This pour is over");
  check(waitsForRequest(g, row), 409, "This pour card has a concrete request already");
  check(r.body?.requisitionId, 422, "Choose a concrete request of this project");
  return atomic(deps.db, () => {
    const request = requisitionOf(g, r.body.requisitionId, row.grade);
    g.s.save(cards, { rmc_requisition_id: request.id }, row);
    return page(g, row.id);
  });
}
export const setsTaken = (g, id) =>
  g.s.one(
    "SELECT count(*) n FROM qa_cube_samples WHERE company_id=? AND pour_card_id=? AND deleted_at IS NULL",
    g.s.c,
    id,
  ).n;
export function cardPage(g, row) {
  const holds = holdsOf(g, row),
    place = cardWord(row, holds);
  return {
    id: row.id,
    version: row.version,
    projectId: row.project_id,
    reference: row.reference,
    title: row.title,
    element: row.element,
    grade: row.grade,
    volumeMilli: row.volume_milli,
    actualMilli: row.actual_milli,
    wbsCode: row.wbs_code,
    location: row.location,
    requisitionId: row.rmc_requisition_id,
    plannedAt: row.planned_at,
    state: row.state,
    place,
    stateWord: cardWords[place],
    holds,
    holdWords: holdWords(holds),
    points: pointsOf(g, row.id).map((p) => ({
      id: p.id,
      kind: p.kind,
      title: p.title,
      what: pointKinds[p.kind],
      state: p.state,
      request: p.request_no,
      requestId: p.request_no ? p.request_id : null,
      requestState: p.request_state,
    })),
    checksNeeded: checksFor(row),
    checkLines: checkLinesOf(row),
    checkAnswers: JSON.parse(row.check_answers_json),
    checks: JSON.parse(row.checks_json),
    cubeSetsPlanned: row.cube_sets_planned,
    cubeSetsTaken: setsTaken(g, row.id),
    waitingWith: waitingWith(g, cardType, row.id),
    sentBack: row.sent_back,
    checkedBy: nameOf(g.s, row.checked_by),
    checkedAt: row.checked_at,
    releasedBy: nameOf(g.s, row.released_by),
    releasedAt: row.released_at,
    pouredFrom: row.poured_from,
    pouredTo: row.poured_to,
    curingFrom: row.curing_from,
    drawings: shownRefs({
      deps: g.deps,
      actor: g.actor,
      projectId: g.projectId,
      refs: JSON.parse(row.drawing_refs_json),
    }),
  };
}
export const cardResolver = (deps) =>
  qaPaper(deps, {
    type: cardType,
    table: cards,
    scope: (d, actor, projectId) => qaScope(d, actor, projectId, cardView, pourFlag),
    right: cardView,
    flag: pourFlag,
    waiting: "SUBMITTED",
    link: (x) => "/qa/pour-cards?id=" + x.doc_id + "&project=" + x.project_id,
    before(g, row, { step, action, body }) {
      if (action !== "approve") return;
      // The pouring permission waits for the permits too, also from My approvals.
      if (step !== "QCE") stopPour(g, row, pourTime(g, row));
      if (step === "QCE")
        check(
          checksFor(row).every((x) => JSON.parse(row.checks_json).includes(x)) &&
            row.checked_by === g.actor.userId,
          422,
          "Tick every check before the pour",
        );
      clear(g, row);
      if (step === "PM") weatherGate(g, row, body?.comment);
    },
    approved(g, row) {
      g.s.save(
        cards,
        { state: "RELEASED", released_by: g.actor.userId, released_at: instant(g.deps) },
        row,
      );
      settle(g, row, "PRE_POUR");
      weatherDone(g, row);
      tell(g, "pourcard.released", row, { requisitionId: row.rmc_requisition_id });
    },
    // The checks are ticked again when the card comes back.
    returned: (g, row, words) =>
      g.s.save(
        cards,
        { state: "DRAFT", sent_back: words, checks_json: "[]", check_answers_json: "{}", checked_by: null, checked_at: null },
        row,
      ),
    send: sendCard,
  });
export const routes = [
  ["post", "/qa/pour-cards", cardCreate, raiseCard, 201],
  ["post", "/qa/pour-cards/:id/submit", cardCreate, sendCard],
  ["post", "/qa/pour-cards/:id/check", cardCheck, checkCard],
  ["post", "/qa/pour-cards/:id/release", cardRelease, releaseCard],
  ["post", "/qa/pour-cards/:id/return", cardView, returnCard],
  ["post", "/qa/pour-cards/:id/start", cardCreate, startPour],
  ["post", "/qa/pour-cards/:id/finish", cardCreate, finishPour],
  ["post", "/qa/pour-cards/:id/curing", cardCreate, startCuring],
  ["post", "/qa/pour-cards/:id/request", cardCreate, putRequest],
];
