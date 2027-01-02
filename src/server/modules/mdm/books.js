import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  companyPaper,
  filedUnder,
  sendPaper,
} from "../../platform/workflow/companyPapers.js";
import {
  bookPath,
  editionType,
  rateEdit,
  rateView,
} from "../../../shared/rateSchedules.js";
import { check, valid } from "../eng/validators.js";
import { atomic, store } from "../updates/store.js";
import { authorities, disciplines } from "./masters.js";
import { rateGate } from "./rates.js";
import { items, readEdition } from "./schedules.js";
import { readChapters } from "./sorItems.js";
// The schedules of the whole company, book by book and year by year. A released
// edition is never changed: a correction is a new edition. One edition of a book
// is being made, one is in force, the older ones stay as they were.
const open = ["DRAFT", "SUBMITTED", "RETURNED"];
export const released = ["APPROVED", "SUPERSEDED"];
export function rateRight(deps, a, right) {
  check(a?.userId, 401, "Sign in required");
  check(rateGate(deps, a.companyId), 404, "Rate pages unavailable");
  check(can(a, right), 403, "Rate access denied");
  return store(deps, a);
}
export const listAuthorities = (deps, a) => ({
  rows: authorities(rateRight(deps, a, rateView)),
});
export const listDisciplines = (deps, a) => ({
  rows: disciplines(rateRight(deps, a, rateView)),
});
// Every edition of the company's books, with the priced items it was published with.
export const editions = (s, code = null) =>
  s.all(
    `SELECT b.*,(SELECT count(*) FROM ra_sor_items i WHERE i.book_id=b.id AND i.rate_kind<>'NOT_PRICED' AND i.is_deleted_in_edition=0 AND i.correction_id IS NULL AND i.deleted_at IS NULL) AS itemCount FROM ra_sor_books b
     WHERE b.company_id=? AND b.company_wide=1 AND b.deleted_at IS NULL AND (? IS NULL OR b.code=?) ORDER BY b.code,b.effective_from DESC`,
    s.c,
    code,
    code,
  );
export function saveBook(deps, a, b) {
  const s = rateRight(deps, a, rateEdit),
    { fields, lines } = readEdition(s, b, { company: true }),
    chapters = readChapters(b.chapters),
    others = editions(s, fields.code);
  check(
    others.every((x) =>
      ["authority_id", "discipline", "book_kind"].every(
        (k) => x[k] === fields[k],
      ),
    ),
    422,
    "The code belongs to another book",
  );
  check(
    !others.some((x) => x.year_label === fields.year_label),
    409,
    "Edition already exists",
  );
  check(
    !others.some((x) => open.includes(x.state)),
    409,
    "An edition of this book is open",
  );
  const note = (v) => {
    check(!v || (valid(v) && v.length <= 200), 422, "Check the note");
    return v?.trim() || null;
  };
  return atomic(deps.db, () => {
    const project_id = filedUnder(s),
      id = s.save("ra_sor_books", {
        ...fields,
        project_id,
        company_wide: 1,
        title: note(b.title),
        base_place: note(b.base_place),
        source_note: note(b.source_note),
        state: "DRAFT",
      });
    for (const c of chapters)
      s.save("ra_sor_chapters", { ...c, project_id, book_id: id });
    for (const line of lines)
      s.save("ra_sor_items", { ...line, project_id, book_id: id });
    return { id };
  });
}
export function submitBook(deps, a, id, key) {
  const s = rateRight(deps, a, rateEdit),
    book = s.find("ra_sor_books", id);
  check(book?.company_wide, 404, "Schedule unavailable");
  return sendForRelease(
    deps,
    a,
    book,
    { docNo: book.code + " " + book.year_label, projectId: book.project_id },
    key,
  );
}
// An edition, a correction slip and a cost index are released by one chain. One
// that came back is sent again with what stands in it now.
export function sendForRelease(
  deps,
  a,
  row,
  { docNo, projectId, type = editionType },
  key,
) {
  check(
    ["DRAFT", "RETURNED"].includes(row.state),
    409,
    "Only a draft can be sent for release",
  );
  if (row.state === "DRAFT")
    return sendPaper(
      deps,
      a,
      { type, id: row.id, docNo, projectId },
      key,
    );
  const flow = workflow(deps),
    { instanceId } = flow.protocol(a, { docType: type, docId: row.id });
  return flow.transition(a, instanceId, "resubmit", {}, key);
}
export const editionPaper = (deps) =>
  companyPaper(deps, {
    type: editionType,
    table: "ra_sor_books",
    canView: (a, book) =>
      !!book.company_wide && rateGate(deps, a.companyId) && can(a, rateView),
    // The Director joins when the authority or the discipline is new to us.
    submitContext(a, _project, id) {
      const s = store(deps, a),
        book = s.find("ra_sor_books", id),
        known = editions(s).filter((x) => released.includes(x.state));
      return {
        firstOfKind: !["authority_id", "discipline"].every((k) =>
          known.some((x) => x[k] === book[k]),
        ),
      };
    },
    card: (d) => ({
      link: bookPath + "?id=" + d.doc_id,
    }),
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        book = s.find("ra_sor_books", d.doc_id);
      return {
        edition: [
          book.code,
          book.year_label,
          book.region_label,
          book.effective_from,
          book.effective_to,
        ],
        items: items(s, book).map((i) => [
          i.code,
          i.full_description,
          i.unit,
          i.rate_paise,
        ]),
      };
    },
    onApproved(s, book) {
      for (const old of editions(s, book.code))
        if (old.state === "APPROVED")
          s.save(
            "ra_sor_books",
            { state: "SUPERSEDED" },
            s.find("ra_sor_books", old.id),
          );
    },
  });
