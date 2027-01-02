// GET /fin/retention and POST /fin/retention/:id/release. A release is a paper of the
// module that keeps the money: of Client billing for what a client holds, of Subcontracts
// for what we hold. Both go through their own approval from here.
import { ledgerFlag, ledgerRight } from "../../../../shared/finRetention.js";
import { guaranteeManage } from "../../../../shared/billGuarantees.js";
import { can } from "../../../platform/authz/index.js";
import { recordGuarantee } from "../../bill/guarantees.js";
import { requestRelease } from "../../bill/moneyWithClient.js";
import { submitRequest } from "../../bill/securityRequests.js";
import { withBill } from "../../bill/index.js";
import { isEnabled } from "../../core/flags.js";
import { createPaper, rtr, submitPaper } from "../../ctr/financePapers.js";
import { withCtr } from "../../ctr/index.js";
import { check } from "../../eng/validators.js";
import { atomic } from "../../updates/store.js";
import { blockedMoney } from "./blocked.js";
import { bookMatch, byMonth, discounted, expectedReleases, heldRows, heldScope } from "./held.js";
const sum = (rows, key = "balancePaise") => rows.reduce((n, r) => n + r[key], 0);
// What this person may do with a row. Withheld milestone money comes back with a bill.
const mayRelease = (g, r) =>
  r.kind !== "WITHHELD" &&
  !r.request &&
  (r.side === "client" ? r.duePaise > 0 && can(g.a, guaranteeManage, { projectId: r.projectId }) : r.duePaise > 0 && can(g.a, rtr.make, { projectId: r.projectId }));
export function readRetention(deps, a, q = {}) {
  check(!q.side || ["client", "ours"].includes(q.side), 422, "Choose Held by clients or Held by us");
  const g = heldScope(deps, a, q.projectId),
    clients = heldRows(g, "client"),
    ours = heldRows(g, "ours"),
    // The books are for the people of Accounts.
    books = isEnabled(deps.db, ledgerFlag, deps.config.mode, g.s.c) && can(a, ledgerRight),
    part = (side, rows) => {
      const value = discounted(g, rows);
      return {
        rows: rows.map((r) => ({ ...r, presentPaise: value.of(r), canRelease: mayRelease(g, r) })),
        heldPaise: sum(rows, "heldPaise"),
        releasedPaise: sum(rows, "releasedPaise"),
        balancePaise: sum(rows.filter((r) => r.word !== "LOST")),
        withheldPaise: sum(rows.filter((r) => r.kind === "WITHHELD" && r.word !== "LOST")),
        presentPaise: value.totalPaise,
        match: books ? bookMatch(g, side, rows) : null,
      };
    },
    all = { client: clients, ours },
    value = discounted(g, []);
  return {
    day: g.day,
    projects: g.projects.map((p) => ({ code: p.code, name: p.name })),
    discount: { on: value.on, bp: value.bp },
    ...Object.fromEntries(Object.entries(all).filter(([side]) => !q.side || q.side === side).map(([side, rows]) => [side, part(side, rows)])),
    ...(!q.side && {
      blocked: blockedMoney(g, clients, ours),
      flow: byMonth(expectedReleases(g, [...clients, ...ours])),
    }),
  };
}
export function releaseHeld(deps, a, id, b = {}, key) {
  const row = heldRows(heldScope(deps, a), String(id).startsWith("ours:") ? "ours" : "client").find((r) => r.id === id);
  check(row, 404, "Record not found");
  check(row.kind !== "WITHHELD", 409, "Milestone money comes back with a bill or by our letter, in Client billing");
  check(!row.request, 409, "A request is on its way already");
  const call = (body, params = {}) => ({ actor: a, body, params, query: {} });
  return atomic(deps.db, () => {
    if (row.side === "ours") {
      const d = withCtr(deps),
        paper = createPaper(rtr)(
          d,
          call({ workOrderId: row.orderId, kind: row.kind, partId: row.partId, amountPaise: b.amountPaise ?? row.duePaise, guaranteeId: b.guaranteeId || null, reason: b.reason }),
          key + "-release",
        );
      return shown("ours", submitPaper(rtr)(d, call({}, { id: paper.id }), key + "-submit"));
    }
    const d = withBill(deps),
      // The guarantee that we give in exchange comes into the register of Client billing with
      // the same press, or neither of the two does.
      given = b.guarantee ? recordGuarantee(d, call({ ...b.guarantee, kind: row.kind, projectId: row.projectId }), key + "-guarantee").id : b.guaranteeId || undefined,
      draft = requestRelease(d, call({ projectId: row.projectId, kind: row.kind, guaranteeId: given, certificateFileId: b.certificateFileId, note: b.note }), key + "-release");
    return shown("client", submitRequest(d, call({}, { id: draft.id }), key + "-submit"));
  });
}
const shown = (side, x) => ({ side, id: x.id, reference: x.reference, state: x.state });
