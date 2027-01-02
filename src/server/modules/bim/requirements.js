// The requirements sheet: what the designer must deliver so that the ERP can use
// the model. Every project starts from the standard lines and words its own.
import {
  modelManage,
  modelView,
  requirementLines,
  requirementStates,
  sheetKey,
} from "../../../shared/bim.js";
import { check } from "../eng/validators.js";
import { atomic, instant } from "../updates/store.js";
import { optionOf } from "./options.js";
import {
  bimScope,
  listOf,
  may,
  personName,
  requirements,
  textOf,
} from "./service.js";
const most = 60;
export const sheetOn = (s) => optionOf(s, sheetKey);
const savedLines = (g) =>
  g.s.all(
    "SELECT * FROM bim_requirements WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY position",
    g.s.c,
    g.projectId,
  );
const standardLines = () =>
  requirementLines.map((l, i) => ({
    ...l,
    position: i + 1,
    own_words: 0,
    state: "OPEN",
  }));
function sheet(g) {
  const saved = savedLines(g),
    versionNo = (id) =>
      id
        ? g.s.one("SELECT version_no FROM bim_model_versions WHERE id=?", id)?.version_no
        : null;
  return {
    projectId: g.projectId,
    canEdit: may(g, modelManage),
    lines: (saved.length ? saved : standardLines()).map((l) => ({
      code: l.code,
      words: l.words,
      own: !!l.own_words,
      clause: l.clause ?? null,
      page: l.page ?? null,
      state: l.state,
      note: l.note ?? null,
      version: l.version ?? 0,
      checkedAt: l.checked_at ?? null,
      checkedBy: personName(g.s, l.checked_by),
      checkedVersion: versionNo(l.checked_version_id),
    })),
  };
}
function sheetScope(deps, actor, projectId, right) {
  const g = bimScope(deps, actor, projectId, right);
  check(sheetOn(g.s), 404, "The requirements sheet is switched off");
  return g;
}
const getSheet = (deps, r) =>
  sheet(sheetScope(deps, r.actor, r.query?.projectId, modelView));
// The first change of a project writes its lines down. Before that it reads the
// standard ones, and a read saves nothing.
function startLines(g) {
  if (!savedLines(g).length)
    for (const l of standardLines())
      g.s.save(requirements, { project_id: g.projectId, ...l });
  return savedLines(g);
}
function putSheet(deps, r) {
  const b = r.body ?? {},
    g = sheetScope(
      deps,
      r.actor,
      b.projectId ?? r.query?.projectId,
      modelManage,
    ),
    input = listOf(b.lines, "Check the lines", most);
  check(input.length, 422, "Check the lines");
  return atomic(deps.db, () => {
    const before = startLines(g),
      started = new Set(before.map((l) => l.code));
    let last = before.at(-1).position;
    for (const line of input) {
      const old = line?.code ? before.find((l) => l.code === line.code) : null;
      check(!line?.code || old, 422, "This line is not in the sheet");
      const words = textOf(line.words, "Write the requirement", {
          needed: true,
          most: 500,
        }),
        fields = {
          words,
          own_words: old && words === old.words ? old.own_words : 1,
          clause: textOf(line.clause, "Check the clause", { most: 80 }),
          page: textOf(line.page, "Check the page", { most: 40 }),
          note: textOf(line.note, "The note is too long", { most: 500 }),
          state: line.state ?? old?.state ?? "OPEN",
        };
      check(
        Object.hasOwn(requirementStates, fields.state),
        422,
        "Choose the status",
      );
      // A person says so: the mark of an earlier reading no longer stands.
      if (fields.state !== (old?.state ?? "OPEN"))
        Object.assign(fields, {
          checked_version_id: null,
          checked_at: fields.state === "OPEN" ? null : instant(deps),
          checked_by: fields.state === "OPEN" ? null : g.actor.userId,
        });
      if (old) {
        // Version 0 is a standard line that nobody had saved when it was read.
        check(
          line.version === old.version || (line.version === 0 && old.version === 1),
          409,
          "Record changed",
        );
        if (Object.entries(fields).some(([k, v]) => (old[k] ?? null) !== v))
          g.s.save(requirements, fields, old);
      } else {
        check(started.size < most, 422, "The sheet has too many lines");
        const code = "OWN_" + ++last;
        started.add(code);
        g.s.save(requirements, {
          project_id: g.projectId,
          code,
          position: last,
          ...fields,
        });
      }
    }
    return sheet(g);
  });
}
export const notNeeded = (g) =>
  savedLines(g)
    .filter((l) => l.state === "NOT_NEEDED")
    .map((l) => l.code);
// For the reading of a file (ERP-463): it marks a line by its code. What a
// person called not needed stays so.
export function markRequirement(g, version, code, state, note = null) {
  check(["DONE", "NOT_DONE"].includes(state), 422, "Choose the status");
  const line = startLines(g).find((l) => l.code === code);
  if (!line || line.state === "NOT_NEEDED") return;
  g.s.save(
    requirements,
    {
      state,
      note,
      checked_version_id: version.id,
      checked_at: instant(g.deps),
      checked_by: null,
    },
    line,
  );
}
export const routes = [
  ["get", "/bim/requirements", modelView, getSheet],
  ["put", "/bim/requirements", modelManage, putSheet],
];
