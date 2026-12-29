import { randomUUID } from "node:crypto";
import { isDeepStrictEqual as equal } from "node:util";
import { audit } from "../../platform/audit/index.js";
import { can } from "../../platform/authz/index.js";
import { emit } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { files } from "../core/files/service.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { registrationPartner, registrationDecision } from "../mdm/catalog.js";
import { takeRegistration } from "../mdm/partnerMaster.js";
import { atomic, store, today, instant } from "../updates/store.js";
import { subRegType, subcontractorView } from "../../../shared/subcontracts.js";
import {
  missing,
  registerRight,
  registrationFlag,
  registerPath,
} from "../../../shared/registration.js";
import { ctrScope, nextNumber } from "./service.js";
import {
  fromMaster,
  hideNumber,
  keepNumber,
  panFault,
  waitsOnMaster,
} from "./partnerForm.js";
import { settingOf } from "./values.js";
import { tdsOf } from "./taxLines.js";
import {
  application,
  columns,
  documents,
  duplicate,
  firms,
  fullAccess,
  masked,
  normalize,
  openRequest,
  persist,
  readForm,
  requests,
  rulesOf,
  writeForm,
} from "./registrationFields.js";
import {
  eligibility,
  holdReasons,
  reviewFirm,
  validUntil,
} from "./registrationLife.js";

const record = (deps, actor, id, right, p) => {
  const r = store(deps, actor).find(firms, id);
  check(r, 404, "Registration not found");
  const g = ctrScope(deps, actor, p || r.project_id, right, registrationFlag);
  check(
    JSON.parse(r.projects).includes(g.projectId) &&
      (right !== registerRight || r.project_id === g.projectId),
    403,
    "Project access required",
  );
  return { ...g, r };
};
const editable = (a, q) =>
  q && q.created_by === a.userId && ["DRAFT", "RETURNED"].includes(q.state);
const secure = (d) =>
  ["panCard", "gst", "cheque", "lower", "udyam"].includes(d.type);
export const fileRule = (deps, privateFile) => (a, id) => {
  const s = store(deps, a),
    r = s.find(firms, id);
  if (!r) return;
  const p = r.project_id;
  return {
    projectId: p,
    canView:
      isEnabled(deps.db, registrationFlag, deps.config.mode, a.companyId) &&
      can(a, subcontractorView, { projectId: p }) &&
      (!privateFile || fullAccess(a, p)),
    canAttach:
      can(a, registerRight, { projectId: p }) &&
      !!editable(a, openRequest(s, id)),
    canRemove: false,
  };
};
function linkProof(g, id, f) {
  const { s, projectId: p, actor, deps } = g;
  for (const d of documents(s, p, f, today(deps))) {
    if (!d.fileId) continue;
    const file = s.find("core_files", d.fileId);
    check(
      file &&
        file.project_id === p &&
        /^(image\/|application\/pdf$)/.test(file.mime),
      422,
      "Choose a photo or PDF for " + d.label,
    );
    const entityType = secure(d) ? "ctr_private_proof" : firms;
    const link = s.one(
      "SELECT * FROM core_record_files WHERE company_id=? AND file_id=? AND deleted_at IS NULL",
      s.c,
      d.fileId,
    );
    if (link)
      check(
        link.entity_id === id &&
          link.entity_type === entityType &&
          link.kind === d.key,
        422,
        "Choose a separate document for " + d.label,
      );
    else
      files(deps).attach(
        actor,
        { entityType, entityId: id, kind: d.key, fileId: d.fileId },
        randomUUID(),
      );
  }
}
export function publish(g, r, q, day) {
  const { s } = g,
    f = readForm(s, q.proposal),
    meta = JSON.parse(r.categories);
  const validTo =
    q.kind === "CHANGE"
      ? meta.validTo
      : validUntil(day, settingOf(s, r.project_id, "ctr.sub.renew_months"));
  persist(
    g,
    firms,
    {
      ...columns(f),
      state: "APPROVED",
      approved_on: q.kind === "CHANGE" ? r.approved_on : day,
      categories: JSON.stringify({
        ...meta,
        class: f.class,
        requestId: q.id,
        validTo,
      }),
    },
    r,
  );
  const old = s.all(
    "SELECT * FROM ctr_subcontractor_docs WHERE company_id=? AND subcontractor_id=? AND deleted_at IS NULL",
    s.c,
    r.id,
  );
  const docs = documents(s, r.project_id, f, day).filter((d) => d.fileId);
  for (const previous of old)
    if (!docs.some((d) => d.key === previous.kind))
      s.save(
        "ctr_subcontractor_docs",
        { deleted_at: instant(g.deps) },
        previous,
      );
  for (const d of docs)
    s.save(
      "ctr_subcontractor_docs",
      {
        project_id: r.project_id,
        subcontractor_id: r.id,
        kind: d.key,
        valid_to: d.validTo || null,
        file_id: d.fileId,
      },
      old.find((x) => x.kind === d.key),
    );
  takeRegistration(g.deps, g.actor, {
    partnerId: r.partner_id,
    reference: r.reference,
    day,
    form: f,
  });
}
const result = (s, id) => {
  const r = s.find(firms, id),
    q = openRequest(s, id);
  return {
    id,
    reference: r.reference,
    requestId: q?.id,
    version: q?.version,
    state: q?.state || r.state,
  };
};
export function start(deps, actor, b, key) {
  return atomic(deps.db, () => {
    const g = ctrScope(
        deps,
        actor,
        b.projectId,
        registerRight,
        registrationFlag,
      ),
      { s, projectId: p } = g;
    // What the partner master knows is not typed again.
    const known = b.partner ? fromMaster(s, b.partner) : {},
      given = Object.fromEntries(
        Object.entries(keepNumber(b.fields ?? b, known)).filter(
          ([, v]) => v != null && v !== "" && !(Array.isArray(v) && !v.length),
        ),
      ),
      f = normalize(g, { ...known, ...given }, undefined, b.partner),
      reference = nextNumber(g, "SCR", key);
    if (b.partner)
      check(
        valid(b.partner) &&
          s.one(
            "SELECT id FROM mdm_catalog WHERE company_id=? AND page='partners' AND code=? AND state='APPROVED' AND deleted_at IS NULL",
            s.c,
            b.partner,
          ),
        422,
        "Choose a subcontractor partner",
      );
    const partner = registrationPartner(s, p, b.partner || reference, f.name);
    if (b.partner) f.name = partner.name;
    const id = persist(g, firms, {
      ...columns(f),
      reference,
      project_id: p,
      partner_id: partner.id,
      state: "DRAFT",
    });
    persist(
      g,
      requests,
      {
        project_id: p,
        subcontractor_id: id,
        kind: "INITIAL",
        proposal: writeForm(s, f),
      },
      null,
      id,
    );
    linkProof(g, id, f);
    return result(s, id);
  });
}
const simpleKeys =
  "address city pin state siteAddress site owner accounts trades regions manpower machines turnover works reference1 reference2 workload workloadPaise".split(
    " ",
  );
const short = (s, q) => {
  if (q.kind !== "CHANGE" || !q.prior_id) return false;
  const before = readForm(s, s.find(requests, q.prior_id).proposal),
    after = readForm(s, q.proposal);
  for (const fields of [before, after])
    for (const k of Object.keys(fields.documents || {}))
      if (/^completion\d+$/.test(k)) delete fields.documents[k];
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].every(
    (k) => simpleKeys.includes(k) || equal(before[k], after[k]),
  );
};
export function edit(deps, actor, id, b, change = false) {
  return atomic(deps.db, () => {
    const g = record(deps, actor, id, registerRight),
      { r, s, projectId: p } = g,
      q = openRequest(s, id),
      meta = JSON.parse(r.categories);
    if (change) {
      check(
        !q && r.state === "APPROVED",
        422,
        "An approved registration without a pending change is required",
      );
      check(!b.kind || ["CHANGE", "BLACKLIST"].includes(b.kind));
    } else {
      check(
        editable(actor, q),
        403,
        "Only the maker may edit a draft or sent back request",
      );
      check(q.version === b.version, 409, "Registration changed. Reopen it");
    }
    const kind = change ? b.kind || "CHANGE" : q.kind,
      reason = b.reason ?? q?.reason ?? null;
    check(!reason || valid(reason));
    if (kind === "BLACKLIST")
      check(valid(reason), 422, "Give a blacklist reason");
    const prior = change ? application(s, r) : readForm(s, q.proposal);
    const f =
      kind === "BLACKLIST"
        ? prior
        : normalize(
            g,
            { ...prior, ...keepNumber(b.fields ?? b, prior) },
            id,
          );
    check(
      !change || kind === "BLACKLIST" || !waitsOnMaster(s, r.partner_id),
      422,
      "A change of this partner waits on the partner master: " +
        waitsOnMaster(s, r.partner_id),
    );
    if (change && kind === "CHANGE")
      check(!equal(f, prior), 422, "Enter the change");
    const key = persist(
      g,
      requests,
      {
        project_id: p,
        subcontractor_id: id,
        kind,
        reason,
        proposal: writeForm(s, f),
        prior_id: meta.requestId || null,
      },
      q,
    );
    if (kind === "INITIAL") {
      persist(g, firms, columns(f), r);
      const partner = s.find("mdm_catalog", r.partner_id);
      if (partner.state === "DRAFT" && partner.name !== f.name)
        registrationDecision(s, partner, q, f, "DRAFT", null);
    }
    linkProof(g, id, f);
    if (
      q?.state === "RETURNED" &&
      s.one(
        "SELECT id FROM wf_instances WHERE doc_id=? AND definition_id='CTR_SUB_CHANGE:1'",
        key,
      )
    )
      check(
        short(s, s.find(requests, key)),
        422,
        "Submit sensitive changes separately for full review",
      );
    return result(s, id);
  });
}
function verify(g, q) {
  const { s, projectId: p } = g,
    f = readForm(s, q.proposal);
  if (q.kind !== "BLACKLIST") {
    const conflicts = duplicate(s, f, q.subcontractor_id);
    check(!conflicts, 422, conflicts);
    const gaps = missing(f, rulesOf(s, p)).flat(),
      firm = s.find(firms, q.subcontractor_id),
      now = q.kind === "INITIAL" ? {} : application(s, firm);
    // Numbers that stood before the partner master came stay as they are.
    if (now.pan !== f.pan || !equal(now.gst, f.gst))
      check(!panFault(f), 422, panFault(f));
    if (q.kind === "RENEWAL")
      for (const d of documents(s, p, f, today(g.deps)))
        if (d.required && d.status === "Expired")
          gaps.push(d.label + " expired");
    check(!gaps.length, 422, gaps.join(" · "));
    for (const r of f.rates)
      check(
        r.item && r.trade && r.unit && r.ratePaise && r.validTo,
        422,
        "Complete the indicative rate card",
      );
    linkProof(g, q.subcontractor_id, f);
  }
  return { director: f.class === "A" || q.kind === "BLACKLIST" };
}
export function submit(deps, actor, id, key) {
  return atomic(deps.db, () => {
    const g = record(deps, actor, id, registerRight),
      { s, r } = g,
      q = openRequest(s, id);
    check(editable(actor, q), 403, "Only the maker may submit");
    const wf = workflow(deps),
      doc = { docType: subRegType, docId: q.id };
    if (q.state === "RETURNED")
      wf.transition(
        actor,
        wf.protocol(actor, doc).instanceId,
        "resubmit",
        {},
        key + ":return",
      );
    else
      wf.submit(
        actor,
        { ...doc, docNo: r.reference, projectId: r.project_id, amount: 0 },
        key + ":submit",
      );
    return result(s, id);
  });
}
function context(deps, a, p, id) {
  const q = store(deps, a).find(requests, id);
  check(editable(a, q) && p === q.project_id, 403, "Maker required");
  return verify(record(deps, a, q.subcontractor_id, registerRight), q);
}
export const registrationResolver = (deps) => ({
  chain(input) {
    const q = deps.db
      .prepare("SELECT * FROM ctr_subcontractor_requests WHERE id=?")
      .get(input.docId);
    return q && short(store(deps, { companyId: q.company_id }), q)
      ? "CTR_SUB_CHANGE"
      : subRegType;
  },
  submitContext: (a, p, id) => context(deps, a, p, id),
  resubmitContext: (a, d) => context(deps, a, d.project_id, d.doc_id),
  canView(a, id, projectId) {
    const q = store(deps, a).find(requests, id);
    return (
      q?.project_id === projectId &&
      can(a, subcontractorView, { projectId }) &&
      isEnabled(deps.db, registrationFlag, deps.config.mode, a.companyId)
    );
  },
  card(d) {
    const s = store(deps, { companyId: d.company_id }),
      q = s.find(requests, d.doc_id);
    return {
      vendor: JSON.parse(q.proposal).name,
      link:
        registerPath + "/" + q.subcontractor_id + "?project=" + d.project_id,
    };
  },
  details(d) {
    const q = store(deps, { companyId: d.company_id }).find(requests, d.doc_id),
      f = JSON.parse(q.proposal);
    return {
      registration: [f.name, f.constitution, f.class, q.kind, q.reason],
      trades: f.trades,
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      q = s.find(requests, d.doc_id),
      r = s.find(firms, q.subcontractor_id),
      p = q.project_id,
      g = { s, actor, deps, projectId: p };
    const f = readForm(s, q.proposal),
      state = d.status,
      approved = state === "APPROVED",
      initial = q.kind === "INITIAL",
      bankChanged =
        initial ||
        !!s.one(
          "SELECT 1 FROM mdm_catalog WHERE company_id=? AND page='approvals' AND code=? AND deleted_at IS NULL",
          s.c,
          "BANK-" + q.id,
        ) ||
        ["bank", "accountNumber", "accountName", "ifsc", "branch"].some(
          (k) => application(s, r)[k] !== f[k],
        );
    if (approved && q.kind !== "BLACKLIST") verify(g, q);
    const checks = bankChanged
      ? s
          .all(
            "SELECT created_by FROM wf_history WHERE instance_id=? AND cycle=? AND seq IN (1,2) AND action='approve' ORDER BY seq",
            d.id,
            d.cycle,
          )
          .map((x) => x.created_by)
      : null;
    if (initial || bankChanged || (approved && q.kind !== "BLACKLIST"))
      registrationDecision(
        s,
        s.find("mdm_catalog", r.partner_id),
        q,
        f,
        state,
        checks,
      );
    if (state !== q.state) persist(g, requests, { state }, q);
    if (approved) {
      if (q.kind === "BLACKLIST")
        persist(g, firms, { state: "BLACKLISTED" }, r);
      else {
        publish(g, r, q, today(deps));
        emit(deps, actor, "ctr.subcontractor.approved", {
          projectId: p,
          docNo: r.reference,
          id: r.id,
          requestId: q.id,
        });
      }
      s.finish(q.id);
    } else if (initial && state !== r.state) persist(g, firms, { state }, r);
    reviewFirm(g, s.find(firms, r.id));
  },
});
export function checkDuplicate(deps, a, b) {
  const { s } = ctrScope(deps, a, b.projectId, registerRight, registrationFlag);
  if (b.id) record(deps, a, b.id, registerRight);
  check(
    [b.pan, b.gstin, b.accountNumber].every(
      (v) => v == null || typeof v === "string",
    ),
  );
  return {
    warning: duplicate(
      s,
      {
        pan: b.pan?.trim().toUpperCase(),
        gst: [{ gstin: b.gstin?.trim().toUpperCase() }],
        accountNumber: b.accountNumber?.trim(),
      },
      b.id,
    ),
  };
}
export function detail(deps, a, id, project) {
  const {
    s,
    r,
    projectId: p,
  } = record(deps, a, id, subcontractorView, project);
  const day = today(deps),
    f = application(s, r),
    meta = JSON.parse(r.categories),
    full = fullAccess(a, p);
  if (full)
    audit(deps.db)(a, {
      entity: firms,
      entityId: id,
      action: "read",
      after: { event: "Viewed registration numbers", projectId: p },
    });
  const show = (v) => (full ? hideNumber(a, p, v) : masked(v));
  const history = s.all(
    "SELECT * FROM ctr_subcontractor_requests WHERE company_id=? AND subcontractor_id=? AND deleted_at IS NULL ORDER BY created_at DESC",
    s.c,
    id,
  );
  const current =
    openRequest(s, id) ||
    history.find((q) => q.id === meta.requestId) ||
    history[0];
  const fields = current ? readForm(s, current.proposal) : f;
  const request = current && { docType: subRegType, docId: current.id };
  const protocol =
    current &&
    current.state !== "DRAFT" &&
    s.one(
      "SELECT id FROM wf_instances WHERE doc_type=? AND doc_id=?",
      subRegType,
      current.id,
    ) &&
    can(a, "workflow.protocol.view", { projectId: r.project_id }) &&
    can(a, subcontractorView, { projectId: r.project_id })
      ? workflow(deps).protocol(a, request)
      : null;
  const proofs = (v) =>
    documents(s, p, v, day).map((d) => ({
      ...d,
      ...(d.fileId &&
        (!secure(d) || full) &&
        can(a, "core.file.view", { projectId: r.project_id }) &&
        can(a, subcontractorView, { projectId: r.project_id }) && {
          url: files(deps).get(a, d.fileId).downloadUrl,
        }),
    }));
  const allowed =
    can(a, registerRight, { projectId: r.project_id }) && p === r.project_id;
  const comparison = history.find((q) => q.comparison_no);
  return {
    id,
    reference: r.reference,
    project: p,
    fields: show(f),
    state: r.state,
    validTo: meta.validTo,
    request,
    protocol,
    version: current?.version,
    requestState: current?.state,
    kind: current?.kind,
    reason: current?.reason,
    canEdit: allowed && !!editable(a, current),
    canChange: allowed && r.state === "APPROVED" && !openRequest(s, id),
    tds: tdsOf(s, p, r, day),
    proposedTds: tdsOf(s, p, { id, ...columns(fields) }, day),
    hold: holdReasons(s, r, day),
    documents: proofs(f),
    proposedDocuments: proofs(fields),
    comparison: comparison && {
      reference: comparison.comparison_no,
      word: eligibility(s, r, p, day, "comparison")
        ? "Waiting for registration"
        : "Ready to send",
    },
    proposed: show(fields),
    gstTreatment:
      f.gstStatus === "REGISTERED"
        ? "Regular GST"
        : settingOf(s, p, "ctr.tax.unregistered_rcm")
          ? "Reverse charge setting enabled"
          : "No GST on work orders or bills",
    history: history.map((q) => ({
      id: q.id,
      kind: q.kind,
      state: q.state,
      reason: q.reason,
      at: q.updated_at,
      by: s.find("iam_users", q.created_by)?.name,
      before: q.prior_id
        ? show(readForm(s, s.find(requests, q.prior_id).proposal))
        : null,
      after: show(readForm(s, q.proposal)),
    })),
  };
}
