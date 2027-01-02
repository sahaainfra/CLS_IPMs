import { rateAnalyses, impact } from "./rates.js";
import { editionScope, schedules, submitEdition } from "./schedules.js";
import { anyBookItems } from "./sorLibrary.js";
import { mountLibrary } from "./sorRoutes.js";
import { mountImports } from "./sorImportRoutes.js";
import { basicRates } from "./basicRates.js";
import { mountBasic } from "./basicRoutes.js";
import { categoryList, history, label, labelSize } from "./categories.js";
import { gstLookup, taxOverview, itemGst } from "./tax.js";
import { summary, registerReport } from "./reports.js";
import { check } from "../eng/validators.js";
import { scope } from "./access.js";
import { nextCode, checkItem, requestItem } from "./items.js";
import { register } from "./service.js";
import { readPage, writePage } from "./pages.js";
import { mdmHome } from "./home.js";
import { listAuthorities, listDisciplines } from "./books.js";
import { mountPartners } from "./partnerRoutes.js";
import { replay } from "../../platform/http/idempotency.js";
const reads = {
  "rate-analyses": rateAnalyses,
  "rate-analyses/:id": rateAnalyses,
  "sor/authorities": listAuthorities,
  "sor/disciplines": listDisciplines,
  "sor/books": schedules,
  "sor/books/:id/items": anyBookItems,
  "item-categories": (d, a, q) =>
    q.report === "items-by-category"
      ? registerReport(d, a, q.report, q)
      : categoryList(d, a, q),
  "item-categories/:id/history": (d, a, q, id) => history(d, a, id, q),
  "label-settings": (d, a) => labelSize(d, a),
  "tax/gst": gstLookup,
  "tax/overview": taxOverview,
  "items/:id/gst": (d, a, q, id) => itemGst(d, a, id, q),
  reports: summary,
  "reports/:key": (d, a, q, key) => registerReport(d, a, key, q),
  // With a place the basic rates of that place, without one the register of the rates
  // of the projects.
  "resource-rates": (d, a, q) =>
    ["level", "state", "city"].some((k) => q[k])
      ? basicRates(d, a, q)
      : registerReport(d, a, "item-rates", q),
  items: (d, a, q) => {
    const key =
      q.report ||
      (["INACTIVE", "SUPERSEDED"].includes(q.status)
        ? "items-inactive"
        : ["ACTIVE", undefined, ""].includes(q.status)
          ? "item-register"
          : "item-requests");
    check(
      [
        "item-missing-tax",
        "item-requests",
        "items-inactive",
        "item-register",
      ].includes(key),
    );
    return registerReport(d, a, key, q);
  },
  ...Object.fromEntries(
    Object.entries({
      "items/register": "item-register",
      duplicates: "item-duplicates",
      "change-requests": "item-changes",
      "partners/register": "item-suppliers",
      "tax/register": "item-tax-list",
    }).map(([path, key]) => [path, (d, a, q) => registerReport(d, a, key, q)]),
  ),
};
export const mdmRoutes = [
  ["post", "/mdm/rate-analyses/impact", "impact"],
  ["post", "/mdm/sor/books", "edition"],
  ...Object.keys(reads).map((path) => ["get", "/mdm/" + path, path]),
  ["get", "/mdm/items/:id/label.pdf", "label"],
  ["put", "/mdm/label-settings", "size"],
  ["get", "/mdm/items/next-code", "preview"],
  ["post", "/mdm/items/check", "check"],
  ["post", "/mdm/items", "request"],
  ["get", "/mdm/home", "home"],
  ["get", "/mdm/pages/:key", "list"],
  ["get", "/mdm/pages/:key/record", "record"],
  ["post", "/mdm/pages/:key", "create"],
  ["put", "/mdm/pages/:key", "edit"],
  ["post", "/mdm/pages/:key/submit", "submit"],
];
function mountPages(api, deps) {
  for (const [method, path, action] of mdmRoutes)
    api[method](path, async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const key = req.params.key,
        a = req.actor;
      if (Object.hasOwn(reads, action)) {
        const data = reads[action](deps, a, req.query, req.params.id ?? key);
        return res.json({
          data,
          ...(data.rows
            ? {
                page: {
                  page: data.page || 1,
                  size: data.size || data.rows.length,
                  total: data.total ?? data.rows.length,
                },
              }
            : {}),
        });
      }
      if (action === "impact")
        return res.json({ data: impact(deps, a, req.body) });
      if (action === "edition") {
        const gate = editionScope(deps, a, req.body);
        const result = replay(deps, req, () => ({
          status: 200,
          body: {
            data: submitEdition(gate, req.body, req.get("Idempotency-Key")),
          },
        }));
        return res.status(result.status).json(result.body);
      }
      if (action === "label") {
        const pdf = await label(deps, a, req.params.id, req.query.projectId);
        return res
          .attachment(pdf.code + ".pdf")
          .type("application/pdf")
          .send(pdf.bytes);
      }
      if (action === "size") {
        check(labelSize(deps, a).editable, 403, "Company permission required");
        check(
          req.is("application/json") &&
            req.body &&
            req.get("sec-fetch-site") !== "cross-site",
        );
        const result = replay(deps, req, () => ({
          status: 200,
          body: { data: labelSize(deps, a, req.body) },
        }));
        return res.status(result.status).json(result.body);
      }
      if (action === "preview")
        return res.json({ data: nextCode(deps, a, req.query) });
      if (action === "check")
        return res.json({ data: checkItem(deps, a, req.body) });
      if (action === "request") {
        scope(deps, a, "items", req.body?.projectId);
        const result = replay(deps, req, () => ({
          status: 200,
          body: { data: requestItem(deps, a, req.body) },
        }));
        return res.status(result.status).json(result.body);
      }
      if (method === "get")
        return res.json({
          data:
            action === "home"
              ? mdmHome(deps, a, req.query.projectId)
              : readPage(deps, a, key, req.query, action === "record"),
        });
      scope(deps, a, key, req.body?.projectId, true);
      const result = replay(deps, req, () => ({
        status: 200,
        body: { data: writePage(deps, a, key, req.body, action) },
      }));
      res.status(result.status).json(result.body);
    });
}

export function mount(api, deps) {
  mountImports(api, deps);
  mountLibrary(api, deps);
  mountBasic(api, deps);
  mountPages(api, deps);
  mountPartners(api, deps);
  api.get("/mdm/register", (req, res) =>
    res
      .set("Cache-Control", "private, no-store")
      .json({ data: register(deps, req.actor, req.query.projectId) }),
  );
}
