import { publishWbs } from "./handover.js";
import { chainFor } from "./analysis.js";
import { check } from "../eng/validators.js";
import { target } from "./documents.js";
import { linesOf } from "./provision.js";
import { sheetFile } from "./sheets.js";
import { bidResolver, reviewData } from "./review.js";
import { estimateFile, rates } from "./home.js";
import { mountHome } from "./routes.js";
import { store } from "../updates/store.js";
import { can } from "../../platform/authz/index.js";
import { estScope, libraryEnabled } from "./library.js";
import { register } from "./service.js";

export function withEst(deps) {
  const resolver = (kind) => ({
    chain: "EST_COMMERCIAL",
    canView(a, id, projectId) {
      const d = store(deps, a).find("est_documents", id);
      return (
        d?.kind === kind &&
        d.project_id === projectId &&
        libraryEnabled(deps, a.companyId) &&
        can(a, "est.estimate.view", { projectId })
      );
    },
    resubmitAmount(a, d) {
      const r =
        kind === "ESTIMATE"
          ? target(
              estScope(deps, a, d.project_id, "est.estimate.edit"),
              d.doc_id,
            )
          : store(deps, a).find("est_documents", d.doc_id);
      if (kind === "ESTIMATE")
        check(
          reviewData(estScope(deps, a, d.project_id), r).complete,
          409,
          "Complete all five review checks first",
        );
      if (kind === "ESTIMATE")
        check(
          linesOf(r).length && linesOf(r).every((i) => !i.unpriced && !i.stale),
          422,
          "Price all items and update stale rates first",
        );
      return r.selling_paise ?? r.unit_paise;
    },
    beforeAction(a, d, task, action) {
      if (action !== "approve" || kind !== "ESTIMATE") return;
      const s = store(deps, a);
      const doc = s.find("est_documents", d.doc_id);
      if (JSON.parse(doc.settings).supporting) return;
      const evidence = s.one(
        "SELECT * FROM est_reviews WHERE company_id=? AND estimate_id=? AND deleted_at IS NULL",
        s.c,
        d.doc_id,
      );
      check(
        evidence?.estimate_version === doc.version &&
          JSON.parse(evidence.checks).length === 5,
        409,
        "Complete the review first",
      );
    },
    details(d) {
      const r = store(deps, { companyId: d.company_id }).find(
        "est_documents",
        d.doc_id,
      );
      return { estimate: [r.title, r.source_code, "v" + r.revision, r.due_on] };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        r = s.find("est_documents", d.doc_id);
      const state = d.status === "APPROVED" ? "RELEASED" : d.status;
      if (state !== r.state) {
        if(kind === "ESTIMATE" && state === "RELEASED") publishWbs(deps,s,r);
        s.save("est_documents", { state }, r);
        const review = s.one(
          "SELECT * FROM est_reviews WHERE company_id=? AND estimate_id=? AND deleted_at IS NULL",
          s.c,
          r.id,
        );
        if (review?.estimate_version === r.version)
          s.save("est_reviews", { estimate_version: r.version + 1 }, review);
      }
      if (["RELEASED", "REJECTED", "WITHDRAWN"].includes(state)) s.finish(r.id);
    },
  });
  return {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      est_sheet: (a, id) => sheetFile(deps, a, id),
      est_wbs: (a, id) => sheetFile(deps, a, id, true),
      est_document: (a, id) => estimateFile(deps, a, id),
    },
    workflowResolvers: {
      ...deps.workflowResolvers,
      EST_BID: bidResolver(deps),
      MDM_RATE_ANALYSIS: {
        ...resolver("ANALYSIS"),
        chain: (input) => chainFor(input.scope),
        canView(a, id, projectId) {
          const r = store(deps, a).find("est_documents", id);
          return (
            r?.kind === "ANALYSIS" &&
            r.project_id === projectId &&
            can(a, "mdm.analyse.view", { projectId }) &&
            libraryEnabled(deps, a.companyId)
          );
        },
      },
      EST_ANALYSIS: resolver("ANALYSIS"),
      EST_ESTIMATE: resolver("ESTIMATE"),
    },
  };
}
export const est = {
  code: "est",
  routePrefix: "/est",
  tables: [
    "est_rate_sources",
    "est_settings",
    "est_documents",
    "est_versions",
    "est_sheets",
    "est_sheet_history",
    "est_reviews",
    "est_cost_allocations",
    "est_resources",
    "est_sections",
    "est_items",
    "est_rate_reviews",
  ],
  mount(api, deps) {
    mountHome(api, deps);
    for (const [path, permission, read] of [
      ["rates", "est.rate.view", rates],
      ["register", "est.estimate.view", register],
    ])
      api.get("/est/" + path, (req, res) => {
        const g = estScope(deps, req.actor, req.query.projectId, permission);
        res
          .set("Cache-Control", "private, no-store")
          .json({ data: read(g, req.query) });
      });
  },
};
