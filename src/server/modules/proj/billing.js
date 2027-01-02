import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today } from "../updates/store.js";
import { emit, eventTypes } from "../../platform/events/index.js";
import {
  list,
  permitted,
  flag,
  contractSnapshot,
  verifySchedule,
} from "./commercial.js";
import { own } from "./provision.js";
import { postMilestoneMoney } from "./milestones.js";
import { projectData } from "./setup.js";
import {
  share,
  difference,
  plus,
} from "../../../client/modules/proj/contractTerms.js";
import {
  claimable,
  checkSchedule,
  pricedStages,
} from "../../../client/modules/proj/billingBasis.js";
import { stageTree } from "../../../client/modules/proj/billingBasis.js";
eventTypes.define("bill.client.certified", { module: "bill", money: true });
export function schedule(g, p = projectData(g)) {
  const stages = list(g, "proj_payment_stages").sort(
    (a, b) => a.ordinal - b.ordinal,
  );
  const bills = permitted(g, "bill.control_tower.view")
    ? list(g, "bill_client_lines")
    : [];
  const parts = list(g, "proj_payment_parts"),
    now = today(g.deps);
  const ctr = contractSnapshot(g);
  const links = ctr ? list(g, "ctr_milestones") : [];
  const milestones = list(g, "proj_records").filter(
    (r) => r.kind === "PAYMENT_STAGE",
  );
  const work = list(g, "proj_records").filter(
    (r) => r.kind === "PACKAGE" && r.state === "APPROVED",
  );
  const completed = new Set(
    list(g, "proj_wbs")
      .filter((w) => {
        const packages = work.filter((r) => r.wbs_id === w.id);
        return (
          packages.length &&
          packages.every((r) => ["CLOSED", "DONE"].includes(r.progress_state))
        );
      })
      .map((w) => w.code),
  );
  const tree = stageTree(p.terms);
  const report = checkSchedule(tree, p.contract.valuePaise);
  const claims = {};
  for (const line of bills) {
    const stage = stages.find((r) => r.id === line.stage_id);
    if (stage)
      claims[stage.code] = (claims[stage.code] || 0) + line.amount_paise;
  }
  const result = tree.map((part) => {
    const data = claimable(
      pricedStages(part).map((row) => {
        const r = stages.find(
          (v) => v.code === row.code && v.part === part.name,
        );
        const linked = links.find((l) => l.code === "S-" + row.code);
        return {
          ...row,
          planOnly: part.basis === "BOQ",
          id: r?.id,
          version: r?.version,
          milestoneId: r?.milestone_id,
          achievedPct: (r?.achieved_bp || 0) / 100,
          achievedOn: r?.achieved_on,
          note: milestones.find((m) => m.id === r?.milestone_id)?.description,
          proofFile: r?.proof_file_id,
          contractId: linked?.id,
          contractAchieved: linked?.achieved_on,
          contractBilled: linked?.billed_on,
          ready:
            row.leaf &&
            !r?.achieved_bp &&
            row.wbs.length > 0 &&
            row.wbs.every((code) => completed.has(code)),
          left: row.target ? difference(now, row.target) : null,
        };
      }),
      claims,
    );
    const { rows, ...totals } = data;
    for (const r of rows.filter((s) => !s.leaf).reverse()) {
      const children = rows.filter((s) => s.parent === r.code);
      for (const key of Object.keys(totals))
        r[key] = children.reduce((a, c) => a + c[key], 0);
      r.achievedPct =
        Math.round((10000 * r.achievedPaise) / r.amountPaise) / 100;
    }
    return {
      ...part,
      id: parts.find((r) => r.name === part.name)?.id,
      stages: rows,
      ...totals,
    };
  });
  const leaves = result.flatMap((p) => p.stages.filter((s) => s.leaf));
  const months = Array.from({ length: 12 }, (_, i) => ({
    month: plus(now.slice(0, 7) + "-01", i - 11).slice(0, 7),
    achievedPaise: 0,
    claimedPaise: 0,
  }));
  for (const r of leaves) {
    const m = months.find((m) => r.achievedOn?.startsWith(m.month));
    if (m) m.achievedPaise += r.achievedPaise;
  }
  for (const bill of list(g, "bill_client_bills")) {
    const m = months.find((m) => bill.posted_on.startsWith(m.month));
    if (m)
      m.claimedPaise += bills
        .filter((l) => l.bill_id === bill.id && l.stage_id)
        .reduce((n, l) => n + l.amount_paise, 0);
  }
  const canBill = permitted(g, "bill.control_tower.view");
  const totals = claimable(leaves, claims);
  if (!canBill)
    for (const row of [
      ...result,
      ...result.flatMap((p) => p.stages),
      ...months,
      totals,
    ]) {
      row.claimedPaise = null;
      row.claimablePaise = null;
    }
  return {
    today: now,
    version: p.version,
    parts: result,
    report,
    months,
    canBill,
    hasBills: bills.some((l) => l.stage_id),
    achievedPaise: totals.achievedPaise,
    claimedPaise: totals.claimedPaise,
    claimablePaise: totals.claimablePaise,
    monthCount: leaves.filter((r) => r.achievedOn?.startsWith(now.slice(0, 7)))
      .length,
    contractId: ctr?.id,
    canCreate: flag(g, "ff.ctr.p2101") && permitted(g, "ctr.contract.create"),
    canSend: !!ctr && permitted(g, "ctr.milestone.manage"),
    canAchieveClient: !!ctr && permitted(g, "ctr.milestone.achieve"),
    canEdit: permitted(g, "proj.baseline_pack.edit"),
    canMark:
      permitted(g, "proj.milestone.manage") &&
      permitted(g, "core.file.attach") &&
      flag(g, "ff.core.files") &&
      p.approval === "APPROVED" &&
      p.lifecycle !== "Closed",
  };
}
export function prepareStage(g, stageId, actual = null) {
  const r = own(g, "proj_payment_stages", stageId);
  check(
    permitted(g, "proj.milestone.manage"),
    403,
    "Stage permission required",
  );
  check(
    !actual || (g.deps.config.demo && g.deps.db.isTransaction),
    403,
    "Demo only",
  );
  if (r.milestone_id) return { id: r.milestone_id, version: r.version };
  const p = projectData(g);
  check(
    p.approval === "APPROVED" &&
      p.lifecycle !== "Closed" &&
      !list(g, "proj_payment_stages").some((s) => s.parent_code === r.code),
    422,
    "Select an active leaf stage",
  );
  const id = g.s.save("proj_records", {
    project_id: g.projectId,
    kind: "PAYMENT_STAGE",
    reference: "S-" + r.code,
    title: r.name,
    description: r.part,
    owner_id: p.team.manager,
    state: "ACTIVE",
    due_on:
      r.target_on || p.contract.revisedCompletion || p.contract.completion,
    category: "Stage",
    progress_state: actual ? "DONE" : "OPEN",
    stage: 0,
    featured: 0,
    amount_paise: r.amount_paise,
  });
  g.s.save("proj_milestones", {
    project_id: g.projectId,
    record_id: id,
    actual,
    contractual: 1,
    payment_linked: 1,
    basis: "Deliverable",
    target: r.name,
    planned_paise: r.amount_paise,
  });
  g.s.save(
    "proj_payment_stages",
    { milestone_id: id, achieved_bp: actual ? 10000 : 0, achieved_on: actual },
    r,
  );
  return { id, version: r.version + 1 };
}
export function achieveStage(g, id, b) {
  check(
    permitted(g, "proj.milestone.manage") &&
      permitted(g, "core.file.attach") &&
      flag(g, "ff.core.files"),
    403,
    "Stage permission required",
  );
  const r = list(g, "proj_payment_stages").find((r) => r.milestone_id === id);
  check(r, 404, "Stage missing");
  check(
    r.version === b.version && r.achieved_bp < 10000,
    409,
    "Stage changed or closed",
  );
  const p = projectData(g),
    actual = b.actual || b.actualDate,
    n = Number(b.achievedPct ?? 100);
  check(
    p.approval === "APPROVED" &&
      p.lifecycle !== "Closed" &&
      date(actual) &&
      actual <= today(g.deps) &&
      actual >= p.contract.start &&
      (!r.achieved_on || r.achieved_on <= actual) &&
      Math.round(n * 100) / 100 === n &&
      Math.round(n * 100) > r.achieved_bp &&
      n <= 100 &&
      valid(b.note),
    422,
    "Check date, note and progress",
  );
  const proof = g.s.one(
    "SELECT * FROM core_record_files WHERE company_id=? AND entity_type='proj_milestones' AND entity_id=? AND kind='MILESTONE' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    g.s.c,
    id,
  );
  check(proof, 422, "Attach photo proof first");
  g.s.save(
    "proj_payment_stages",
    {
      achieved_bp: Math.round(n * 100),
      achieved_on: actual,
      proof_file_id: proof.file_id,
    },
    r,
  );
  const doc = own(g, "proj_records", id);
  g.s.save(
    "proj_records",
    { progress_state: n === 100 ? "DONE" : "OPEN", description: b.note },
    doc,
  );
  if (n === 100) {
    g.s.save(
      "proj_milestones",
      { actual },
      list(g, "proj_milestones").find((m) => m.record_id === id),
    );
    emit(g.deps, g.actor, "proj.milestone.achieved", {
      projectId: g.projectId,
      milestoneId: id,
      planned: doc.due_on,
      actual,
    });
  }
  return { id, achievedPct: n, actual };
}
// Multiple partial claims use cumulative rounding so the last claim settles the
// full agreed price.
export function certifyBill(g, b) {
  check(permitted(g, "bill.line.create"), 403, "Bill permission required");
  const { id, amountPaise } = enterCertifiedBill(g, b);
  emit(g.deps, g.actor, "bill.client.certified", {
    docType: "CLIENT_BILL",
    docId: id,
    docNo: b.reference,
    projectId: g.projectId,
    postingDate: b.on,
    amountPaise,
    party: list(g, "proj_contracts")[0].client_code,
    costCode: "CLIENT",
    taxSplit: {},
  });
  return { id, amountPaise };
}
// The one writer of the ledger of certified bills. Client billing calls it when
// a certification is accepted, and posts that to Accounts by its own event.
export function enterCertifiedBill(g, b) {
  check(
    g.deps.db.isTransaction &&
      valid(b.reference) &&
      date(b.on) &&
      b.on <= today(g.deps) &&
      Array.isArray(b.lines) &&
      b.lines.length,
    422,
    "Check bill and lines",
  );
  const s = g.s,
    base = { project_id: g.projectId };
  const prior = list(g, "bill_client_lines"),
    used = new Set();
  const lines = b.lines.map((l) => {
    if (l.kind === "AREA") {
      const part = own(g, "proj_payment_parts", l.partId);
      const area = l.areaMilli;
      check(
        part.basis === "Area rate" &&
          Number.isSafeInteger(area) &&
          area > 0 &&
          !used.has(part.id),
        422,
        "Check area",
      );
      used.add(part.id);
      const earlier = prior
        .filter((r) => r.part_id === part.id)
        .reduce((n, r) => n + r.area_milli, 0);
      check(earlier + area <= part.area_milli, 422, "Area exceeds contract");
      return {
        kind: "AREA",
        part_id: part.id,
        area_milli: area,
        amount_paise:
          Math.round(((earlier + area) * part.rate_paise) / 1000) -
          Math.round((earlier * part.rate_paise) / 1000),
      };
    }
    // A measured item: the client certified this quantity at the contract rate.
    if (["RA", "MILESTONE"].includes(l.kind))
      return {
        kind: l.kind,
        boq_line_id: l.boqLineId ?? null,
        certified_milli: l.certifiedMilli ?? null,
        amount_paise: l.amountPaise,
      };
    const stage = own(g, "proj_payment_stages", l.stageId);
    const prev = prior
      .filter((x) => x.stage_id === stage.id)
      .reduce((n, r) => n + r.claimed_bp, 0);
    const total = prev + l.claimedBp;
    check(
      l.kind === "STAGE" &&
        !used.has(stage.id) &&
        Number.isInteger(l.claimedBp) &&
        l.claimedBp > 0 &&
        total <= stage.achieved_bp &&
        stage.achieved_on <= b.on,
      422,
      "Claim exceeds achieved share",
    );
    used.add(stage.id);
    if (total === 10000) {
      const linked = list(g, "ctr_milestones").find(
        (m) => m.code === "S-" + stage.code,
      );
      if (linked) {
        check(!linked.billed_on, 409, "Stage already billed");
        s.save("ctr_milestones", { billed_on: b.on }, linked);
      }
    }
    return {
      kind: "STAGE",
      stage_id: stage.id,
      claimed_bp: l.claimedBp,
      amount_paise:
        share(stage.amount_paise, total / 100) -
        share(stage.amount_paise, prev / 100),
    };
  });
  const amountPaise = lines.reduce((n, r) => n + r.amount_paise, 0);
  check(
    lines.every(
      (r) => Number.isSafeInteger(r.amount_paise) && r.amount_paise > 0,
    ) && !list(g, "bill_client_bills").some((r) => r.reference === b.reference),
    422,
    "Check bill amounts and reference",
  );
  const id = s.save("bill_client_bills", {
    ...base,
    reference: b.reference,
    posted_on: b.on,
    amount_paise: amountPaise,
    kind: b.kind ?? lines[0].kind,
  });
  for (const l of lines)
    s.save("bill_client_lines", { ...base, bill_id: id, ...l });
  const deductions = b.deductions ?? [];
  check(
    Array.isArray(deductions) &&
      new Set(deductions.map((d) => d?.kind)).size === deductions.length,
    422,
    "Check deduction lines",
  );
  let deducted = 0;
  for (const d of deductions) {
    check(
      valid(d?.kind) &&
        valid(d.basis) &&
        Number.isSafeInteger(d.amountPaise) &&
        d.amountPaise >= 0 &&
        d.amountPaise <= amountPaise,
      422,
      "Check deduction",
    );
    deducted += d.amountPaise;
    check(deducted <= amountPaise, 422, "Deductions exceed bill");
    if (d.kind === "Milestone withholding")
      postMilestoneMoney(g, {
        id: d.milestoneId,
        bill: b.reference,
        withheldPaise: d.amountPaise,
        on: b.on,
        reason: d.basis,
      });
    s.save("bill_deductions", {
      ...base,
      bill_id: id,
      kind: d.kind,
      basis: d.basis,
      amount_paise: d.amountPaise,
      party_type: "CLIENT",
    });
  }
  return { id, amountPaise };
}
export function validateSetupSchedule(g, p) {
  if (Array.isArray(p.terms["Billing basis"]))
    verifySchedule(g, stageTree(p.terms), p);
}
// One receipt against one certified bill, as Accounts recorded it in Client billing.
export function enterReceipt(g, r) {
  check(g.deps.db.isTransaction && valid(r.reference), 422, "Check the receipt");
  return g.s.save("fin_receipts", {
    project_id: g.projectId,
    bill_id: r.billId,
    reference: r.reference,
    posted_on: r.on,
    amount_paise: r.amountPaise,
  });
}
