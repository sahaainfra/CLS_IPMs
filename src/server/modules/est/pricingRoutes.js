import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { replay } from "../../platform/http/idempotency.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { today } from "../updates/store.js";
import { estScope } from "./library.js";
import { builder, chain } from "./analysis.js";
import { placeRates } from "../mdm/basicRates.js";
import { catalogue, sources, syncRate, lookup } from "./sources.js";
import { target, revise } from "./documents.js";
import { linesOf } from "./provision.js";
import { allowed, integer } from "./sheets.js";
import { reviewData, saveReview } from "./review.js";
import { costData, saveCosts } from "./cost.js";
import {
  importBoq,
  grid,
  createEstimateVersion,
  priceItems,
  released,
} from "./boq.js";
import { setDefaults, setting } from "./settings.js";
import { hasProfile } from "./ohp.js";
import { download } from "./priced.js";

export function pricingRoutes() {
  const routes = [];
  mountPricing(null, null, (...args) => routes.push(args));
  return routes;
}
export function mountPricing(api, deps, collect) {
  function route(method, path, permission, fn, options = {}) {
    if (collect)
      return collect(method, path, permission, ...(options.require || []));
    api[method](path, async (req, res) => {
      const write = method !== "get",
        b = (write ? req.body : req.query) || {},
        p = b.projectId || "all",
        id = req.params.id;
      const g = estScope(deps, req.actor, p, permission);
      if (options.flag === "ff.mdm.p0606")
        check(
          isEnabled(deps.db, "ff.mdm.p0603", deps.config.mode, g.s.c),
          404,
          "Item Master disabled",
        );
      const flag = options.flag || "ff.est.p0901";
      check(
        isEnabled(deps.db, flag, deps.config.mode, g.s.c),
        404,
        "Page disabled",
      );
      if (options.single || write)
        check(valid(p) && p !== "all", 422, "Choose a project");
      for (const key of options.require || [])
        check(can(req.actor, key, { projectId: p }), 403, "Permission denied");
      res.set("Cache-Control", "private, no-store");
      const run = () => fn(g, b, id, req.get("Idempotency-Key"));
      if (
        !write ||
        options.preview ||
        (path.endsWith("/boq") && b.commit === false)
      ) {
        const data = run();
        if (options.file)
          return download(res, g, data, b, req.get("Idempotency-Key"));
        return res.json({ data });
      }
      const out = replay(deps, req, () => ({
        status: 200,
        body: { data: run() },
      }));
      res.status(out.status).json(out.body);
    });
  }
  const cost = "est.estimate.cost",
    view = "est.estimate.view",
    edit = "est.estimate.edit",
    analyse = "mdm.analyse.view";
  route("get", "/est/rate-sources", analyse, sources);
  route(
    "get",
    "/est/resource-rates/lookup",
    analyse,
    (g, b) => {
      const date = b.date || today(deps);
      check(valid(b.itemId));
      // The project's own rate first, then the basic rates of the place.
      return (
        lookup(
          [...catalogue(g, b.projectId, date), ...placeRates(g.s, date)],
          { ...b, date },
        ) || null
      );
    },
    { single: true, require: [cost] },
  );
  route(
    "put",
    "/est/resource-rates/:id",
    "mdm.rate.edit",
    (g, b, id) => syncRate(g, id, b),
    { require: [analyse, cost] },
  );
  route("put", "/est/settings", "est.settings.edit", (g, b) => {
    check(
      b.code !== "est.addons.default" || !hasProfile(g, today(deps)),
      409,
      "These percentages come from the released profile of overheads and profit",
    );
    return { id: setDefaults(g.s, b.code, b.value) };
  });
  route(
    "get",
    "/est/settings",
    "est.settings.edit",
    (g) => ({
      ...Object.fromEntries(
        [
          "est.addons.default",
          "est.margin.target",
          "est.unbalanced.band",
          "est.gst.treatment",
        ].map((k) => [k, setting(g.s, k)?.value]),
      ),
      profiles: hasProfile(g, today(deps)),
    }),
    { single: true },
  );
  for (const base of ["/mdm/rate-analyses", "/mdm/analyses"]) {
    for (const [method, suffix, action] of [
      ["get", "/:id/builder", "read"],
      ["post", "/start", "start"],
      ["post", "", "save"],
      ["put", "/:id", "save"],
      ["post", "/:id/recalculate", "recalculate"],
      ["post", "/:id/submit", "submit"],
      ["post", "/:id/amend", "amend"],
    ]) {
      route(
        method,
        base + suffix,
        analyse,
        (g, b, id, key) => builder(g, id, b, action, key),
        {
          single: true,
          require: [cost],
          flag: "ff.mdm.p0606",
          preview: ["start", "recalculate"].includes(action),
        },
      );
    }
  }
  function doc(method, suffix, fn, permission = view, options = {}) {
    route(
      method,
      "/est/estimates/:id/" + suffix,
      permission,
      (g, b, id, key) => {
        const r = target(g, id);
        check(allowed(g, r.project_id, "estimate.view"), 403);
        if (options.draft)
          check(
            ["DRAFT", "RETURNED"].includes(r.state) && r.version === b.version,
            409,
            "Estimate locked or changed",
          );
        return fn(g, r, b, key);
      },
      options,
    );
  }
  const change = { draft: true, require: [cost] };
  doc("post", "boq", importBoq, "est.estimate.import", change);
  doc("put", "items", (g, r, b) => priceItems(g, r, b, false), edit, change);
  doc("post", "items/preview", (g, r, b) => priceItems(g, r, b, true), edit, {
    ...change,
    preview: true,
  });
  doc(
    "get",
    "items/suggest-analysis",
    (g, r, b) => {
      const i = linesOf(r).find((x) => x.id === b.itemId);
      check(i && allowed(g, r.project_id, "estimate.cost"), 403);
      const score = (x) =>
        i.work_item_id && x.workItemId === i.work_item_id
          ? 2
          : i.title.toLowerCase().includes(x.title.toLowerCase().split(" ")[0])
            ? 1
            : 0;
      return {
        rows: released(g, r)
          .filter((x) => x.unit === i.unit)
          .sort((a, b) => score(b) - score(a)),
      };
    },
    edit,
  );
  doc("get", "items", (g, r) =>
    grid(g, r, allowed(g, r.project_id, "estimate.cost")),
  );
  doc("get", "priced-boq", (g, r) => r, view, { file: true });
  doc(
    "get",
    "unbalanced",
    (g, r) => {
      const result = grid(g, r, allowed(g, r.project_id, "estimate.cost"));
      return {
        ...result,
        rows: result.sections.flatMap((s) => s.items.filter((x) => x.check)),
      };
    },
    edit,
  );
  doc(
    "post",
    "version",
    (g, record, b) => createEstimateVersion({ g, record, type: b.type }),
    edit,
    {
      require: [cost, "est.estimate.create"],
    },
  );
  for (const name of ["risks", "indirects", "terms"])
    doc("put", name, (g, r, b) => saveCosts(g, r, b, name), edit, change);
  doc("get", "summary", (g, r) => {
    const canEdit =
      allowed(g, r.project_id, "estimate.edit") &&
      allowed(g, r.project_id, "estimate.cost") &&
      ["DRAFT", "RETURNED"].includes(r.state);
    const review = reviewData(g, r),
      priced =
        linesOf(r).length && linesOf(r).every((i) => !i.unpriced && !i.stale);
    return {
      ...costData(g, r),
      chain: chain(g, r.project_id, "EST_COMMERCIAL"),
      canSubmit: !!(canEdit && review.complete && priced),
      reviewed: review.checks.length,
      reasonDisabled: !review.complete
        ? "Complete all five review checks first"
        : !priced
          ? "Price all items and update stale rates first"
          : "",
      note: r.settings.submissionNote,
      top: linesOf(r)
        .map((i) => ({
          code: i.code,
          title: i.title,
          amount: Math.round((i.quantity_milli * i.rate_paise) / 1000),
        }))
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 5),
    };
  });
  const reviewFlag = { flag: "ff.est.p0903" };
  doc("get", "review", reviewData, "est.review.view", reviewFlag);
  doc(
    "post",
    "reviews",
    (g, r, b, key) => saveReview(g, r, b, false, key),
    "est.review.perform",
    reviewFlag,
  );
  doc(
    "post",
    "submit",
    (g, r, b, key) => revise(g, { ...b, id: r.id }, "submit", key),
    edit,
    change,
  );
  doc(
    "get",
    "bid-summary",
    (g, r) => costData(g, r, reviewData(g, r).discount || 0),
    "est.review.view",
    reviewFlag,
  );
  doc(
    "post",
    "bid-preview",
    (g, r, b) => {
      check(integer(b.discount, 0, 99999));
      return costData(g, r, b.discount);
    },
    "est.review.view",
    { ...reviewFlag, preview: true, require: [cost] },
  );
  for (const action of ["withdraw", "act", "history"])
    doc(action === "history" ? "get" : "post", action, (g, r, b, key) => {
      const f = workflow(deps),
        task = f.protocol(g.actor, { docType: "EST_ESTIMATE", docId: r.id });
      if (action === "history") return task;
      return f.transition(
        g.actor,
        action === "act" ? task.taskId : task.instanceId,
        action,
        b,
        key,
      );
    });
}
