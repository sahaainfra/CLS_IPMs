// How far a planned point is at each element. The lines of its requests say it: one
// passing element clears no other one, and one line for the whole place ("")
// speaks for every element of it. itps.js, requests.js and the pages all ask here.
export const linesAt = (g, pointIds) =>
  Map.groupBy(
    pointIds.length
      ? g.s.all(
          `SELECT l.id line_id,l.point_id,l.element,l.state,l.decided_at,r.id,r.reference,r.state request_state,r.requested_for,coalesce(d.drawing_refs_json,r.drawing_refs_json) drawing_refs_json,
            (SELECT n.reference FROM qa_ncrs n WHERE n.id=d.ncr_id AND n.status NOT IN ('CLOSED','CONCESSION_APPROVED') AND n.deleted_at IS NULL) ncr FROM qa_request_lines l
           JOIN qa_inspection_requests r ON r.id=l.request_id LEFT JOIN qa_request_decisions d ON d.id=l.decision_id
           WHERE l.company_id=? AND l.point_id IN (SELECT value FROM json_each(?)) AND l.state<>'RETAKEN' AND l.deleted_at IS NULL ORDER BY r.issued_at DESC,r.reference DESC`,
          g.s.c,
          JSON.stringify(pointIds),
        )
      : [],
    (l) => l.point_id,
  );
export const elementsAt = (p) => JSON.parse(p.elements_json);
// { state, line } of one element, or of the whole place with "". FREE: nobody asked
// for it yet. A place of which some elements are cleared is FREE for the rest.
export function standing(p, lines = [], element = "") {
  const find = (state, test = () => true) =>
      lines.find(
        (l) => l.state === state && (!element || !l.element || l.element === element) && test(l),
      ),
    named = elementsAt(p),
    own = element && find("CLEARED", (l) => l.element === element);
  if (own) return { state: "CLEARED", line: own };
  for (const state of ["OPEN", "REJECTED"])
    if (find(state)) return { state, line: find(state) };
  const whole = find("CLEARED", (l) => !l.element);
  if (whole || ["DONE", "WAIVED"].includes(p.state))
    return { state: "CLEARED", line: whole ?? find("CLEARED") ?? null };
  if (
    !element &&
    named.length &&
    named.every((e) => lines.some((l) => l.element === e && l.state === "CLEARED"))
  )
    return { state: "CLEARED", line: lines[0] };
  return { state: "FREE", line: null };
}
// Of the elements that were asked for, those that a new request may name. Nothing
// asked means all that the point names; a point that names none is one place: [""].
export function freeElements(p, lines, asked = []) {
  const named = elementsAt(p);
  if (!asked.length && !named.length)
    return standing(p, lines).state === "FREE" ? [""] : [];
  return (asked.length ? asked : named).filter(
    (e) =>
      (!named.length || named.includes(e)) && standing(p, lines, e).state === "FREE",
  );
}
// The state that the point itself has after a request of it was issued or decided.
export function pointState(p, lines) {
  const now = standing({ ...p, state: "PLANNED" }, lines).state;
  return now === "CLEARED" ? "DONE" : now === "FREE" ? "PLANNED" : "REQUESTED";
}
// Some elements of a request are cleared and others are not: { cleared, of }. A
// request that its re-inspections closed is done.
export function partOf(lines, state) {
  const cleared = lines.filter((l) => l.state === "CLEARED").length;
  return cleared && cleared < lines.length && state !== "CLOSED"
    ? { cleared, of: lines.length }
    : null;
}
