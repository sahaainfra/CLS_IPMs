import { costData } from "./cost.js";
import { instant } from "../updates/store.js";
import { bidPreview } from "../../../shared/estPages.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { store } from "../updates/store.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { linesOf } from "./provision.js";
import { allowed, integer } from "./sheets.js";
import { target, taxes } from "./documents.js";
import { estScope, libraryEnabled } from "./library.js";

export const REVIEW_ITEMS = [
  "Quantities",
  "Rates",
  "Indirects",
  "Risks",
  "Assumptions",
];
export function bidResolver(deps) {
  return {
    chain: "EST_COMMERCIAL",
    canView(a, id, projectId) {
      const r = store(deps, a).find("est_reviews", id);
      return (
        r?.project_id === projectId &&
        libraryEnabled(deps, a.companyId) &&
        isEnabled(deps.db, "ff.est.p0903", deps.config.mode, a.companyId) &&
        ["review.view", "estimate.view", "estimate.cost"].every((k) =>
          can(a, "est." + k, { projectId }),
        )
      );
    },
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        row = s.find("est_reviews", d.doc_id);
      return {
        bid: [
          s.find("est_documents", row.estimate_id).source_code,
          row.discount_milli / 1000 + "%",
          row.bid_paise,
        ],
        assumptions: JSON.parse(row.assumptions),
      };
    },
    onDecision(actor, d) {
      const s = store(deps, actor),
        r = s.find("est_reviews", d.doc_id);
      if (r.state !== d.status) s.save("est_reviews", { state: d.status }, r);
    },
    resubmitAmount(actor, d) {
      const g = estScope(deps, actor, d.project_id, "est.bid.edit");
      const row = g.s.find("est_reviews", d.doc_id);
      const v = reviewData(g, target(g, row.estimate_id));
      check(
        v.canBid && v.ready && v.figures.bid === row.bid_paise,
        422,
        "Check the review and confirm the bid again",
      );
      return row.bid_paise;
    },
  };
}
const find = (s, r) =>
  s.one(
    "SELECT * FROM est_reviews WHERE company_id=? AND project_id=? AND estimate_id=? AND deleted_at IS NULL",
    s.c,
    r.project_id,
    r.id,
  );
export function reviewData(g, r) {
  const old = find(g.s, r),
    p = r.project_id,
    lines = linesOf(r);
  const current = old?.estimate_version === r.version;
  const checks = current ? JSON.parse(old.checks) : [];
  const state = old?.state ?? "DRAFT";
  const unlocked = ["DRAFT", "RETURNED"].includes(state);
  const show = allowed(g, p, "estimate.cost");
  const data = {
    items: REVIEW_ITEMS,
    complete: checks.length === REVIEW_ITEMS.length,
    evidence: current ? JSON.parse(old.evidence) : {},
    checks,
    assumptions: old ? JSON.parse(old.assumptions) : [],
    sensitivity: old?.sensitivity_milli ?? 0,
    state,
    reviewId: old?.id,
    reviewVersion: old?.version ?? 0,
    canReview:
      unlocked && r.state !== "SUBMITTED" && allowed(g, p, "review.perform"),
    ready: r.state === "RELEASED" && checks.length === REVIEW_ITEMS.length,
  };
  if (!show) {
    const { selling, bid } = costData(g, r);
    return { ...data, publicBid: { net: selling, bid } };
  }
  const code = r.settings.gstCode;
  const tax =
    code &&
    taxes(g, r.basis_day).find((t) => t.code === code && t.project === p);
  const gstMilli = tax ? Math.round(tax.rate * 1000) : 0;
  const cost = costData(g, r).cost,
    selling = r.selling_paise ?? 0,
    discount = old?.discount_milli ?? 0;
  const unbalanced = lines
    .filter(
      (x) =>
        x.rate_paise != null &&
        x.client_rate_paise != null &&
        x.rate_paise !== x.client_rate_paise,
    )
    .map((x) => ({
      code: x.code,
      title: x.title,
      difference: x.rate_paise - x.client_rate_paise,
    }));
  const def = g.s.one(
    "SELECT steps FROM wf_definitions WHERE chain='EST_COMMERCIAL' AND active=1 AND deleted_at IS NULL AND (company_id IS NULL OR company_id=?) ORDER BY company_id DESC,revision DESC LIMIT 1",
    g.s.c,
  );
  const flow =
    old && state !== "DRAFT"
      ? g.s.one(
          "SELECT * FROM wf_instances WHERE company_id=? AND doc_type='EST_BID' AND doc_id=? AND deleted_at IS NULL",
          g.s.c,
          old.id,
        )
      : null;
  const steps = JSON.parse(
    flow
      ? (g.s.one(
          "SELECT steps FROM wf_definitions WHERE id=? AND (company_id=? OR company_id IS NULL)",
          flow.definition_id,
          g.s.c,
        )?.steps ?? def.steps)
      : def.steps,
  ).map((st) => st.label);
  const at = flow
    ? g.s.one(
        "SELECT count(*) AS n FROM wf_tasks WHERE instance_id=? AND cycle=? AND action='approve' AND deleted_at IS NULL",
        flow.id,
        flow.cycle,
      ).n
    : 0;
  return {
    ...data,
    unbalanced,
    discount,
    gstMilli,
    code,
    steps,
    at,
    instanceId: flow?.id,
    canWithdraw:
      flow?.submitted_by === g.actor.userId &&
      flow.status === "SUBMITTED" &&
      !at &&
      allowed(g, p, "bid.edit"),
    canPreview: unlocked,
    canBid:
      unlocked && allowed(g, p, "bid.edit") && (!code || !!tax) && selling > 0,
    figures: bidPreview(cost, selling, discount, gstMilli),
  };
}
export function reviewEvidence(g, b, prior = {}) {
  const evidence = { ...prior };
  for (const head of REVIEW_ITEMS) {
    const comment = b.comments?.[head] ?? "";
    check(typeof comment === "string" && comment.length <= 500);
    const done = b.checks.includes(head);
    if (evidence[head]?.done !== done || evidence[head]?.comment !== comment)
      evidence[head] = {
        done,
        comment,
        by: g.actor.name,
        at: instant(g.deps),
      };
  }
  return evidence;
}
export function saveReview(g, r, b, bid, key) {
  const { s } = g,
    old = find(s, r),
    v = reviewData(g, r),
    p = r.project_id;
  check(
    allowed(g, p, bid ? "bid.edit" : "review.perform") &&
      (!bid || allowed(g, p, "estimate.cost")),
    403,
    "Review access denied",
  );
  check(
    b.version === r.version &&
      b.reviewVersion === v.reviewVersion &&
      ["DRAFT", "RETURNED"].includes(v.state) &&
      (bid || r.state !== "SUBMITTED"),
    409,
    "Review locked or changed",
  );
  let fields;
  if (bid) {
    check(
      v.canBid && v.ready && integer(b.discount, 0, 99999),
      422,
      "Approve the estimate, complete the review and check the discount",
    );
    const figures = bidPreview(
      v.figures.cost,
      v.figures.selling,
      b.discount,
      v.gstMilli,
    );
    check(
      figures.bid > 0 && Number.isSafeInteger(figures.bid),
      422,
      "Check bid value",
    );
    fields = { discount_milli: b.discount, bid_paise: figures.bid };
  } else {
    check(
      Array.isArray(b.checks) &&
        b.checks.every((c) => REVIEW_ITEMS.includes(c)) &&
        new Set(b.checks).size === b.checks.length &&
        Array.isArray(b.assumptions) &&
        b.assumptions.length <= 50 &&
        b.assumptions.every(valid) &&
        integer(b.sensitivity, 0, 100000),
      422,
      "Check review entries and sensitivity",
    );
    const evidence = reviewEvidence(g, b, v.evidence);
    fields = {
      evidence: JSON.stringify(evidence),
      estimate_id: r.id,
      project_id: p,
      estimate_version: r.version,
      checks: JSON.stringify(b.checks),
      assumptions: JSON.stringify(b.assumptions),
      sensitivity_milli: b.sensitivity,
      discount_milli: old?.discount_milli ?? 0,
      state: v.state,
    };
  }
  const id = s.save("est_reviews", fields, old);
  if (bid && v.state === "DRAFT") {
    workflow(g.deps).submit(
      g.actor,
      {
        docType: "EST_BID",
        docId: id,
        docNo: r.doc_no + "-BID",
        amount: fields.bid_paise,
        projectId: p,
      },
      key,
    );
  }
  return { id };
}
