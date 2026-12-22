import { check } from "../eng/validators.js";
import { target } from "./documents.js";
import { linesOf } from "./provision.js";
import { sheetFile } from "./sheets.js";
import { bidResolver } from "./review.js";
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
          linesOf(r).length && linesOf(r).every((i) => !i.unpriced && !i.stale),
          422,
          "Price all items and update stale rates first",
        );
      return r.selling_paise ?? r.unit_paise;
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
      if (state !== r.state) s.save("est_documents", { state }, r);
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
