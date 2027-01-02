// The client's side of safety: the clauses of the contract, inspections by the
// client and third parties with their findings, and a penalty that the client puts
// on us, with its way to the subcontractor. Also the emergency drills.
import {
  backToBackStates,
  clientInspectionRecord,
  clientInspectionReply,
  clientPenaltyRecord,
  clientPenaltyStates,
  clientPenaltyType,
  checkCreate,
  checkView,
  contractEdit,
  contractView,
  drillKinds,
  inspectorKinds,
  penaltyFlag,
  penaltyView,
  portalFlag,
  severities,
  welfareFlag,
} from "../../../shared/hse.js";
import { clientPenaltiesPath } from "../../../shared/hsePenalties.js";
import { methodSafetyRule } from "../../../shared/hseRisk.js";
import { can } from "../../platform/authz/index.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { protocolOf } from "../engg/papers.js";
import { act, qaPaper, sendForApproval, waitingWith } from "../qa/papers.js";
import { photosShown } from "../qa/testFiles.js";
import { may, photosOf, sameVersion, wbsOf, wholeOf } from "../site/service.js";
import { atomic, instant, offset } from "../updates/store.js";
import { notesOf } from "../ctr/debitNotes.js";
import { post } from "./events.js";
import { option, penaltiesOn, whilePenaltiesOn } from "./options.js";
import {
  firmName,
  hseRecord,
  hseScope,
  indiaDay,
  linkPaper,
  linkPhotos,
  momentOf,
  money,
  nextNumber,
  oneOf,
  onlineOnly,
  paperFileOf,
  partyOf,
  shown,
} from "./service.js";
import { observations, recover, recoveryRecord } from "./violations.js";
const clauses = "hse_contract_clauses",
  inspections = "hse_client_inspections",
  findings = "hse_client_findings",
  penalties = "hse_client_penalties",
  drills = "hse_drills";
// ---------- the clauses of the contract ----------
// Everything is entered from the contract of the project. Without a title the page
// shows that it is missing; the ERP never makes one up.
export function saveClause(deps, { actor, body: b }) {
  const g = hseScope(deps, actor, b?.projectId, contractEdit, portalFlag),
    source = textOf(b.source, "Name the paper of the clause", { needed: true, most: 80 }),
    no = textOf(b.clauseNo, "Write the number of the clause", { needed: true, most: 40 }),
    old = g.s.one(
      "SELECT * FROM hse_contract_clauses WHERE company_id=? AND project_id=? AND source=? AND clause_no=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      source,
      no,
    );
  check(option(g, "nit_clauses"), 409, "Safety clauses are switched off for this project");
  if (old) sameVersion(old, b, () => shown(old));
  check(["KEPT", "DUE", "MISSING"].includes(b.evidence ?? "DUE"), 422, "Choose the state");
  check([undefined, null, methodSafetyRule].includes(b.rule), 422, "Choose the rule of this clause");
  return atomic(deps.db, () =>
    shown(
      g.s.find(
        clauses,
        g.s.save(
          clauses,
          {
            project_id: g.projectId,
            source,
            clause_no: no,
            title: textOf(b.title, "Check the title"),
            asks: textOf(b.asks, "Write what the clause asks", { needed: true, most: 1000 }),
            default_paise: money(b.defaultPaise),
            day_paise: money(b.dayPaise),
            authority: textOf(b.authority, "Check the name"),
            control: textOf(b.control, "The text is too long", { most: 500 }),
            evidence: b.evidence ?? "DUE",
            rule: b.rule ?? null,
          },
          old,
        ),
      ),
    ),
  );
}
export function listClauses(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, contractView, portalFlag);
  return {
    rows: g.s
      .all(
        "SELECT * FROM hse_contract_clauses WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY source,clause_no LIMIT 300",
        g.s.c,
        g.projectId,
      )
      .map(shown),
  };
}
// ---------- inspections of the client ----------
export function recordInspection(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, clientInspectionRecord, portalFlag),
    list = listOf(b.findings, "Check the findings", 100),
    held = dayOf(b.heldOn, "Check the date", { needed: true, latest: g.day });
  check(option(g, "client_inspections"), 409, "The client's safety inspections are switched off for this project");
  return atomic(deps.db, () => {
    const id = g.s.save(inspections, {
      project_id: g.projectId,
      reference: nextNumber(g, "CSI", key),
      kind: oneOf(b.kind, inspectorKinds, "Choose who inspected"),
      firm: textOf(b.firm, "Name who inspected", { needed: true }),
      inspector: textOf(b.inspector, "Check the name"),
      held_on: held,
      title: textOf(b.title, "Write the title", { needed: true }),
    });
    list.forEach((f, n) => {
      const due = dayOf(f?.dueOn, "Check the date", { needed: true });
      check(due >= held, 422, "Check the date");
      g.s.save(findings, {
        project_id: g.projectId,
        inspection_id: id,
        sequence: n + 1,
        words: textOf(f.words, "Write the finding", { needed: true, most: 1000 }),
        location: textOf(f.location, "Check the place"),
        severity: oneOf(f.severity, severities, "Choose the severity"),
        due_on: due,
      });
    });
    return inspectionPage(g, g.s.find(inspections, id));
  });
}
function inspectionPage(g, row) {
  const list = g.s.all(
    "SELECT * FROM hse_client_findings WHERE company_id=? AND inspection_id=? AND deleted_at IS NULL ORDER BY sequence",
    g.s.c,
    row.id,
  );
  return {
    id: row.id,
    version: row.version,
    projectId: row.project_id,
    reference: row.reference,
    kind: row.kind,
    firm: row.firm,
    inspector: row.inspector,
    heldOn: row.held_on,
    title: row.title,
    open: list.filter((f) => f.state !== "CLOSED").length,
    findings: list.map((f) => ({
      id: f.id,
      version: f.version,
      no: f.sequence,
      words: f.words,
      location: f.location,
      severity: f.severity,
      dueOn: f.due_on,
      late: f.state !== "CLOSED" && f.due_on < g.day,
      state: f.state,
      reply: f.reply,
      closedAt: f.closed_at,
      closingNote: f.closing_note,
      photoIds: JSON.parse(f.photo_ids_json),
    })),
  };
}
// Our people read every inspection. The client's safety person reads those of the
// client alone.
export function listInspections(deps, { actor, query: q }) {
  const ours = can(actor, contractView),
    g = hseScope(deps, actor, q?.projectId, ours ? contractView : clientInspectionReply, portalFlag);
  return {
    rows: g.s
      .all(
        "SELECT * FROM hse_client_inspections WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND (? OR kind='CLIENT') ORDER BY held_on DESC,reference DESC LIMIT 100",
        g.s.c,
        g.projectId,
        Number(ours),
      )
      .map((r) => inspectionPage(g, r)),
  };
}
const finding = (deps, { actor, params }, right) =>
  hseRecord(deps, actor, findings, params?.id, right, portalFlag);
const inspectionOf = (g, row) => inspectionPage(g, g.s.find(inspections, row.inspection_id));
export function replyFinding(deps, r) {
  const { row, ...g } = finding(deps, r, clientInspectionRecord),
    b = r.body ?? {},
    photos = photosOf(g, b.photoIds);
  onlineOnly(b);
  check(row.state !== "CLOSED", 409, "This finding is closed");
  return atomic(deps.db, () => {
    g.s.save(
      findings,
      {
        state: "REPLIED",
        reply: textOf(b.reply, "Write what was done", { needed: true, most: 1000 }),
        replied_at: instant(deps),
        replied_by: g.actor.userId,
        photo_ids_json: JSON.stringify([...JSON.parse(row.photo_ids_json), ...photos]),
      },
      row,
    );
    linkPhotos(g, findings, row.id, photos);
    return inspectionOf(g, row);
  });
}
// The inspector accepts the closure in the portal. Where the inspector has no
// portal, the Safety Manager enters the paper that says so.
export function closeFinding(deps, r) {
  const own = can(r.actor, clientInspectionReply),
    { row, ...g } = finding(deps, r, own ? clientInspectionReply : clientInspectionRecord),
    b = r.body ?? {},
    kind = g.s.find(inspections, row.inspection_id).kind;
  onlineOnly(b);
  check(!own || kind === "CLIENT", 404, "Record not found");
  check(row.state === "REPLIED", 409, "Reply to this finding first");
  return atomic(deps.db, () => {
    g.s.save(
      findings,
      {
        state: "CLOSED",
        closed_at: instant(deps),
        closed_by: g.actor.userId,
        closing_note: textOf(b.note, "Name the paper in which the inspector accepted it", {
          needed: !own,
          most: 300,
        }),
      },
      row,
    );
    return inspectionOf(g, row);
  });
}
// ---------- a penalty of the client on us ----------
export function recordPenalty(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, clientPenaltyRecord, penaltyFlag),
    amount = money(b.amountPaise),
    clause = b.clauseId ? g.s.find(clauses, String(b.clauseId)) : null,
    seen = b.observationId ? g.s.find(observations, String(b.observationId)) : null,
    found = b.findingId ? g.s.find(findings, String(b.findingId)) : null,
    fileId = paperFileOf(g, b.fileId, "Add the notice of the client", { needed: false });
  penaltiesOn(g);
  check(amount > 0, 422, "Check the amount");
  check(!b.observationId || (seen?.project_id === g.projectId && seen.kind), 422, "Choose an observation of this project");
  check(!b.findingId || found?.project_id === g.projectId, 422, "Choose a finding of this project");
  check(!b.clauseId || clause?.project_id === g.projectId, 422, "Choose a clause of this project");
  return atomic(deps.db, () => {
    const id = g.s.save(penalties, {
      project_id: g.projectId,
      reference: nextNumber(g, "CSP", key),
      notice_no: textOf(b.noticeNo, "Check the number", { most: 80 }),
      notice_on: dayOf(b.noticeOn, "Check the date", { needed: true, latest: g.day }),
      firm: textOf(b.firm, "Name who put the penalty", { needed: true }),
      words: textOf(b.words, "Write what the penalty is for", { needed: true, most: 1000 }),
      location: textOf(b.location, "Name the place", { needed: true }),
      wbs_code: wbsOf(g, b.wbsCode),
      clause_id: clause?.id ?? null,
      amount_paise: amount,
      source_observation_id: seen?.id ?? null,
      finding_id: found?.id ?? null,
      file_id: fileId,
    });
    if (fileId) linkPaper(g, penalties, id, fileId, "NOTICE");
    return penaltyNow(g, id);
  });
}
const own = (deps, { actor, params }, right = clientPenaltyRecord) =>
  hseRecord(deps, actor, penalties, params?.id, right, penaltyFlag);
const penaltyNow = (g, id) => penaltyPage(g, g.s.find(penalties, id));
// Replied, accepted or waived. An accepted penalty is a cost of poor safety and
// goes to Accounts once.
export function setPenaltyState(deps, r) {
  const { row, ...g } = own(deps, r),
    b = r.body ?? {},
    next = { RECEIVED: ["REPLIED", "ACCEPTED", "WAIVED"], REPLIED: ["ACCEPTED", "WAIVED"], ACCEPTED: ["DEDUCTED"] }[row.state] ?? [],
    // The client took the amount from one of our bills.
    bill = b.state === "DEDUCTED" ? textOf(b.bill, "Write the number of our bill", { needed: true, most: 80 }) : null,
    taken = b.state === "DEDUCTED" ? dayOf(b.on, "Check the date", { needed: true, latest: g.day }) : null;
  onlineOnly(b);
  sameVersion(row, b, () => penaltyNow(g, row.id));
  if (b.state === "ACCEPTED") penaltiesOn(g);
  check(next.includes(b.state), 409, "This is not possible in the present state");
  check(b.state !== "WAIVED" || !["WAITING", "RECOVERED"].includes(row.back_state), 409, "This penalty is passed on already");
  return atomic(deps.db, () => {
    g.s.save(penalties, { state: b.state, ...(bill && { our_bill_no: bill, our_bill_on: taken }) }, row);
    if (b.state === "ACCEPTED")
      post(g, "client_penalty", {
        type: "HSE_CLIENT_PENALTY",
        id: row.id,
        number: row.reference,
        amountPaise: row.amount_paise,
        wbsCode: row.wbs_code,
        poorSafety: true,
      });
    return penaltyNow(g, row.id);
  });
}
// Offered to the subcontractor of the place. The Project Manager decides: in full,
// a part with the reason, or our own cost.
export function passOn(deps, r, key) {
  const { row, ...g } = own(deps, r),
    b = r.body ?? {},
    { firm, order } = partyOf(g, b),
    amount = money(b.amountPaise) ?? row.amount_paise;
  onlineOnly(b);
  penaltiesOn(g);
  check(option(g, "client_penalty_back_to_back"), 409, "Passing on the client's penalties is switched off");
  sameVersion(row, { version: b.version ?? row.version }, () => penaltyNow(g, row.id));
  check(row.back_state === "OPEN", 409, "This penalty is passed on already");
  check(row.state !== "WAIVED", 409, "The client took this penalty back");
  check(firm, 422, "Choose a subcontractor of this project");
  check(amount > 0 && amount <= row.amount_paise, 422, "Not more than the client's penalty");
  return atomic(deps.db, () => {
    g.s.save(
      penalties,
      {
        back_state: "WAITING",
        subcontractor_id: firm.id,
        work_order_id: order?.id ?? null,
        back_paise: amount,
        back_reason: textOf(b.reason, "Give a reason", { needed: true, most: 500 }),
        sent_back: null,
      },
      row,
    );
    sendForApproval(g, { type: clientPenaltyType, id: row.id, number: row.reference, amount }, key);
    return penaltyNow(g, row.id);
  });
}
export function decidePassOn(deps, r, key) {
  const { row, ...g } = own(deps, r, penaltyView),
    b = r.body ?? {},
    part = b.result === "PART" ? money(b.amountPaise) : null;
  onlineOnly(b);
  check(["FULL", "PART", "OURS"].includes(b.result), 422, "Choose the result");
  check(row.back_state === "WAITING", 409, "This penalty is not passed on");
  check(b.result !== "PART" || (part > 0 && part < row.back_paise), 422, "Check the amount");
  const reason = textOf(b.reason, "Give a reason", { needed: b.result !== "FULL", most: 500 });
  return atomic(deps.db, () => {
    // The amount changes in the same save as the decision, or not at all.
    if (part) g.s.save(penalties, { back_paise: part, back_reason: reason }, row);
    act(g, clientPenaltyType, row.id, { action: b.result === "OURS" ? "return" : "approve", comment: reason }, key);
    return penaltyNow(g, row.id);
  });
}
// The recovery runs through one safety record of the party, like every penalty: it
// has one debit note and is never recovered twice.
function passedOn(g, row) {
  const id = recoveryRecord(g, {
    key: "client-penalty-" + row.id,
    origin: row.id,
    firmId: row.subcontractor_id,
    orderId: row.work_order_id,
    wbs: row.wbs_code,
    location: row.location,
    finding: `${row.reference} · ${row.firm}: ${row.words}`,
    amount: row.back_paise,
  });
  g.s.save(penalties, { back_state: "RECOVERED", observation_id: id }, row);
  recover(g, id, row.back_paise, `${row.reference} · ${row.words}`);
}
// The party of the place and the time: of the observation that the notice is about, else
// of the newest unsafe observation at the same place in the week before, else the only
// order that has this part of the work.
function proposedParty(g, row) {
  const answer = (firmId, orderId, why) => ({ subcontractorId: firmId, workOrderId: orderId, party: firmName(g, firmId), why }),
    seen = row.source_observation_id && g.s.find(observations, row.source_observation_id);
  if (seen?.subcontractor_id) return answer(seen.subcontractor_id, seen.work_order_id, seen.reference);
  const near = g.s.one(
    `SELECT * FROM hse_observations WHERE company_id=? AND project_id=? AND subcontractor_id IS NOT NULL AND kind IN ('UNSAFE_ACT','UNSAFE_CONDITION') AND origin_id IS NULL AND deleted_at IS NULL
       AND day BETWEEN ? AND ? AND lower(trim(location))=lower(trim(?)) ORDER BY day DESC,seen_at DESC LIMIT 1`,
    g.s.c,
    g.projectId,
    offset(row.notice_on, -7),
    row.notice_on,
    row.location,
  );
  if (near) return answer(near.subcontractor_id, near.work_order_id, near.reference);
  const orders = row.wbs_code
    ? g.s.all(
        `SELECT DISTINCT o.id,o.reference,o.subcontractor_id FROM ctr_work_orders o JOIN ctr_work_order_items i ON i.work_order_id=o.id AND i.deleted_at IS NULL
         WHERE o.company_id=?1 AND o.project_id=?2 AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL AND (i.wbs_code=?3 OR substr(i.wbs_code,1,length(?3)+1)=?3||'.' OR substr(?3,1,length(i.wbs_code)+1)=i.wbs_code||'.')`,
        g.s.c,
        g.projectId,
        row.wbs_code,
      )
    : [];
  return new Set(orders.map((o) => o.subcontractor_id)).size === 1 ? answer(orders[0].subcontractor_id, orders[0].id, orders[0].reference) : null;
}
export const clientPenaltyResolver = (deps) => ({
  ...qaPaper(deps, {
    type: clientPenaltyType,
    table: penalties,
    stateKey: "back_state",
    scope: (d, actor, projectId) => hseScope(d, actor, projectId, penaltyView, penaltyFlag),
    right: penaltyView,
    flag: penaltyFlag,
    waiting: "WAITING",
    before: whilePenaltiesOn,
    link: (x) => `${clientPenaltiesPath}?id=${x.doc_id}&project=${x.project_id}`,
    approved: (g, row) => passedOn({ ...g, day: indiaDay(instant(deps)) }, row),
    // Sent back means: we bear it ourselves.
    returned: (g, row, words) => g.s.save(penalties, { back_state: words ? "OURS" : "OPEN", sent_back: words }, row),
    send: () => check(false, 409, "This penalty stays our own cost"),
  }),
  resubmitAmount: (actor, d) =>
    deps.db.prepare("SELECT back_paise n FROM hse_client_penalties WHERE id=?").get(d.doc_id).n,
});
function penaltyPage(g, row) {
  const clause = row.clause_id ? g.s.find(clauses, row.clause_id) : null,
    seen = row.source_observation_id ? g.s.find(observations, row.source_observation_id) : null,
    found = row.finding_id ? g.s.find(findings, row.finding_id) : null,
    note = row.observation_id ? notesOf(g.s, [row.observation_id], instant(g.deps)).get(row.observation_id) : null,
    passes = !!option(g, "penalties") && !!option(g, "client_penalty_back_to_back") && may(g, clientPenaltyRecord) && row.back_state === "OPEN" && row.state !== "WAIVED";
  return {
    id: row.id,
    version: row.version,
    projectId: row.project_id,
    reference: row.reference,
    noticeNo: row.notice_no,
    noticeOn: row.notice_on,
    firm: row.firm,
    words: row.words,
    location: row.location,
    wbsCode: row.wbs_code,
    clause: clause ? [clause.source, clause.clause_no, clause.title].filter(Boolean).join(" · ") : null,
    about: seen ? { type: "OBSERVATION", id: seen.id, reference: seen.reference, words: seen.finding } : found ? { type: "FINDING", id: found.id, words: found.words } : null,
    notice: row.file_id ? (photosShown(g, [row.file_id])[0] ?? null) : null,
    amountPaise: row.amount_paise,
    state: row.state,
    stateWord: clientPenaltyStates[row.state],
    ourBillNo: row.our_bill_no,
    ourBillOn: row.our_bill_on,
    party: firmName(g, row.subcontractor_id),
    backState: row.back_state,
    backWord: backToBackStates[row.back_state],
    backPaise: row.back_paise,
    backReason: row.back_reason,
    waitingWith: row.back_state === "WAITING" ? waitingWith(g, clientPenaltyType, row.id) : [],
    sentBack: row.sent_back,
    observationId: row.observation_id,
    debitNote: note?.reference ?? null,
    debitNoteState: note?.status ?? null,
    bill: note?.bill ?? null,
    proposal: passes ? proposedParty(g, row) : null,
    can: {
      state: may(g, clientPenaltyRecord) && ["RECEIVED", "REPLIED", "ACCEPTED"].includes(row.state),
      passOn: passes,
      decide: row.back_state === "WAITING" && !!protocolOf(g, clientPenaltyType, row.id)?.canAct.includes("approve"),
    },
  };
}
export const clientPenaltiesOf = (g) =>
  g.s
    .all(
      "SELECT * FROM hse_client_penalties WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY notice_on DESC,reference DESC LIMIT 200",
      g.s.c,
      g.projectId,
    )
    .map((r) => penaltyPage(g, r));
export function listClientPenalties(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, penaltyView, penaltyFlag),
    records = may(g, clientPenaltyRecord);
  return {
    projectId: g.projectId,
    on: !!option(g, "penalties"),
    passOn: !!option(g, "client_penalty_back_to_back"),
    rows: clientPenaltiesOf(g),
    can: { record: records && !!option(g, "penalties") },
    // For the form: the clauses of the contract, what we or the client saw, the parties.
    form: records
      ? {
          clauses: g.s
            .all("SELECT id,source,clause_no,title,default_paise FROM hse_contract_clauses WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY source,clause_no LIMIT 300", g.s.c, g.projectId)
            .map((c) => ({ id: c.id, name: [c.source, c.clause_no, c.title].filter(Boolean).join(" · "), defaultPaise: c.default_paise })),
          observations: g.s.all(
            "SELECT id,reference,finding,location,wbs_code wbsCode FROM hse_observations WHERE company_id=? AND project_id=? AND kind IN ('UNSAFE_ACT','UNSAFE_CONDITION') AND origin_id IS NULL AND deleted_at IS NULL ORDER BY day DESC,reference DESC LIMIT 60",
            g.s.c,
            g.projectId,
          ),
          findings: g.s.all(
            "SELECT f.id,i.reference,f.sequence no,f.words,f.location FROM hse_client_findings f JOIN hse_client_inspections i ON i.id=f.inspection_id WHERE f.company_id=? AND f.project_id=? AND f.deleted_at IS NULL ORDER BY i.held_on DESC,f.sequence LIMIT 60",
            g.s.c,
            g.projectId,
          ),
          parties: g.s
            .all(
              "SELECT id,reference,subcontractor_id FROM ctr_work_orders WHERE company_id=? AND project_id=? AND state IN ('APPROVED','ISSUED') AND deleted_at IS NULL ORDER BY reference LIMIT 200",
              g.s.c,
              g.projectId,
            )
            .map((o) => ({ workOrderId: o.id, reference: o.reference, name: firmName(g, o.subcontractor_id) })),
        }
      : null,
  };
}
// ---------- emergency drills ----------
export function recordDrill(deps, { actor, body: b }) {
  const g = hseScope(deps, actor, b?.projectId, checkCreate, welfareFlag),
    held = momentOf(b.heldAt, "Check the time"),
    photos = photosOf(g, b.photoIds),
    here = wholeOf(b.onSite, "Write how many were there", { needed: true, most: 20000 }),
    came = wholeOf(b.mustered, "Write how many came", { needed: true, most: 20000 }),
    seconds = wholeOf(b.responseSeconds, "Enter the response time", { needed: true, most: 86400 });
  check(option(g, "mock_drills").on, 409, "Emergency drills are switched off for this project");
  check(held <= instant(deps), 422, "Check the time");
  check(here > 0 && came <= here, 422, "Write how many came");
  check(seconds > 0, 422, "Enter the response time");
  return atomic(deps.db, () => {
    const id = g.s.save(drills, {
      project_id: g.projectId,
      kind: oneOf(b.kind, drillKinds, "Choose the drill"),
      held_at: held,
      on_site: here,
      mustered: came,
      response_seconds: seconds,
      findings: textOf(b.findings, "The text is too long", { most: 1000 }),
      photo_ids_json: JSON.stringify(photos),
    });
    linkPhotos(g, drills, id, photos);
    return shown(g.s.find(drills, id));
  });
}
export function listDrills(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, checkView, welfareFlag);
  return {
    rows: g.s
      .all(
        "SELECT * FROM hse_drills WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY held_at DESC LIMIT 60",
        g.s.c,
        g.projectId,
      )
      .map(shown),
  };
}
export const routes = [
  ["get", "/hse/contract-clauses", contractView, listClauses],
  ["put", "/hse/contract-clauses", contractEdit, saveClause],
  ["get", "/hse/client-inspections", contractView, listInspections],
  ["post", "/hse/client-inspections", clientInspectionRecord, recordInspection, 201],
  ["post", "/hse/client-findings/:id/reply", clientInspectionRecord, replyFinding],
  ["post", "/hse/client-findings/:id/close", clientInspectionReply, closeFinding],
  ["get", "/hse/client-penalties", penaltyView, listClientPenalties],
  ["post", "/hse/client-penalties", clientPenaltyRecord, recordPenalty, 201],
  ["post", "/hse/client-penalties/:id/state", clientPenaltyRecord, setPenaltyState],
  ["post", "/hse/client-penalties/:id/back-to-back", clientPenaltyRecord, passOn, 201],
  ["post", "/hse/client-penalties/:id/back-to-back/decide", penaltyView, decidePassOn],
  ["get", "/hse/drills", checkView, listDrills],
  ["post", "/hse/drills", checkCreate, recordDrill, 201],
];
