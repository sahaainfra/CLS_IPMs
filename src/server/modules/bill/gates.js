// The gates in front of a bill. Each one looks at a line and says whether it may
// go in. What Quality and Safety know comes from siteGates.js (ERP-133); a source
// that is not there yet leaves its gate at "Not checked". A gate never says
// "Eligible" of something it cannot see.
import { check } from "../eng/validators.js";
import { drawingOf, limitOf } from "./lineGates.js";
const sources = new Map();
export const gateNames = [
  "NCR",
  "RFI",
  "PERMIT",
  "LABOUR_DOCUMENTS",
  "REGISTERS",
  "CONSUMPTION",
  // Lines of the checklist (checklist.js), which a later prompt can answer better.
  "MATERIAL_BILLS",
  "DEVIATION",
  "PRICE_VARIATION",
  "GUARANTEES",
];
// find(g, line): null when nothing holds the line, or { id, no, reason }. With a
// `word` it answers that word instead: NOT_NEEDED or NOT_CHECKED with the reason, or
// ELIGIBLE with the record that says so. From LABOUR_DOCUMENTS on the line is the bill
// itself, as its checklist asks. The last source of a gate is asked; the
// answer of this function takes it away again.
export function registerGate(name, find) {
  check(
    gateNames.includes(name) && typeof find === "function",
    422,
    "Unknown gate",
  );
  sources.set(name, [...(sources.get(name) ?? []), find]);
  return () =>
    sources.set(name, sources.get(name).filter((x) => x !== find));
}
export function ask(g, name, line) {
  const find = sources.get(name)?.at(-1);
  return find
    ? { known: true, found: find(g, line) ?? null }
    : { known: false, found: null };
}
// The source that a held line gets in the bill: an older drawing is a proof that is
// missing, work past the limit of the contract is not approved by the client yet.
export const holdSourceOf = (gate) =>
  ({ DRAWING: "PROOF_MISSING", LIMIT: "EXTRA_NOT_APPROVED" })[gate] ?? gate;
// Every gate of one line in words: ELIGIBLE, HELD, NOT_NEEDED or NOT_CHECKED.
export function eligibility(g, opt, line) {
  const answer = (gate, on, look) => {
    if (!on) return { gate, word: "NOT_NEEDED" };
    const { known, found } = look();
    if (!known) return { gate, word: "NOT_CHECKED" };
    return { gate, word: found ? "HELD" : "ELIGIBLE", ...found };
  };
  return [
    answer("RFI", opt("rfi_gate"), () => ask(g, "RFI", line)),
    answer("NCR", opt("ncr_gate"), () => ask(g, "NCR", line)),
    answer("PERMIT", true, () => ask(g, "PERMIT", line)),
    answer("DRAWING", true, () => ({ known: true, found: drawingOf(g, line) })),
    answer("PROOF_MISSING", (line.stage || line.milestone) && opt("proof_gate"), () => ({
      known: true,
      found: line.milestone
        ? line.milestone.proof
          ? null
          : { id: line.milestone.id, no: line.code, reason: "The milestone has no proof yet" }
        : line.stage.proof_file_id || photosOfStage(g, line)
          ? null
          : { id: line.stage.id, no: line.code, reason: "The stage has no proof yet" },
    })),
    answer("EXTRA_NOT_APPROVED", line.extra && !opt("extra_on_account"), () => ({
      known: true,
      found:
        line.extra.state === "APPROVED"
          ? null
          : {
              id: line.extra.id,
              no: line.extra.reference,
              reason: "The client has not approved this extra item",
            },
    })),
    answer("LIMIT", true, () => ({ known: true, found: limitOf(g, line) })),
  ];
}
// The record of a stage in the measurement book carries the photos of the site.
const photosOfStage = (g, line) =>
  !!g.s.one(
    "SELECT 1 FROM bill_mb_entries WHERE company_id=? AND stage_id=? AND state IN ('SUBMITTED','APPROVED') AND photo_ids_json<>'[]' AND deleted_at IS NULL",
    g.s.c,
    line.stage.id,
  );
