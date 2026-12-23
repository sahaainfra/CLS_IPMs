import {
  componentAccess,
  history,
  listComponents,
  revise,
} from "./components.js";
import { payslipPdf } from "./payslipPdf.js";
import { noBank, runWarnings } from "./bank.js";
import { myPayslips } from "./slips.js";
import { pages } from "../../../shared/payPages.js";
import { check } from "../eng/validators.js";
import { replay } from "../../platform/http/idempotency.js";
import { authorize } from "./index.js";
import { readPage, saveDocument, submitDocument } from "./documents.js";
export const pageRoutes = Object.entries(pages).flatMap(([k, def]) => {
  const path = "/pay/pages/" + k,
    read = "pay.payroll.view",
    write = "pay.payroll.create";
  return [
    ["get", path, read, k],
    ["get", path + "/:id", read, k],
    ...(def.view
      ? []
      : [
          ["post", path, write, k],
          ["put", path + "/:id", write, k],
          ["post", path + "/:id/submit", write, k],
        ]),
  ];
});
for (const path of ["/pay/my-payslips", "/pay/my-payslips/:id"])
  pageRoutes.push(["get", path, "ui.home.view", "my-payslips"]);
pageRoutes.push(
  ["get", "/pay/runs/:id/warnings", "pay.payroll.view", "warnings"],
  ["get", "/pay/no-bank", "pay.payroll.view", "no-bank"],
);
pageRoutes.push(["get", "/pay/my-payslips/:id/pdf", "ui.home.view", "pdf"]);
pageRoutes.push(
  ["get", "/pay/components", "pay.payroll.view", "master"],
  [
    "get",
    "/pay/components/:id/history",
    "pay.payroll.view",
    "component-history",
  ],
  ["post", "/pay/components/:id/revisions", "pay.payroll.create", "revise"],
);
export function mountPages(api, deps) {
  for (const [method, path, permission, k] of pageRoutes)
    api[method](path, async (req, res) => {
      const a = req.actor,
        b = req.body,
        id = req.params.id;
      if (k === "revise") componentAccess(deps, a, id, b?.projectId, true);
      else if (k !== "master" && k !== "component-history")
        authorize(deps, a, permission);
      if (["no-bank", "warnings"].includes(k))
        authorize(
          deps,
          a,
          "pay.report.bank",
          req.query.projectId === "all" ? undefined : req.query.projectId,
        );
      res.set("Cache-Control", "no-store");
      if (k === "pdf") {
        const { fileName, bytes } = await payslipPdf(
          deps,
          a,
          id,
          req.query.lang ?? req.query.language,
        );
        return res.attachment(fileName).type("application/pdf").send(bytes);
      }
      if (method === "get") {
        const data =
          k === "master"
            ? listComponents(deps, a, req.query)
            : k === "component-history"
              ? history(deps, a, id, req.query.projectId)
              : k === "no-bank"
                ? noBank(deps, a, req.query.projectId)
                : k === "warnings"
                  ? runWarnings(deps, a, id, req.query.group)
                  : k === "my-payslips"
                    ? myPayslips(deps, a, req.query.projectId, id)
                    : readPage(deps, a, k, req.query, id);
        return res.json({
          data,
          ...(id
            ? {}
            : {
                page: {
                  page: 1,
                  size: data.rows.length,
                  total: data.rows.length,
                },
              }),
        });
      }
      check(
        b &&
          req.is("application/json") &&
          req.get("sec-fetch-site") !== "cross-site",
        403,
        "Invalid request",
      );
      const result = replay(deps, req, () => ({
        status: 200,
        body: {
          data:
            k === "revise"
              ? revise(deps, a, id, b)
              : path.endsWith("/submit")
                ? submitDocument(deps, a, k, b, id, req.get("Idempotency-Key"))
                : saveDocument(deps, a, k, b, id),
        },
      }));
      res.status(result.status).json(result.body);
    });
}
