// Extra and substituted items, and a change of scope (ERP-137). Each comes from an
// instruction of the client and is priced from a released rate analysis of Step 9. The
// client decides, with a document and a rate that may differ from ours. Nothing of it is
// billed before, unless the contract pays a share on account.
import { billPrepare, billSubmit, certificationRecord, homeView, measureCreate } from "../../../shared/bill.js";
import {
  deviationFlag as flag,
  extraAnswerType,
  extrasPath,
  extraType,
  itemKinds,
  notRecoverable,
} from "../../../shared/billDeviation.js";
import { moneyView, workOrderView } from "../../../shared/subcontracts.js";
import { check, valid } from "../eng/validators.js";
import { linkFor } from "../est/provision.js";
import { addContractPart } from "../proj/partBasis.js";
import { own } from "../proj/provision.js";
import { photosShown } from "../qa/testFiles.js";
import { atomic } from "../updates/store.js";
import { partsOf } from "./billLines.js";
import { priced } from "./calc.js";
import { answeredPaper, isOpen, stateOf } from "./clientAnswers.js";
import { tell } from "./events.js";
import { contractRules } from "./options.js";
import { billProjects, billScope, contractNumber, contractOf, may, recordScope, textOf, whole } from "./service.js";
const table = "bill_extra_items",
  scopeKind = (row) => row.kind === "CHANGE_OF_SCOPE",
  size = 30;
// ---------- the item ----------
// The rate comes from the analysis: materials, labour, machinery, overheads and profit as
// it was released. A rate in the request is not read.
function analysisOf(g, id, unit) {
  const a = valid(id) ? g.s.find("est_documents", id) : null;
  check(a?.kind === "ANALYSIS" && a.project_id === g.projectId, 422, "Choose the rate analysis of this item");
  check(a.state === "RELEASED" && whole(a.unit_paise, 1), 422, "The rate analysis is not released yet");
  const { unit: own_, basis } = JSON.parse(a.settings),
    per = own_ ?? String(basis ?? "").replace(/^[\d.,]+\s*/, "");
  check(!per || per === unit, 422, "The rate analysis is for another unit");
  return a;
}
function fieldsOf(g, b) {
  const scope = b.kind === "CHANGE_OF_SCOPE",
    note = b.instructionId ? own(g, "bill_client_instructions", b.instructionId) : null,
    parts = partsOf(g),
    part = b.partId ? parts.find((p) => p.id === b.partId) : parts.length === 1 && !scope ? parts[0] : null;
  check(itemKinds.includes(b.kind), 422, "Choose the kind");
  check(note || scope, 422, "Record the client's instruction first");
  check(!note || !note.leads_to || note.leads_to === b.kind, 422, "The instruction leads to something else");
  check(!b.partId || part, 422, "Choose the part of the contract");
  const base = {
    kind: b.kind,
    instruction_id: note?.id ?? null,
    part_id: part?.id ?? null,
    description: textOf(b.description, "Say what the item is", { needed: true, most: 500 }),
    wbs_code: textOf(b.wbsCode, "Check the WBS code", { most: 60 }),
  };
  if (scope) {
    check(whole(b.amountPaise, 1), 422, "Enter the amount");
    return {
      ...base,
      amount_paise: b.amountPaise,
      rate_basis: textOf(b.rateBasis, "Say what the amount stands on", { needed: true }),
      analysis_id: null,
      unit: null,
      quantity_milli: null,
      rate_paise: null,
      replaces_line_id: null,
    };
  }
  const unit = textOf(b.unit, "Enter the unit", { needed: true, most: 20 }),
    analysis = analysisOf(g, b.analysisId, unit),
    replaced = b.kind === "SUBSTITUTED" ? own(g, "proj_boq_lines", b.replacesLineId) : null;
  check(whole(b.quantityMilli, 1), 422, "Enter the quantity");
  return {
    ...base,
    unit,
    quantity_milli: b.quantityMilli,
    rate_paise: analysis.unit_paise,
    amount_paise: priced(b.quantityMilli, analysis.unit_paise),
    rate_basis: analysis.source_code,
    analysis_id: analysis.id,
    replaces_line_id: replaced?.id ?? null,
  };
}
// `past`: what stood on paper before the ERP, with its number and where it was.
export function saveExtraItem(deps, r, key, past = {}) {
  const { actor, body: b = {}, params } = r,
    old = params?.id ? recordScope(deps, actor, table, params.id, billPrepare, flag) : null,
    g = old ?? billScope(deps, actor, b.projectId, billPrepare, flag),
    contract = contractOf(g),
    fields = fieldsOf(g, b);
  check(!old || isOpen(old.row), 409, "Only a draft can change");
  check(!old || b.version === old.row.version, 409, "Record changed");
  check(!old || scopeKind(old.row) === scopeKind(fields), 422, "Choose the kind");
  return atomic(deps.db, () => {
    const id = g.s.save(
      table,
      old
        ? fields
        : {
            project_id: g.projectId,
            contract_id: contract.id,
            reference: past.reference ?? contractNumber(g, table, fields.kind === "CHANGE_OF_SCOPE" ? "COS" : "EI"),
            ...fields,
            ...past,
          },
      old?.row,
    );
    const row = g.s.find(table, id);
    return { id, reference: row.reference, version: row.version };
  });
}
// ---------- the client's answer ----------
function readAnswer(g, row, b) {
  check(["APPROVED", "REJECTED"].includes(b.answer), 422, "Choose the decision of the client");
  if (b.answer === "REJECTED") return { answer: b.answer };
  if (!scopeKind(row)) {
    const rate = b.approvedRatePaise ?? row.rate_paise,
      milli = b.approvedMilli ?? row.quantity_milli;
    check(whole(rate, 1) && whole(milli, 1), 422, "Check the approved rate and quantity");
    return { answer: b.answer, ratePaise: rate, milli };
  }
  const paise = b.approvedPaise ?? row.amount_paise,
    p = b.part ?? {};
  check(whole(paise, 1), 422, "Enter the amount");
  // How the new work is claimed: by stages that are named now, or by its items.
  check(["STAGE", "BOQ"].includes(p.type), 422, "Say how the new work is paid");
  const part = {
    name: textOf(p.name, "Name the new part of the contract", { needed: true, most: 80 }),
    type: p.type,
    stages: p.type === "STAGE" ? (p.stages ?? []).map((x) => ({ code: String(x?.code ?? ""), name: String(x?.name ?? ""), weight: Number(x?.weight) })) : [],
  };
  // What Step 11 would refuse is said now.
  addContractPart(g, { ...part, valuePaise: paise }, { dry: true });
  return { answer: b.answer, paise, part };
}
function accept(g, row, said) {
  const full = billScope(g.deps, g.actor, g.projectId, homeView, flag),
    done = { decided_on: said.on, approval_file_id: said.fileId };
  if (said.answer === "REJECTED") {
    full.s.save(table, { state: "REJECTED", ...done }, row);
    return tell(full, "extra_item.decided", { docId: row.id, docNo: row.reference, answer: said.answer, amountPaise: 0 });
  }
  const scope = scopeKind(row),
    paise = scope ? said.paise : priced(said.milli, said.ratePaise);
  // On the order of the client the new work becomes a part of the contract, so that it can
  // be claimed; the contract value goes up with it.
  if (scope) addContractPart(full, { ...said.part, valuePaise: said.paise });
  full.s.save(
    table,
    {
      state: "APPROVED",
      ...done,
      approved_paise: paise,
      ...(!scope && { approved_rate_paise: said.ratePaise, approved_milli: said.milli }),
      ...(scope && { part_id: partsOf(full).find((p) => p.name === said.part.name).id }),
    },
    row,
  );
  // What is measured and not billed has the approved rate from now on.
  if (!scope)
    for (const e of full.s.all(
      "SELECT * FROM bill_mb_entries WHERE company_id=? AND extra_item_id=? AND item_id IS NULL AND rate_paise<>? AND deleted_at IS NULL",
      full.s.c,
      row.id,
      said.ratePaise,
    ))
      full.s.save("bill_mb_entries", { rate_paise: said.ratePaise }, e);
  tell(full, "extra_item.decided", { docId: row.id, docNo: row.reference, answer: said.answer, amountPaise: paise });
}
const link = (x) => extrasPath + "?" + new URLSearchParams({ project: x.project_id, id: x.doc_id });
const way = answeredPaper({
  table,
  type: extraType,
  answerType: extraAnswerType,
  link,
  amountOf: (row) => row.amount_paise,
  readAnswer,
  accept,
  scopeOf: scopeKind,
});
export const extraResolver = way.resolver,
  extraAnswerResolver = way.answerResolver,
  submitExtra = way.submit,
  sendExtra = way.send,
  answerExtra = way.answer;
// ---------- the subcontractor beside it ----------
// Lines of work orders that no item of the client's BOQ stands behind. Linked to an extra
// item the client's rate stands beside; without one nobody pays us for it.
function extraWork(g) {
  if (!may(g, workOrderView) || !may(g, moneyView)) return [];
  return g.s.all(
    `SELECT i.id,i.description,i.unit,i.quantity_milli,i.rate_paise,i.amount_paise,o.id orderId,o.reference,o.state,o.source,c.name firm,x.id extra,x.reference extraNo,x.state extraState
     FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
     LEFT JOIN bill_extra_items x ON x.work_order_item_id=i.id AND x.deleted_at IS NULL
     WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL AND o.deleted_at IS NULL AND o.state NOT IN ('CANCELLED','REJECTED','WITHDRAWN')
      AND i.boq_line_id IS NULL AND (x.id IS NOT NULL OR json_extract(i.work_detail,'$.notInBoq')=1) ORDER BY o.reference,i.position`,
    g.s.c,
    g.projectId,
  );
}
const workView = (g, w) => ({
  id: w.id,
  projectId: g.projectId,
  reference: w.reference,
  firm: w.firm,
  description: w.description,
  unit: w.unit,
  quantityMilli: w.quantity_milli,
  ratePaise: w.rate_paise,
  amountPaise: w.amount_paise,
  extra: w.extra ? { id: w.extra, reference: w.extraNo } : null,
  word: w.extra && !["REJECTED", "WITHDRAWN"].includes(w.extraState) ? null : notRecoverable,
  // Its amendment opens on the work order itself (Step 17).
  link: (w.source === "OPENING" ? "/ctr/opening-work-orders?" : "/ctr/work-orders?") + new URLSearchParams({ project: g.projectId, id: w.orderId }),
});
export function linkWork(deps, r) {
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, billPrepare, flag),
    id = r.body?.workOrderItemId ?? null;
  check(r.body?.version === row.version, 409, "Record changed");
  check(!scopeKind(row) && !["REJECTED", "WITHDRAWN"].includes(row.state), 409, "Choose an extra item that is open or approved");
  const work = id && extraWork(g).find((w) => w.id === id);
  check(!id || work, 422, "Choose a line of a work order that is not in the BOQ");
  check(!work?.extra || work.extra === row.id, 409, "This line belongs to another extra item");
  check(!work || work.unit === row.unit, 422, "The work order has another unit");
  return atomic(deps.db, () => {
    g.s.save(table, { work_order_item_id: id }, row);
    return { id: row.id, version: g.s.find(table, row.id).version };
  });
}
// ---------- reading ----------
const partName = (parts, id) => parts.find((p) => p.id === id)?.name ?? null;
function measured(g, id) {
  const { milli, count } = g.s.one(
    "SELECT coalesce(sum(quantity_milli),0) milli,count(*) count FROM bill_mb_entries WHERE company_id=? AND extra_item_id=? AND state='APPROVED' AND deleted_at IS NULL",
    g.s.c,
    id,
  );
  return { milli, count };
}
// What the bills have of it, and whether that is more than the rate that the client gave.
function billed(g, row) {
  const { paise, milli } = g.s.one(
      `SELECT coalesce(sum(coalesce(i.certified_paise,i.amount_paise)),0) paise,coalesce(sum(CASE WHEN i.rate_rule='BALANCE' THEN 0 ELSE coalesce(i.certified_milli,i.this_milli) END),0) milli
       FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id WHERE i.company_id=? AND i.extra_item_id=? AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state IN ('SUBMITTED','CERTIFIED')`,
      g.s.c,
      row.id,
    ),
    due = row.state === "APPROVED" && row.approved_rate_paise ? priced(milli, row.approved_rate_paise) : null;
  return { paise, abovePaise: due == null ? 0 : Math.max(0, paise - due) };
}
function view(g, row, works, parts) {
  const note = row.instruction_id && g.s.find("bill_client_instructions", row.instruction_id),
    analysis = row.analysis_id && g.s.find("est_documents", row.analysis_id),
    replaced = row.replaces_line_id && g.s.find("proj_boq_lines", row.replaces_line_id),
    wbs = replaced && g.s.find("proj_wbs", replaced.wbs_id),
    work = works.find((w) => w.extra === row.id),
    done = measured(g, row.id),
    said = row.answer_json ? JSON.parse(row.answer_json) : null,
    state = stateOf(row);
  return {
    id: row.id,
    version: row.version,
    projectId: row.project_id,
    reference: row.reference,
    kind: row.kind,
    state,
    // The firm that has to answer, as the instruction names it.
    withName: state === "WITH_CLIENT" ? (note?.firm ?? null) : null,
    description: row.description,
    instruction: note ? { id: note.id, reference: note.reference, givenOn: note.given_on, channel: note.channel, documentRef: note.document_ref } : null,
    part: partName(parts, row.part_id),
    unit: row.unit,
    quantityMilli: row.quantity_milli,
    ratePaise: row.rate_paise,
    amountPaise: row.amount_paise,
    rateBasis: row.rate_basis,
    analysis: analysis
      ? {
          reference: analysis.source_code,
          link: may(g, "mdm.analyse.view") ? linkFor(analysis) : null,
        }
      : null,
    replaces: replaced
      ? { id: replaced.id, code: replaced.item_code ?? wbs?.code, name: replaced.item_title ?? wbs?.name, unit: replaced.unit, ratePaise: replaced.rate_paise }
      : null,
    sentOn: row.sent_on,
    sentRef: row.sent_ref,
    sentBack: row.sent_back,
    decidedOn: row.decided_on,
    approvedRatePaise: row.approved_rate_paise,
    approvedMilli: row.approved_milli,
    approvedPaise: row.approved_paise,
    file: row.approval_file_id ? (photosShown(g, [row.approval_file_id])[0] ?? null) : null,
    answer: said && row.answer_state !== "APPROVED" ? { ...said, state: row.answer_state } : null,
    measuredMilli: done.milli,
    measurements: done.count,
    ...Object.fromEntries(Object.entries(billed(g, row)).map(([k, v]) => ["billed" + k[0].toUpperCase() + k.slice(1), v])),
    work: work ? workView(g, work) : null,
    docType: state === "ANSWER" || row.answer_state === "RETURNED" ? extraAnswerType : extraType,
    sent: row.source === "ERP" && row.state !== "DRAFT",
    can: {
      edit: isOpen(row) && may(g, billPrepare),
      submit: isOpen(row) && may(g, billPrepare),
      send: state === "TO_SEND" && may(g, billSubmit),
      answer: state === "WITH_CLIENT" && may(g, certificationRecord),
      link: !scopeKind(row) && !["REJECTED", "WITHDRAWN"].includes(row.state) && may(g, billPrepare),
      measure: !scopeKind(row) && ["WITH_CLIENT", "APPROVED"].includes(row.state) && may(g, measureCreate),
    },
  };
}
// What a form can choose from: the analyses that are released, the instructions without an
// item, and the lines of work orders.
function choicesOf(g, works, parts) {
  return {
    projectId: g.projectId,
    name: g.projects[0].name,
    onAccount: contractRules(g).opt("extra_on_account") ? contractRules(g).terms.extraOnAccountBp : null,
    parts: parts.map((p) => ({ id: p.id, name: p.name })),
    instructions: g.s.all(
      `SELECT i.id,i.reference,i.description,i.leads_to leadsTo FROM bill_client_instructions i WHERE i.company_id=? AND i.project_id=? AND i.state<>'WITHDRAWN' AND (i.leads_to IS NULL OR i.leads_to IN ('EXTRA','SUBSTITUTED','CHANGE_OF_SCOPE')) AND i.deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM bill_extra_items x WHERE x.instruction_id=i.id AND x.state<>'WITHDRAWN' AND x.deleted_at IS NULL) ORDER BY i.given_on DESC LIMIT 200`,
      g.s.c,
      g.projectId,
    ),
    analyses: g.s
      .all(
        "SELECT id,source_code reference,title,unit_paise ratePaise,settings FROM est_documents WHERE company_id=? AND project_id=? AND kind='ANALYSIS' AND state='RELEASED' AND unit_paise>0 AND deleted_at IS NULL ORDER BY source_code LIMIT 300",
        g.s.c,
        g.projectId,
      )
      .map(({ settings, ...a }) => {
        const { unit, basis } = JSON.parse(settings);
        return { ...a, unit: unit ?? String(basis ?? "").replace(/^[\d.,]+\s*/, "") };
      }),
    items: g.s.all(
      `SELECT b.id,coalesce(b.item_code,w.code) code,coalesce(b.item_title,w.name) name FROM proj_boq_lines b JOIN proj_records r ON r.id=b.record_id AND r.kind='VERSION' AND r.state='APPROVED' LEFT JOIN proj_wbs w ON w.id=b.wbs_id
       WHERE b.company_id=? AND b.project_id=? AND b.deleted_at IS NULL ORDER BY code LIMIT 500`,
      g.s.c,
      g.projectId,
    ),
    works: works.filter((w) => !w.extra).map((w) => ({ id: w.id, name: w.reference + " · " + w.firm + " · " + w.description, unit: w.unit })),
  };
}
export function listExtras(deps, { actor, query: q = {} }) {
  const scopes = billProjects(deps, actor, q.projectId, homeView, flag).map((p) => billScope(deps, actor, p.code, homeView, flag)),
    [{ s }] = scopes,
    page = Math.max(1, Math.trunc(Number(q.page)) || 1),
    codes = JSON.stringify(scopes.map((g) => g.projectId)),
    where = "company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND state<>'WITHDRAWN' AND (? IS NULL OR id=?) AND deleted_at IS NULL",
    args = [s.c, codes, q.id || null, q.id || null],
    { n } = s.one(`SELECT count(*) n FROM ${table} WHERE ${where}`, ...args),
    rows = s.all(`SELECT * FROM ${table} WHERE ${where} ORDER BY created_at DESC,reference DESC LIMIT ? OFFSET ?`, ...args, size, (page - 1) * size),
    each = new Map(scopes.map((g) => [g.projectId, { g, works: extraWork(g), parts: partsOf(g) }]));
  return {
    page,
    size,
    total: n,
    today: scopes[0].day,
    rows: rows.map((r) => {
      const { g, works, parts } = each.get(r.project_id);
      return view(g, r, works, parts);
    }),
    // Extra work of subcontractors that no instruction of the client stands behind.
    notRecoverable: [...each.values()].flatMap(({ g, works }) => works.map((w) => workView(g, w)).filter((w) => w.word)),
    choices: [...each.values()].filter(({ g }) => may(g, billPrepare)).map(({ g, works, parts }) => choicesOf(g, works, parts)),
  };
}
export const routes = [
  ["get", "/bill/extra-items", homeView, listExtras],
  ["post", "/bill/extra-items", billPrepare, saveExtraItem, 201],
  ["put", "/bill/extra-items/:id", billPrepare, saveExtraItem],
  ["post", "/bill/extra-items/:id/submit", billPrepare, way.submit],
  ["post", "/bill/extra-items/:id/send", billSubmit, way.send],
  ["post", "/bill/extra-items/:id/answer", certificationRecord, way.answer],
  ["put", "/bill/extra-items/:id/work-order", billPrepare, linkWork],
];
