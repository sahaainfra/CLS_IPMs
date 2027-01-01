import {
  protocolFlag as flag,
  protocolView,
  sodAccept,
} from "../../../shared/finProtocol.js";
import { vouchersCreate } from "../../../shared/finBooks.js";
import { bankEdit } from "../../../shared/partners.js";
import { payCreate, payRelease, runType } from "../../../shared/payments.js";
import { can } from "../../platform/authz/index.js";
import { stepsOfChain } from "../../platform/workflow/paperFacts.js";
import { check, valid } from "../eng/validators.js";
import { atomic, today } from "../updates/store.js";
import { finScope } from "./access.js";
import { designations, documents, holdersOf, makersOf, rolesWith } from "./protocol.js";
// The segregation of duties: pairs of duties that one person should not hold
// together. The roles come from the rights and from the approval chains as they
// stand, so a changed right shows here by itself. The approval engine stops the
// same person on the same paper in any case. Who holds a pair needs the written
// acceptance of a Director, and a new role asks for it again.
const table = "fin_sod_acceptances";
const chainRoles = (s, chain) =>
    stepsOfChain(s, chain).flatMap((x) => x.role.split(",")),
  makers = (chain) => makersOf(documents.find((d) => d.chain === chain));
const pairs = [
  {
    code: "PAYMENT",
    label: "Make and approve a payment",
    duties: ["Makes a payment run", "Approves a payment run"],
    roles: (s) => [rolesWith(payCreate), chainRoles(s, runType)],
  },
  {
    code: "BANK",
    label: "Change the bank account of a vendor and pay it",
    duties: ["Changes the bank account of a vendor", "Proposes or releases a payment"],
    roles: () => [rolesWith(bankEdit), [...rolesWith(payCreate), ...rolesWith(payRelease)]],
  },
  {
    code: "PERIOD",
    label: "Post a journal and close the period",
    duties: ["Makes a manual journal", "Closes the period"],
    roles: () => [rolesWith(vouchersCreate), makers("FIN_PERIOD_CLOSE")],
  },
];
const key = (h) => h.role + "|" + (h.project ?? "");
const meet = (x, y) => x.project === null || y.project === null || x.project === y.project;
/** Every person who holds both duties of a pair in one project, with the roles
 * that make the conflict. */
function conflictsOf(s) {
  const holders = holdersOf(s),
    out = [];
  for (const pair of pairs) {
    const [first, second] = pair.roles(s).map((codes) =>
        Map.groupBy([...new Set(codes)].flatMap((c) => holders.get(c) ?? []), (h) => h.id),
      );
    for (const [id, mine] of first) {
      const theirs = second.get(id) ?? [],
        held = new Map();
      for (const x of mine)
        for (const y of theirs)
          if (meet(x, y)) for (const h of [x, y]) held.set(key(h), h);
      if (held.size) out.push({ pair, id, held: [...held.values()] });
    }
  }
  return out;
}
const companyWide = (h) => h.some((x) => x.project === null);
// A person of one project sees the conflicts of that project and of the company.
const sees = (a, right) => (c) =>
  companyWide(c.held) || c.held.some((h) => can(a, right, { projectId: h.project }));
/** The acceptance that covers all roles of the conflict, or null. */
function acceptanceOf(s, c) {
  const r = s.one(
    `SELECT x.*,u.name FROM ${table} x JOIN iam_users u ON u.id=x.accepted_by WHERE x.company_id=? AND x.user_id=? AND x.pair=? AND x.deleted_at IS NULL ORDER BY x.created_at DESC,x.rowid DESC LIMIT 1`,
    s.c,
    c.id,
    c.pair.code,
  );
  if (!r) return null;
  const known = JSON.parse(r.roles);
  return c.held.every((h) => known.includes(key(h)))
    ? { by: r.name, on: r.accepted_on, reason: r.reason }
    : null;
}
// The Director accepts for every project in which the pair is held.
const mayAccept = (s, a, c) =>
  a.userId !== c.id &&
  (companyWide(c.held)
    ? s
        .all("SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL", s.c)
        .map((p) => p.code)
    : c.held.map((h) => h.project)
  ).every((projectId) => can(a, sodAccept, { projectId }));
export function dutyMatrix(deps, a) {
  const s = finScope(deps, a, protocolView, flag),
    names = designations(s),
    sides = pairs.map((p) => p.roles(s).map((codes) => new Set(codes))),
    roles = [...new Set(sides.flatMap(([x, y]) => [...x, ...y]))],
    rows = conflictsOf(s)
      .filter(sees(a, protocolView))
      .map((c) => {
        const accepted = acceptanceOf(s, c);
        return {
          userId: c.id,
          name: c.held[0].name,
          designation: c.held[0].designation,
          pair: c.pair.code,
          label: c.pair.label,
          roles: [...new Set(c.held.map((h) => names[h.role] ?? h.role))],
          projects: companyWide(c.held) ? [] : [...new Set(c.held.map((h) => h.project))],
          state: accepted ? "ACCEPTED" : "OPEN",
          acceptance: accepted,
          canAccept: !accepted && mayAccept(s, a, c),
        };
      });
  return {
    pairs: pairs.map(({ code, label, duties }) => ({ code, label, duties })),
    roles: roles
      .map((role) => ({
        role,
        label: names[role] ?? role,
        duties: Object.fromEntries(
          pairs.map((p, i) => {
            const [x, y] = sides[i].map((codes) => codes.has(role));
            return [p.code, x && y ? "CONFLICT" : x ? "FIRST" : y ? "SECOND" : null];
          }),
        ),
      }))
      .sort((x, y) => x.label.localeCompare(y.label)),
    people: rows,
    open: rows.filter((r) => r.state === "OPEN").length,
  };
}
/** A Director accepts in writing that a person holds a pair of duties. */
export function acceptConflict(deps, a, b = {}) {
  const s = finScope(deps, a, sodAccept, flag);
  check(
    valid(b.reason) && b.reason.trim().length >= 10 && b.reason.length <= 500,
    422,
    "Write the reason in at least 10 characters",
  );
  check(valid(b.userId) && pairs.some((p) => p.code === b.pair), 422, "Choose the person and the pair of duties");
  return atomic(deps.db, () => {
    const c = conflictsOf(s).find((x) => x.id === b.userId && x.pair.code === b.pair);
    check(c && sees(a, sodAccept)(c), 404, "This person does not hold both duties");
    check(a.userId !== c.id, 403, "Nobody accepts a conflict of their own");
    check(mayAccept(s, a, c), 403, "Project access denied");
    check(!acceptanceOf(s, c), 409, "This conflict is accepted already");
    s.save(table, {
      user_id: c.id,
      pair: c.pair.code,
      roles: JSON.stringify(c.held.map(key).sort()),
      reason: b.reason.trim(),
      accepted_by: a.userId,
      accepted_on: today(deps),
    });
    return dutyMatrix(deps, a).people.find((r) => r.userId === c.id && r.pair === c.pair.code);
  });
}
