import express from "express";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../../../../dist/", import.meta.url));
const noCache = "no-store";

export function mountBuiltApp(app, { mode, distRoot = dist }) {
  if (!["staging", "production"].includes(mode)) return;
  const files = express.static(distRoot, {
    index: false,
    redirect: false,
    setHeaders(res, file) {
      const hashed = /-[a-zA-Z0-9_-]{8,}\.[a-zA-Z0-9]+$/.test(basename(file));
      res.setHeader(
        "Cache-Control",
        hashed && extname(file) !== ".html"
          ? "public, max-age=31536000, immutable"
          : noCache,
      );
    },
  });
  app.use((req, res, next) => {
    if (!["GET", "HEAD"].includes(req.method)) return next();
    let path;
    try {
      path = decodeURIComponent(req.path);
    } catch {
      return next();
    }
    if (
      /^\/+(?:api)(?:\/|$)/i.test(path) ||
      path.includes("\\") ||
      path.split("/").some((part) => part.startsWith("."))
    )
      return next();
    files(req, res, (error) => {
      if (error) return next(error);
      if (extname(path) || path.startsWith("/assets/") || !req.accepts("html"))
        return next();
      res.set("Cache-Control", noCache);
      res.sendFile(
        join(distRoot, "index.html"),
        { cacheControl: false },
        (err) => {
          if (err) next(err);
        },
      );
    });
  });
}
