import { codes as defaultCodes } from "../bud/baseline.js";
// Budget lines that use a cost code, in the budgets in force. Commitment lines
// join this count when purchase and work orders carry cost codes.
const inForce = `d.kind='BUDGET' AND d.state='APPROVED' AND d.deleted_at IS NULL AND d.revision=(SELECT max(x.revision)
 FROM bud_documents x WHERE x.company_id=d.company_id AND x.project_id=d.project_id AND x.kind='BUDGET' AND x.state='APPROVED' AND x.deleted_at IS NULL)`;
const noCode = ["CONTINGENCY", "RESERVE"];
export const defaultList = [...new Set(Object.values(defaultCodes))];
const linesOf = (s, where) =>
  s.all(
    `SELECT l.project_id AS project,p.name AS projectName,l.cost_code AS code,l.category,l.wbs_code AS wbs,d.reference FROM bud_lines l
 JOIN bud_documents d ON d.id=l.budget_id JOIN proj_projects p ON p.company_id=d.company_id AND p.code=d.project_id
 WHERE l.company_id=? AND l.deleted_at IS NULL AND ${where} ORDER BY l.project_id,l.wbs_code`,
    s.c,
  );
const group = (rows, key) => Map.groupBy(rows, (r) => r[key]);
const byProject = (lines) =>
  [...group(lines, "project")].map(([project, list]) => ({
    project,
    name: list[0].projectName,
    lines: list.length,
    // The section is the project and the first part of the WBS code.
    sections: [
      ...group(
        list.map((l) => ({
          wbs: (l.wbs ?? "").split(".").slice(0, 2).join("."),
        })),
        "wbs",
      ),
    ]
      .filter(([wbs]) => wbs)
      .map(([wbs, part]) => ({ wbs, lines: part.length })),
  }));
export function usageOf(s, code) {
  return byProject(linesOf(s, inForce).filter((l) => l.code === code));
}
export function allUsage(s) {
  return new Map(
    [...group(linesOf(s, inForce), "code")].map(([code, lines]) => [
      code,
      byProject(lines),
    ]),
  );
}
export const usageText = (used) =>
  "Used by " +
  used
    .map(
      (u, i) =>
        u.lines +
        (i ? "" : u.lines === 1 ? " budget line" : " budget lines") +
        " on " +
        u.name,
    )
    .join(" and ");
const onDefault = (l) =>
  !noCode.includes(l.category) && defaultList.includes(l.code);
// Lines that still stand on the codes the budget uses until it is mapped, today
// and after a mapping revision that waits for approval.
export function defaultsLeft(s) {
  const now = group(linesOf(s, inForce), "project"),
    later = group(
      linesOf(
        s,
        "d.kind='BUDGET' AND d.state='SUBMITTED' AND d.reason_type='COST_CODE_MAPPING' AND d.deleted_at IS NULL",
      ),
      "project",
    );
  return [...now].map(([project, lines]) => {
    const waiting = later.get(project);
    return {
      project,
      name: lines[0].projectName,
      lines: lines.length,
      onDefaults: lines.filter(onDefault).length,
      withoutClass: lines.filter((l) => noCode.includes(l.category)).length,
      waiting: waiting
        ? {
            reference: waiting[0].reference,
            onDefaults: waiting.filter(onDefault).length,
          }
        : null,
    };
  });
}
const small = new Set(["and", "for", "from", "own", "the", "with"]);
const wordsOf = (name) =>
  new Set(
    String(name)
      .toLowerCase()
      .split(/[^\p{L}\p{M}\p{N}]+/u)
      .map((w) => (w.length > 4 ? w.replace(/s$/, "") : w))
      .filter((w) => w.length > 2 && !small.has(w)),
  );
// Codes and heads whose name shares a word, so one cost is not split two ways.
export function similarTo(s, name) {
  const asked = wordsOf(name);
  const find = (table, kind) =>
    s
      .all(
        "SELECT code,name FROM " +
          table +
          " WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
        s.c,
      )
      .map((r) => ({
        ...r,
        kind,
        words: [...wordsOf(r.name)].filter((w) => asked.has(w)),
      }))
      .filter((r) => r.words.length);
  return [
    ...find("fin_cost_codes", "COST_CODE"),
    ...find("fin_cost_heads", "COST_HEAD"),
  ].sort((x, y) => y.words.length - x.words.length);
}
