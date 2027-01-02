// The norm of a work: what its rate analysis allows of labour days and machine
// hours for a quantity. Reads only the released analyses of a project. Nothing is
// converted or assumed: an analysis without labour in days gives no labour norm.
import { share } from "../inv/posting.js";
import { unitKey } from "../../../shared/siteProductivity.js";
const kinds = { WAGE: "LABOUR", MACHINE: "EQUIPMENT", MACHINERY: "EQUIPMENT" };
// Millionths of a day or an hour for one basis, with the wastage of the line.
const micro = (l) =>
  share(l.quantity_milli * 1000, 100000 + (l.waste_pct_milli || 0), 100000);
const part = (lines, type, unit) => {
  const own = lines.filter((l) => l.type === type);
  return {
    // Some of the lines stand in another unit than the one that is counted here.
    other: own.filter((l) => unitKey(l.unit) !== unit).map((l) => l.label),
    lines: own
      .filter((l) => unitKey(l.unit) === unit)
      .map((l) => ({ label: l.label, micro: micro(l), ratePaise: l.rate_paise })),
  };
};
const sum = (lines) => lines.reduce((n, l) => n + l.micro, 0);
function analysisOf(r, lines) {
  const x = JSON.parse(r.settings || "{}"),
    labour = part(lines, "LABOUR", "day"),
    machine = part(lines, "EQUIPMENT", "hour");
  return {
    id: r.id,
    code: r.source_code,
    revision: r.revision,
    title: r.title,
    basisDay: r.basis_day,
    unit: x.unit || x.basis?.split(" ")[1] || "",
    basisMilli: x.basisMilli || 1000,
    // With labour in hours or in a lump sum beside it the days are not the whole.
    labour: labour.other.length ? [] : labour.lines,
    labourMicro: labour.other.length ? 0 : sum(labour.lines),
    labourOther: labour.other,
    machines: machine.lines,
    machineMicro: sum(machine.lines),
    machineOther: machine.other,
  };
}
// The released analyses of a project and the rows of its estimate that use them.
export function normBook(s, projectId) {
  const lines = Map.groupBy(
      s
        .all(
          `SELECT l.*,(SELECT e.source_kind FROM est_rate_sources e WHERE e.company_id=l.company_id AND e.rate_id=l.rate_id AND e.deleted_at IS NULL LIMIT 1) kind
           FROM est_resources l JOIN est_documents d ON d.id=l.analysis_id AND d.kind='ANALYSIS' AND d.state='RELEASED' AND d.deleted_at IS NULL
           WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL ORDER BY l.created_at,l.rowid`,
          s.c,
          projectId,
        )
        .map((l) => ({ ...l, type: l.resource_type || kinds[l.kind] || "MATERIAL" })),
      (l) => l.analysis_id,
    ),
    released = s
      .all(
        "SELECT * FROM est_documents WHERE company_id=? AND project_id=? AND kind='ANALYSIS' AND state='RELEASED' AND deleted_at IS NULL ORDER BY source_code,revision DESC",
        s.c,
        projectId,
      )
      .map((r) => analysisOf(r, lines.get(r.id) ?? [])),
    byCode = Map.groupBy(released, (a) => a.code),
    codeOf = new Map(released.map((a) => [a.id, a.code])),
    // The estimate that was sent or approved, the newest first.
    estimate = s.one(
      "SELECT id FROM est_documents WHERE company_id=? AND project_id=? AND kind='ESTIMATE' AND state IN ('SUBMITTED','APPROVED') AND deleted_at IS NULL AND EXISTS (SELECT 1 FROM est_sections c JOIN est_items i ON i.section_id=c.id AND i.deleted_at IS NULL AND i.analysis_id IS NOT NULL WHERE c.estimate_id=est_documents.id AND c.deleted_at IS NULL) ORDER BY state='APPROVED' DESC,revision DESC,created_at DESC LIMIT 1",
      s.c,
      projectId,
    ),
    items = new Map();
  for (const i of estimate
    ? s.all(
        "SELECT DISTINCT i.wbs_code,i.unit,i.analysis_id FROM est_items i JOIN est_sections c ON c.id=i.section_id AND c.deleted_at IS NULL WHERE i.company_id=? AND c.estimate_id=? AND i.wbs_code IS NOT NULL AND i.analysis_id IS NOT NULL AND i.deleted_at IS NULL",
        s.c,
        estimate.id,
      )
    : []) {
    const code = codeOf.get(i.analysis_id),
      key = i.wbs_code + "|" + unitKey(i.unit);
    if (code) items.set(key, new Set([...(items.get(key) ?? []), code]));
  }
  // The revision that was in force: the newest whose rates are of that day or
  // before. Work from before the first one is measured with the first one.
  const onDay = (code, day) => {
    const list = byCode.get(code) ?? [];
    return list.find((a) => a.basisDay <= day) ?? list.at(-1) ?? null;
  };
  return {
    // What may be chosen for a work in this unit.
    choices: (unit) =>
      [...byCode.values()]
        .map(([newest]) => newest)
        .filter(
          (a) =>
            unitKey(a.unit) === unitKey(unit) && (a.labourMicro || a.machineMicro),
        ),
    // { norm, source, word }: chosen is the number that a person gave this work.
    norm({ wbsCode, unit, day, chosen }) {
      const codes = chosen
        ? [chosen]
        : [...(items.get(wbsCode + "|" + unitKey(unit)) ?? [])];
      if (codes.length > 1) return { norm: null, source: null, word: "MANY_NORMS" };
      const norm = codes.length ? onDay(codes[0], day) : null;
      if (!norm || unitKey(norm.unit) !== unitKey(unit))
        return { norm: null, source: null, word: "NO_NORM" };
      return {
        norm,
        source: chosen ? "CHOSEN" : "ESTIMATE",
        word: norm.labourMicro || norm.machineMicro ? null : "NORM_UNIT",
      };
    },
  };
}
