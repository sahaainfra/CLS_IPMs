// SPS-14 of the demo has the withheld money of milestone M-04 since ERP-130.
// The tests of Step 11 withhold it themselves, so they start before that bill.
export function beforeWithheld(db) {
  const { id } = db
    .prepare(
      "SELECT m.id FROM proj_milestone_money m JOIN proj_records r ON r.id=m.record_id WHERE r.reference='M-04' AND m.bill='NH44-B/SPS-14'",
    )
    .get();
  db.prepare("DELETE FROM core_posting_queue WHERE doc_id=?").run(id);
  db.prepare("UPDATE bill_withheld SET money_id=NULL WHERE money_id=?").run(id);
  db.prepare("DELETE FROM proj_milestone_money WHERE id=?").run(id);
}
