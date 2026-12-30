// The papers of Drawings in the one approval engine: how a paper is sent, sent
// again after it came back, and what the engine asks of its record.
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { store } from "../updates/store.js";
export const instanceOf = (g, docType, id) =>
  g.s.one(
    "SELECT id,status,cycle FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    g.s.c,
    docType,
    id,
  );
// The maker sends a paper, or sends it again after it came back. Drawings have
// no amount of money; the papers of Client billing do.
export function sendForApproval(g, { type, id, number, amount = 0 }, key) {
  const old = instanceOf(g, type, id),
    flow = workflow(g.deps);
  return old
    ? flow.transition(g.actor, old.id, "resubmit", {}, key)
    : flow.submit(
        g.actor,
        {
          docType: type,
          docId: id,
          docNo: number,
          projectId: g.projectId,
          amount,
        },
        key,
      );
}
// The maker drops the record of a paper that came back: the paper goes from the
// list of what was sent back too.
export function dropPaper(g, docType, id, key) {
  const paper = instanceOf(g, docType, id);
  if (paper?.status !== "RETURNED") return;
  const flow = workflow(g.deps);
  check(
    flow.protocol(g.actor, { docType, docId: id }).canResubmit,
    403,
    "Only the maker can do this",
  );
  flow.transition(g.actor, paper.id, "withdraw", {}, key);
}
export const protocolOf = (g, docType, id) =>
  instanceOf(g, docType, id)
    ? workflow(g.deps).protocol(g.actor, { docType, docId: id })
    : null;
// table     where the record is
// stateKey  the column that holds its state
// right     who may read it, next to what `sees` asks
// waiting   the state of the record while the chain runs
// link      the page of the record
// approved  what happens after the last step
// returned  what happens when a step sends it back or the maker takes it back
// send      the module's own sending, used when the maker sends it again
// withdrawReturned  the maker may drop a paper that came back (dropPaper)
// least     how many characters the remark of a send-back has at least
export function paperResolver(
  deps,
  { type, table, stateKey = "state", right, flag, waiting, link, sees, enrich, approved, returned, send, withdrawReturned = false, least = 1 },
) {
  const waits = (row) => row?.[stateKey] === waiting,
    read = (actor, id) => store(deps, actor).find(table, id),
    scopeOf = (actor, row) => ({
      deps,
      actor,
      s: store(deps, actor),
      projectId: row.project_id,
    });
  return {
    chain: type,
    lateHours: 24,
    // A paper that its maker took back is a draft again and may go once more.
    sendsWithdrawn: true,
    withdrawReturned,
    canView(actor, id, projectId) {
      const row = read(actor, id);
      return (
        !!row &&
        row.project_id === projectId &&
        isEnabled(deps.db, flag, deps.config.mode, actor.companyId) &&
        can(actor, right, { projectId }) &&
        (sees?.(scopeOf(actor, row), row) ?? true)
      );
    },
    // What a module's own wrapper reads from the record for the chain.
    factsOf: (actor, id, facts) => {
      const row = read(actor, id);
      return facts(scopeOf(actor, row), row);
    },
    submitContext(actor, projectId, id) {
      const row = read(actor, id);
      check(
        row?.project_id === projectId && waits(row),
        403,
        "Submit your draft",
      );
      return {};
    },
    card: (x) => ({ link: link(x) }),
    enrich(actor, x, result) {
      // Nothing is rejected for good: it goes back to the maker with a remark.
      result.canAct = result.canAct.filter((v) => v !== "reject");
      enrich?.(actor, x, result, scopeOf(actor, read(actor, x.doc_id)));
    },
    beforeAction(actor, x, task, action, body) {
      check(
        waits(read(actor, x.doc_id)) &&
          ["approve", "return"].includes(action),
        409,
        "Choose a submitted document",
      );
      check(action !== "return" || valid(body?.comment), 422, "Give a reason");
      check(
        action !== "return" || body.comment.trim().length >= least,
        422,
        `Give a reason of at least ${least} characters`,
      );
    },
    onDecision(actor, x) {
      const row = read(actor, x.doc_id),
        g = scopeOf(actor, row);
      if (x.status === "APPROVED" && waits(row)) approved(g, row, x);
      else if (["RETURNED", "WITHDRAWN"].includes(x.status) && waits(row))
        returned(
          g,
          row,
          x.status === "RETURNED"
            ? (g.s.one(
                "SELECT comment FROM wf_history WHERE instance_id=? AND action='return' ORDER BY ordinal DESC LIMIT 1",
                x.id,
              )?.comment ?? null)
            : null,
        );
    },
    resend(actor, x, key) {
      const row = read(actor, x.doc_id);
      // Its own sending comes back here once the paper is on its way.
      if (waits(row)) return false;
      send(
        deps,
        { actor, params: { id: x.doc_id }, body: {} },
        key ?? "resend-" + x.id + "-" + x.cycle,
      );
      return true;
    },
  };
}
