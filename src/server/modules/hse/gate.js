// The gate of a site. A card is read, and the answer is Allowed or Refused with
// every reason in words. Every reading is a row, every refusal stands in the log of
// the hard gates too, and the last reading of a day says whether the worker is
// present for work. A phone without signal answers from the list that it read
// before and sends its readings later: the server then judges them for their time.
import { workerFlag, workerView } from "../../../shared/hse.js";
import { coverBp, gateResults, gateScan } from "../../../shared/hseWorkers.js";
import { labourOption } from "../../../shared/labour.js";
import { licenceFor } from "../ctr/labour.js";
import { ctrOption } from "../ctr/values.js";
import { check } from "../eng/validators.js";
import { may, offlineFacts } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { book, nextSession } from "./induction.js";
import { option } from "./options.js";
import { firmName, hseScope, indiaDay, logGate, oneOf } from "./service.js";
import { faultsOf, papersOf, papersShown, workers } from "./workers.js";
const scans = "hse_gate_scans",
  // These are answered by an induction and follow the option of the gate.
  toInduct = ["NO_INDUCTION", "INDUCTION_OVER"],
  gateWords = { NO_INDUCTION: "Induction not done" };
// The code on the card. A card may carry more in front of it, as in CLS-W:BHV-W-131.
const codeOf = (value) => {
  const code = String(value ?? "").trim().toUpperCase().split(":").at(-1);
  check(/^[A-Z0-9][A-Z0-9/-]{1,29}$/.test(code), 422, "This is not the card of a worker");
  return code;
};
// ---------- who it is ----------
// A worker of this project. Whom only HR knows, by the same code, is taken over at
// the first reading and goes to the induction like every new worker.
function workerBy(g, code) {
  const known = g.s.one(
    "SELECT * FROM hse_workers WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    code,
  );
  if (known) return known;
  const person = g.s.one(
    "SELECT * FROM hr_people WHERE company_id=? AND project_id=? AND code=? AND kind<>'Staff' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    code,
  );
  if (!person) return null;
  const firm =
    person.kind === "Subcontract" &&
    g.s.one(
      "SELECT f.id FROM ctr_subcontractors f JOIN mdm_catalog c ON c.id=f.partner_id WHERE f.company_id=? AND c.name=? AND f.deleted_at IS NULL",
      g.s.c,
      person.gang,
    );
  return g.s.find(
    workers,
    g.s.save(workers, {
      project_id: g.projectId,
      code,
      name: person.name,
      trade: person.trade,
      subcontractor_id: firm ? firm.id : null,
    }),
  );
}
// The last reading of each worker on a day.
const lastOf = `SELECT * FROM (SELECT x.*,row_number() OVER(PARTITION BY x.worker_id ORDER BY x.at DESC,x.rowid DESC) latest FROM hse_gate_scans x
  WHERE x.company_id=? AND x.project_id=? AND x.day=? AND x.worker_id IS NOT NULL AND x.deleted_at IS NULL) WHERE latest=1`;
// How many of a firm its labour licence still lets in, or null where no number is
// known or Subcontracts does not follow the labour of this project.
function licenceRoom(g, firmId, day, except = "") {
  const firm = firmId && ctrOption(g.s, g.projectId, labourOption) && g.s.find("ctr_subcontractors", firmId),
    allowed = firm ? licenceFor(g, firm) : null;
  if (allowed === null) return null;
  const inside = g.s.one(
    `SELECT count(*) n FROM (${lastOf}) l JOIN hse_workers w ON w.id=l.worker_id WHERE l.result='ALLOWED' AND w.subcontractor_id=? AND w.id<>?`,
    g.s.c,
    g.projectId,
    day,
    firmId,
    except,
  ).n;
  return { allowed, left: allowed - inside };
}
const overLicence = ({ allowed }) => ({
  code: "LICENCE",
  words: `The labour licence of the subcontractor is for ${allowed} workers`,
});
// ---------- the answer ----------
// `reasons` refuse, `marks` are said and let in.
function judge(g, w, faults, room) {
  const list = faults.map((x) => ({ ...x, words: gateWords[x.code] ?? x.words })),
    flagged = option(g, "induction_gate") === "FLAGGED",
    marks = flagged ? list.filter((x) => toInduct.includes(x.code)) : [],
    reasons = list.filter((x) => !marks.includes(x));
  if (room && room.left <= 0) reasons.push(overLicence(room));
  return { result: reasons.length ? "REFUSED" : "ALLOWED", reasons, marks };
}
const next = (session) =>
  session ? { id: session.id, at: session.held_at, place: session.place } : null;
const person = (g, w, papers, day) => ({
  id: w.id,
  code: w.code,
  name: w.name,
  trade: w.trade,
  party: firmName(g, w.subcontractor_id),
  ...papersShown(w, papers, day),
});
// The page sends { projectId, code }, and from its queue offline.madeAt with the
// answer that the phone gave at that moment.
export function scanGate(deps, { actor, body: b }) {
  const g = hseScope(deps, actor, b?.projectId, gateScan, workerFlag),
    code = codeOf(b.code),
    late = offlineFacts(g, b.offline),
    at = late.entered_offline ? late.made_at : instant(deps),
    day = indiaDay(at),
    shown = b.shownResult ? oneOf(b.shownResult, gateResults, "Choose the result") : null;
  return atomic(deps.db, () => {
    const w = workerBy(g, code),
      papers = w && papersOf(g, [w.id]),
      faults = w ? faultsOf(g, [w], null, day, papers).get(w.id) : [],
      answer = w
        ? judge(g, w, faults, licenceRoom(g, w.subcontractor_id, day, w.id))
        : { result: "REFUSED", reasons: [{ code: "UNKNOWN", words: "This card is not known at this site" }], marks: [] },
      waits = faults.some((x) => toInduct.includes(x.code)) && w.state === "ACTIVE",
      session = waits ? nextSession(g, at) : null;
    if (session) book(g, session, w);
    g.s.save(scans, {
      project_id: g.projectId,
      at,
      day,
      code,
      worker_id: w?.id ?? null,
      result: answer.result,
      inducted: Number(!!w && !faults.some((x) => toInduct.includes(x.code))),
      reasons_json: JSON.stringify(answer.reasons.map((x) => x.words)),
      marks_json: JSON.stringify(answer.marks.map((x) => x.words)),
      session_id: session?.id ?? null,
      shown_result: shown,
      ...late,
    });
    if (answer.result === "REFUSED")
      logGate({ ...g, day }, "GATE", {
        workerId: w?.id,
        reason: (w ? "" : code + ": ") + answer.reasons.map((x) => x.words).join(", "),
      });
    return {
      ...answer,
      code,
      at,
      worker: w && person(g, w, papers, day),
      next: next(session),
      // The phone had let in, or kept out, against this answer.
      differs: !!shown && shown !== answer.result,
      counts: dayCounts(g, day),
    };
  });
}
// ---------- the day ----------
export function dayCounts(g, day = g.day) {
  const n = g.s.one(
    `SELECT count(*) scanned,coalesce(sum(result='ALLOWED'),0) allowed,coalesce(sum(result='ALLOWED' AND inducted=1),0) inducted FROM (${lastOf})`,
    g.s.c,
    g.projectId,
    day,
  );
  return { ...n, refused: n.scanned - n.allowed };
}
// For the dashboard (ERP-116): workers let in with a valid induction, of all that
// were read at the gate, in basis points. null: nobody was read.
export function inductionCover(g, day = g.day) {
  const { inducted, scanned } = dayCounts(g, day);
  return { inducted, scanned, bp: coverBp(inducted, scanned) };
}
export function gateDay(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, workerView, workerFlag),
    rows = g.s.all(
      `SELECT x.id,x.at,x.code,x.result,x.reasons_json,x.marks_json,x.entered_offline,x.shown_result,w.name,w.trade,w.subcontractor_id,b.held_at next_at,b.place next_place
       FROM hse_gate_scans x LEFT JOIN hse_workers w ON w.id=x.worker_id LEFT JOIN hse_induction_sessions b ON b.id=x.session_id
       WHERE x.company_id=? AND x.project_id=? AND x.day=? AND x.deleted_at IS NULL ORDER BY x.at DESC,x.rowid DESC LIMIT 20`,
      g.s.c,
      g.projectId,
      g.day,
    ),
    refused = g.s.all(
      `SELECT l.at,l.reasons_json,w.id,w.code,w.name,w.trade,w.subcontractor_id,b.held_at next_at,b.place next_place FROM (${lastOf}) l JOIN hse_workers w ON w.id=l.worker_id
       LEFT JOIN hse_induction_sessions b ON b.id=l.session_id WHERE l.result='REFUSED' ORDER BY l.at DESC LIMIT 50`,
      g.s.c,
      g.projectId,
      g.day,
    ),
    shown = (x) => ({
      code: x.code,
      name: x.name,
      trade: x.trade,
      party: firmName(g, x.subcontractor_id),
      at: x.at,
      reasons: JSON.parse(x.reasons_json),
      next: x.next_at && { at: x.next_at, place: x.next_place },
    });
  return {
    day: g.day,
    counts: { ...dayCounts(g), coverBp: inductionCover(g).bp },
    next: next(nextSession(g, instant(deps))),
    refused: refused.map((x) => ({ id: x.id, ...shown(x) })),
    last: rows.map((x) => ({
      id: x.id,
      result: x.result,
      marks: JSON.parse(x.marks_json),
      offline: !!x.entered_offline,
      differs: !!x.shown_result && x.shown_result !== x.result,
      ...shown(x),
    })),
    can: { scan: may(g, gateScan) },
  };
}
// The list that a phone at the gate keeps while its page is open, so that it can
// answer without signal: every worker of the project with the answer of now.
const most = 3000;
export function gateList(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, gateScan, workerFlag),
    rows = g.s.all(
      "SELECT * FROM hse_workers WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code LIMIT ?",
      g.s.c,
      g.projectId,
      most,
    ),
    papers = papersOf(g, rows.map((w) => w.id)),
    faults = faultsOf(g, rows, null, g.day, papers),
    session = next(nextSession(g, instant(deps)));
  return {
    at: instant(deps),
    day: g.day,
    next: session,
    rows: rows.map((w) => {
      const list = faults.get(w.id);
      return {
        ...judge(g, w, list, null),
        worker: person(g, w, papers, g.day),
        next: list.some((x) => toInduct.includes(x.code)) && w.state === "ACTIVE" ? session : null,
      };
    }),
  };
}
export const routes = [
  ["get", "/hse/gate", workerView, gateDay],
  ["get", "/hse/gate/list", gateScan, gateList],
  ["post", "/hse/gate/scan", gateScan, scanGate, 201],
];
