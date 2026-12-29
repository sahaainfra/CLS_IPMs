import { check, valid } from "../eng/validators.js";
import { authorityKinds, bookKinds } from "../../../shared/rateSchedules.js";
// The authorities that publish schedules, and the disciplines. A row without a
// company is the start list; a company's own row with the same code stands over
// it. A record points to `id`, which does not change when the company edits.
function listed(s, table) {
  const rows = new Map();
  for (const r of s.all(
    `SELECT * FROM ${table} WHERE (company_id=? OR company_id IS NULL) AND deleted_at IS NULL ORDER BY company_id IS NOT NULL,position,name`,
    s.c,
  )) {
    const base = rows.get(r.code);
    rows.set(r.code, {
      ...r,
      id: base?.id ?? r.id,
      project_types: r.project_types ?? base?.project_types,
    });
  }
  return [...rows.values()];
}
export const authorities = (s) =>
  listed(s, "ra_sor_authorities").map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    kind: r.kind,
    kindName: authorityKinds[r.kind],
    state: r.state_code,
    note: r.website_note,
    bookKinds: JSON.parse(r.book_kinds),
  }));
export const disciplines = (s) =>
  listed(s, "ra_disciplines").map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
  }));
// The discipline that a kind of project belongs to, or null.
export const disciplineOf = (s, projectType) =>
  listed(s, "ra_disciplines").find((r) =>
    JSON.parse(r.project_types ?? "[]").includes(projectType),
  )?.code ?? null;
export const states = (s) =>
  s.all(
    "SELECT code,name FROM core_states WHERE (company_id=? OR company_id IS NULL) AND deleted_at IS NULL GROUP BY code ORDER BY name",
    s.c,
  );
const short = (v, most) =>
  valid(v) && v.trim().length >= 2 && v.trim().length <= most;
const code = (v) =>
  typeof v === "string" && /^[A-Z0-9]{2,16}(-[A-Z0-9]{1,12}){0,2}$/.test(v);
// A state's authority carries its state in the code, a client's the word CLIENT.
export function readAuthority(s, b) {
  const kinds = b?.bookKinds;
  check(
    code(b?.code) &&
      short(b.name, 120) &&
      Object.hasOwn(authorityKinds, b.kind ?? "") &&
      (!b.note || short(b.note, 200)) &&
      Array.isArray(kinds) &&
      kinds.length > 0 &&
      new Set(kinds).size === kinds.length &&
      kinds.every((k) => Object.hasOwn(bookKinds, k)),
    422,
    "Check the code, the name and the books of the authority",
  );
  const state = b.kind === "STATE" ? b.state : null;
  check(
    b.kind !== "STATE" || states(s).some((x) => x.code === state),
    422,
    "Choose the state",
  );
  return {
    code: state
      ? "STATE-" + b.code + "-" + state
      : (b.kind === "CLIENT" ? "CLIENT-" : "") + b.code,
    name: b.name.trim(),
    kind: b.kind,
    state,
    note: b.note?.trim() || null,
    bookKinds: Object.keys(bookKinds).filter((k) => kinds.includes(k)),
  };
}
export function readDiscipline(_s, b) {
  check(
    code(b?.code) && short(b.name, 80),
    422,
    "Check the code and the name of the discipline",
  );
  return { code: b.code, name: b.name.trim() };
}
const own = (s, table, key) =>
  s.one(
    `SELECT * FROM ${table} WHERE company_id=? AND code=? AND deleted_at IS NULL`,
    s.c,
    key,
  );
const write = (s, table, key, fields) =>
  s.save(table, { code: key, ...fields }, own(s, table, key), s.c + ":" + key);
export const saveAuthority = (s, v) =>
  write(s, "ra_sor_authorities", v.code, {
    name: v.name,
    kind: v.kind,
    state_code: v.state,
    website_note: v.note,
    book_kinds: JSON.stringify(v.bookKinds),
  });
export const saveDiscipline = (s, v) =>
  write(s, "ra_disciplines", v.code, { name: v.name });
