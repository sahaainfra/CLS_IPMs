// How much of our money is blocked and when it comes back: for each project what the client
// keeps, against what we keep of our subcontractors, and the earnest money with the tender
// authorities. The margin money of bank guarantees comes with ERP-171.
import { bdEmdAll } from "../../../../shared/finRetention.js";
import { can } from "../../../platform/authz/index.js";
import { byMonth, expectedReleases } from "./held.js";
const sum = (rows, key = "balancePaise") => rows.reduce((n, r) => n + r[key], 0);
export function blockedMoney(g, clients, ours) {
  const rows = g.projects.map((p) => {
    const theirs = clients.filter((r) => r.projectId === p.code && r.word !== "LOST"),
      of = (kind) => sum(theirs.filter((r) => r.kind === kind)),
      mine = ours.filter((r) => r.projectId === p.code),
      first = expectedReleases(g, theirs).find((x) => x.on);
    return {
      id: p.code,
      name: p.name,
      retentionPaise: of("RETENTION"),
      securityPaise: of("SECURITY"),
      withheldPaise: of("WITHHELD"),
      emdPaise: 0,
      // Not known before the register of the bank guarantees (ERP-171).
      marginPaise: null,
      blockedPaise: sum(theirs),
      heldByUsPaise: sum(mine),
      netPaise: sum(theirs) - sum(mine),
      months: byMonth(expectedReleases(g, theirs)).map(({ month, inPaise }) => ({ month, amountPaise: inPaise })),
      firstOn: first?.on ?? null,
    };
  });
  const tenders = earnest(g);
  return { rows: tenders ? [...rows, tenders] : rows, byGuaranteePaise: tenders?.byGuaranteePaise ?? 0, guarantees: tenders?.guarantees ?? 0 };
}
// Earnest money belongs to a tender and to no project. Only what was paid in money is
// blocked; a bank guarantee blocks its margin alone.
function earnest(g) {
  if (!g.company || !can(g.a, bdEmdAll, { projectId: null })) return null;
  const held = g.s.all(
      "SELECT e.reference,e.form,e.amount_paise amount,e.refund_due_on due FROM tdr_emd e WHERE e.company_id=? AND e.kind='EMD' AND e.state='APPROVED' AND e.outcome='HELD' AND e.deleted_at IS NULL",
      g.s.c,
    ),
    paid = held.filter((e) => e.form !== "BANK_GUARANTEE"),
    given = held.filter((e) => e.form === "BANK_GUARANTEE"),
    amount = sum(paid, "amount");
  return {
    id: "TENDERS",
    name: null,
    retentionPaise: 0,
    securityPaise: 0,
    withheldPaise: 0,
    emdPaise: amount,
    marginPaise: null,
    blockedPaise: amount,
    heldByUsPaise: 0,
    netPaise: amount,
    months: byMonth(paid.map((e) => ({ way: "IN", on: e.due, amountPaise: e.amount }))).map(({ month, inPaise }) => ({ month, amountPaise: inPaise })),
    firstOn: paid.map((e) => e.due).filter(Boolean).sort()[0] ?? null,
    byGuaranteePaise: sum(given, "amount"),
    guarantees: given.length,
  };
}
