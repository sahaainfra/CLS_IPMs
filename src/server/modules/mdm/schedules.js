import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { store } from "../updates/store.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { rateGate, rateScope } from "./rates.js";
import { authorities, disciplines } from "./masters.js";
import { bookKinds } from "../../../shared/rateSchedules.js";
import { readItems } from "./sorItems.js";
const kinds = Object.entries(bookKinds).map(([code, name]) => ({ code, name }));
const edit = (a, p) => can(a, "mdm.analyse.edit", { projectId: p });
export function scheduleResolver(deps) {
  return {
    chain: "EST_COMMERCIAL",
    canView(a, id, p) {
      return (
        rateGate(deps, a.companyId) &&
        can(a, "mdm.analyse.view", { projectId: p }) &&
        store(deps, a).find("ra_sor_books", id)?.project_id === p
      );
    },
    details(d) {
      const s = store(deps, { companyId: d.company_id });
      const r = s.find("ra_sor_books", d.doc_id);
      return {
        edition: [
          r.authority_id,
          r.code,
          r.year_label,
          r.discipline,
          r.effective_from,
          r.effective_to,
        ],
        items: items(s, r).map((i) => [
          i.code,
          i.full_description,
          i.unit,
          i.rate_paise,
        ]),
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        book = s.find("ra_sor_books", d.doc_id);
      if (book.state !== d.status)
        s.save("ra_sor_books", { state: d.status }, book);
    },
  };
}
export function items(s, book) {
  return s.all(
    "SELECT code,chapter_id,level,full_description,unit,rate_paise FROM ra_sor_items WHERE company_id=? AND project_id=? AND book_id=? AND deleted_at IS NULL ORDER BY code",
    s.c,
    book.project_id,
    book.id,
  );
}
export function schedules(deps, a, q, id) {
  const { s, projects } = rateScope(deps, a, q),
    publishers = authorities(s),
    works = disciplines(s),
    nameOf = (list, code, key = "code") =>
      list.find((x) => x[key] === code)?.name ?? code;
  // The schedules of the whole company have their own list, in sorLibrary.js.
  const rows = projects.flatMap((p) =>
    s
      .all(
        "SELECT b.*, (SELECT count(*) FROM ra_sor_items i WHERE i.company_id=b.company_id AND i.project_id=b.project_id AND i.book_id=b.id AND i.deleted_at IS NULL) AS itemCount FROM ra_sor_books b WHERE b.company_id=? AND b.project_id=? AND b.company_wide=0 AND b.deleted_at IS NULL ORDER BY b.effective_from DESC,b.code",
        s.c,
        p.code,
      )
      .map((b) => ({
        ...b,
        authorityName: nameOf(publishers, b.authority_id, "id"),
        disciplineName: nameOf(works, b.discipline),
        kindName: bookKinds[b.book_kind] ?? b.book_kind,
      })),
  );
  const options = {
    authorities: publishers,
    disciplines: works,
    kinds,
    projects: projects.filter((p) => edit(a, p.code)),
  };
  if (!id) return { ...options, rows };
  const book = rows.find((r) => r.id === id);
  check(book, 404, "Schedule unavailable");
  const search = q.search || "";
  check(
    typeof search === "string" && search.length <= 200,
    422,
    "Check search text",
  );
  return {
    ...options,
    book: {
      ...book,
      hasApproval: !!s.one(
        "SELECT id FROM wf_instances WHERE company_id=? AND doc_type='MDM_SOR' AND doc_id=? AND deleted_at IS NULL",
        s.c,
        id,
      ),
    },
    rows: items(s, book).filter((i) =>
      [i.code, i.full_description, i.chapter_id]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
    ),
  };
}
function projectItems(list) {
  check(
    Array.isArray(list) && list.length > 0 && list.length <= 500,
    422,
    "Include 1 to 500 items",
  );
  const seen = new Set();
  return list.map((i) => {
    check(
      i &&
        valid(i.code) &&
        valid(i.unit) &&
        (!i.chapter_id || valid(i.chapter_id)) &&
        Number.isInteger(i.level) &&
        i.level >= 0 &&
        i.level <= 20 &&
        typeof i.full_description === "string" &&
        i.full_description.trim().length > 0 &&
        i.full_description.length <= 4000 &&
        Number.isSafeInteger(i.rate_paise) &&
        i.rate_paise > 0 &&
        i.rate_paise <= 1000000000,
      422,
      "Check the item description, level, unit and rate",
    );
    const code = i.code.trim().toUpperCase();
    check(!seen.has(code), 422, "Duplicate item code");
    seen.add(code);
    return {
      code,
      unit: i.unit.trim(),
      chapter_id: i.chapter_id || null,
      level: i.level,
      full_description: i.full_description.trim(),
      rate_paise: i.rate_paise,
    };
  });
}
// The facts and items of an edition, checked against the masters. A schedule of
// the company (`company`) has more of each item than the schedule of a project.
export function readFacts(s, b) {
  const {
    authority_id,
    code,
    book_kind,
    discipline,
    region_label,
    state_code,
    year_label,
    effective_from,
    effective_to,
  } = b;
  check(
    authorities(s).some((x) => x.id === authority_id) &&
      disciplines(s).some((x) => x.code === discipline) &&
      [code, year_label, region_label].every(valid) &&
      code.length <= 40 &&
      year_label.length <= 40 &&
      Object.hasOwn(bookKinds, book_kind ?? "") &&
      (!state_code || valid(state_code)) &&
      date(effective_from) &&
      (!effective_to || (date(effective_to) && effective_to >= effective_from)),
    422,
    "Check edition details and dates",
  );
  return {
    // The older fixed list of publishers is kept for the older books only.
    authority: "OTHER",
    authority_id,
    code: code.trim().toUpperCase(),
    year_label: year_label.trim(),
    book_kind,
    discipline,
    region_label: region_label.trim(),
    state_code: state_code || null,
    effective_from,
    effective_to: effective_to || null,
  };
}
export function readEdition(s, b, { company = false } = {}) {
  const fields = readFacts(s, b);
  return { fields, lines: company ? readItems(b.items) : projectItems(b.items) };
}
export function saveEdition(g, b, state) {
  const { s } = g,
    p = b.projectId;
  check(
    edit(g.actor, p) && g.projects.some((r) => r.code === p),
    403,
    "Edition permission required",
  );
  const { fields, lines } = readEdition(s, b);
  check(
    !s.one(
      "SELECT id FROM ra_sor_books WHERE company_id=? AND project_id=? AND authority_id=? AND code=? AND year_label=?",
      s.c,
      p,
      fields.authority_id,
      fields.code,
      fields.year_label,
    ),
    409,
    "Edition already exists",
  );
  const id = s.save("ra_sor_books", { ...fields, project_id: p, state });
  for (const line of lines)
    s.save("ra_sor_items", { ...line, project_id: p, book_id: id });
  return id;
}
export function editionScope(deps, actor, body) {
  const g = rateScope(deps, actor, body, true);
  check(edit(actor, body.projectId), 403, "Edition permission required");
  return g;
}
export function submitEdition(g, b, key) {
  const { deps, actor: a } = g;
  const id = saveEdition(g, b, "DRAFT");
  workflow(deps).submit(
    a,
    {
      docType: "MDM_SOR",
      docId: id,
      docNo: b.code.trim() + "-" + b.year_label.trim(),
      projectId: b.projectId,
      amount: 0,
    },
    key,
  );
  return { id };
}
