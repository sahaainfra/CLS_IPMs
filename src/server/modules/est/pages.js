import { setting } from "./settings.js";
import { costDefaults, profileOf } from "./ohp.js";
import { today } from "../updates/store.js";
import { pages } from "../../../shared/estPages.js";
import { estScope } from "./library.js";
import { allowed, saveSheet, sheets } from "./sheets.js";
import { reviewData, saveReview } from "./review.js";
import {
  resourceSummary,
  revise,
  summaries,
  target,
  taxes,
  versions,
} from "./documents.js";
import { check, valid } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import { replay } from "../../platform/http/idempotency.js";
const routes = pages.map(([path, , permission, flag]) => [
  "get",
  path,
  permission,
  flag,
]);
export const pageRoutes = [
  ...routes,
  ["get", "/est/taxes", "est.estimate.create", "ff.est.p0901"],
  ...[
    ["import", "estimate.import", 1],
    ["edit", "estimate.edit", 1],
    ["submit", "estimate.edit", 1],
    ["takeoff", "takeoff.view", 2],
    ["bbs/sheet", "bb.view", 2],
    ["review", "review.perform", 3],
    ["bid-price", "bid.edit", 3],
  ].map(([path, permission, flag]) => [
    "post",
    "/est/" + path,
    "est." + permission,
    "ff.est.p090" + flag,
  ]),
];
function scope(deps, a, body, permission, flag, write, path) {
  const p = body?.projectId ?? "all";
  if (write) check(valid(p) && p !== "all", 422, "Choose one project");
  const g = estScope(deps, a, p, permission);
  check(
    isEnabled(deps.db, flag, deps.config.mode, g.s.c),
    404,
    "Page disabled",
  );
  const required = ["estimate.view"];
  if (write && flag.endsWith("2")) required.push("estimate.edit");
  if (write && flag.endsWith("3")) required.push("review.view");
  if (write && ["bid-price", "import", "edit"].includes(path))
    required.push("estimate.cost");
  g.projects = g.projects.filter(({ code }) =>
    required.every((k) => allowed(g, code, k)),
  );
  check(g.projects.length, 403, "Estimate permission denied");
  return g;
}
function read(g, path, q, flag) {
  if (path === "taxes") {
    const ohp =
      g.projects.length === 1
        ? profileOf(g, g.projects[0].code, q.day || today(g.deps))
        : null;
    return {
      rows: taxes(g, q.day),
      defaults: ohp
        ? costDefaults(ohp)
        : setting(g.s, "est.addons.default")?.value,
      profile: ohp && ohp.code + " v" + ohp.revision + " · " + ohp.name,
    };
  }
  if (flag.endsWith("2")) return sheets(g, path, q);
  const options = summaries(g).filter(
    (x) => path !== "import" || ["DRAFT", "RETURNED"].includes(x.state),
  );
  const selected = q.id
    ? options.find((r) => r.id === q.id)
    : options
        .slice()
        .sort(
          (a, b) =>
            (path === "import"
              ? Number(b.state === "DRAFT") - Number(a.state === "DRAFT")
              : 0) || b.revision - a.revision,
        )[0];
  check(!q.id || selected, 404, "Estimate unavailable");
  if (!selected) return { options };
  const r = target(g, selected.id);
  const info =
    path === "compare"
      ? { versions: versions(g, r) }
      : path === "resources"
        ? resourceSummary(g, r)
        : path === "import"
          ? {}
          : reviewData(g, r);
  return { options, selected, ...info };
}
export function mountPages(api, deps) {
  for (const [method, path, permission, flag] of pageRoutes)
    api[method](path, (req, res) => {
      const write = method === "post",
        name = path.slice(5),
        b = write ? req.body : req.query;
      const g = scope(deps, req.actor, b, permission, flag, write, name);
      res.set("Cache-Control", "private, no-store");
      if (!write) return res.json({ data: read(g, name, b, flag) });
      const key = req.get("Idempotency-Key");
      const result = replay(deps, req, () => {
        const data = flag.endsWith("2")
          ? saveSheet(g, name === "takeoff" ? "takeoff" : "bbs", b)
          : flag.endsWith("3")
            ? saveReview(g, target(g, b.id), b, name === "bid-price", key)
            : revise(g, b, name, key);
        return { status: 200, body: { data } };
      });
      res.status(result.status).json(result.body);
    });
}
