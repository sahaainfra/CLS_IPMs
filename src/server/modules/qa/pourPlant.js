// What the batching plant hears from the pour card: whether a request may be released to
// batching, the slump and the time that a load may have, and the cost of a load that went
// back. The plant asks through core/pourGate.js, so it never reads a table of Quality.
import {
  cardWords,
  pourFlag,
} from "../../../shared/qa.js";
import { isEnabled } from "../core/flags.js";
import { registerPourGate } from "../core/pourGate.js";
import { check } from "../eng/validators.js";
import { elementClearance } from "./clearance.js";
import { post } from "./events.js";
import { optionOf } from "./options.js";
import { waitsForRequest } from "./pourLoads.js";
import { cards, cardWord, holdsOf, isExempt, plantWords } from "./pourCards.js";
const scoped = (g, row) => ({ ...g, projectId: row.project_id });
export const cardOf = (g, requisitionId) =>
  g.s.one(
    "SELECT * FROM qa_pour_cards WHERE company_id=? AND rmc_requisition_id=? AND deleted_at IS NULL",
    g.s.c,
    requisitionId,
  );
// The elements that the request was asked for from the work desk with. Each one needs
// its own inspections, for the drawing in use: they are read again here.
function elementStop(g, pour) {
  const rows = g.s.all(
    `SELECT e.*,r.superseded_at,r.withdrawn_at FROM rmc_request_elements e JOIN engg_drawing_revisions r ON r.id=e.revision_id WHERE e.company_id=? AND e.pour_id=? AND e.deleted_at IS NULL ORDER BY e.position`,
    g.s.c,
    pour.id,
  );
  if (!rows.length) return null;
  const gone = rows.find((e) => e.withdrawn_at);
  if (gone) return `${gone.element_code}: its drawing was withdrawn`;
  const old = rows.find((e) => e.superseded_at);
  if (old) return `${old.element_code}: a newer revision of the drawing is in use`;
  const item = g.s.find("site_work_items", pour.source_work_item_id),
    now = elementClearance(g, {
      item,
      lines: rows.map((e) => ({
        key: e.source_key,
        elementCode: e.element_code,
        revisionId: e.revision_id,
      })),
    }),
    open = rows.find((e) => !now.get(e.source_key)?.cleared);
  return open
    ? `${open.element_code} is not cleared by an inspection`
    : null;
}
const passed = ["RELEASED", "POURING", "POURED"];
/** @returns {{stop:string|null,cardId:string|null,reference:string|null,word:string|null}} */
export function gate(g0, pour, { started = false } = {}) {
  const g = scoped(g0, pour),
    free = { stop: null, cardId: null, reference: null, word: null };
  // Before Quality has its pour cards there is nothing that anyone could make.
  if (!isEnabled(g.deps.db, pourFlag, g.deps.config.mode, g.s.c)) return free;
  const card = cardOf(g, pour.id);
  if (!card)
    return isExempt(g, pour.grade) || started
      ? { ...free, stop: elementStop(g, pour) }
      : { ...free, stop: "Make the pour card first" };
  const holds = holdsOf(g, card);
  return {
    // The request may have been changed after it was put on the card, and a point may
    // have been opened again after the permission.
    stop: !sameGrade(card.grade, pour.grade)
      ? "The pour card is for another grade"
      : holds.length
        ? `Pour card ${card.reference} is not released: ${plantWords(holds)}`
        : !passed.includes(card.state)
          ? `Pour card ${card.reference} has no pouring permission yet`
          : elementStop(g, pour),
    cardId: card.id,
    reference: card.reference,
    word: cardWords[cardWord(card, holds)],
  };
}
// The page of the plant and the older callers ask for the words only.
export const pourStop = (g, requisition) => gate(g, { project_id: g.projectId, ...requisition }).stop;
export function linkRequest(g0, pour, cardId) {
  const g = scoped(g0, pour),
    card = g.s.find(cards, String(cardId)),
    now = cardOf(g, pour.id);
  check(card?.project_id === g.projectId, 422, "Choose a pour card of this project");
  if (now?.id === card.id) return;
  check(!now, 409, "This concrete request has a pour card already");
  check(card.state !== "POURED", 409, "This pour is over");
  check(waitsForRequest(g, card), 409, "This pour card has a concrete request already");
  check(sameGrade(card.grade, pour.grade), 422, "The pour card is for another grade");
  g.s.save(cards, { rmc_requisition_id: pour.id }, card);
}
// The request is given up: its card waits for another one.
export function unlinkRequest(g, pour) {
  const card = cardOf(g, pour.id);
  if (card) g.s.save(cards, { rmc_requisition_id: null }, card);
}
const plain = (x) => String(x).replace(/\s/g, "").toLowerCase();
export const sameGrade = (a, b) => plain(a) === plain(b);
// The cards of a project that a new request for concrete may be put on.
export const freeCards = (g, projectId) =>
  g.s
    .all(
      "SELECT * FROM qa_pour_cards WHERE company_id=? AND project_id=? AND state<>'POURED' AND deleted_at IS NULL ORDER BY planned_at",
      g.s.c,
      projectId,
    )
    .filter((c) => waitsForRequest(g, c))
    .map((c) => ({ id: c.id, label: c.reference + " · " + c.title, grade: c.grade, volumeMilli: c.volume_milli }));
export function limits(g, pour) {
  const { slump, minutes } = optionOf(g.s, pour.project_id, "qa.opt.load_check"),
    asked = pour.slump_milli;
  return {
    least: asked > 0 ? Math.max(0, asked - slump * 1000) : null,
    most: asked > 0 ? asked + slump * 1000 : null,
    minutes: minutes || null,
  };
}
// A load that went back is a loss of the plant and never a cost of the work. Without the
// cost of its batch there is nothing to post yet, and the card says so.
export function refused(g0, ticket) {
  const g = scoped(g0, ticket),
    amountPaise = refusedCost(g, ticket);
  if (amountPaise)
    post(g, "plant_concrete_rejection", {
      type: "RMC_TICKET",
      id: ticket.id,
      number: ticket.number ?? ticket.source_code,
      amountPaise,
    });
}
export function refusedCost(g, ticket) {
  const batch = ticket.batch_id && g.s.find("rmc_batches", ticket.batch_id);
  return batch?.cost_paise && batch.quantity_milli
    ? Math.round((batch.cost_paise * ticket.quantity_milli) / batch.quantity_milli)
    : null;
}
export const plantAnswers = { gate, link: linkRequest, unlink: unlinkRequest, limits, refused, cards: freeCards };
registerPourGate(plantAnswers);
