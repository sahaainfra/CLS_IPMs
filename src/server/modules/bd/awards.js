import { submissionFlag as flag } from "../../../shared/bd.js";
import { check } from "../eng/validators.js";
import { atomic, today } from "../updates/store.js";
import { bdPaper, numbered, openTender } from "./access.js";
import { amount, day, note, orNull, text } from "./fields.js";
import { paperOfTender, send } from "./papers.js";
import { moveOpportunity, moveTender } from "./stages.js";
// The award of a tender, and an award without a tender. The page comes with
// ERP-371, the hand-over to Projects with it.
export const tables = ["tdr_awards"];
const right = "bd.award.create";
export function createAward(deps, a, id, b, key) {
  const { s, tender } = openTender(deps, a, id, right, flag);
  check(tender.stage === "OPENED", 409, "Enter the opening of the bids first");
  const ours = s.one(
    "SELECT * FROM tdr_bid_results WHERE company_id=? AND tender_id=? AND ours=1 AND deleted_at IS NULL",
    s.c,
    tender.id,
  );
  check(ours?.rank, 409, "Our bid did not qualify");
  const fields = {
    tender_id: tender.id,
    loa_no: text(b?.loaNo, "Enter the number of the letter of acceptance"),
    loa_on: day(b.loaOn),
    value_paise: amount(b.valuePaise),
    security_paise: orNull(amount, b.securityPaise),
    accept_by: orNull(day, b.acceptBy),
    won_project: note(b.projectCode),
  };
  check(fields.value_paise > 0, 422, "Check the amount");
  check(
    fields.loa_on <= today(deps) &&
      (!fields.accept_by || fields.accept_by >= fields.loa_on),
    422,
    "Check the date",
  );
  return atomic(deps.db, () => {
    check(
      !s.one(
        "SELECT 1 FROM tdr_awards WHERE company_id=? AND tender_id=? AND state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED') AND deleted_at IS NULL",
        s.c,
        tender.id,
      ),
      409,
      "An award of this tender is there already",
    );
    const { reference } = numbered(deps, a, "AW", key, right);
    return {
      id: s.save("tdr_awards", { ...fields, reference }),
      reference,
      state: "DRAFT",
    };
  });
}
export function submitAward(deps, a, id, key) {
  const { row, tender } = paperOfTender(
    deps,
    a,
    { table: "tdr_awards", right, flag, words: "Award not found" },
    id,
  );
  return send(
    deps,
    a,
    { type: "TDR_AWARD", row, projectId: tender.filed_under },
    key,
  );
}
export const routes = [
  [
    "post",
    "/bd/tenders/:id/awards",
    right,
    (d, a, r, key) => createAward(d, a, r.params.id, r.body, key),
    201,
  ],
  [
    "post",
    "/bd/awards/:id/submit",
    right,
    (d, a, r, key) => submitAward(d, a, r.params.id, key),
    202,
  ],
];
export const resolvers = (deps) => ({
  TDR_AWARD: bdPaper(deps, {
    type: "TDR_AWARD",
    table: "tdr_awards",
    right: "bd.award.view",
    tender: (row) => row.tender_id,
    flag,
    // The last yes wins the tender, and our earnest money is due back.
    onApproved(s, row) {
      moveTender(s, row.tender_id, "WON", { reason: row.reference });
      const { opportunity_id } = s.find("tdr_tenders", row.tender_id);
      if (opportunity_id)
        moveOpportunity(s, opportunity_id, "WON", row.reference);
      for (const held of s.all(
        "SELECT * FROM tdr_emd WHERE company_id=? AND tender_id=? AND kind='EMD' AND outcome='HELD' AND deleted_at IS NULL",
        s.c,
        row.tender_id,
      ))
        s.save("tdr_emd", { refund_due_on: today(s.deps) }, held);
    },
  }),
  BD_DIRECT_AWARD: bdPaper(deps, {
    type: "BD_DIRECT_AWARD",
    table: "bd_opportunities",
    right: "bd.award.view",
    flag,
  }),
});
