import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today, instant } from "../updates/store.js";
import { rows, decision, own } from "./provision.js";
import { projectData, saveSetup, validate } from "./setup.js";
import {
  termsOf,
  commercialChecks,
  toClauses,
  fromClauses,
  absent,
} from "../../../client/modules/proj/contractTerms.js";
import {
  pricedStages,
  scheduleTerms,
  stageTree,
  checkSchedule,
} from "../../../client/modules/proj/billingBasis.js";
export const list = (g, t) => rows(g.s, t, g.projectId);
export const permitted = (g, key) =>
  can(g.actor, key, { projectId: g.projectId });
export const flag = (g, key) =>
  isEnabled(g.deps.db, key, g.deps.config.mode, g.s.c);
export function activePack(g) {
  const packs = list(g, "proj_records").filter((r) => r.kind === "PACK");
  // A decision and its predecessor may share a timestamp. Follow the
  // approved amendment chain, ignoring pending and rejected replacements.
  const replaced = new Set(
    packs
      .filter(
        (r) =>
          r.state === "APPROVED" && r.category === "Terms amendment" && r.setup,
      )
      .map((r) => JSON.parse(r.setup).priorPack),
  );
  return (
    packs.findLast((r) => r.state === "APPROVED" && !replaced.has(r.id)) ||
    packs.findLast((r) => r.state === "ACTIVE" || r.state === "DRAFT")
  );
}
export function contractSnapshot(g) {
  if (!flag(g, "ff.ctr.p2101") || !permitted(g, "ctr.contract.view"))
    return null;
  const r = list(g, "ctr_contracts")[0];
  return (
    r && {
      id: r.id,
      packId: r.pack_id,
      fields: JSON.parse(r.fields),
      terms: JSON.parse(r.terms),
    }
  );
}
export function paymentTerms(g, p = projectData(g)) {
  check(p, 404, "Contract not found");
  const pack = activePack(g);
  const clientContract = contractSnapshot(g);
  // The last day that the bank gave since (ERP-140) counts, not the one of the signed terms.
  const given = list(g, "proj_guarantees").find((x) => x.kind === "PERFORMANCE" && x.source === "REGISTER");
  const data = termsOf(
    { ...p, clientContract, ...(given && { contract: { ...p.contract, guaranteeValidTo: given.valid_to } }) },
    null,
    today(g.deps),
  );
  const checks = commercialChecks(data);
  const canEdit =
    permitted(g, "proj.baseline_pack.edit") &&
    (pack?.state === "APPROVED" ||
      (p.approval === "DRAFT" && pack?.created_by === g.s.me));
  const pending = list(g, "proj_records").find(
    (r) =>
      r.category === "Terms amendment" &&
      ["SUBMITTED", "RETURNED"].includes(r.state),
  );
  return {
    ...data,
    checks,
    terms: p.terms,
    version: p.version,
    canEdit,
    canAmend: permitted(g, "proj.project.amend"),
    pack: pack && {
      id: pack.id,
      state: pack.state,
      version: pack.version,
      reference: pack.reference,
    },
    pending: pending?.id,
    canAttach:
      !!pack &&
      canEdit &&
      flag(g, "ff.core.files") &&
      permitted(g, "core.file.attach"),
    guarantees:
      flag(g, "ff.ctr.p2102") && permitted(g, "ctr.bank_guarantee.view")
        ? list(g, "proj_guarantees")
        : null,
  };
}
export function writeClauses(g, id, terms) {
  const existing = list(g, "proj_clauses").filter((r) => r.pack_id === id);
  const clauses = toClauses(terms);
  check(
    clauses.length <= 60 &&
      clauses.every(
        (c) =>
          !c.title.startsWith("Payment stages") || c.summary.length <= 2000,
      ),
    422,
    "Schedule exceeds the clause limit",
  );
  for (const c of clauses) {
    const old = existing.find((r) => r.title === c.title);
    if (old?.summary !== c.summary || old.ref !== c.ref)
      g.s.save(
        "proj_clauses",
        { project_id: g.projectId, pack_id: id, ...c },
        old,
      );
  }
  for (const old of existing)
    if (!clauses.some((c) => c.title === old.title))
      g.s.save("proj_clauses", { deleted_at: instant(g.deps) }, old);
}
export function applyTerms(g, p, terms, packId) {
  const old = list(g, "proj_contracts")[0];
  check(old.version === p.version, 409, "Contract changed");
  saveSetup(g, { ...p, terms }, old, p.lifecycle, p.approval);
  writeClauses(g, packId, terms);
}
export function verifySchedule(g, parts, p) {
  check(
    Array.isArray(parts) &&
      parts.length <= 60 &&
      parts.every(
        (r) =>
          valid(r?.name) &&
          Array.isArray(r.stages) &&
          r.stages.every(
            (s) =>
              valid(s?.code) &&
              /^[A-Za-z0-9._-]{1,45}$/.test(s.code) &&
              valid(s.name) &&
              Array.isArray(s.wbs) &&
              s.wbs.every(valid) &&
              (!s.target || date(s.target)),
          ),
      ),
    422,
    "Check stage data",
  );
  const report = checkSchedule(parts, p.contract.valuePaise);
  check(!report.errors.length, 422, report.errors[0]);
  const known = new Set(list(g, "proj_wbs").map((r) => r.code));
  check(
    parts.every((r) => r.stages.every((s) => s.wbs.every((k) => known.has(k)))),
    422,
    "Unknown WBS code",
  );
  return report;
}
export function editTerms(g, b, key, id, mode) {
  const p = projectData(g),
    pack = activePack(g);
  check(permitted(g, "proj.baseline_pack.edit"), 403, "Clause editing denied");
  check(
    pack && (!id || pack.id === id) && p.version === b.version,
    409,
    "Reload the baseline",
  );
  const signed = pack.state === "APPROVED" || p.approval === "APPROVED";
  check(mode !== "patch" || !signed, 409, "Amend the signed pack");
  check(mode !== "amend" || signed, 409, "Edit the draft");
  check(
    signed || (p.approval === "DRAFT" && pack.created_by === g.s.me),
    409,
    "Only the maker can edit a draft",
  );
  const terms = structuredClone(p.terms);
  if (b.parts) {
    verifySchedule(g, b.parts, p);
    Object.assign(terms, scheduleTerms(b.parts));
  } else if (b.dlp) {
    check(Array.isArray(b.dlp) && b.dlp.length > 0, 422, "Add a DLP part");
    terms["Defect liability"] = b.dlp;
  } else {
    check(
      Array.isArray(b.clauses) &&
        b.clauses.length &&
        b.clauses.every(
          (c) =>
            valid(c?.title) &&
            typeof c.summary === "string" &&
            c.summary.length <= 2000,
        ),
      422,
      "Check clause text",
    );
    const changes = fromClauses(b.clauses);
    check(
      Object.keys(changes).length &&
        Object.keys(changes).every(
          (k) =>
            ![
              "Key dates",
              "Milestone terms",
              "Billing basis",
              "Payment stages",
              "GST on the sale value",
            ].includes(k),
        ),
      422,
      "Use the relevant contract action",
    );
    // Historical packs may have a status without the text. Require it when
    // moving a point to Answered without blocking edits to other points.
    const points = changes["Points to raise"];
    if (Array.isArray(points))
      for (const row of points) {
        const existing = p.terms["Points to raise"];
        check(
          row.Status !== "Answered" ||
            valid(row.Answer) ||
            (Array.isArray(existing) &&
              existing.some(
                (old) =>
                  old.item === row.item &&
                  old.Status === "Answered" &&
                  !old.Answer,
              )),
          422,
          "Enter the answer",
        );
      }
    Object.assign(terms, {
      ...changes,
      refs: { ...terms.refs, ...changes.refs },
    });
  }
  if (terms["Security deposit"] !== absent && terms["Security deposit"])
    check(
      +terms["Security deposit"].Percent >= 0 &&
        +terms["Security deposit"].Percent <= 100,
      422,
      "Check security deposit",
    );
  const next = { ...p, terms };
  // How a part of a signed contract is paid changes with the client's agreement, in the
  // paper of Client billing (partBasis.js), and not once it has a bill.
  if (signed && flag(g, "ff.bill.p2226")) {
    const now = new Map(stageTree(p.terms).map((x) => [x.name, x.basis]));
    check(
      stageTree(terms).every((x) => !now.has(x.name) || now.get(x.name) === x.basis),
      422,
      "Change the billing type on its own page, with the client's agreement",
    );
  }
  validate(g, next);
  if (!signed) {
    applyTerms(g, p, next.terms, pack.id);
    return { id: pack.id, state: "DRAFT", version: p.version + 1 };
  }
  check(
    valid(b.reason) && b.reason.trim().length >= 5,
    422,
    "Enter an amendment reason",
  );
  check(!paymentTerms(g, p).pending, 409, "A terms amendment is pending");
  const docs = list(g, "proj_records").filter((r) => r.kind === "PACK");
  const record = g.s.save("proj_records", {
    project_id: g.projectId,
    kind: "PACK",
    source_id: pack.source_id,
    reference: "BL-REV-" + (docs.length + 1),
    title: "Commercial terms amendment",
    description: b.reason.trim(),
    owner_id: g.s.me,
    state: "DRAFT",
    due_on: today(g.deps),
    stage: 0,
    category: "Terms amendment",
    progress_state: "OPEN",
    featured: 0,
    amount_paise: p.contract.valuePaise,
    setup: JSON.stringify({ contractVersion: p.version, priorPack: pack.id }),
  });
  writeClauses(g, record, next.terms);
  const result = decision(
    { ...g, page: { kind: "PACK" } },
    { id: record, version: 1, action: "submit" },
    key,
  );
  return { id: record, state: result.status, taskId: result.taskId };
}
export function approveTerms(g, record) {
  const p = projectData(g);
  const info = JSON.parse(record.setup);
  check(
    info.contractVersion === p.version && activePack(g)?.id === info.priorPack,
    409,
    "Baseline changed during review",
  );
  const terms = fromClauses(
    list(g, "proj_clauses").filter((r) => r.pack_id === record.id),
  );
  const current = stageTree(p.terms),
    next = stageTree(terms);
  if (JSON.stringify(current) !== JSON.stringify(next)) {
    verifySchedule(g, next, p);
    const future = new Map(
      next.flatMap((part) =>
        pricedStages(part).map((stage) => [stage.code, stage]),
      ),
    );
    for (const r of list(g, "proj_payment_stages").filter(
      (r) => r.achieved_bp || r.milestone_id,
    )) {
      const a = current.find((q) => q.name === r.part),
        b = next.find((q) => q.name === r.part);
      check(
        a &&
          b &&
          a.valuePaise === b.valuePaise &&
          future.get(r.code)?.amountPaise === r.amount_paise &&
          JSON.stringify(a.stages.find((q) => q.code === r.code)) ===
            JSON.stringify(b.stages.find((q) => q.code === r.code)),
        409,
        "Keep stages with evidence",
      );
    }
  }
  applyTerms(g, p, terms, record.id);
}
export function clientAction(g, action, b, params) {
  const { s, projectId } = g;
  const p = projectData(g),
    pack = activePack(g);
  check(p, 404, "Contract not found");
  if (["guarantees", "exposure"].includes(action)) {
    const rows = list(g, "proj_guarantees");
    return {
      rows,
      exposurePaise: rows.reduce((n, r) => n + r.amount_paise, 0),
    };
  }
  const ctr = list(g, "ctr_contracts")[0];
  if (action === "contracts")
    return {
      rows: ctr
        ? [
            {
              ...contractSnapshot(g),
              projectId,
              milestones: list(g, "ctr_milestones"),
            },
          ]
        : [],
    };
  if (["prefillClient", "createClient"].includes(action)) {
    check(pack?.state === "APPROVED", 422, "Sign the baseline first");
    const signedClauses = list(g, "proj_clauses").filter(
      (row) => row.pack_id === pack.id,
    );
    const signedTerms = signedClauses.length
      ? fromClauses(signedClauses)
      : p.terms;
    const fields = {
      ...p.contract,
      minimumBillPaise: paymentTerms(g, p).items.find(
        (i) => i.title === "Minimum interim bill",
      )?.amountPaise,
      billFrequency: p.contract.billCycle?.toLowerCase().includes("month")
        ? "MONTHLY"
        : p.contract.billCycle,
      certificationDays:
        Number(p.terms["Billing and payment"]?.["Certification days"]) || null,
    };
    if (action === "prefillClient")
      return {
        projectId,
        packId: pack.id,
        fields,
        clauses: toClauses(signedTerms),
      };
    check(!b.packId || b.packId === pack.id, 409, "Baseline changed");
    return {
      id:
        ctr?.id ||
        s.save("ctr_contracts", {
          project_id: projectId,
          contract_id: list(g, "proj_contracts")[0].id,
          pack_id: pack.id,
          terms: JSON.stringify(signedTerms),
          fields: JSON.stringify(fields),
        }),
    };
  }
  check(ctr, 404, "Client contract not found");
  if (action === "sendStage") {
    check(ctr.id === params.id, 404, "Contract not found");
    const r = own(g, "proj_payment_stages", b.stageId);
    check(
      r.amount_paise > 0 &&
        !list(g, "proj_payment_stages").some((q) => q.parent_code === r.code),
      422,
      "Select a leaf stage",
    );
    const stageLines = list(g, "bill_client_lines").filter(
      (l) => l.stage_id === r.id,
    );
    const settled = stageLines.reduce((n, l) => n + l.claimed_bp, 0) === 10000;
    const billedOn = settled
      ? list(g, "bill_client_bills")
          .filter((bill) => stageLines.some((l) => l.bill_id === bill.id))
          .map((bill) => bill.posted_on)
          .sort()
          .at(-1)
      : null;
    const code = "S-" + r.code;
    const old = list(g, "ctr_milestones").find((m) => m.code === code);
    const unchanged =
      old && old.amount_paise === r.amount_paise && old.name === r.name;
    check(unchanged || !old?.billed_on, 409, "Stage already billed");
    return {
      id: unchanged
        ? old.id
        : s.save(
            "ctr_milestones",
            {
              project_id: projectId,
              contract_id: ctr.contract_id,
              code,
              name: r.name,
              amount_paise: r.amount_paise,
              payment_linked: 1,
              billed_on: billedOn,
            },
            old,
          ),
      code,
    };
  }
  const m = own(g, "ctr_milestones", params.id);
  check(!m.billed_on, 409, "Already billed");
  const stage = list(g, "proj_payment_stages").find(
    (r) => "S-" + r.code === m.code,
  );
  if (action === "achieveClient") {
    check(
      stage?.achieved_bp === 10000 && stage.achieved_on && valid(b.evidence),
      422,
      "Complete the stage and provide evidence",
    );
    if (!m.achieved_on)
      s.save(
        "ctr_milestones",
        { achieved_on: stage.achieved_on, evidence: b.evidence },
        m,
      );
  } else {
    check(
      b.version === m.version && !m.achieved_on,
      409,
      "Milestone changed or closed",
    );
    check(
      valid(b.name) &&
        (!b.amountPaise || stage?.amount_paise === b.amountPaise),
      422,
      "Check the schedule amount",
    );
    s.save(
      "ctr_milestones",
      { name: b.name, amount_paise: stage?.amount_paise ?? m.amount_paise },
      m,
    );
  }
  return { id: m.id };
}
