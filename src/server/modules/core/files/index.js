import express from "express";
import multer from "multer";
import { files } from "./service.js";
import { permissions } from "./access.js";
import { check } from "../../eng/validators.js";
import { MiB } from "../../../platform/files/media.js";
import { banded } from "../../../platform/files/band.js";

const view = "core.file.view",
  attach = "core.file.attach",
  history = "core.audit.view";
const object = "/ui/objects/:type/:id";
export const fileRoutes = [
  ["post", "/core/files/uploads", "begin", attach],
  ["put", "/core/files/uploads/:id", "chunk", attach],
  ["post", "/core/files/uploads/:id/complete", "complete", attach],
  ["post", "/core/files", "upload", attach],
  ["get", "/core/files", "list", view],
  ["get", "/core/files/:id", "get", view],
  ["get", "/core/files/:id/download", "download", view],
  ["get", "/core/photos", "photos", view],
  ["get", "/core/photo-purposes", "purposes", view],
  ["get", "/core/record-files", "listFiles", view],
  ["post", "/core/record-files", "attach", attach],
  ["delete", "/core/record-files/:linkId", "remove", attach],
  ["get", object + "/documents", "listFiles", view],
  ["post", object + "/documents", "attach", attach],
  ["delete", object + "/documents/:linkId", "remove", attach],
  ["get", object + "/timeline", "history", history],
  ["get", "/core/audit/record", "history", history],
  ["get", "/ui/qr/resolve", "resolve", view],
];
const part = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 25 * MiB, fields: 24, fieldSize: 8192 },
}).single("file");
function multipart(req, res, next) {
  check(req.is("multipart/form-data"), 415, "Multipart file required");
  part(req, res, (err) => {
    if (err)
      return next(
        Object.assign(Error("Invalid upload or size limit exceeded"), {
          status: err.code === "LIMIT_FILE_SIZE" ? 413 : 422,
        }),
      );
    next();
  });
}
export function mountFiles(api, deps) {
  const service = files(deps);
  const { authorize } = permissions(deps);
  for (const [method, path, action, permission] of fileRoutes) {
    const middleware =
      action === "upload"
        ? [multipart]
        : action === "chunk"
          ? [
              express.raw({
                type: "application/octet-stream",
                limit: MiB,
                inflate: false,
              }),
            ]
          : [];
    api[method](
      path,
      (req, res, next) => {
        res.set("Cache-Control", "private, no-store");
        authorize(req.actor, permission);
        const owner = req.get("X-Upload-Owner");
        if (owner)
          check(
            owner ===
              encodeURIComponent(
                JSON.stringify([req.actor.companyId, req.actor.userId]),
              ),
            403,
            "The queued upload belongs to another session",
          );
        check(req.get("sec-fetch-site") !== "cross-site", 403, "Forbidden");
        if (
          (method === "post" || method === "delete") &&
          !middleware.length &&
          action !== "complete"
        )
          check(req.is("application/json"), 415, "JSON required");
        next();
      },
      ...middleware,
      async (req, res) => {
        const { actor, query, params } = req;
        const key = req.get("Idempotency-Key"),
          body = req.body ?? {};
        const target = params.type
          ? { entityType: params.type, entityId: params.id }
          : undefined;
        const source = target ?? query;
        if (action === "download") {
          const file = service.download(actor, params.id, query),
            { bytes, path, mime, name } = file.band
              ? await banded(file, file.band)
              : file;
          res.set("Content-Security-Policy", "default-src 'none'; sandbox");
          if (query.variant === "original") res.attachment(name);
          if (path) return res.type(mime).sendFile(path, { cacheControl: false, dotfiles: "allow" });
          return res.type(mime).send(bytes);
        }
        if (action === "photos" || action === "list")
          return res.json(service.list(actor, query, action === "photos"));
        let data;
        switch (action) {
          case "upload": {
            check(req.file, 422, "File required");
            let meta = body;
            if (body.facts) {
              try {
                meta = JSON.parse(body.facts);
              } catch {
                check(false, 422, "Invalid photo facts");
              }
              check(meta && typeof meta === "object" && !Array.isArray(meta));
            }
            data = await service.upload(
              actor,
              { ...meta, name: req.file.originalname, mime: req.file.mimetype },
              req.file.buffer,
              key,
            );
            break;
          }
          case "begin":
            data = service.begin(actor, body, key);
            break;
          case "chunk": {
            check(
              req.is("application/octet-stream"),
              415,
              "Binary chunk required",
            );
            const offset = query.offset ?? req.get("Upload-Offset");
            check(
              typeof offset === "string" && /^\d+$/.test(offset),
              422,
              "Upload offset required",
            );
            data = service.chunk(actor, params.id, Number(offset), req.body);
            break;
          }
          case "complete":
            data = await service.complete(actor, params.id);
            break;
          case "purposes":
            data = service.purposes(actor);
            break;
          case "resolve":
            data = service.resolve(actor, query.code);
            break;
          case "get":
            data = service.get(actor, params.id);
            break;
          case "attach":
            data = service.attach(actor, { ...body, ...target }, key);
            break;
          case "remove":
            data = service.remove(actor, params.linkId, body.reason, target);
            break;
          case "history":
            return res.json(service.history(actor, { ...query, ...source }));
          case "listFiles":
            data = service.listFiles(actor, source.entityType, source.entityId);
            break;
        }
        res.json({ data });
      },
    );
  }
}
