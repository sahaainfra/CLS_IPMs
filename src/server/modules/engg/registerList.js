// The register list, its counts and its Excel sheet, and the drawings that a
// site works from. The database pages and counts the rows.
import { createHash } from "node:crypto";
import {
  copyAcknowledge,
  disciplines,
  drawingCreate,
  drawingImport,
  drawingView,
  issueType,
  registerFlag,
  siteFlag,
  statusCodes,
  transmittalView,
  unreleasedView,
} from "../../../shared/engg.js";
import { registerChips, registerReport, registerSort } from "../../../shared/enggRegister.js";
import { fullDate } from "../../../shared/longDate.js";
import { can } from "../../platform/authz/index.js";
import { reportPaper } from "../core/reportPaper.js";
import { check, valid } from "../eng/validators.js";
import { store, today } from "../updates/store.js";
import { copyWord } from "./copies.js";
import { protocolOf } from "./papers.js";
import { revisionWord } from "./register.js";
import { chosenProjects, inUse, inUseSql, isReleased, revName, toProofSql } from "./service.js";
const states = new Set(Object.values(registerChips).filter(Boolean)),
  json = JSON.stringify,
  within = "IN (SELECT value FROM json_each(?))";
const has = (rule) =>
  `EXISTS(SELECT 1 FROM engg_drawing_revisions r WHERE r.drawing_id=d.id AND r.deleted_at IS NULL AND ${rule})`;
const releasedSql =
    "(r.released_at IS NOT NULL OR (r.source='EARLIER' AND r.state='APPROVED'))",
  withClientSql =
    `r.state='DRAFT' AND r.superseded_at IS NULL AND EXISTS(SELECT 1 FROM engg_transmittal_items i JOIN engg_transmittals t ON t.id=i.transmittal_id WHERE i.revision_id=r.id AND i.response_code IS NULL AND t.direction='OUT' AND t.purpose='APPROVAL' AND t.state='SENT' AND i.deleted_at IS NULL AND t.deleted_at IS NULL AND NOT ${toProofSql})`;
// A drawing belongs to a WBS code by its own link or by the activity that needs
// it. A code covers the codes under it. Three times the code goes in.
const linkedSql = `EXISTS(SELECT 1 FROM engg_drawing_links l WHERE l.drawing_id=d.id AND l.deleted_at IS NULL AND (
  (l.kind='WBS' AND (l.code=? OR substr(l.code,1,length(?)+1)=?||'.'))
  OR (l.kind='ACTIVITY' AND EXISTS(SELECT 1 FROM plan_activities a WHERE a.company_id=l.company_id AND a.project_id=l.project_id AND a.code=l.code AND a.deleted_at IS NULL AND (a.wbs_code=? OR substr(a.wbs_code,1,length(?)+1)=?||'.')))))`;
const six = (code) => Array(6).fill(code);
const page = (q, most = 100) => {
  const number = Number(q.page ?? 1),
    size = Number(q.size ?? 50);
  check(
    Number.isSafeInteger(number) &&
      number > 0 &&
      Number.isSafeInteger(size) &&
      size > 0 &&
      size <= most,
    422,
    "Check the page",
  );
  return { page: number, size };
};
const words = (q, ...names) =>
  names.map((name) => {
    check(!q[name] || valid(q[name]), 422, "Check the filter");
    return q[name]?.trim() || null;
  });
const byDrawing = (s, sql, ids) =>
  Map.groupBy(s.all(sql, s.c, json(ids)), (x) => x.drawing_id);
// Who may see a revision before its release sees every drawing. The others see
// a drawing from its first released revision on.
function visible(actor, projects) {
  const [all, some] = [true, false].map((full) =>
    json(
      projects
        .map((p) => p.code)
        .filter((projectId) => can(actor, unreleasedView, { projectId }) === full),
    ),
  );
  return {
    all,
    sql: `(d.project_id ${within} OR (d.project_id ${within} AND ${has(releasedSql)}))`,
    args: [all, some],
  };
}
function base(deps, actor, q) {
  const projects = chosenProjects(deps, actor, q.projectId, drawingView, registerFlag),
    s = store(deps, actor),
    see = visible(actor, projects),
    [discipline, wbs, search] = words(q, "discipline", "wbs", "q"),
    where = ["d.company_id=?", "d.deleted_at IS NULL", see.sql],
    args = [s.c, ...see.args];
  check(!discipline || Object.hasOwn(disciplines, discipline), 422, "Choose a discipline");
  check([undefined, "", "true", "false"].includes(q.usable), 422, "Check the filter");
  if (discipline) {
    where.push("d.discipline=?");
    args.push(discipline);
  }
  if (wbs) {
    where.push(linkedSql);
    args.push(...six(wbs));
  }
  if (search) {
    where.push("(instr(lower(d.drawing_no),lower(?))>0 OR instr(lower(d.title),lower(?))>0)");
    args.push(search, search);
  }
  if (q.usable) where.push((q.usable === "true" ? "" : "NOT ") + has(inUseSql));
  // What waits is not told to those who may not see it.
  const full = `d.project_id ${within}`,
    sql = `WITH x AS (SELECT d.*,
      ${has(inUseSql)} AS IN_USE,
      (${full} AND ${has("(r.state='SUBMITTED' OR (r.state='APPROVED' AND r.superseded_at IS NULL AND NOT " + releasedSql + "))")}) AS WAITING,
      (${full} AND ${has(withClientSql)}) AS WITH_CLIENT,
      NOT ${has(inUseSql)} AS NOT_USABLE,
      ${has("r.superseded_at IS NOT NULL")} AS SUPERSEDED,
      (SELECT max(r.issued_at) FROM engg_drawing_revisions r WHERE r.drawing_id=d.id AND r.deleted_at IS NULL AND ${releasedSql}) AS last_issued
      FROM engg_drawings d WHERE ${where.join(" AND ")})`;
  return { s, projects, sql, args: [see.all, see.all, ...args] };
}
function drawingRows(deps, actor, s, rows) {
  const ids = rows.map((d) => d.id),
    revisions = byDrawing(
      s,
      `SELECT * FROM engg_drawing_revisions WHERE company_id=? AND deleted_at IS NULL AND drawing_id ${within} ORDER BY sequence DESC`,
      ids,
    ),
    links = byDrawing(
      s,
      `SELECT drawing_id,kind,code,name FROM engg_drawing_links WHERE company_id=? AND deleted_at IS NULL AND drawing_id ${within} ORDER BY CASE kind WHEN 'WBS' THEN 0 WHEN 'LOCATION' THEN 1 ELSE 2 END,code`,
      ids,
    ),
    copies = byDrawing(
      s,
      `SELECT r.drawing_id,c.revision_id,c.state FROM engg_copies c JOIN engg_drawing_revisions r ON r.id=c.revision_id WHERE c.company_id=? AND c.deleted_at IS NULL AND r.drawing_id ${within}`,
      ids,
    ),
    letters = new Set(
      s
        .all(
          `SELECT r.id FROM engg_drawing_revisions r WHERE r.company_id=? AND r.drawing_id ${within} AND ${withClientSql}`,
          s.c,
          json(ids),
        )
        .map((r) => r.id),
    );
  return rows.map((d) => {
    const g = { deps, actor, s, projectId: d.project_id },
      full = can(actor, unreleasedView, { projectId: d.project_id }),
      seen = (revisions.get(d.id) ?? []).filter((r) => full || isReleased(r)),
      current = seen.find(inUse) ?? seen[0] ?? null,
      next =
        current && seen[0].sequence > current.sequence && seen[0].state !== "WITHDRAWN"
          ? seen[0]
          : null,
      held = (copies.get(d.id) ?? []).filter(
        (c) => c.revision_id === current?.id && c.state !== "SUPERSEDED",
      ),
      tell = (r) =>
        r && {
          id: r.id,
          revision: r.revision,
          statusCode: r.status_code,
          issuedAt: r.issued_at,
          word: revisionWord(g, r, letters.has(r.id)),
          waitingWith:
            r.state === "SUBMITTED"
              ? (protocolOf(g, issueType, r.id)?.waitingWith?.names ?? [])
              : [],
        };
    const now = tell(current);
    return {
      id: d.id,
      projectId: d.project_id,
      number: d.drawing_no,
      title: d.title,
      discipline: d.discipline,
      word: now?.word ?? "Not usable",
      current: now,
      next: tell(next),
      links: (links.get(d.id) ?? [])
        .filter((l) => l.kind !== "CONSTRAINT")
        .map(({ kind, code, name }) => ({ kind, code, name })),
      copies: can(actor, transmittalView, { projectId: d.project_id })
        ? {
            acknowledged: held.filter((c) => c.state === "ACKNOWLEDGED").length,
            total: held.length,
          }
        : null,
      lastIssued: d.last_issued,
    };
  });
}
export function listDrawings(deps, r) {
  const { actor, query: q = {} } = r,
    { s, projects, sql, args } = base(deps, actor, q),
    { page: number, size } = page(q),
    status = q.status || "",
    sort = q.sort || registerSort[0];
  check(!status || states.has(status), 422, "Check the filter");
  check(registerSort.includes(sort), 422, "Check the filter");
  const counts = s.one(
      `${sql} SELECT count(*) AS "ALL",${[...states].map((k) => `coalesce(sum(${k}),0) AS ${k}`).join()} FROM x`,
      ...args,
    ),
    rows = s.all(
      `${sql} SELECT * FROM x ${status ? "WHERE " + status : ""} ORDER BY ${sort === "issued" ? "last_issued DESC," : ""}drawing_no LIMIT ? OFFSET ?`,
      ...args,
      size,
      (number - 1) * size,
    );
  const mayEverywhere = (right) =>
    projects.filter((p) => can(actor, right, { projectId: p.code })).map((p) => p.code);
  return {
    projects,
    rows: drawingRows(deps, actor, s, rows),
    counts,
    page: { page: number, size, total: status ? counts[status] : counts.ALL },
    disciplines: s
      .all(
        `SELECT DISTINCT discipline FROM engg_drawings WHERE company_id=? AND deleted_at IS NULL AND project_id ${within} ORDER BY 1`,
        s.c,
        json(projects.map((p) => p.code)),
      )
      .map((x) => x.discipline),
    wbs: wbsChoices(s, projects),
    canCreate: mayEverywhere(drawingCreate),
    canImport: mayEverywhere(drawingImport),
  };
}
// The WBS codes that a drawing is linked to.
const wbsChoices = (s, projects) =>
  s.all(
    `SELECT DISTINCT l.code,w.name FROM engg_drawing_links l JOIN proj_wbs w ON w.company_id=l.company_id AND w.project_id=l.project_id AND w.code=l.code AND w.deleted_at IS NULL
     WHERE l.company_id=? AND l.kind='WBS' AND l.deleted_at IS NULL AND l.project_id ${within} ORDER BY l.code`,
    s.c,
    json(projects.map((p) => p.code)),
  );
// ---------- Excel and PDF ----------
const text = (key, label, width) => ({ key, label, width, type: "text" });
export function registerSheet(deps, actor, q = {}) {
  const { s, projects, sql, args } = base(deps, actor, q),
    status = q.status || "";
  check(!status || states.has(status), 422, "Check the filter");
  const drawings = drawingRows(
      deps,
      actor,
      s,
      s.all(
        `${sql} SELECT * FROM x ${status ? "WHERE " + status : ""} ORDER BY drawing_no`,
        ...args,
      ),
    ),
    rows = drawings.map((d) => ({
      number: d.number,
      title: d.title,
      discipline: disciplines[d.discipline],
      revision: d.current ? revName(d.current.revision) : "",
      status: d.current ? statusCodes[d.current.statusCode] : "",
      issued: d.current?.issuedAt ? fullDate(d.current.issuedAt) : "",
      word: [d.word, d.next && revName(d.next.revision) + ": " + d.next.word]
        .filter(Boolean)
        .join("; "),
      links: d.links
        .filter((l) => l.kind !== "ACTIVITY")
        .map((l) => l.code)
        .join(", "),
      copies: d.copies?.total ? d.copies.acknowledged + " of " + d.copies.total : "",
    })),
    filters = Object.fromEntries(
      ["status", "discipline", "wbs", "q", "usable"].filter((k) => q[k]).map((k) => [k, q[k]]),
    ),
    asOf = today(deps),
    result = {
      projectId: q.projectId && q.projectId !== "all" ? projects[0].code : "all",
      columns: [
        text("number", "Drawing number", 22),
        text("title", "Title", 40),
        text("discipline", "Discipline", 16),
        text("revision", "Revision", 10),
        text("status", "Status", 20),
        text("issued", "Issued on", 14),
        text("word", "State", 26),
        text("links", "WBS code or place", 24),
        text("copies", "Copies acknowledged", 14),
      ],
      rows,
      totals: { number: rows.length + (rows.length === 1 ? " drawing" : " drawings") },
      notes: "",
      single: null,
    };
  return {
    key: registerReport,
    logKey: registerReport,
    title: "Drawing register",
    asOf,
    filters,
    ...result,
    digest: createHash("sha256").update(json(result)).digest("hex"),
  };
}
export async function registerFile(deps, actor, q) {
  check(["xlsx", "pdf"].includes(q.format), 422, "Choose Excel or PDF");
  return reportPaper(deps, actor, registerSheet(deps, actor, q), q);
}
// ---------- the drawings of a site ----------
// Only what may be built from: in use and released to the work that is asked.
// Nobody records yet who works on which WBS code. A drawing that is released to
// some codes only says so, and the filter leaves it out of every other code.
export function siteDrawings(deps, r) {
  const { actor, query: q = {} } = r,
    projects = chosenProjects(deps, actor, q.projectId, drawingView, siteFlag),
    s = store(deps, actor),
    codes = json(projects.map((p) => p.code)),
    { page: number, size } = page(q),
    [wbs, location, activity, search] = words(q, "wbs", "location", "activity", "q"),
    where = ["r.company_id=?", `r.project_id ${within}`, "d.deleted_at IS NULL", inUseSql],
    args = [s.c, codes];
  if (wbs) {
    where.push(
      linkedSql,
      `(NOT EXISTS(SELECT 1 FROM engg_releases x WHERE x.revision_id=r.id AND x.deleted_at IS NULL) OR EXISTS(SELECT 1 FROM engg_releases x WHERE x.revision_id=r.id AND x.deleted_at IS NULL AND (x.scope='PROJECT'
        OR EXISTS(SELECT 1 FROM json_each(x.wbs_codes) w WHERE w.value=? OR substr(?,1,length(w.value)+1)=w.value||'.' OR substr(w.value,1,length(?)+1)=?||'.'))))`,
    );
    args.push(...six(wbs), wbs, wbs, wbs, wbs);
  }
  for (const [kind, code] of [
    ["LOCATION", location],
    ["ACTIVITY", activity],
  ])
    if (code) {
      where.push(
        "EXISTS(SELECT 1 FROM engg_drawing_links l WHERE l.drawing_id=d.id AND l.kind=? AND l.code=? AND l.deleted_at IS NULL)",
      );
      args.push(kind, code);
    }
  if (search) {
    where.push("(instr(lower(d.drawing_no),lower(?))>0 OR instr(lower(d.title),lower(?))>0)");
    args.push(search, search);
  }
  const from = `FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE ${where.join(" AND ")}`,
    { n: total } = s.one("SELECT count(*) n " + from, ...args),
    rows = s.all(
      `SELECT r.*,d.drawing_no,d.title,d.discipline ${from} ORDER BY d.drawing_no LIMIT ? OFFSET ?`,
      ...args,
      size,
      (number - 1) * size,
    ),
    ids = json(rows.map((x) => x.id)),
    mine = new Map(
      s
        .all(
          `SELECT * FROM engg_copies WHERE company_id=? AND holder_id=? AND deleted_at IS NULL AND revision_id ${within}`,
          s.c,
          s.me,
          ids,
        )
        .map((c) => [c.revision_id, c]),
    ),
    scopes = Map.groupBy(
      s.all(
        `SELECT revision_id,scope,wbs_codes FROM engg_releases WHERE company_id=? AND deleted_at IS NULL AND revision_id ${within}`,
        s.c,
        ids,
      ),
      (x) => x.revision_id,
    ),
    places = Map.groupBy(
      s.all(
        `SELECT DISTINCT l.drawing_id,l.kind,l.code,l.name FROM engg_drawing_links l JOIN engg_drawing_revisions r ON r.drawing_id=l.drawing_id AND ${inUseSql} WHERE l.company_id=? AND l.deleted_at IS NULL AND l.kind IN ('WBS','LOCATION','ACTIVITY') AND l.project_id ${within} ORDER BY l.kind,l.code`,
        s.c,
        codes,
      ),
      (l) => l.kind,
    ),
    choices = (kind) => [
      ...new Map(
        (places.get(kind) ?? []).map((l) => [l.code, { code: l.code, name: l.name }]),
      ).values(),
    ];
  return {
    projects,
    rows: rows.map((x) => {
      const out = scopes.get(x.id) ?? [],
        copy = mine.get(x.id);
      return {
        drawingId: x.drawing_id,
        revisionId: x.id,
        projectId: x.project_id,
        number: x.drawing_no,
        title: x.title,
        discipline: x.discipline,
        revision: x.revision,
        issuedAt: x.issued_at,
        fileUrl: fileUrl(x),
        // null: the whole project.
        releasedTo:
          !out.length || out.some((o) => o.scope === "PROJECT")
            ? null
            : [...new Set(out.flatMap((o) => JSON.parse(o.wbs_codes)))],
        copy: copy
          ? {
              id: copy.id,
              state: copy.state,
              word: copyWord({ deps, actor, s, projectId: x.project_id }, copy),
              canAcknowledge:
                copy.state === "SENT" &&
                can(actor, copyAcknowledge, { projectId: x.project_id }),
            }
          : null,
      };
    }),
    wbs: choices("WBS"),
    locations: choices("LOCATION"),
    activities: choices("ACTIVITY"),
    page: { page: number, size, total },
  };
}
export const fileUrl = (r) =>
  r.file_id ? "/api/v1/engg/revisions/" + r.id + "/file" : null;
