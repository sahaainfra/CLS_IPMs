// The two penalties of December (ERP-122) stand in the standard demo: SDN-0004 is a draft
// of WOP-0001 and SDN-0005 of WOP-0002 waits with the Project Manager. An order with an
// open note does not close, so a test that closes one starts with both of them settled.
export function settlePenalties(db) {
  const notes = "SELECT id FROM ctr_debit_notes WHERE reference IN ('SDN-0004','SDN-0005')";
  db.exec(`UPDATE hse_observations SET recovery_status='POSTED' WHERE id IN (SELECT source_id FROM ctr_debit_notes WHERE id IN (${notes}));
    UPDATE wf_instances SET status='WITHDRAWN' WHERE doc_type='CTR_DEBIT_NOTE' AND doc_id IN (${notes});
    UPDATE ctr_debit_notes SET state='CANCELLED' WHERE id IN (${notes});`);
}
