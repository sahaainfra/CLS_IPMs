import { payslips } from "./ownStatement.js";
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
  ["/pay/cost-overview", (s) => s.overview()],
  ["/pay/runs", (s) => s.runs()],
  ["/pay/runs/:id", (s, p) => s.runs(p.id)],
  ["/pay/wage-register", (s) => s.report("wage-register")],
];
export function mount(api, deps) {
  api.get("/pay/my-statement", (req, res) =>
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
