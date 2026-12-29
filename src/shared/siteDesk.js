// The work desk, the daily planning and the approved quantities of the elements
// of a drawing: the names, words and sums that the server and the pages share.
import { requestActions } from "./siteRequisitions.js";
export const deskPath = "/site/desk",
  planningPath = "/site/planning",
  quantitiesPath = "/site/quantities";
export const quantityView = "site.quantity.view",
  quantityCreate = "site.quantity.create",
  quantityType = "SITE_QUANTITIES";
export const deskTabs = {
  monitoring: "Monitoring",
  approvals: "Approvals",
  requests: "Requests",
  chat: "Site chat",
};
export const deskFilters = {
  open: "All",
  overdue: "Overdue",
  today: "Today",
  done: "Done",
};
export const deskScopes = {
  all: "All",
  mine: "With me",
  given: "Given by me",
};
// What a person does with an item, in the words of the buttons.
export const actionWords = {
  assign: "Assign work",
  accept: "Acknowledge",
  start: "Start",
  progress: "Post progress",
  block: "Flag blocker",
  help: "Request help",
  unblock: "Blocker is gone",
  hold: "Hold",
  resume: "Go on with the work",
  submit: "Submit proof",
  return: "Send back",
  reject: "Reject",
  close: "Confirm and close",
  delegate: "Delegate",
  comment: "Comment",
  delegation_ended: "Delegation ended",
  ...requestActions,
};
// What can stop a piece of work. A query and a hindrance are records.
export const blockerKinds = {
  TECHNICAL_QUERY: "Technical query",
  DRAWING: "Drawing",
  MATERIAL: "Material",
  INSPECTION: "Inspection",
  HINDRANCE: "Hindrance",
  OTHER: "Other",
};
export const supplyKinds = {
  STORE: "From Stores",
  CONCRETE: "Ready concrete",
};
export const quantityStates = {
  DRAFT: "Draft",
  SUBMITTED: "Sent",
  APPROVED: "Approved",
  REPLACED: "Replaced",
};
export const crewWord = (crew, needed) =>
  crew == null || needed == null
    ? null
    : crew < needed
      ? "Short"
      : crew > needed
        ? "Excess"
        : "Balanced";
// One material of the picked elements. Another grade, unit, item or way of supply
// is another material: nothing that differs is added up.
const groupOf = (l) =>
  [l.kind, l.itemId ?? l.material, l.grade ?? "", l.unit].join("|");
// The totals of the picked elements. The server and the page use this one sum, so
// a pick shows its totals at once, also without signal. Quantities are whole
// thousandths. Each allocation counts once, also when an element stands twice.
/** @param {any[]} lines @param {string[]} picks */
export function sumUp(lines, picks) {
  const chosen = new Set(picks),
    seen = new Set(),
    groups = new Map();
  for (const l of lines) {
    if (!chosen.has(l.elementId) || seen.has(l.key)) continue;
    seen.add(l.key);
    const id = groupOf(l),
      g = groups.get(id) ?? {
        id,
        kind: l.kind,
        itemId: l.itemId,
        itemCode: l.itemCode,
        material: l.material,
        grade: l.grade,
        unit: l.unit,
        gross: 0,
        supplied: 0,
        open: 0,
        remaining: 0,
        over: 0,
        eligible: 0,
        blocked: 0,
        excluded: 0,
        lines: [],
      };
    groups.set(id, g);
    g.lines.push(l);
    g.gross += l.milli;
    g.supplied += l.supplied;
    g.open += l.open;
    g.over += l.over;
    // A line that cannot be asked for stays in the need and out of the request.
    if (l.gaps.length) g.excluded += 1;
    else {
      g.remaining += l.remaining;
      if (l.kind === "CONCRETE")
        g[l.clearance?.cleared ? "eligible" : "blocked"] += l.remaining;
    }
  }
  return [...groups.values()];
}
// What is still to be asked for: the need less what came and stayed, less what is
// asked for and still to come. More than the need is told apart.
export function remainder(gross, supplied = 0, open = 0) {
  const rest = gross - supplied - open;
  return { remaining: Math.max(0, rest), over: Math.max(0, -rest) };
}
