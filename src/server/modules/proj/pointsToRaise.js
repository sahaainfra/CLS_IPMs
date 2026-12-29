// A question that another module has for the client. It joins the points to
// raise of the project as an open point: a term of the contract changes only
// through its amendment (commercial.js), a question does not wait for one.
import { check } from "../eng/validators.js";
import { activePack, list, writeClauses } from "./commercial.js";
const title = "Points to raise";
export function pointsOf(contract) {
  const points = JSON.parse(contract.terms || "{}")[title];
  return Array.isArray(points) ? points : [];
}
// Answers how many are new. The scope of the caller is checked by the caller.
export function raisePoints(g, wanted) {
  const contract = list(g, "proj_contracts")[0],
    now = pointsOf(contract),
    fresh = wanted.filter((item) => !now.some((r) => r.item === item));
  if (!fresh.length) return 0;
  const pack = activePack(g);
  check(pack, 409, "Reload the baseline");
  // An amendment under review holds a copy of all terms: a change beside it
  // would be lost, or stop its approval.
  check(
    !list(g, "proj_records").some(
      (r) =>
        r.category === "Terms amendment" &&
        ["SUBMITTED", "RETURNED"].includes(r.state),
    ),
    409,
    "A terms amendment is pending",
  );
  const terms = {
    ...JSON.parse(contract.terms || "{}"),
    [title]: [...now, ...fresh.map((item) => ({ item, Status: "Open" }))],
  };
  g.s.save("proj_contracts", { terms: JSON.stringify(terms) }, contract);
  writeClauses(g, pack.id, terms);
  return fresh.length;
}
