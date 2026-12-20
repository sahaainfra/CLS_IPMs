import { components, saveComponent, payslips } from "./components.js";
import { service } from "./service.js";
export const payRoutes = [
  ["/pay/reports", (s) => s.list()],
  ["/pay/reports/:key", (s, p) => s.report(p.key)],
  [
    "/pay/warnings",
    (s) => [
      { title: "No bank account", rows: s.report("no-bank").rows },
      {
        title: "Check days",
        rows: s
          .report("attendance-vs-pay")
          .rows.filter((r) => r.match === "Check days"),
      },
    ],
  ],
  ["/pay/home", (s) => s.overview()],
  ["/pay/runs", (s) => s.runs()],
  ["/pay/runs/:id", (s, p) => s.runs(p.id)],
  ["/pay/wage-register", (s) => s.report("wage-register")],
];
export function mount(api, deps) {
  api.get("/pay/components", (req, res) =>
    res
      .set("Cache-Control", "private, no-store")
      .json({ data: components(deps, req.actor, req.query.projectId) }),
  );
  api.post("/pay/components", (req, res) =>
    res.json({
      data: saveComponent(
        deps,
        req.actor,
        req.body,
        req.get("Idempotency-Key"),
      ),
    }),
  );
  api.get("/pay/my-payslips", (req, res) =>
    res
      .set("Cache-Control", "private, no-store")
      .json({ data: payslips(deps, req.actor, req.query) }),
  );
  for (const [path, load] of payRoutes)
    api.get(path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      res.json({ data: load(service(deps, req.actor, req.query), req.params) });
    });
}
