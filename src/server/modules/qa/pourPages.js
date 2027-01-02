// The page of the pour cards and the page of one card: before the pour, the concrete at
// the plant, the loads during the pour, and what comes after it.
import {
  cardCheck,
  cardCreate,
  cardKinds,
  cardRelease,
  cardType,
  cardView,
  cubeSets,
  pointKinds,
  pourFlag,
  requestView,
  sampleCreate,
} from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { textOf } from "../engg/service.js";
import { pageOf } from "../inv/requisitions.js";
import { may, nameOf } from "../site/service.js";
import { offset, store } from "../updates/store.js";
import { addition } from "./additions.js";
import { labelsOnCard } from "./cubeLabels.js";
import { curingOf } from "./curing.js";
import { optionOf } from "./options.js";
import { weatherOf } from "./weather.js";
import { cardPage, cards, isExempt, permitLine } from "./pourCards.js";
import { loadRow, loadsOf, requestOf, waitsForRequest } from "./pourLoads.js";
import { refusedCost } from "./pourPlant.js";
import { indiaDay, qaProjects, qaRecord, qaScope } from "./service.js";
// ---------- the list ----------
const lists = {
  all: "1",
  open: "c.state<>'POURED'",
  waiting: "c.state IN ('DRAFT','SUBMITTED')",
  pouring: "c.state IN ('RELEASED','POURING')",
  poured: "c.state='POURED'",
};
export function listCards(deps, { actor, query: q = {} }) {
  const projects = qaProjects(deps, actor, q.projectId, cardView, pourFlag),
    s = store(deps, actor),
    { size, skip } = pageOf({ ...q, size: q.size ?? 20 }),
    list = q.list || "all",
    search = textOf(q.q || undefined, "Check the search", { most: 100 });
  check(Object.hasOwn(lists, list), 422, "Choose a list");
  const args = [
      s.c,
      JSON.stringify(projects.map((p) => p.code)),
      search ? "%" + search.replace(/[\\%_]/g, "\\$&") + "%" : null,
    ],
    where = `c.company_id=?1 AND c.project_id IN (SELECT value FROM json_each(?2)) AND c.deleted_at IS NULL
      AND (?3 IS NULL OR c.reference LIKE ?3 ESCAPE '\\' OR c.title LIKE ?3 ESCAPE '\\' OR c.location LIKE ?3 ESCAPE '\\' OR c.wbs_code LIKE ?3 ESCAPE '\\')`,
    // What goes on and what comes next stands first, what is poured last.
    rows = s.all(
      `SELECT c.* FROM qa_pour_cards c WHERE ${where} AND ${lists[list]}
       ORDER BY c.state='POURED',CASE WHEN c.state='POURED' THEN NULL ELSE c.planned_at END,c.planned_at DESC,c.id LIMIT ?4 OFFSET ?5`,
      ...args,
      size,
      skip,
    ),
    counts = s.one(
      `SELECT ${Object.entries(lists).map(([k, sql]) => `coalesce(sum(${sql}),0) "${k}"`).join(",")} FROM qa_pour_cards c WHERE ${where}`,
      ...args,
    );
  return {
    rows: rows.map((row) => {
      const g = { deps, actor, s, projectId: row.project_id },
        { drawings, checkLines, checkAnswers, ...page } = cardPage(g, row);
      return { ...page, request: requestOf(g, row) };
    }),
    counts,
    total: counts[list],
    size,
    // The projects where this person makes a card.
    makeIn: projects.map((p) => p.code).filter((projectId) => may({ actor, projectId }, cardCreate)),
  };
}
// ---------- one card ----------
// The cubes of the pour, one row for each age. Before the pour the days are those of the
// planned time.
function testsOf(g, row, ages) {
  const rows = g.s.all(
    `SELECT t.age_days,min(t.due_on) due_on,count(*) sets,sum(t.state='APPROVED') done,sum(t.state='APPROVED' AND t.passed=0) failed,sum(t.state='MISSED') missed
     FROM qa_cube_tests t JOIN qa_cube_samples c ON c.id=t.sample_id AND c.deleted_at IS NULL WHERE t.company_id=? AND c.pour_card_id=? AND t.deleted_at IS NULL GROUP BY 1 ORDER BY 1`,
    g.s.c,
    row.id,
  );
  return rows.length
    ? rows.map((x) => ({ ageDays: x.age_days, dueOn: x.due_on, sets: x.sets, done: x.done, failed: x.failed, missed: x.missed }))
    : ages.map((age) => ({ ageDays: age, dueOn: offset(indiaDay(row.poured_from ?? row.planned_at), age), sets: 0, done: 0, failed: 0, missed: 0 }));
}
const curingLine = (x) =>
  x && { now: x.now, of: x.of, until: x.until, missed: x.missed, recorded: x.recorded, over: x.over, state: x.state };
export function getCard(deps, r) {
  const { row, ...g } = qaRecord(deps, r.actor, cards, r.params?.id, cardView, pourFlag),
    page = cardPage(g, row),
    request = requestOf(g, row),
    loads = loadsOf(g, row),
    wbs = g.s.one(
      "SELECT name FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      row.wbs_code,
    ),
    maker = row.created_by === r.actor.userId;
  return {
    ...page,
    docType: cardType,
    permitLine: permitLine(g, row),
    wbsName: wbs?.name ?? null,
    raisedBy: nameOf(g.s, row.created_by),
    request,
    loads: loads && {
      received: loads.received,
      rejected: loads.rejected,
      open: loads.open,
      planned: request.loadsPlanned,
      acceptedMilli: loads.acceptedMilli,
      slumpLeast: loads.slumpLeast,
      slumpMost: loads.slumpMost,
      rows: loads.rows.map((t) => ({
        ...loadRow(t, request.slump),
        // A refused load whose batch has no cost yet is posted by nobody.
        costMissing: t.state === "REJECTED" && refusedCost(g, t) === null,
      })),
    },
    weather: weatherOf(g, row),
    labels: may(g, sampleCreate) ? labelsOnCard(g, row.id) : null,
    curing: curingLine(curingOf(g, row)),
    curingAsks: row.state === "POURING" && !!addition(g, "qa.opt.curing_log"),
    tests: testsOf(g, row, optionOf(g.s, g.projectId, "qa.cube_ages")),
    can: {
      submit: row.state === "DRAFT" && maker && may(g, cardCreate),
      check: row.state === "SUBMITTED" && !row.checked_by && may(g, cardCheck),
      release: row.state === "SUBMITTED" && !!row.checked_by && may(g, cardRelease),
      start: row.state === "RELEASED" && may(g, cardCreate),
      finish: row.state === "POURING" && may(g, cardCreate),
      curing: ["POURING", "POURED"].includes(row.state) && !row.curing_from && may(g, cardCreate),
      request: waitsForRequest(g, row) && may(g, cardCreate),
      cubes: ["POURING", "POURED"].includes(row.state) && may(g, sampleCreate),
      receive: may(g, "rmc.ticket.receive"),
      seeRequests: may(g, requestView),
      seePlant: may(g, "rmc.requisition.view"),
    },
  };
}
// ---------- the form ----------
// The places whose ITP has a hold point before the pour and that have no card yet, and
// the requests for concrete that wait for one.
export function draftCard(deps, { actor, query: q = {} }) {
  const g = qaScope(deps, actor, q.projectId, cardCreate, pourFlag),
    sampling = optionOf(g.s, g.projectId, "qa.opt.cube_sampling"),
    places = g.s.all(
      `SELECT p.wbs_code wbsCode,p.location_key,p.activity_id activityId,min(p.location) location,a.title activity,w.name wbsName,
        json_group_array(DISTINCT p.kind) kinds,sum(p.state IN ('DONE','WAIVED')) done,count(*) of FROM qa_planned_points p
       LEFT JOIN plan_activities a ON a.id=p.activity_id LEFT JOIN proj_wbs w ON w.company_id=p.company_id AND w.project_id=p.project_id AND w.code=p.wbs_code AND w.deleted_at IS NULL
       WHERE p.company_id=? AND p.project_id=? AND p.clears_pour=1 AND p.kind NOT IN (SELECT value FROM json_each(?)) AND p.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM qa_pour_card_points x JOIN qa_pour_cards c ON c.id=x.pour_card_id AND c.deleted_at IS NULL WHERE x.point_id=p.id AND x.deleted_at IS NULL)
       GROUP BY 1,2,3 ORDER BY max(p.updated_at) DESC LIMIT 100`,
      g.s.c,
      g.projectId,
      JSON.stringify(cardKinds),
    ),
    requests = g.s.all(
      `SELECT r.id,r.source_code reference,r.title,r.grade,r.quantity_milli quantityMilli,r.day,r.pour_time time FROM rmc_pours r
       WHERE r.company_id=? AND r.project_id=? AND coalesce(r.production_state,'PENDING') NOT IN ('CLOSED','FULFILLED') AND r.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM qa_pour_cards c WHERE c.rmc_requisition_id=r.id AND c.deleted_at IS NULL) ORDER BY r.day,r.source_code`,
      g.s.c,
      g.projectId,
    ),
    volume = Number(q.volumeMilli);
  return {
    today: g.day,
    places: places.map(({ location_key, kinds, ...p }) => ({
      ...p,
      key: [p.wbsCode, location_key, p.activityId ?? ""].join("|"),
      steps: JSON.parse(kinds).map((k) => pointKinds[k]),
    })),
    requests: requests.filter((r) => !isExempt(g, r.grade)),
    grades: [
      ...new Set(
        g.s
          .all("SELECT DISTINCT grade FROM rmc_mix_designs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY grade", g.s.c, g.projectId)
          .map((x) => x.grade),
      ),
    ],
    cubeSets: Number.isSafeInteger(volume) && volume > 0 ? cubeSets(volume, sampling) : null,
  };
}
export const routes = [
  ["get", "/qa/pour-cards", cardView, listCards],
  ["get", "/qa/pour-cards/draft", cardCreate, draftCard],
  ["get", "/qa/pour-cards/:id", cardView, getCard],
];
