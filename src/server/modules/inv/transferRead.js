import { can } from "../../platform/authz/index.js";
import {
  arrivalEntity,
  costDays,
  costSources,
  issueCreate,
  storesHome,
  storesReport,
  settledWords,
  transferChips,
  transferCosts,
  transferCreate,
  transferEntity,
  transferFlag as flag,
  transferStates,
  transferType,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { offset, store, today } from "../updates/store.js";
import { challanNumber, qualityOf } from "./transfers.js";
import { photosOf, protocolOf } from "./issueRead.js";
import { averageRate, stockOf } from "./posting.js";
import { pageOf } from "./requisitions.js";
import { chooseProject } from "./service.js";
import {
  costsOf,
  landedParts,
  landedRate,
  spreadCosts,
  transferLines,
} from "./transferCost.js";
import { gstOf, registrationOf } from "./transferGst.js";
// What the register and the page of a transfer show, for both sites.
export const holds = (actor, code, projectId) =>
  actor.roles.some(
    (r) => r.code === code && (!r.projectId || r.projectId === projectId),
  );
export const photoCount = (s, id, entity) =>
  s.one(
    "SELECT count(*) AS n FROM core_record_files WHERE company_id=? AND entity_type=? AND entity_id=? AND deleted_at IS NULL",
    s.c,
    entity,
    id,
  ).n;
// The steps of an approval as the company has them now.
export const stepsOfChain = (s, chain) =>
  JSON.parse(
    s.one(
      `SELECT d.steps FROM wf_definitions d LEFT JOIN wf_activations a ON a.company_id=? AND a.chain=d.chain AND a.deleted_at IS NULL
       WHERE d.chain=? AND (d.company_id=? OR d.company_id IS NULL) AND d.deleted_at IS NULL AND (a.definition_id=d.id OR (a.id IS NULL AND d.active=1))
       ORDER BY d.company_id DESC,d.revision DESC LIMIT 1`,
      s.c,
      chain,
      s.c,
    )?.steps ?? "[]",
  );
const sees = (actor, right, t) =>
  [t.project_id, t.to_project_id].some((projectId) =>
    can(actor, right, { projectId }),
  );
// A transfer is open to the people of both projects.
export function transferScope(deps, actor, id) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  const s = store(deps, actor),
    t = s.one(
      "SELECT * FROM inv_transfers WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
      s.c,
      String(id),
      String(id),
    );
  check(t, 404, "Transfer unavailable");
  check(sees(actor, storesHome, t), 403, "Stores access denied");
  return {
    s,
    t,
    from: s.find("inv_stores", t.from_store_id),
    to: s.find("inv_stores", t.to_store_id),
  };
}
const settledOf = (l) => ({
  short: l.short_milli
    ? {
        how: l.short_settled,
        words: l.short_settled ? settledWords[l.short_settled] : null,
        on: l.short_settled_on,
        note: l.short_note,
      }
    : null,
  damaged: l.damaged_milli
    ? {
        how: l.damaged_settled,
        words: l.damaged_settled ? settledWords[l.damaged_settled] : null,
        on: l.damaged_settled_on,
        note: l.damaged_note,
      }
    : null,
});
// The adjustment that writes off the loss of a line, while it is not refused.
export const writeOffOf = (s, lineId, kind = "TRANSIT") =>
  s.one(
    `SELECT a.* FROM inv_adjustment_lines l JOIN inv_adjustments a ON a.id=l.adjustment_id
     WHERE l.company_id=? AND l.transfer_line_id=? AND a.kind=? AND a.state NOT IN ('REJECTED','WITHDRAWN') AND l.deleted_at IS NULL AND a.deleted_at IS NULL
     ORDER BY a.reference DESC LIMIT 1`,
    s.c,
    lineId,
    kind,
  );
export const toSettle = (l) =>
  (l.short_milli > 0 && !l.short_settled) ||
  (l.damaged_milli > 0 && !l.damaged_settled);
// The worked figures of one line, before the dispatch at today's average.
function costing(s, t, l, costShare) {
  const sent = l.dispatched_milli > 0,
    milli = sent ? l.dispatched_milli : l.quantity_milli,
    borne = t.costs_borne_by === "RECEIVING" ? costShare : 0,
    landed = sent ? l.landed_paise : l.value_paise,
    parts = landedParts(l),
    own = stockOf(s, t.to_store_id, l.to_item_id),
    move =
      t.state === "RECEIVED" &&
      s.one(
        "SELECT * FROM inv_stock_moves WHERE company_id=? AND store_id=? AND doc_type=? AND line_id=?",
        s.c,
        t.to_store_id,
        transferType,
        l.id,
      );
  const before = move
      ? {
          milli: move.balance_milli - move.in_milli,
          paise: move.balance_paise - move.value_paise,
        }
      : { milli: own?.quantity_milli ?? 0, paise: own?.value_paise ?? 0 },
    after = move
      ? { milli: move.balance_milli, paise: move.balance_paise }
      : { milli: before.milli + milli, paise: before.paise + landed };
  const withRate = (x) => ({ ...x, ratePaise: averageRate(x.paise, x.milli) });
  return {
    sentMilli: milli,
    ratePaise: averageRate(l.value_paise, milli),
    valuePaise: l.value_paise,
    costPaise: borne,
    landedPaise: landed,
    landedRatePaise: sent ? landedRate(l) : averageRate(landed, milli),
    good: { milli: l.received_milli, paise: parts.good },
    damaged: { milli: l.damaged_milli, paise: parts.damaged },
    short: { milli: l.short_milli, paise: parts.short },
    before: withRate(before),
    after: withRate(after),
    // Until the truck is received the last figure is what it would become.
    expected: !move,
  };
}
const entryWords = (r) =>
  r.event_id.endsWith(":out")
    ? "Transfer out"
    : /:value(:in)?$/.test(r.event_id)
      ? "Transfer in"
      : r.event_id.includes(":lost")
        ? "Lost in transit"
        : r.event_id.includes(":issued:")
          ? "Transfer costs, already issued"
          : "Transfer costs";
// What the transfer did to the cost of both projects.
const ledgerOf = (s, t) =>
  s
    .all(
      `SELECT e.* FROM bud_cost_entries e WHERE e.company_id=? AND e.kind='ACTUAL' AND e.deleted_at IS NULL
       AND (e.doc_no=? OR e.doc_no IN (SELECT a.reference FROM inv_adjustments a JOIN inv_adjustment_lines x ON x.adjustment_id=a.id JOIN inv_transfer_lines l ON l.id=x.transfer_line_id WHERE a.company_id=e.company_id AND l.transfer_id=?))
       ORDER BY e.rowid`,
      s.c,
      t.reference,
      t.id,
    )
    .map((r) => ({
      id: r.id,
      project: r.project_id,
      wbsCode: r.wbs_code,
      costCode: r.cost_code,
      item: r.item,
      words: entryWords(r),
      amountPaise: r.amount_paise,
      docNo: r.doc_no,
    }));
function chipOf(t, lines, approvals) {
  if (t.state === "SUBMITTED")
    return approvals ? "Waiting approval" : "Requested";
  if (t.state === "RECEIVED" && lines.some(toSettle))
    return "Damaged or short to settle";
  return transferStates[t.state];
}
const approvalsOf = (s, id) =>
  s.one(
    `SELECT count(*) AS n FROM wf_history h JOIN wf_instances w ON w.id=h.instance_id AND w.cycle=h.cycle
     WHERE w.company_id=? AND w.doc_type=? AND w.doc_id=? AND h.action='approve' AND w.deleted_at IS NULL`,
    s.c,
    transferType,
    id,
  ).n;
// Requested, Approved, Dispatched, Received: who and when.
function stepsOf(s, t, protocol) {
  const last = protocol?.steps.filter((x) => x.state === "APPROVED").at(-1),
    approved = ["APPROVED", "DISPATCHED", "RECEIVED"].includes(t.state),
    name = (id) => s.person(id)?.name ?? null;
  return [
    {
      label: t.offered ? "Offered" : "Requested",
      done: true,
      by: name(t.requested_by),
      at: t.created_at,
    },
    {
      label: "Approved",
      done: approved,
      by: protocol
        ? approved
          ? (last?.by ?? null)
          : null
        : "Not needed inside a project",
      at: approved ? (last?.at ?? null) : null,
    },
    {
      label: "Dispatched",
      done: !!t.dispatched_at,
      by: name(t.dispatched_by),
      at: t.dispatched_at,
    },
    {
      label: "Received",
      done: !!t.received_at,
      by: name(t.received_by),
      at: t.received_at,
    },
  ];
}
function taxOf(s, t, lines) {
  if (t.project_id === t.to_project_id) return null;
  const day = t.dispatched_on ?? t.created_at.slice(0, 10);
  // Without its registrations a transfer can be read, but not dispatched.
  if (![t.project_id, t.to_project_id].every((p) => registrationOf(s, p, day)))
    return { words: "Finance has not set the GST registrations" };
  let gst;
  try {
    gst = gstOf(s, t, lines, day);
  } catch (e) {
    if (e.status !== 422) throw e;
    return { words: e.message };
  }
  const queued = s.one(
    "SELECT state FROM core_posting_queue WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    s.c,
    transferType,
    t.id,
  );
  return gst.supply
    ? {
        supply: true,
        from: { gstin: gst.from.gstin, state: gst.from.state_name },
        to: { gstin: gst.to.gstin, state: gst.to.state_name },
        valuePaise: lines.reduce((n, l) => n + l.value_paise, 0),
        taxPaise: Object.values(gst.taxSplit).reduce((n, x) => n + x, 0),
        kind: gst.taxSplit.igstPaise === undefined ? "CGST and SGST" : "IGST",
        percent: [...new Set(gst.rates.map((r) => r.percent))],
        eway: gst.eway,
        drafted: !!queued,
      }
    : {
        supply: false,
        words: "One registration: a delivery challan is enough",
      };
}
export function oneTransfer(deps, actor, id) {
  const { s, t, from, to } = transferScope(deps, actor, id),
    g = { deps, actor, s, projectId: t.project_id },
    values = sees(actor, storesReport, t),
    may = (right, projectId) => can(actor, right, { projectId }),
    keeps = (projectId) =>
      may(transferCreate, projectId) && may(issueCreate, projectId),
    between = t.project_id !== t.to_project_id,
    rows = transferLines(s, t.id),
    costs = costsOf(s, t.id),
    sent = rows.filter((l) => l.dispatched_milli),
    each = spreadCosts(t.cost_paise, sent.length ? sent : rows),
    protocol = protocolOf(g, transferType, t.id),
    day = today(deps);
  const lines = rows.map((l) => {
    const item = s.find("mdm_items", l.item_id),
      toItem = s.find("mdm_items", l.to_item_id ?? l.item_id),
      cost = sent.length ? (each[sent.indexOf(l)] ?? 0) : 0,
      writeOff = writeOffOf(s, l.id),
      damageOff = writeOffOf(s, l.id, "DAMAGED");
    return {
      id: l.id,
      item: item.name,
      itemCode: item.code,
      itemId: item.id,
      toItem: toItem.name,
      toItemCode: toItem.code,
      toItemId: toItem.id,
      unit: l.unit,
      quantityMilli: l.quantity_milli,
      dispatchedMilli: l.dispatched_milli,
      goodMilli: l.received_milli,
      damagedMilli: l.damaged_milli,
      shortMilli: l.short_milli,
      note: l.note,
      toWbsCode: l.to_wbs_code,
      toWbsName: l.to_wbs_code
        ? (s.one(
            "SELECT name FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
            s.c,
            t.to_project_id,
            l.to_wbs_code,
          )?.name ?? null)
        : null,
      gateResult: l.gate_result,
      gateWords: l.gate_words,
      madeOn: l.made_on,
      words: qualityOf(s, l) === "NO_REPORT" ? ["No test report"] : [],
      settled: settledOf(l),
      writeOff: writeOff && {
        reference: writeOff.reference,
        state: writeOff.state,
      },
      damageOff: damageOff && {
        reference: damageOff.reference,
        state: damageOff.state,
      },
      costing: values && between ? costing(s, t, l, cost) : null,
      canClaimShort:
        t.state === "RECEIVED" &&
        l.short_milli > 0 &&
        !l.short_settled &&
        !writeOff &&
        holds(actor, "PM", t.project_id),
      canWriteOff:
        t.state === "RECEIVED" &&
        l.short_milli > 0 &&
        !l.short_settled &&
        !writeOff &&
        between &&
        keeps(t.project_id),
      canWriteOffDamaged:
        t.state === "RECEIVED" &&
        l.damaged_milli > 0 &&
        !l.damaged_settled &&
        !damageOff &&
        keeps(t.to_project_id),
      canClaimDamaged:
        t.state === "RECEIVED" &&
        l.damaged_milli > 0 &&
        !l.damaged_settled &&
        !damageOff &&
        holds(actor, "PM", t.to_project_id),
    };
  });
  return {
    id: t.id,
    reference: t.reference,
    project: t.project_id,
    toProject: t.to_project_id,
    between,
    offered: !!t.offered,
    from: { id: from.id, code: from.code, name: from.name },
    to: { id: to.id, code: to.code, name: to.name },
    reason: t.reason,
    needBy: t.need_by,
    state: t.state,
    label: chipOf(t, rows, protocol && approvalsOf(s, t.id)),
    amountPaise: values ? t.amount_paise : null,
    steps: stepsOf(s, t, protocol),
    truck: {
      challanNo: t.challan_no ?? challanNumber(from, t),
      vehicleNo: t.vehicle_no,
      driverName: t.driver_name,
      driverPhone: t.driver_phone,
      ewayBillNo: t.eway_bill_no,
      dispatchedAt: t.dispatched_at,
    },
    checked: t.checked_at
      ? { by: s.person(t.checked_by)?.name ?? null, at: t.checked_at }
      : null,
    lines,
    borneBy: t.costs_borne_by === "SENDING" ? t.project_id : t.to_project_id,
    costPaise: values ? t.cost_paise : null,
    costs: values
      ? costs.map((c) => ({
          id: c.id,
          kind: c.kind,
          label: transferCosts[c.kind],
          amountPaise: c.amount_paise,
          source: costSources[c.source_type] + " " + c.source_ref,
          on: c.entered_on,
        }))
      : [],
    ledger: values && between ? ledgerOf(s, t) : [],
    gst: values ? taxOf(s, t, rows) : null,
    // A picture belongs to its project; the other site sees how many there are.
    photos: [
      [transferEntity, t.project_id],
      [arrivalEntity, t.to_project_id],
    ].flatMap(([entity, projectId]) =>
      may("core.file.view", projectId)
        ? photosOf({ ...g, projectId }, t.id, entity)
        : [],
    ),
    photoCounts: {
      dispatch: photoCount(s, t.id, transferEntity),
      arrival: photoCount(s, t.id, arrivalEntity),
    },
    canDispatch: t.state === "APPROVED" && keeps(t.project_id),
    canReceive: t.state === "DISPATCHED" && keeps(t.to_project_id),
    canCheck:
      t.state === "RECEIVED" &&
      between &&
      !t.checked_at &&
      t.received_by !== s.me &&
      holds(actor, "SE", t.to_project_id),
    canAddCosts:
      t.state === "RECEIVED" &&
      between &&
      keeps(t.to_project_id) &&
      day <= offset(t.received_on, costDays),
    costsUntil: t.received_on && offset(t.received_on, costDays),
    sent: !!protocol,
    waitingWith: protocol?.waitingWith ?? null,
  };
}
// ---------- register ----------
const settleSql = `EXISTS(SELECT 1 FROM inv_transfer_lines l WHERE l.transfer_id=d.id AND l.deleted_at IS NULL
  AND ((l.short_milli>0 AND l.short_settled IS NULL) OR (l.damaged_milli>0 AND l.damaged_settled IS NULL)))`,
  agreedSql = `EXISTS(SELECT 1 FROM wf_history h JOIN wf_instances w ON w.id=h.instance_id AND w.cycle=h.cycle
  WHERE w.doc_id=d.id AND w.doc_type='${transferType}' AND h.action='approve')`,
  chipSql = `CASE WHEN d.state='SUBMITTED' THEN (CASE WHEN ${agreedSql} THEN 'Waiting approval' ELSE 'Requested' END)
  WHEN d.state='APPROVED' THEN 'To dispatch' WHEN d.state='DISPATCHED' THEN 'In transit'
  WHEN d.state='RECEIVED' THEN (CASE WHEN ${settleSql} THEN 'Damaged or short to settle' ELSE 'Received' END) ELSE d.state END`;
export function listTransfers(deps, actor, query = {}) {
  const { projectId = "all", status = "", direction = "in", q = "" } = query,
    { projects } = chooseProject(deps, actor, projectId, storesHome),
    codes = projects
      .map((p) => p.code)
      .filter((code) => projectId === "all" || code === projectId),
    s = store(deps, actor);
  check(
    isEnabled(deps.db, flag, deps.config.mode, s.c),
    404,
    "Page unavailable",
  );
  check(codes.length, 403, "Stores access denied");
  check(["in", "out"].includes(direction), 422, "Choose incoming or outgoing");
  check(!status || transferChips.includes(status), 422, "Check the status");
  check(typeof q === "string" && q.length <= 80, 422, "Shorten the search");
  const paging = pageOf(query),
    marks = codes.map(() => "?").join(),
    like = "%" + q.trim().replace(/[%_\\]/g, "\\$&") + "%",
    side = direction === "in" ? "d.to_project_id" : "d.project_id",
    base = `SELECT d.*,a.name AS from_name,b.name AS to_name,${chipSql} AS chip FROM inv_transfers d
      JOIN inv_stores a ON a.id=d.from_store_id JOIN inv_stores b ON b.id=d.to_store_id
      WHERE d.company_id=? AND ${side} IN (${marks}) AND d.deleted_at IS NULL
      AND (d.reference LIKE ? ESCAPE '\\' OR a.name LIKE ? ESCAPE '\\' OR b.name LIKE ? ESCAPE '\\' OR EXISTS(SELECT 1 FROM inv_transfer_lines l JOIN mdm_items i ON i.id IN (l.item_id,l.to_item_id) WHERE l.transfer_id=d.id AND l.deleted_at IS NULL AND i.name LIKE ? ESCAPE '\\'))`,
    args = [s.c, ...codes, like, like, like, like],
    counts = Object.fromEntries(
      s
        .all(
          `SELECT chip AS k,count(*) AS n FROM (${base}) GROUP BY chip`,
          ...args,
        )
        .map((r) => [r.k, r.n]),
    ),
    total = status
      ? (counts[status] ?? 0)
      : Object.values(counts).reduce((n, x) => n + x, 0);
  const rows = s
    .all(
      `SELECT * FROM (${base}) ${status ? "WHERE chip=?" : ""} ORDER BY reference DESC LIMIT ? OFFSET ?`,
      ...args,
      ...(status ? [status] : []),
      paging.size,
      paging.skip,
    )
    .map((d) => {
      const lines = transferLines(s, d.id),
        [first] = lines,
        one = lines.length === 1;
      return {
        id: d.id,
        reference: d.reference,
        project: d.project_id,
        toProject: d.to_project_id,
        from: d.from_name,
        to: d.to_name,
        item:
          s.find("mdm_items", first.item_id).name +
          (one ? "" : " + " + (lines.length - 1)),
        quantityMilli: one
          ? first.dispatched_milli || first.quantity_milli
          : null,
        unit: one ? first.unit : null,
        valuePaise: sees(actor, storesReport, d) ? d.amount_paise : null,
        on: d.received_on ?? d.dispatched_on ?? d.created_at.slice(0, 10),
        needBy: d.need_by,
        state: d.state,
        chip: d.chip,
        label: transferChips.includes(d.chip)
          ? d.chip
          : transferStates[d.state],
      };
    });
  return {
    projects,
    canCreate: codes.some((code) =>
      can(actor, transferCreate, { projectId: code }),
    ),
    counts,
    rows,
    page: { page: paging.page, size: paging.size, total },
  };
}
