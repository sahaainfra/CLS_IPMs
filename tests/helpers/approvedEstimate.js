// Small approved version in an isolated database. Never promote demo documents.
export function approvedEstimate({ db }, code = "EST-0012") {
  const { id } = db
    .prepare("SELECT id FROM est_documents WHERE source_code=?")
    .get(code);
  const where =
    "section_id IN (SELECT id FROM est_sections WHERE estimate_id=?)";
  db.prepare(
    "UPDATE est_items SET analysis_revision=(SELECT revision FROM est_documents WHERE id=est_items.analysis_id) WHERE " +
      where,
  ).run(id);
  db.prepare(
    "UPDATE est_items SET deleted_at=updated_at WHERE " +
      where +
      " AND code NOT IN ('01.01','02.01','03.01','03.04','04.02','05.01')",
  ).run(id);
  db.prepare(
    "UPDATE est_documents SET state='RELEASED',selling_paise=(SELECT sum(round(rate_paise*quantity_milli/1000.0)) FROM est_items WHERE " +
      where +
      " AND deleted_at IS NULL) WHERE id=?",
  ).run(id, id);
  db.prepare(
    "UPDATE wf_instances SET status='APPROVED' WHERE doc_id=? AND doc_type='EST_ESTIMATE'",
  ).run(id);
  return id;
}
