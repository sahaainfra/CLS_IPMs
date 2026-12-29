import { randomUUID } from "node:crypto";
import { transaction } from "../../platform/db/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { check } from "../eng/validators.js";

// Registry entries have already been scoped to the person's current roles and flags.
// The people of the site have their work desk behind My work, once it is built.
const siteRoles = ["SUPERVISOR", "SE", "CM"];
export function phoneSlots(entries, roles = []) {
  const slots = new Map(
    entries.map(({ path, icon, name, labelKey }) => [path, { path, icon, name, ...(labelKey ? {labelKey} : {}) }]),
  );
  const work = slots.get("/work");
  if (work && slots.has("/site/desk") && roles.some((r) => siteRoles.includes(r.code)))
    slots.set("/work", { ...work, path: "/site/desk" });
  const menu = { name: "Menu", icon: "menu", path: "menu" };
  const base = ["/home", "/work", "/collab/messages", "/my-day"].map((path) =>
    slots.get(path),
  );
  const fallback = entries.filter(
    (p) => p.menu && !base.some((slot) => slot?.path === p.path),
  );
  const compactBar = base
    .map((slot) => slot ?? fallback.shift())
    .filter(Boolean);
  const scan = slots.get("/field/scan");
  return {
    compactBar: [...compactBar, { ...menu, name: "More", icon: "more" }],
    bottomBar: scan
      ? [...compactBar.slice(0, 2), scan, ...compactBar.slice(2, 3), menu]
      : [...compactBar, menu],
  };
}

export function favourites(deps, actor, entries, method, body, key) {
  const { db, clock = Date.now } = deps;
  const { companyId, userId } = actor;
  const pages = entries.filter((e) => e.menu);
  const permitted = new Set(pages.map((p) => p.path));
  return transaction(db, () => {
    const row = db
      .prepare(
        "SELECT id,paths FROM ui_favourites WHERE company_id=? AND user_id=? AND deleted_at IS NULL",
      )
      .get(companyId, userId);
    const before = row
      ? JSON.parse(row.paths)
      : [
          "/projects",
          "/site",
          "/proc",
          "/inv",
          "/finance/setup",
          "/quality",
          "/hr/home",
          "/safety",
          "/planning",
          "/plant",
          "/pay/home",
          "/collab/messages",
        ].filter((p) => permitted.has(p));
    const visible = (paths) => paths.filter((p) => permitted.has(p));
    if (method === "get") return { paths: visible(before), saved: !!row };
    const input = method === "put" ? body?.paths : [body?.path];
    check(
      Array.isArray(input) &&
        input.length <= 100 &&
        new Set(input).size === input.length &&
        input.every(
          (p) => typeof p === "string" && /^\/[\w/-]{1,160}$/.test(p),
        ),
      422,
      "Choose valid pages",
    );
    check(
      input.every((path) => permitted.has(path)),
      403,
      "Page unavailable",
    );
    if (method === "post")
      check(
        typeof key === "string" && /^[\w-]{1,128}$/.test(key),
        422,
        "Idempotency key required",
      );
    const path = input[0];
    const paths =
      method === "put"
        ? input
        : method === "delete"
          ? before.filter((p) => p !== path)
          : before.includes(path)
            ? before
            : [path, ...before];
    check(paths.length <= 100, 422, "Too many pages");
    if (!row || JSON.stringify(paths) !== row.paths) {
      const now = new Date(clock()).toISOString(),
        id = row?.id ?? randomUUID();
      db.prepare(
        `INSERT INTO ui_favourites(id,company_id,user_id,paths,created_at,created_by,updated_at,updated_by)
 VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(company_id,user_id) DO UPDATE SET paths=excluded.paths,updated_at=excluded.updated_at,updated_by=excluded.updated_by,deleted_at=NULL,version=ui_favourites.version+1`,
      ).run(
        id,
        companyId,
        userId,
        JSON.stringify(paths),
        now,
        userId,
        now,
        userId,
      );
      writeAudit(
        db,
        companyId,
        "ui_favourites",
        id,
        row ? { paths: before } : null,
        { paths },
        userId,
      );
    }
    return { paths: visible(paths), saved: true };
  });
}
