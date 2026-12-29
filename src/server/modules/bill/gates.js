// The gates in front of a bill. Each one looks at a line and says whether it may
// go in. Quality, Site and Safety are not built yet: they register what they
// know here (ERP-101 inspections, ERP-104 NCRs, ERP-115 permits), and until then
// their gate says "Not checked" and a person holds the line with the number of
// the NCR. A gate never says "Eligible" of something it cannot see.
import { check } from "../eng/validators.js";
const sources = new Map();
export const gateNames = [
  "NCR",
  "RFI",
  "PERMIT",
  "LABOUR_DOCUMENTS",
  "REGISTERS",
  "CONSUMPTION",
];
// find(g, line): null when nothing holds the line, or { id, no, reason }. For
// LABOUR_DOCUMENTS, REGISTERS and CONSUMPTION the line is the bill itself.
export function registerGate(name, find) {
  check(
    gateNames.includes(name) && !sources.has(name) && typeof find === "function",
    422,
    "Unknown gate",
  );
  sources.set(name, find);
  return () => sources.delete(name);
}
export const ask = (g, name, line) =>
  sources.has(name)
    ? { known: true, found: sources.get(name)(g, line) ?? null }
    : { known: false, found: null };
// Every gate of one line in words: ELIGIBLE, HELD, NOT_NEEDED or NOT_CHECKED.
export function eligibility(g, opt, line) {
  const answer = (gate, on, look) => {
    if (!on) return { gate, word: "NOT_NEEDED" };
    const { known, found } = look();
    if (!known) return { gate, word: "NOT_CHECKED" };
    return found
      ? { gate, word: "HELD", ...found }
      : { gate, word: "ELIGIBLE" };
  };
  return [
    answer("RFI", opt("rfi_gate"), () => ask(g, "RFI", line)),
    answer("NCR", opt("ncr_gate"), () => ask(g, "NCR", line)),
    answer("PERMIT", true, () => ask(g, "PERMIT", line)),
    answer("PROOF_MISSING", line.stage && opt("proof_gate"), () => ({
      known: true,
      found: line.stage.proof_file_id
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
  ];
}
