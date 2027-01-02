import { urlOf } from "./partnerChanges.js";
export const personOf = (s, id) => s.one("SELECT name FROM iam_users WHERE company_id=? AND id=?", s.c, id)?.name ?? "";
/** The Excel file behind an edition, for the page of the book. */
export const sourceOf = (deps, a, s, book) => {
  const r = s.one("SELECT * FROM ra_sor_imports WHERE company_id=? AND book_id=? AND state='SAVED' AND deleted_at IS NULL ORDER BY saved_at DESC,rowid DESC LIMIT 1", s.c, book.id),
    file = r && s.find("core_files", r.file_id);
  return file ? { name: file.name, sha256: r.sha256, by: personOf(s, r.created_by), at: r.saved_at, url: urlOf(deps, a, file.id) } : null;
};
