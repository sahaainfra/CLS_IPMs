import express from "express";
import { createHash } from "node:crypto";
import { importRight, importType, mostBytes } from "../../../shared/sorImport.js";
import { replay } from "../../platform/http/idempotency.js";
import { check } from "../eng/validators.js";
import { applyImport, compareImport, excelTypes, exportBook, importScope, listImports, postImport, previewImport, putMap, readImport } from "./sorImports.js";
// The routes of the import of a schedule. All of them need one right.
const root = "/mdm/sor/";
const handlers = [
  ["get", "imports", (d, r) => listImports(d, r.actor, r.query)],
  ["post", "imports", (d, r, key) => postImport(d, r.actor, r.query, r.file, key), 201],
  ["get", "imports/:id", (d, r) => readImport(d, r.actor, r.params.id)],
  ["put", "imports/:id/map", (d, r) => putMap(d, r.actor, r.params.id, r.body)],
  ["get", "imports/:id/preview", (d, r) => previewImport(d, r.actor, r.params.id)],
  ["get", "imports/:id/compare", (d, r) => compareImport(d, r.actor, r.params.id, r.query)],
  ["post", "imports/:id/apply", (d, r) => applyImport(d, r.actor, r.params.id), 201],
  ["get", "books/:id/export.xlsx", (d, r) => exportBook(d, r.actor, r.params.id)],
];
export const importRoutes = handlers.map(([method, path]) => [method, root + path, importRight]);
export function mountImports(api, deps) {
  const binary = express.raw({ type: importType, limit: mostBytes, inflate: false });
  for (const [method, path, run, status = 200] of handlers) {
    const upload = method === "post" && path === "imports",
      first = (req, res, next) => {
        res.set("Cache-Control", "private, no-store");
        // The right comes before the file is taken in.
        importScope(deps, req.actor);
        if (method !== "get") {
          check(req.get("sec-fetch-site") !== "cross-site", 403, "Forbidden");
          check(req.is(upload ? importType : "application/json"), 415, upload ? "Choose the Excel file" : "JSON required");
        }
        next();
      };
    const answer = (req, res) => {
      if (method === "get") {
        const data = run(deps, req);
        return data.bytes ? res.attachment(data.fileName).type(excelTypes.xlsx).send(data.bytes) : res.json({ data });
      }
      if (!upload) check(req.body && typeof req.body === "object", 422, "Check the request");
      const result = replay(deps, req, () => ({ status, body: { data: run(deps, req, req.get("Idempotency-Key")) } }));
      return res.status(result.status).json(result.body);
    };
    if (!upload) api[method](root + path, first, answer);
    else
      api.post(root + path, first, binary, async (req, res) => {
        check(Buffer.isBuffer(req.body) && req.body.length, 422, "Choose the Excel file");
        req.file = req.body;
        // A repeated request is known by the hash of the file, not by its bytes.
        req.body = { sha256: createHash("sha256").update(req.file).digest("hex") };
        if (deps.scanFile) check((await deps.scanFile(req.file, importType)) === true, 422, "File failed scanning");
        return answer(req, res);
      });
  }
}
