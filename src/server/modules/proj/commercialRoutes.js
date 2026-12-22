import { check, valid } from "../eng/validators.js";
import { store } from "../updates/store.js";
import { access, own } from "./provision.js";
import {
  paymentTerms,
  editTerms,
  clientAction,
  list,
  permitted,
  flag,
} from "./commercial.js";
import { schedule, prepareStage } from "./billing.js";
import { money } from "./money.js";
import {
  estimateDetail,
  importRows,
  wbsAction,
  itemsFor,
  mapItems,
} from "./boqFromEstimate.js";
const root = "/proj/projects/:id/",
  view = "proj.baseline_pack.view",
  edit = "proj.baseline_pack.edit",
  wbs = "proj.wbs.manage",
  map = "proj.boq.map",
  ctr = "ctr.contract.view",
  bg = "ctr.bank_guarantee.view";
export const commercialRoutes = [
  ["get", root + "terms", "terms", view],
  ["get", root + "terms/check", "termCheck", view],
  ["get", root + "dlp", "dlp", view],
  ["put", root + "dlp", "saveDlp", edit],
  ["patch", "/proj/baseline-packs/:id", "patch", edit, "proj_records"],
  ["post", "/proj/baseline-packs/:id/amend", "amend", edit, "proj_records"],
  ["get", root + "billing-basis", "billingBasis", view],
  ["get", root + "payment-stages", "stages", view],
  [
    "get",
    root + "payment-stages/claimable",
    "claimable",
    "bill.control_tower.view",
  ],
  ...["billing-basis", "payment-stages"].map((path) => [
    "put",
    root + path,
    "saveParts",
    edit,
  ]),
  [
    "post",
    "/proj/payment-stages/:id/proof",
    "proof",
    "proj.milestone.manage",
    "proj_payment_stages",
  ],
  ["get", "/ctr/contracts/prefill", "prefillClient", ctr],
  ["get", "/ctr/contracts", "contracts", ctr],
  ["post", "/ctr/contracts", "createClient", "ctr.contract.create"],
  [
    "post",
    "/ctr/contracts/:id/milestones",
    "sendStage",
    "ctr.milestone.manage",
    "ctr_contracts",
  ],
  [
    "patch",
    "/ctr/milestones/:id",
    "patchClient",
    "ctr.milestone.manage",
    "ctr_milestones",
  ],
  [
    "post",
    "/ctr/milestones/:id/achieve",
    "achieveClient",
    "ctr.milestone.achieve",
    "ctr_milestones",
  ],
  ["get", "/ctr/bank-guarantees", "guarantees", bg],
  ["get", "/ctr/securities/exposure", "exposure", bg],
  ["get", root + "money", "money", "proj.project.view"],
  ["get", "/proj/money", "moneyPage", "proj.project.view"],
  ["get", "/bill/advances", "advances", "bill.advance.view"],
  ["get", "/bill/retention", "retention", "bill.retention.view"],
  ["get", "/fin/project-pl", "pl", "fin.pl.view"],
  ["get", "/finance/project-pl", "pl", "fin.pl.view"],
  [
    "get",
    "/fin/project-accounts/trial-balance",
    "balance",
    "fin.project_ledger.view",
  ],
  ["get", "/fin/receipts", "receipts", "fin.receipt.view"],
  ["get", "/fin/payments", "payments", "fin.payment.view"],
  [
    "get",
    "/est/estimates/:id",
    "estimate",
    "est.estimate.view",
    "est_documents",
    "boq-import",
  ],
  [
    "post",
    "/proj/versions/import-from-estimate",
    "fromEstimate",
    "proj.boq.import",
    null,
    "boq-import",
  ],
  ["post", root + "wbs/from-boq", "fromBoq", wbs, null, "wbs"],
  ...[
    ["wbs/normalise", "normalise"],
    ["wbs/baseline", "baselineWbs"],
    ["wbs-changes", "wbsChanges"],
  ].map(([path, k]) => ["post", "/proj/" + path, k, wbs, null, "wbs"]),
  [
    "get",
    "/proj/versions/:id/unmapped",
    "unmapped",
    "proj.version.view",
    "proj_records",
    "version",
  ],
  [
    "put",
    "/proj/boq-lines/:id/mapping",
    "mapOne",
    map,
    "proj_boq_items",
    "boq-mapping",
  ],
  [
    "post",
    "/proj/versions/:id/mapping/bulk",
    "bulk",
    map,
    "proj_records",
    "boq-mapping",
  ],
];
export function commercialScope(
  deps,
  req,
  [method, path, key, right, table, page = "project"],
) {
  const { actor, params, query } = req,
    b = req.body || {};
  check(actor?.userId, 401, "Sign in required");
  const s = store(deps, actor);
  const record =
    table &&
    (s.find(table, params.id) ||
      (key === "mapOne" && s.find("proj_boq_lines", params.id)));
  check(!table || record, 404, "Record not found");
  const project =
    record?.project_id || params.id || b.projectId || query.projectId || "all";
  check(
    valid(project) &&
      (!b.projectId || b.projectId === project) &&
      (!query.projectId || query.projectId === project),
    422,
    "Project references disagree",
  );
  check(
    project !== "all" ||
      (!params.id &&
        method === "get" &&
        [
          "moneyPage",
          "contracts",
          "guarantees",
          "advances",
          "retention",
          "receipts",
          "payments",
        ].includes(key)),
    422,
    "Choose a project",
  );
  const g = access(deps, actor, page, project);
  if (path.startsWith("/ctr/"))
    check(
      flag(g, right === bg ? "ff.ctr.p2102" : "ff.ctr.p2101"),
      404,
      "Contracts disabled",
    );
  if (key === "fromBoq") check(flag(g, "ff.proj.boq"), 404, "BOQ disabled");
  const contexts = g.projects
    .map((p) => ({ ...g, projectId: p.code, projects: [p] }))
    .filter((ctx) => permitted(ctx, right));
  check(contexts.length, 403, "Access denied");
  return () => {
    const answers = contexts.map((ctx) => {
      if (["terms", "termCheck", "dlp"].includes(key)) {
        const data = paymentTerms(ctx);
        return key === "terms"
          ? data
          : key === "termCheck"
            ? data.checks
            : { rows: list(ctx, "proj_defects"), version: data.version };
      }
      if (["patch", "amend", "saveDlp", "saveParts"].includes(key)) {
        check(key !== "saveDlp" || b.dlp, 422, "Provide DLP parts");
        check(key !== "saveParts" || b.parts, 422, "Provide billing parts");
        return editTerms(
          ctx,
          b,
          req.get("Idempotency-Key"),
          table ? params.id : null,
          key,
        );
      }
      if (["billingBasis", "stages", "claimable"].includes(key)) {
        check(permitted(ctx, view), 403, "Baseline access required");
        return schedule(ctx);
      }
      if (key === "proof") return prepareStage(ctx, params.id);
      if (path.startsWith("/ctr/")) return clientAction(ctx, key, b, params);
      if (key === "estimate") return estimateDetail(ctx, params.id);
      if (key === "fromEstimate") {
        check(valid(b.estimateId), 422, "Choose an estimate");
        return importRows(ctx, b);
      }
      if (right === wbs)
        return wbsAction(ctx, b, key, req.get("Idempotency-Key"));
      if (key === "unmapped") {
        own(ctx, "proj_records", params.id);
        return {
          rows: itemsFor(ctx, params.id)
            .filter((i) => !i.line_id)
            .map(
              ({ id, item_code, wbs_code, title, section, section_name }) => ({
                id,
                item_code,
                wbs_code,
                title,
                section,
                section_name,
              }),
            ),
        };
      }
      if (key === "mapOne")
        return mapItems(ctx, record.record_id, [{ ...b, lineId: params.id }]);
      if (key === "bulk") return mapItems(ctx, params.id, b.mappings);
      return money(ctx, query, key);
    });
    return key === "moneyPage"
      ? { rows: answers }
      : project === "all"
        ? { rows: answers.flatMap((a) => a.rows) }
        : answers[0];
  };
}
