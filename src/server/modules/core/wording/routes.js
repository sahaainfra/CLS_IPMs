import { register, workbook } from "./register.js";
import { marks } from "./marks.js";
import { check } from "../../eng/validators.js";
import { workflow } from "../../../platform/workflow/service.js";
import { wording } from "./service.js";
import { can } from "../../../platform/authz/index.js";
const view = "core.words.view",
  session = "iam.session.view";
export const correctionRoutes = [
  ["get", "/core/words", view, "list"],
  ["get", "/core/words/export", view, "export"],
  ["post", "/core/words/import/preview", view, "preview"],
  ["post", "/core/words/import", view, "import"],
  ["get", "/core/words/live", session, "live"],
  ["post", "/core/words/settings", "core.company.manage", "configure"],
  ["post", "/core/words/suggest", session, "suggest"],
  ["post", "/core/words/:id/correct", "core.words.edit", "correct"],
  ["post", "/core/words/:id/review", view, "review"],
  ["post", "/core/words/changes/:id/approve", "core.words.approve", "approve"],
  ["post", "/core/words/changes/:id/not-taken", view, "not-taken"],
  ["post", "/core/words/changes/:id/undo", view, "undo"],
  ["get", "/core/words/:id", view, "detail"],
];
export function mountCorrections(api, deps) {
  for (const [method, path, permission, action] of correctionRoutes)
    api[method](path, async (req, res) => {
      const actor = req.actor;
      const service = wording(deps, actor);
      check(can(actor, permission), 403, "Access denied");
      check(req.get("sec-fetch-site") !== "cross-site", 403, "Forbidden");
      res.set("Cache-Control", "private, no-store");
      const { id } = req.params,
        b = req.body ?? {};
      if (action === "list")
        return res.json({
          data: {
            ...register(deps.db, actor.companyId, req.query),
            options: service.options(),
          },
        });
      if (action === "export") {
        const result = await workbook(
          register(
            deps.db,
            actor.companyId,
            { language: req.query.language },
            true,
          ).rows,
          actor.name,
        );
        return res.attachment("Words.xlsx").send(result);
      }
      if (action === "preview")
        return res.json({ data: marks(deps, actor, service, b, false) });
      if (action === "live")
        return res.json({ data: service.live(Number(req.query.since ?? 0)) });
      if (action === "detail") return res.json({ data: service.detail(id) });
      check(req.is("application/json"), 415, "JSON required");
      const data = workflow(deps).idempotent(
        actor,
        req.get("Idempotency-Key"),
        ["words", action, id, b],
        () => {
          if (action === "import") return marks(deps, actor, service, b, true);
          if (action === "configure") return service.configure(b);
          if (action === "suggest") return service.propose(b.wordId, b, true);
          if (action === "correct") return service.propose(id, b);
          if (action === "review") return service.review(id, b);
          return service.decide(id, action, b, req.sessionId);
        },
      );
      res.json({ data });
    });
}
