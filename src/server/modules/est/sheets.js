import { bendPreview, diameters, shapes } from "../../../shared/estPages.js";
import { check, valid } from "../eng/validators.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { store } from "../updates/store.js";
import { libraryEnabled } from "./library.js";

export const allowed = (g, p, key) =>
  can(g.actor, "est." + key, { projectId: p });
export const integer = (v, min = 0, max = 1000000000) =>
  Number.isSafeInteger(v) && v >= min && v <= max;
const byKind = (k) => (k === "bbs" ? "bb.view" : "takeoff.view");
export function sheetFile(deps, a, id, drawing = false) {
  const s = store(deps, a),
    r = drawing ? s.find("proj_wbs", id) : s.find("est_sheets", id);
  if (
    !r ||
    (!drawing && r.kind !== "takeoff") ||
    !libraryEnabled(deps, s.c) ||
    !isEnabled(deps.db, "ff.est.p0902", deps.config.mode, s.c)
  )
    return null;
  const projectId = r.project_id,
    canView =
      can(a, "est.takeoff.view", { projectId }) &&
      can(a, "est.estimate.view", { projectId });
  return {
    projectId,
    canView,
    canAttach:
      canView &&
      can(a, "core.file.attach", { projectId }) &&
      (!drawing || can(a, "est.estimate.edit", { projectId })),
    name: r.code,
    link: drawing
      ? "/est/takeoffs?" + new URLSearchParams({ project: projectId })
      : "/est/takeoff?" + new URLSearchParams({ project: projectId, id }),
    canRemove: false,
    attachmentKinds: ["PROOF"],
  };
}
function normalize(kind, line) {
  check(line && valid(line.mark), 422, "Enter a mark");
  const mark = line.mark.trim();
  if (kind === "bbs") {
    const { diameter, shape, count, a, b = 0, c = 0, allowance = 0 } = line;
    check(
      diameters.includes(diameter) &&
        Object.hasOwn(shapes, shape) &&
        integer(count, 1, 100000) &&
        integer(a, 1, 100000) &&
        integer(b, shapes[shape] >= 2 ? 1 : 0, 100000) &&
        integer(c, shape === "U" ? 1 : 0, 100000) &&
        integer(allowance, -10000, 10000),
      422,
      "Check bar dimensions and count",
    );
    const row = { mark, diameter, shape, count, a, b, c, allowance };
    const preview = bendPreview(row);
    check(preview.cutMm > 0, 422, "Check cut length");
    return { ...row, ...preview };
  }
  const { unit, material, quantityMilli, factorMilli, materialUnit } = line;
  check(
    [unit, material, materialUnit].every(valid) &&
      integer(quantityMilli, 1) &&
      integer(factorMilli, 1, 1000000),
    422,
    "Check measure, material and factor",
  );
  return { mark, unit, material, quantityMilli, factorMilli, materialUnit };
}
export function saveSheet(g, kind, b) {
  const { s } = g,
    p = b.projectId,
    old = b.id ? s.find("est_sheets", b.id) : null;
  check(
    allowed(g, p, byKind(kind)) && allowed(g, p, "estimate.edit"),
    403,
    "Sheet edit denied",
  );
  check(
    !b.id || (old?.project_id === p && old.kind === kind),
    404,
    "Sheet unavailable",
  );
  check(!old || old.version === b.version, 409, "Sheet changed");
  check(
    valid(b.title) &&
      valid(b.code) &&
      valid(b.wbsId) &&
      s.find("proj_wbs", b.wbsId)?.project_id === p,
    422,
    "Choose a WBS item, code and title",
  );
  check(
    Array.isArray(b.lines) && b.lines.length > 0 && b.lines.length <= 500,
    422,
    "Add 1 to 500 lines",
  );
  const rows = b.lines.map((line) => normalize(kind, line));
  check(
    new Set(rows.map((x) => x.mark.toUpperCase())).size === rows.length,
    422,
    "Use unique marks",
  );
  const code = b.code.trim();
  const conflict = s.one(
    "SELECT id FROM est_sheets WHERE company_id=? AND project_id=? AND kind=? AND code=?",
    s.c,
    p,
    kind,
    code,
  );
  check(!conflict || conflict.id === old?.id, 409, "Sheet code in use");
  if (old)
    s.save("est_sheet_history", {
      sheet_id: old.id,
      project_id: p,
      revision: old.version,
      lines: old.lines,
    });
  const id = s.save(
    "est_sheets",
    {
      project_id: p,
      kind,
      code,
      title: b.title.trim(),
      wbs_id: b.wbsId,
      lines: JSON.stringify(rows),
    },
    old,
  );
  return { id, version: (old?.version || 0) + 1 };
}
function differences(r, old, explode) {
  const collect = (lines) => {
    const map = new Map();
    for (const l of lines) {
      const name = explode ? l.material : l.mark,
        unit = explode ? l.materialUnit : l.unit;
      const amount = explode
        ? Math.round((l.quantityMilli * l.factorMilli) / 1000)
        : l.quantityMilli;
      const key = JSON.stringify([name, unit]);
      map.set(key, {
        name,
        unit,
        amount: (map.get(key)?.amount ?? 0) + amount,
        line: l,
      });
    }
    return map;
  };
  const before = collect(old),
    after = collect(r.lines);
  return [...new Set([...before.keys(), ...after.keys()])].flatMap((k) => {
    const a = before.get(k),
      b = after.get(k);
    const unchanged =
      a &&
      b &&
      (explode
        ? a.amount === b.amount
        : JSON.stringify(a.line) === JSON.stringify(b.line));
    if (unchanged && !explode) return [];
    const { name, unit } = a || b;
    return [
      {
        sheet: r.code,
        project: r.project_id,
        name,
        unit,
        previous: a?.amount ?? 0,
        current: b?.amount ?? 0,
        change: !a
          ? "Added"
          : !b
            ? "Removed"
            : unchanged
              ? "Unchanged"
              : "Changed",
      },
    ];
  });
}
export function sheets(g, page, q) {
  const { s, projects } = g,
    kind = page.startsWith("bbs") ? "bbs" : "takeoff";
  const rows = projects
    .flatMap(({ code }) =>
      s.all(
        "SELECT r.*,w.name AS wbs FROM est_sheets r JOIN proj_wbs w ON w.id=r.wbs_id AND w.company_id=r.company_id AND w.project_id=r.project_id WHERE r.company_id=? AND r.project_id=? AND r.kind=? AND r.deleted_at IS NULL ORDER BY r.code",
        s.c,
        code,
        kind,
      ),
    )
    .map((r) => ({
      ...r,
      lines: JSON.parse(r.lines),
      canEdit: allowed(g, r.project_id, "estimate.edit"),
      files:
        isEnabled(g.deps.db, "ff.core.files", g.deps.config.mode, s.c) &&
        can(g.actor, "core.file.view", { projectId: r.project_id }),
    }));
  const selected = q.id ? rows.filter((r) => r.id === q.id) : rows;
  check(!q.id || selected.length, 404, "Sheet unavailable");
  if (page === "bbs-summary") {
    const weights = diameters.map((diameter) => ({
      diameter,
      grams: selected
        .flatMap((r) => r.lines)
        .filter((l) => l.diameter === diameter)
        .reduce((n, l) => n + l.grams, 0),
    }));
    return { weights, total: weights.reduce((n, r) => n + r.grams, 0) };
  }
  if (page.startsWith("mto-"))
    return {
      rows: selected.flatMap((r) => {
        const old = s.one(
          "SELECT lines FROM est_sheet_history WHERE company_id=? AND project_id=? AND sheet_id=? AND revision=?",
          s.c,
          r.project_id,
          r.id,
          r.version - 1,
        );
        return differences(
          r,
          JSON.parse(old?.lines ?? "[]"),
          page === "mto-explosion",
        );
      }),
    };
  const wbs = projects
    .filter((p) => allowed(g, p.code, "estimate.edit"))
    .flatMap((p) =>
      s.all(
        "SELECT id,code,name,project_id FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
        s.c,
        p.code,
      ),
    );
  return { rows: selected, wbs };
}
