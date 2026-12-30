import {maySeeMaterial} from "./materialAccess.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  acknowledgeHours,
  issueCreate,
  issueEntity,
  issueFlag as flag,
  issueKinds,
  issueKindWord,
  issuePhotos,
  issuesPath,
  issueStates,
  issueType,
  requisitionsPath,
  returnConditions,
  returnCreate,
  returnEntity,
  returnPhotos,
  returnsPath,
  returnStates,
  storesHome,
  storesReport,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { instant, store, today } from "../updates/store.js";
import { acknowledgement, mayKeep } from "./acknowledge.js";
import { chooseProject, invScope } from "./service.js";
import { pageOf } from "./requisitions.js";
import { weekOf } from "./uses.js";
// What an issue slip and a return note say, on the screen and in a list.
export const issueLines = (s, slipId) =>
  s.all(
    "SELECT * FROM inv_issues WHERE company_id=? AND slip_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    s.c,
    slipId,
  );
export const usesOf = (s, lineId) =>
  s.all(
    "SELECT * FROM inv_stock_uses WHERE company_id=? AND line_id=? AND deleted_at IS NULL ORDER BY rowid",
    s.c,
    lineId,
  );
const scopeOf = (table, word) =>
  function (deps, actor, id, right = storesHome) {
    check(actor?.userId, 401, "Sign in required");
    const row = store(deps, actor).one(
      `SELECT * FROM ${table} WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL`,
      actor.companyId,
      String(id),
      String(id),
    );
    check(row, 404, word + " unavailable");
    const viaOrder = right===storesHome && !can(actor,storesHome,{projectId:row.project_id}) && maySeeMaterial(deps,actor,row.project_id,table==="inv_returns"?{returnId:row.id}:{issueId:row.id});
    return { g: invScope(deps, actor, row.project_id, viaOrder?"ctr.matrecon.view":right, flag), row };
  };
const slipScope = scopeOf("inv_issue_slips", "Issue");
export const issueScope = (...args) => {
  const { g, row } = slipScope(...args);
  return { g, slip: row };
};
export const returnScope = scopeOf("inv_returns", "Return");
export const partner = (s, projectId, id) => {
  const p = id && s.find("mdm_catalog", String(id));
  return p?.page === "partners" &&
    p.project_id === projectId &&
    JSON.parse(p.details).kind === "Subcontractor"
    ? p
    : null;
};
export const photosOf = (g, id, entity = issueEntity) =>
  isEnabled(g.deps.db, "ff.core.files", g.deps.config.mode, g.s.c)
    ? files(g.deps)
        .listFiles(g.actor, entity, id)
        .map((f) => ({
          id: f.id,
          ...g.s.one('SELECT lat,lng,taken_at takenAt FROM core_file_meta WHERE company_id=? AND file_id=?',g.s.c,f.id),
          purpose: g.s.one(
            "SELECT purpose FROM core_file_meta WHERE company_id=? AND file_id=?",
            g.s.c,
            f.id,
          )?.purpose,
          by: f.uploadedBy,
          at: f.received_at,
          previewUrl: f.previewUrl,
          downloadUrl: f.downloadUrl,
        }))
    : [];
const hoursSince = (g, at) =>
  Math.floor((Date.parse(instant(g.deps)) - Date.parse(at)) / 3600000);
const daysPast = (due, day) =>
  Math.round((Date.parse(day) - Date.parse(due)) / 86400000);
// How long the receiver has not confirmed. After a day it is the Project
// Manager's matter.
export function waitWords(g, row) {
  if (!row.posted_at || row.acknowledged_at) return null;
  const hours = hoursSince(g, row.posted_at);
  return hours >= acknowledgeHours
    ? "Receipt not signed"
    : `Waiting for acknowledgement ${hours} ${hours === 1 ? "hour" : "hours"}`;
}
// Where the material went, in a name and its detail.
export function receiverOf(s, slip) {
  const who =
    slip.receiver_name ?? s.person(slip.issued_to)?.name ?? "Not written";
  if (slip.kind === "PLANT")
    return { name: s.find("rmc_plants", slip.plant_id).name, who };
  if (slip.kind === "MACHINE") {
    const m = s.find("plant_machines", slip.machine_id);
    return { name: m.site_tag + " · " + m.name, who };
  }
  if (slip.kind === "SUBCON")
    return { name: s.find("mdm_catalog", slip.subcontractor_id).name, who };
  return {
    name:
      s.one(
        "SELECT name FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        s.c,
        slip.project_id,
        slip.wbs_code,
      )?.name ?? "Several works",
    who,
  };
}
export const returnsOf = (s, issueLineId) =>
  s.all(
    `SELECT l.*,d.reference,d.state,d.day FROM inv_return_lines l JOIN inv_returns d ON d.id=l.return_id
     WHERE l.company_id=? AND l.issue_line_id=? AND l.deleted_at IS NULL AND d.deleted_at IS NULL ORDER BY d.reference`,
    s.c,
    issueLineId,
  );
// What of a line may still come back: issued, less what came back and what is
// on its way through a check.
export const openToReturn = (s, line) =>
  line.quantity_milli -
  line.returned_milli -
  returnsOf(s, line.id)
    .filter((r) => ["SUBMITTED", "RETURNED"].includes(r.state))
    .reduce((n, r) => n + r.quantity_milli, 0);
export const protocolOf = (g, docType, id) =>
  g.s.one(
    "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    g.s.c,
    docType,
    id,
  )
    ? workflow(g.deps).protocol(g.actor, { docType, docId: id })
    : null;
function lineRead(g, l, slip, values) {
  const { s } = g,
    item = s.find("mdm_items", l.item_id),
    uses = usesOf(s, l.id),
    day = today(g.deps),
    out = l.quantity_milli - l.returned_milli;
  const received = uses
    .filter((u) => u.grn_line_id)
    .map((u) => {
      const r = s.find("inv_grn_lines", u.grn_line_id);
      return { ...r, grn: s.find("inv_grns", r.grn_id) };
    });
  return {
    id: l.id,
    itemId: l.item_id,
    item: item.name,
    itemCode: item.code,
    unit: l.unit,
    store: s.find("inv_stores", l.inv_store_id).name,
    quantityMilli: l.quantity_milli,
    returnedMilli: l.returned_milli,
    wbsCode: l.wbs_code,
    costCode: l.cost_code,
    ...(values && {
      ratePaise: l.rate_paise,
      valuePaise: l.value_paise,
    }),
    ...(slip.kind === "SUBCON" && {
      recoveryPaise: values ? l.recovery_paise : null,
      returnable: !!l.returnable,
      dueOn: l.due_on,
      dueWords: !l.returnable
        ? null
        : !out
          ? "Back"
          : l.due_on < day
            ? `Overdue ${daysPast(l.due_on, day)} ${daysPast(l.due_on, day) === 1 ? "day" : "days"}`
            : "Out",
    }),
    lots: uses
      .filter((u) => u.lot_id)
      .map((u) => {
        const t = s.find("inv_lots", u.lot_id);
        return {
          madeOn: t.made_on,
          week: weekOf(t.made_on),
          quantityMilli: u.quantity_milli,
        };
      }),
    // The words of the receipt go with the material.
    words: [
      received.some(
        (r) => r.grn.kind === "AWAITED" && r.linked_milli < r.accepted_milli,
      ) && "PO awaited",
      l.quality_state === "NO_REPORT" && "No test report",
    ].filter(Boolean),
    canReturnMilli: slip.state === "POSTED" ? openToReturn(s, l) : 0,
    returns: returnsOf(s, l.id).map((r) => ({
      id: r.return_id,
      reference: r.reference,
      quantityMilli: r.quantity_milli,
      condition: returnConditions[r.condition],
      state: r.state,
      label: returnStates[r.state],
      on: r.day,
    })),
  };
}
export function issueLabel(g, slip) {
  if (slip.state !== "POSTED") return issueStates[slip.state];
  return slip.acknowledged_at ? "Acknowledged" : waitWords(g, slip);
}
function assignmentFor(g,slip){
 const {s,projectId,actor,deps}=g;
 if(slip.kind!=="WBS"||slip.state!=="POSTED"||!isEnabled(deps.db,"ff.ctr.p1712",deps.config.mode,s.c)||!can(actor,"ctr.matrecon.view",{projectId}))return null;
 const k=s.one("SELECT k.acknowledged_at,o.reference,m.name FROM ctr_material_links k JOIN ctr_work_orders o ON o.id=k.work_order_id JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog m ON m.id=f.partner_id WHERE k.company_id=? AND k.slip_id=? AND k.deleted_at IS NULL",s.c,slip.id);
 if(k?.acknowledged_at)return {firm:k.name};
 if(mayKeep(g))return {pending:!!k};
 return k&&actor.roles.some(r=>r.code==="PM"&&(!r.projectId||r.projectId===projectId))?{approve:true,order:k.reference+" · "+k.name}:null;
}
export function oneIssue(deps, actor, id) {
  const { g, slip } = issueScope(deps, actor, id),
    { s } = g,
    may = (right) => can(actor, right, { projectId: g.projectId }),
    values = may(storesReport),
    place = s.find("inv_stores", slip.store_id),
    lines = issueLines(s, slip.id).map((l) => lineRead(g, l, slip, values)),
    protocol = protocolOf(g, issueType, slip.id),
    waiting = slip.state === "POSTED" && !slip.acknowledged_at,
    req =
      slip.requisition_id && s.find("inv_requisitions", slip.requisition_id);
  return {
    id: slip.id,
    reference: slip.reference,
    project: slip.project_id,
    kind: slip.kind,
    kindLabel: issueKindWord(slip.kind, slip.purpose),
    assignment:assignmentFor(g,slip),
    store: { id: place.id, code: place.code, name: place.name },
    issuedOn: slip.day,
    issuedAt: slip.posted_at,
    issuedBy: s.person(slip.created_by)?.name ?? null,
    to: receiverOf(s, slip),
    wbsCode: slip.wbs_code,
    note: slip.note,
    machine: slip.machine_id && {
      name: s.find("plant_machines", slip.machine_id).name,
      tag: s.find("plant_machines", slip.machine_id).site_tag,
      meterMilli: slip.meter_milli,
      operator: slip.operator_name,
    },
    recoveryWords:
      slip.kind === "SUBCON"
        ? "Recovered on the subcontractor's bill (Step 17)"
        : null,
    state: slip.state,
    label: issueLabel(g, slip),
    amountPaise: values ? slip.amount_paise : null,
    requisition: req && { id: req.id, reference: req.reference },
    lines,
    acknowledgement: acknowledgement(s, slip),
    canAcknowledge: waiting && slip.issued_to === s.me,
    // The Storekeeper types the code of the receiver, or keeps the signed slip.
    canSign: waiting && mayKeep(g),
    codeSent: !!slip.code_hash && slip.code_until > instant(deps),
    byCode: !!slip.receiver_name,
    canHandOver: slip.state === "APPROVED" && slip.created_by === s.me,
    canReturn:
      lines.some((l) => l.canReturnMilli > 0) &&
      (slip.kind === "SUBCON" || assignmentFor(g,slip)?.firm ? mayKeep(g) : may(returnCreate)),
    sent: !!protocol,
    waitingWith: protocol?.waitingWith ?? null,
    photos: photosOf(g, slip.id),
  };
}
// ---------- documents ----------
const photoDocuments = (photos, labels) =>
  photos.map((p) => ({
    kind: "PHOTO",
    id: p.id,
    title: labels[p.purpose] ?? "Photo",
    at: p.takenAt||p.at,lat:p.lat,lng:p.lng,
    by: p.by,
    open: p.previewUrl,
    print: p.downloadUrl,
  }));
const receiptDocument = (row, said, photos) => {
  const paper = photos.find((p) => p.purpose === "SIGNED_SLIP");
  return row.acknowledged_at
    ? [
        {
          kind: "RECEIPT",
          id: row.id,
          title: "Receipt",
          at: said.at,
          by: said.name,
          mobile: said.mobile,
          how: said.how,
          open: paper?.previewUrl ?? null,
          print: paper?.downloadUrl ?? null,
        },
      ]
    : [];
};
const link = (path, id, project) =>
  path + "?" + new URLSearchParams({ project, id });
const slipDocument = (kind, title, path, row) => ({
  kind,
  id: row.id,
  title,
  reference: row.reference,
  at: row.posted_at ?? row.created_at,
  open: link(path, row.id, row.project_id),
  print: `/api/v1${path}/${encodeURIComponent(row.id)}/print`,
});
export function issueDocuments(deps, actor, id) {
  const { g, slip } = issueScope(deps, actor, id),
    { s } = g,
    materialLink=s.one("SELECT k.*,m.name firm FROM ctr_material_links k JOIN ctr_work_orders o ON o.id=k.work_order_id JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog m ON m.id=f.partner_id WHERE k.company_id=? AND k.slip_id=? AND k.acknowledged_at IS NOT NULL AND k.deleted_at IS NULL",s.c,slip.id),
    gate=slip.gate_pass_id&&s.find("inv_gate_passes",slip.gate_pass_id),
    photos = photosOf(g, slip.id),
    req =
      slip.requisition_id && s.find("inv_requisitions", slip.requisition_id),
    back = new Map(
      issueLines(s, slip.id)
        .flatMap((l) => returnsOf(s, l.id))
        .map((r) => [r.return_id, s.find("inv_returns", r.return_id)]),
    );
  return {
    id: slip.id,
    reference: slip.reference,
    rows: [
      ...(slip.state === "POSTED"
        ? [slipDocument("SLIP", "Slip", issuesPath, slip)]
        : []),
      ...receiptDocument(slip, acknowledgement(s, slip), photos),
      ...(materialLink?[{kind:"CONFIRMATION",id:materialLink.id,title:"Received by "+materialLink.firm,by:materialLink.acknowledged_name,how:materialLink.acknowledged_how,at:materialLink.acknowledged_at,mobile:materialLink.receiver_last4?"******"+materialLink.receiver_last4:null}]:[]),
      ...(gate?[slipDocument("GATE_PASS","Gate pass","/inv/gate-passes",gate)]:[]),
      ...photoDocuments(photos, issuePhotos),
      ...(req
        ? [
            {
              kind: "REQUISITION",
              id: req.id,
              title: "Requisition",
              reference: req.reference,
              lines:s.all("SELECT l.wbs_code wbs,l.quantity_milli quantity,l.unit,i.name FROM inv_requisition_lines l JOIN mdm_items i ON i.id=l.item_id WHERE l.company_id=? AND l.requisition_id=? AND l.id IN (SELECT requisition_line_id FROM inv_issues WHERE slip_id=?)",s.c,req.id,slip.id),
              at: req.created_at,
              open: link(requisitionsPath, req.id, req.project_id),
              print: null,
            },
          ]
        : []),
      ...[...back.values()].map((r) =>
        slipDocument("RETURN_NOTE", "Return note", returnsPath, r),
      ),
    ],
  };
}
export function returnDocuments(deps, actor, id) {
  const { g, row } = returnScope(deps, actor, id),
    { s } = g,
    photos = photosOf(g, row.id, returnEntity),
    slip = s.find("inv_issue_slips", row.slip_id);
  return {
    id: row.id,
    reference: row.reference,
    rows: [
      slipDocument("RETURN_NOTE", "Return note", returnsPath, row),
      ...receiptDocument(row, acknowledgement(s, row), photos),
      ...photoDocuments(photos, returnPhotos),
      slipDocument("SLIP", "Slip", issuesPath, slip),
    ],
  };
}
// ---------- lists ----------
function choice(deps, actor, query) {
  const { projectId = "all", from = "", to = "" } = query,
    { projects } = chooseProject(deps, actor, projectId, storesHome),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    );
  check(chosen.length, 403, "Stores access denied");
  for (const { code } of chosen) invScope(deps, actor, code, storesHome, flag);
  check(
    [from, to].every((d) => !d || date(d)) && (!from || !to || from <= to),
    422,
    "Check the dates",
  );
  return {
    s: store(deps, actor),
    projects,
    chosen,
    codes: chosen.map((p) => p.code),
    paging: pageOf(query),
  };
}
const storesIn = (s, codes) =>
  s
    .all(
      `SELECT id,project_id,name,kind FROM inv_stores WHERE company_id=? AND project_id IN (${codes.map(() => "?")}) AND deleted_at IS NULL ORDER BY code`,
      s.c,
      ...codes,
    )
    .map((r) => ({
      id: r.id,
      project: r.project_id,
      name: r.name,
      kind: r.kind,
    }));
const countOf = (rows) => Object.fromEntries(rows.map((r) => [r.k, r.n]));
// The register pages in the database.
export function listIssues(deps, actor, query = {}) {
  const { s, projects, chosen, codes, paging } = choice(deps, actor, query),
    { storeId, kind, plantId, machineId, subcontractorId, from, to } = query;
  check(!kind || Object.hasOwn(issueKinds, kind), 422, "Check the kind");
  const where = [
      ["d.store_id=?", storeId],
      ["d.plant_id=?", plantId],
      ["d.machine_id=?", machineId],
      ["d.subcontractor_id=?", subcontractorId],
      ["d.day>=?", from],
      ["d.day<=?", to],
    ].filter(([, v]) => v),
    base = `FROM inv_issue_slips d WHERE d.company_id=? AND d.project_id IN (${codes.map(() => "?")}) AND d.deleted_at IS NULL${where.map(([sql]) => " AND " + sql).join("")}`,
    args = [s.c, ...codes, ...where.map(([, v]) => String(v))],
    counts = countOf(
      s.all(
        `SELECT d.kind AS k,count(*) AS n ${base} GROUP BY d.kind`,
        ...args,
      ),
    ),
    total = kind
      ? (counts[kind] ?? 0)
      : Object.values(counts).reduce((n, x) => n + x, 0);
  const rows = s
    .all(
      `SELECT d.* ${base}${kind ? " AND d.kind=?" : ""} ORDER BY d.day DESC,d.reference DESC LIMIT ? OFFSET ?`,
      ...args,
      ...(kind ? [kind] : []),
      paging.size,
      paging.skip,
    )
    .map((d) => {
      const g = { deps, actor, s, projectId: d.project_id },
        lines = issueLines(s, d.id),
        one = lines.length === 1,
        to = receiverOf(s, d);
      return {
        id: d.id,
        reference: d.reference,
        project: d.project_id,
        issuedOn: d.day,
        kind: d.kind,
        kindLabel: issueKindWord(d.kind, d.purpose),
        store: s.find("inv_stores", d.store_id).name,
        to: to.name,
        receiver: to.who,
        item:
          s.find("mdm_items", lines[0].item_id).name +
          (one ? "" : " + " + (lines.length - 1)),
        quantityMilli: one ? lines[0].quantity_milli : null,
        returnedMilli: one ? lines[0].returned_milli : 0,
        unit: one ? lines[0].unit : null,
        valuePaise: can(actor, storesReport, { projectId: d.project_id })
          ? d.amount_paise
          : null,
        wbsCode: d.wbs_code,
        state: d.state,
        label: issueLabel(g, d),
      };
    });
  return {
    projects,
    canCreate: chosen
      .filter((p) => can(actor, issueCreate, { projectId: p.code }))
      .map((p) => p.code),
    stores: storesIn(s, codes),
    counts,
    rows,
    page: { page: paging.page, size: paging.size, total },
  };
}
export const returnLines = (s, id) =>
  s.all(
    "SELECT * FROM inv_return_lines WHERE company_id=? AND return_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    s.c,
    id,
  );
export function oneReturn(deps, actor, id) {
  const { g, row } = returnScope(deps, actor, id),
    { s } = g,
    values = can(actor, storesReport, { projectId: g.projectId }),
    slip = s.find("inv_issue_slips", row.slip_id),
    protocol = protocolOf(g, "INV_RETURN", row.id),
    subcon = row.subcontractor_id;
  return {
    id: row.id,
    reference: row.reference,
    project: row.project_id,
    store: s.find("inv_stores", row.store_id).name,
    on: row.day,
    by: s.person(row.created_by)?.name ?? null,
    issue: { id: slip.id, reference: slip.reference, kind: slip.kind, purpose: slip.purpose },
    from: receiverOf(s, slip),
    subcontractor: subcon ? s.find("mdm_catalog", subcon).name : null,
    reason: row.reason,
    state: row.state,
    label: returnStates[row.state],
    amountPaise: values ? row.amount_paise : null,
    lines: returnLines(s, row.id).map((l) => {
      const item = s.find("mdm_items", l.item_id),
        issued = s.find("inv_issues", l.issue_line_id);
      return {
        id: l.id,
        issueLineId: l.issue_line_id,
        item: item.name,
        itemCode: item.code,
        unit: l.unit,
        quantityMilli: l.quantity_milli,
        issuedMilli: issued.quantity_milli,
        wbsCode: issued.wbs_code,
        condition: l.condition,
        conditionLabel: returnConditions[l.condition],
        bin: l.bin_id ? s.find("inv_bins", l.bin_id).name : null,
        valuePaise: values ? l.value_paise : null,
      };
    }),
    // Only a subcontractor's person signs for what they gave back.
    acknowledgement: acknowledgement(s, row),
    waitWords: subcon ? waitWords(g, row) : null,
    canSign:
      !!subcon &&
      ["SUBMITTED", "RETURNED", "POSTED"].includes(row.state) &&
      !row.acknowledged_at &&
      mayKeep(g),
    codeSent: !!row.code_hash && row.code_until > instant(deps),
    sent: !!protocol,
    waitingWith: protocol?.waitingWith ?? null,
    photos: photosOf(g, row.id, returnEntity),
  };
}
export function listReturns(deps, actor, query = {}) {
  const { s, projects, chosen, codes, paging } = choice(deps, actor, query),
    { storeId, status, issueId, subcontractorId, from, to } = query;
  check(
    !status || Object.hasOwn(returnStates, status),
    422,
    "Check the status",
  );
  const where = [
      ["r.store_id=?", storeId],
      ["r.slip_id=?", issueId],
      ["r.subcontractor_id=?", subcontractorId],
      ["r.day>=?", from],
      ["r.day<=?", to],
    ].filter(([, v]) => v),
    base = `FROM inv_returns r WHERE r.company_id=? AND r.project_id IN (${codes.map(() => "?")}) AND r.deleted_at IS NULL${where.map(([sql]) => " AND " + sql).join("")}`,
    args = [s.c, ...codes, ...where.map(([, v]) => String(v))],
    counts = countOf(
      s.all(
        `SELECT r.state AS k,count(*) AS n ${base} GROUP BY r.state`,
        ...args,
      ),
    ),
    total = status
      ? (counts[status] ?? 0)
      : Object.values(counts).reduce((n, x) => n + x, 0);
  const rows = s
    .all(
      `SELECT r.* ${base}${status ? " AND r.state=?" : ""} ORDER BY r.day DESC,r.reference DESC LIMIT ? OFFSET ?`,
      ...args,
      ...(status ? [status] : []),
      paging.size,
      paging.skip,
    )
    .map((r) => {
      const lines = returnLines(s, r.id),
        slip = s.find("inv_issue_slips", r.slip_id),
        one = lines.length === 1;
      return {
        id: r.id,
        reference: r.reference,
        project: r.project_id,
        on: r.day,
        issue: slip.reference,
        from: receiverOf(s, slip).name,
        store: s.find("inv_stores", r.store_id).name,
        item:
          s.find("mdm_items", lines[0].item_id).name +
          (one ? "" : " + " + (lines.length - 1)),
        quantityMilli: one ? lines[0].quantity_milli : null,
        unit: one ? lines[0].unit : null,
        condition: [
          ...new Set(lines.map((l) => returnConditions[l.condition])),
        ].join(", "),
        valuePaise: can(actor, storesReport, { projectId: r.project_id })
          ? r.amount_paise
          : null,
        state: r.state,
        label: returnStates[r.state],
      };
    });
  return {
    projects,
    canCreate: chosen
      .filter((p) => can(actor, returnCreate, { projectId: p.code }))
      .map((p) => p.code),
    stores: storesIn(s, codes),
    counts,
    rows,
    page: { page: paging.page, size: paging.size, total },
  };
}
