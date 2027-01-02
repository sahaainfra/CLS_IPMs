// A safety arrangement at the cost of the party: it did not act within its time, so our
// gang or a vendor made the guard rail, the net or the barricade. The cost comes from our
// own records, each used once: the labour record of a day, an issue slip of the store or
// the paper of a vendor. After the Project Manager it is one debit note of the party.
import { penaltyFlag, penaltyPropose, penaltyView } from "../../../shared/hse.js";
import { arrangementStates, arrangementType, costKinds } from "../../../shared/hsePenalties.js";
import { protocolOf } from "../engg/papers.js";
import { listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { act, qaPaper, sendForApproval, waitingWith } from "../qa/papers.js";
import { may, sameVersion, wholeOf } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { option, penaltiesOn, whilePenaltiesOn } from "./options.js";
import { hseRecord, hseScope, indiaDay, money, oneOf, onlineOnly } from "./service.js";
import { observations, recover, recoveryRecord } from "./violations.js";
const arrangements = "hse_arrangements";
// What of a labour line or an issue another arrangement took already.
const taken = (g, kind, sourceId, except = "") =>
  g.s.one(
    `SELECT coalesce(sum(json_extract(l.value,'$.quantityMilli')),0) n FROM hse_arrangements a,json_each(a.lines_json) l
     WHERE a.company_id=? AND a.project_id=? AND a.id<>? AND a.deleted_at IS NULL AND json_extract(l.value,'$.kind')=? AND json_extract(l.value,'$.sourceId')=?`,
    g.s.c,
    g.projectId,
    except,
    kind,
    sourceId,
  ).n;
// Our own and hired people of approved days, and what the store gave to the work. What a
// subcontractor was given is recovered by Subcontracts and is not offered here.
const sql = {
  LABOUR: `SELECT l.id,d.reference,d.day,l.trade words,l.man_days_milli quantity,'man-day' unit,l.amount_paise amount FROM site_daily_labour_lines l JOIN site_daily_labour d ON d.id=l.labour_id
    WHERE l.company_id=? AND l.project_id=? AND l.category IN ('OWN_GANG','HIRED') AND l.amount_paise>0 AND l.man_days_milli>0 AND l.deleted_at IS NULL
      AND d.state='APPROVED' AND d.reversed_at IS NULL AND d.deleted_at IS NULL`,
  MATERIAL: `SELECT i.id,s.reference,i.day,m.name words,i.quantity_milli-i.returned_milli quantity,i.unit,CAST(round(1.0*i.value_paise*(i.quantity_milli-i.returned_milli)/i.quantity_milli) AS INTEGER) amount
    FROM inv_issues i JOIN inv_issue_slips s ON s.id=i.slip_id JOIN mdm_items m ON m.id=i.item_id
    WHERE i.company_id=? AND i.project_id=? AND s.kind='WBS' AND s.posted_at IS NOT NULL AND i.value_paise>0 AND i.quantity_milli>i.returned_milli AND i.deleted_at IS NULL AND s.deleted_at IS NULL`,
};
const sourceOf = (g, kind, id) =>
  valid(id)
    ? g.s.one(`SELECT * FROM (${sql[kind]}) WHERE id=?`, g.s.c, g.projectId, id)
    : null;
function lineOf(g, l, except) {
  const kind = oneOf(l?.kind, costKinds, "Choose what it cost");
  if (kind === "VENDOR") {
    const amount = money(l.amountPaise);
    check(amount > 0, 422, "Check the amount");
    return {
      kind,
      words: textOf(l.words, "Write what was done", { needed: true, most: 200 }),
      paper: textOf(l.paper, "Name the bill or order of the vendor", { needed: true, most: 120 }),
      amountPaise: amount,
    };
  }
  const from = sourceOf(g, kind, l.sourceId);
  check(from, 422, kind === "LABOUR" ? "Choose a labour record of this project" : "Choose an issue of the store");
  const left = from.quantity - taken(g, kind, from.id, except),
    quantity = wholeOf(l.quantityMilli, "Check the quantity") ?? left;
  check(quantity > 0 && quantity <= left, 422, "Not more than the record has left");
  return {
    kind,
    sourceId: from.id,
    words: from.words,
    paper: from.reference,
    quantityMilli: quantity,
    unit: from.unit,
    amountPaise: Math.round((from.amount * quantity) / from.quantity),
  };
}
const mine = (deps, { actor, params }, right) => {
  const x = hseRecord(deps, actor, observations, params?.id, right, penaltyFlag);
  check(x.row.kind, 404, "Record not found");
  return x;
};
const ofObservation = (g, id) =>
  g.s.one("SELECT * FROM hse_arrangements WHERE company_id=? AND observation_id=? AND deleted_at IS NULL", g.s.c, id);
// The party had its time, and it is over.
const overdue = (g, row) => !!row.responsible_id && row.kind !== "POSITIVE" && row.state !== "CLOSED" && row.due_at < (row.action_at ?? instant(g.deps));
export function arrange(deps, r, key) {
  const { row, ...g } = mine(deps, r, penaltyPropose),
    b = r.body ?? {},
    old = ofObservation(g, row.id);
  onlineOnly(b);
  penaltiesOn(g);
  check(!old || old.state === "SENT_BACK", 409, "The cost of this arrangement is asked for already");
  if (old) sameVersion(old, b, () => arrangementView(g, old));
  check(old || overdue(g, row), 409, "The party still has time to act");
  // Sent again from My approvals: the lines stay as they were.
  const lines = b.lines || !old ? listOf(b.lines, "Check the cost", 40).map((l) => lineOf(g, l, old?.id)) : JSON.parse(old.lines_json);
  check(lines.length, 422, "Add what it cost");
  const used = lines.filter((l) => l.sourceId).map((l) => l.kind + l.sourceId);
  check(new Set(used).size === used.length, 422, "Each record stands once");
  return atomic(deps.db, () => {
    const amount = lines.reduce((n, l) => n + l.amountPaise, 0),
      id = g.s.save(
        arrangements,
        {
          project_id: g.projectId,
          observation_id: row.id,
          words: textOf(b.words ?? old?.words, "Write what was done", { needed: true, most: 500 }),
          lines_json: JSON.stringify(lines),
          amount_paise: amount,
          state: "WAITING",
          sent_back: null,
        },
        old,
      );
    sendForApproval(g, { type: arrangementType, id, number: row.reference, amount }, key);
    return arrangementView(g, g.s.find(arrangements, id));
  });
}
export function decideArrangement(deps, { actor, params, body }, key) {
  const { row, ...g } = hseRecord(deps, actor, arrangements, params?.id, penaltyView, penaltyFlag);
  onlineOnly(body);
  return atomic(deps.db, () => {
    act(g, arrangementType, row.id, { action: body?.action, comment: body?.comment }, key);
    return arrangementView(g, g.s.find(arrangements, row.id));
  });
}
export const arrangementView = (g, x) => ({
  id: x.id,
  version: x.version,
  words: x.words,
  lines: JSON.parse(x.lines_json),
  amountPaise: x.amount_paise,
  state: x.state,
  stateWord: arrangementStates[x.state],
  sentBack: x.sent_back,
  with: x.state === "WAITING" ? waitingWith(g, arrangementType, x.id) : [],
  canDecide: x.state === "WAITING" && !!protocolOf(g, arrangementType, x.id)?.canAct.includes("approve"),
  debitNote:
    (x.record_id &&
      g.s.one("SELECT n.reference FROM hse_observations o JOIN ctr_debit_notes n ON n.id=o.debit_note_id WHERE o.company_id=? AND o.id=?", g.s.c, x.record_id)?.reference) ||
    null,
});
/** The arrangement of a violation with what the page may do: for the readers of penalties. */
export function getArrangement(deps, r) {
  const { row, ...g } = mine(deps, r, penaltyView),
    x = ofObservation(g, row.id),
    may_ = may(g, penaltyPropose) && !!option(g, "penalties") && (x ? x.state === "SENT_BACK" : overdue(g, row)),
    from = indiaDay(row.due_at ?? row.seen_at);
  return {
    arrangement: x ? arrangementView(g, x) : null,
    can: { arrange: may_ },
    // The records of the days since the time ran out, with what is left of each.
    sources: may_
      ? Object.fromEntries(
          Object.keys(sql).map((kind) => [
            kind,
            g.s
              .all(`SELECT * FROM (${sql[kind]}) WHERE day>=? ORDER BY day DESC,reference,words LIMIT 100`, g.s.c, g.projectId, from)
              .map((l) => ({ ...l, left: l.quantity - taken(g, kind, l.id, x?.id) }))
              .filter((l) => l.left > 0),
          ]),
        )
      : null,
  };
}
export const arrangementResolver = (deps) => ({
  ...qaPaper(deps, {
    type: arrangementType,
    table: arrangements,
    scope: (d, actor, projectId) => hseScope(d, actor, projectId, penaltyView, penaltyFlag),
    right: penaltyView,
    flag: penaltyFlag,
    waiting: "WAITING",
    before(g, x, step) {
      whilePenaltiesOn(g, x, step);
      // A labour record may have been taken back while the cost waited.
      check(step.action !== "approve" || JSON.parse(x.lines_json).every((l) => !l.sourceId || sourceOf(g, l.kind, l.sourceId)), 409, "A record of this cost was taken back. Send it back for a new one");
    },
    link: (x) => {
      const row = deps.db.prepare("SELECT observation_id FROM hse_arrangements WHERE id=?").get(x.doc_id);
      return `/hse/observations?id=${row?.observation_id ?? ""}&project=${x.project_id}`;
    },
    approved(g, x) {
      const row = g.s.find(observations, x.observation_id),
        own = { ...g, day: indiaDay(instant(deps)) },
        id = recoveryRecord(own, {
          key: "arrangement-" + x.id,
          origin: row.id,
          firmId: row.subcontractor_id,
          orderId: row.work_order_id,
          wbs: row.wbs_code,
          location: row.location,
          finding: `${row.reference} · ${x.words}`,
          amount: x.amount_paise,
        });
      g.s.save(arrangements, { state: "APPROVED", record_id: id }, x);
      recover(own, id, x.amount_paise, `Safety arrangement · ${row.reference} · ${x.words}`, "safety_arrangement_recovery");
    },
    returned: (g, x, words) => g.s.save(arrangements, { state: "SENT_BACK", sent_back: words }, x),
    send: (d, r, key) => {
      const x = d.db.prepare("SELECT observation_id,version FROM hse_arrangements WHERE id=?").get(r.params.id);
      return arrange(d, { ...r, params: { id: x.observation_id }, body: { version: x.version } }, key);
    },
  }),
  resubmitAmount: (actor, d) => deps.db.prepare("SELECT amount_paise n FROM hse_arrangements WHERE id=?").get(d.doc_id).n,
});
export const routes = [
  ["get", "/hse/observations/:id/arrangement", penaltyView, getArrangement],
  ["post", "/hse/observations/:id/arrangement", penaltyPropose, arrange, 201],
  ["post", "/hse/arrangements/:id/decide", penaltyView, decideArrangement],
];
