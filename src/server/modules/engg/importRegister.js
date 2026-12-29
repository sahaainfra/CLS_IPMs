// Bringing a register from Excel into the ERP. A drawing that was issued on
// paper comes in as an earlier revision. Any other one is a draft with us.
import { disciplines, drawingImport, registerFlag as flag, statusCodes } from "../../../shared/engg.js";
import { importMax } from "../../../shared/enggRegister.js";
import { check } from "../eng/validators.js";
import { atomic } from "../updates/store.js";
import { recordEarlier } from "./provision.js";
import { addRevision, createDrawing } from "./register.js";
import { enggScope } from "./service.js";
const said = (v) => String(v ?? "").trim();
// The file may say STR or Structure, IFC or Issued for construction.
function pick(list, value, message) {
  const text = said(value).toLowerCase(),
    key = Object.keys(list).find(
      (k) => k.toLowerCase() === text || list[k].toLowerCase() === text,
    );
  check(key, 422, message);
  return key;
}
function bring(deps, actor, projectId, row) {
  const statusCode = pick(statusCodes, row.status, "Choose the status"),
    drawingId = createDrawing(deps, actor, {
      projectId,
      number: said(row.number),
      title: said(row.title),
      discipline: pick(disciplines, row.discipline, "Choose a discipline"),
      originatorId: said(row.designer) || null,
      size: said(row.size),
      scale: said(row.scale),
      links: [
        ...new Set(
          said(row.wbs)
            .split(/[\s,;]+/)
            .filter(Boolean),
        ),
      ]
        .map((code) => ({ kind: "WBS", code }))
        .concat(said(row.location) ? { kind: "LOCATION", code: said(row.location) } : []),
    }),
    revision = said(row.revision),
    day = said(row.issuedOn) || null;
  if (statusCode === "IFC")
    recordEarlier(deps, actor, { drawingId, revision, issuedOn: day });
  else addRevision(deps, actor, { drawingId, revision, statusCode, receivedOn: day });
  return drawingId;
}
// A row that is not right is left out and says why. With dryRun nothing is kept.
export function importRegister(deps, r) {
  const { actor, body } = r,
    { projectId, rows, dryRun } = body ?? {},
    { db } = deps;
  enggScope(deps, actor, projectId, drawingImport, flag);
  check(
    Array.isArray(rows) &&
      rows.length > 0 &&
      rows.length <= importMax &&
      rows.every((x) => x && typeof x === "object"),
    422,
    "Use a file with 1 to " + importMax + " rows",
  );
  const read = () =>
    rows.map((row, i) => {
      const line = { line: i + 2, number: said(row.number), title: said(row.title) };
      db.exec("SAVEPOINT engg_row");
      try {
        return { ...line, id: bring(deps, actor, projectId, row), ok: true, word: "Ready" };
      } catch (e) {
        db.exec("ROLLBACK TO engg_row");
        if (!e.status || e.status >= 500) throw e;
        return { ...line, ok: false, word: e.message };
      } finally {
        db.exec("RELEASE engg_row");
      }
    });
  const answer = (list) => ({ rows: list, ready: list.filter((x) => x.ok).length });
  if (dryRun === true) {
    db.exec("SAVEPOINT engg_try");
    try {
      const { rows: list, ready } = answer(read());
      return { ready, rows: list.map(({ id, ...x }) => x) };
    } finally {
      db.exec("ROLLBACK TO engg_try");
      db.exec("RELEASE engg_try");
    }
  }
  return atomic(db, () => {
    const out = answer(read());
    check(out.ready, 422, "No row can be imported");
    return out;
  });
}
