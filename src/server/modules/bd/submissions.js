import { can } from "../../platform/authz/index.js";
import { emit } from "../../platform/events/index.js";
import { submissionFlag as flag } from "../../../shared/bd.js";
import { bidChecks, depositForms } from "../../../shared/tenders.js";
import { resultAlert } from "../../../../seeds/base/approval-alert-catalogue-10.js";
import { check } from "../eng/validators.js";
import { atomic, instant, today } from "../updates/store.js";
import { bdPaper, numbered, openTender } from "./access.js";
import { refundsDue } from "./deposits.js";
import {
  amount,
  choice,
  clientName,
  day,
  dayOf,
  moment,
  note,
  orNull,
  text,
} from "./fields.js";
import { notSent, paperOfTender, send } from "./papers.js";
import { moveOpportunity, moveTender } from "./stages.js";
// The bid as it goes out: earnest money and fee, submission, results at the
// opening and negotiation. The pages come with ERP-360, 370 and 371.
const tender = (row) => row.tender_id;
export const tables = [
  "tdr_emd",
  "tdr_submissions",
  "tdr_bid_results",
  "tdr_competitors",
  "tdr_negotiations",
];
const depositRight = "bd.emd.create",
  bidRight = "bd.submission.create",
  edit = "bd.tender.edit";
const live = "state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED')";
const openPaper = (s, table, id, more = "") =>
  s.one(
    `SELECT * FROM ${table} WHERE company_id=? AND tender_id=? AND ${live} AND deleted_at IS NULL ${more}`,
    s.c,
    id,
  );
const deposit = (s, id, kind) =>
  s.one(
    `SELECT * FROM tdr_emd WHERE company_id=? AND tender_id=? AND kind=? AND ${live} AND deleted_at IS NULL`,
    s.c,
    id,
    kind,
  );
// Earnest money (EMD) and the tender fee: one paper each.
export function createDeposit(deps, a, id, b, key) {
  const { s, tender: t } = openTender(deps, a, id, depositRight, flag),
    kind = b?.kind;
  check(["EMD", "FEE"].includes(kind), 422, "Choose EMD or fee");
  check(
    ["COSTING", "IN_APPROVAL", "READY"].includes(t.stage),
    409,
    "The tender is at another stage",
  );
  const asked = kind === "EMD" ? t.emd_paise : t.fee_paise,
    fields = {
      tender_id: t.id,
      kind,
      form: choice(depositForms, b.form, "Choose how it is paid"),
      amount_paise: amount(b.amountPaise ?? asked),
      payee: text(b.payee ?? clientName(s, t), "Enter who gets it"),
      needed_on: orNull(day, b.neededOn),
    };
  check(
    fields.amount_paise > 0 !== (fields.form === "EXEMPT"),
    422,
    "Check the amount",
  );
  check(
    fields.form === "EXEMPT" || !asked || fields.amount_paise === asked,
    422,
    "The NIT asks for another amount",
  );
  return atomic(deps.db, () => {
    check(!deposit(s, t.id, kind), 409, "This payment is there already");
    const { reference } = numbered(deps, a, kind, key, depositRight);
    return {
      id: s.save("tdr_emd", { ...fields, reference }),
      reference,
      state: "DRAFT",
    };
  });
}
const depositOf = (deps, a, id, right) =>
  paperOfTender(
    deps,
    a,
    {
      table: "tdr_emd",
      right,
      flag,
      words: "Payment not found",
      all: "bd.emd.view_all",
    },
    id,
  );
export function submitDeposit(deps, a, id, key) {
  const { row, tender: t } = depositOf(deps, a, id, depositRight);
  return send(deps, a, { type: "TDR_EMD", row, projectId: t.filed_under }, key);
}
// Accounts enters the guarantee or the payment after the last yes. It goes to
// the books once.
export function issueDeposit(deps, a, id, b) {
  const { s, row, tender: t } = depositOf(deps, a, id, "bd.emd.instrument"),
    guarantee = row.form === "BANK_GUARANTEE";
  check(row.state === "APPROVED", 409, "The payment is not approved yet");
  check(!row.issued_on, 409, "The payment is entered already");
  check(row.form !== "EXEMPT", 409, "Nothing is paid");
  const fields = {
    instrument_no: text(
      b?.instrumentNo,
      "Enter the number of the paper or payment",
      60,
    ),
    bank: guarantee ? text(b.bank, "Enter the bank") : note(b.bank),
    issued_on: day(b.issuedOn),
    valid_to: guarantee
      ? day(b.validTo, "Enter until when the guarantee holds")
      : orNull(day, b.validTo),
    ...(row.kind === "EMD" && { outcome: "HELD" }),
  };
  check(fields.issued_on <= today(deps), 422, "Check the date");
  check(
    !fields.valid_to ||
      fields.valid_to >
        (t.submission_at ? dayOf(t.submission_at) : fields.issued_on),
    422,
    "The guarantee ends before the bid is opened",
  );
  return atomic(deps.db, () => {
    s.save("tdr_emd", fields, row);
    emit(
      deps,
      a,
      "bd.post." +
        (row.kind === "FEE"
          ? "tender_fee_paid"
          : guarantee
            ? "bg_issued"
            : "emd_paid"),
      {
        docType: "TDR_EMD",
        docId: row.id,
        docNo: row.reference,
        projectId: t.filed_under,
        tenderId: t.id,
        party: row.payee,
        costCode: "SOH-TDR",
        amountPaise: row.amount_paise,
        postingDate: fields.issued_on,
      },
    );
    return { id: row.id, reference: row.reference, issued: true };
  });
}
// The figure of an estimate: only for a person who may see it.
function estimateOf(s, a, reference) {
  const row = s.one(
    "SELECT * FROM est_documents WHERE company_id=? AND kind='ESTIMATE' AND source_code=? AND deleted_at IS NULL ORDER BY revision DESC LIMIT 1",
    s.c,
    reference,
  );
  check(
    row && can(a, "est.estimate.cost", { projectId: row.project_id }),
    422,
    "Choose the estimate",
  );
  check(row.selling_paise > 0, 422, "The estimate has no price yet");
  return row;
}
export function createSubmission(deps, a, id, b, key) {
  const { s, tender: t } = openTender(deps, a, id, bidRight, flag);
  check(
    ["COSTING", "IN_APPROVAL"].includes(t.stage),
    409,
    "The tender is at another stage",
  );
  const estimate = b?.estimate ? estimateOf(s, a, b.estimate) : null,
    quote = amount(b?.quotePaise ?? estimate?.selling_paise);
  check(quote > 0, 422, "Check the amount");
  return atomic(deps.db, () => {
    check(
      !openPaper(s, "tdr_submissions", t.id),
      409,
      "The bid is there already",
    );
    // The bid carries the number of its tender. A later one counts on.
    const before = s.one(
        "SELECT count(*) n FROM tdr_submissions WHERE company_id=? AND tender_id=?",
        s.c,
        t.id,
      ).n,
      reference =
        t.reference.replace("TDR", "SUB") + (before ? "/" + (before + 1) : "");
    const row = s.save("tdr_submissions", {
      tender_id: t.id,
      reference,
      envelope: "BOTH",
      quote_paise: quote,
      estimate_id: estimate?.id ?? null,
      estimate_paise: estimate?.selling_paise ?? null,
    });
    if (t.stage === "COSTING")
      moveTender(s, t.id, "IN_APPROVAL", { reason: reference });
    return { id: row, reference, state: "DRAFT" };
  });
}
const bidOf = (deps, a, id) =>
  paperOfTender(
    deps,
    a,
    {
      table: "tdr_submissions",
      right: bidRight,
      flag,
      words: "Bid not found",
    },
    id,
  );
// What the NIT asks us to pay is paid, and Accounts has entered it.
const depositsReady = (s, t) =>
  [
    ["EMD", t.emd_paise],
    ["FEE", t.fee_paise],
  ].every(([kind, asked]) => {
    if (!asked) return true;
    const row = deposit(s, t.id, kind);
    return (
      row?.state === "APPROVED" && (row.form === "EXEMPT" || !!row.issued_on)
    );
  });
export function tickBid(deps, a, id, b) {
  const { s, row, tender: t } = bidOf(deps, a, id),
    code = choice(bidChecks, b?.code, "Choose what is ticked"),
    done = new Set(JSON.parse(row.checklist));
  check(typeof b.done === "boolean", 422, "Choose what is ticked");
  check(code !== "UPLOADED", 409, "Enter the upload with its receipt");
  notSent(row);
  if (code === "DEPOSITS" && b.done)
    check(depositsReady(s, t), 409, "The EMD or the fee is not paid yet");
  if (b.done) done.add(code);
  else done.delete(code);
  s.save("tdr_submissions", { checklist: JSON.stringify([...done]) }, row);
  return { id: row.id, checklist: [...done] };
}
export function submitBid(deps, a, id, key) {
  const { s, row, tender: t } = bidOf(deps, a, id),
    done = JSON.parse(row.checklist);
  check(
    Object.keys(bidChecks).every((k) => k === "UPLOADED" || done.includes(k)),
    409,
    "Complete the checklist first",
  );
  // A bid of the time before the ERP has no approved estimate here.
  if (!deps.historicalSeed) {
    const estimate = row.estimate_id
      ? s.find("est_documents", row.estimate_id)
      : null;
    check(
      estimate?.state === "RELEASED",
      409,
      "The estimate is not approved yet",
    );
    check(
      estimate.selling_paise === row.estimate_paise,
      409,
      "The estimate has another figure now",
    );
  }
  return send(
    deps,
    a,
    { type: "TDR_SUBMISSION", row, projectId: t.filed_under },
    key,
  );
}
// The upload on the portal, with the receipt the portal gave.
export function recordBid(deps, a, id, b) {
  const { s, row, tender: t } = bidOf(deps, a, id);
  check(row.state === "APPROVED", 409, "The bid is not approved yet");
  check(!row.submitted_at, 409, "The bid is submitted already");
  const at = moment(b?.submittedAt),
    receipt = text(b.receipt, "Enter the receipt of the portal", 100);
  check(at <= instant(deps), 422, "Check the date and the time");
  check(
    !t.submission_at || at <= t.submission_at,
    422,
    "The time for bids was over",
  );
  return atomic(deps.db, () => {
    s.save(
      "tdr_submissions",
      {
        submitted_at: at,
        portal_receipt: receipt,
        checklist: JSON.stringify([...JSON.parse(row.checklist), "UPLOADED"]),
      },
      row,
    );
    moveTender(s, t.id, "SUBMITTED", { reason: row.reference });
    return { id: row.id, submittedAt: at };
  });
}
function competitorOf(s, name) {
  const code = name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40),
    old = s.one(
      "SELECT * FROM tdr_competitors WHERE company_id=? AND code=?",
      s.c,
      code,
    );
  check(code, 422, "Enter the name of the bidder");
  if (!old) return s.save("tdr_competitors", { code, name });
  if (old.deleted_at) s.save("tdr_competitors", { deleted_at: null }, old);
  return old.id;
}
// The opening of the bids. The server ranks them: the lowest qualified bid is
// L1, and equal bids share a rank. The list is saved as a whole.
export function saveResults(deps, a, id, b) {
  const { s, tender: t } = openTender(deps, a, id, edit, flag);
  check(can(a, "bd.submission.view"), 403, "Tender access denied");
  check(
    ["SUBMITTED", "OPENED"].includes(t.stage),
    409,
    "The tender is at another stage",
  );
  check(!openPaper(s, "tdr_awards", t.id), 409, "The award is made already");
  check(
    !t.opening_at || t.opening_at <= instant(deps),
    422,
    "The bids are not opened yet",
  );
  const bid = openPaper(s, "tdr_submissions", t.id),
    list = b?.bids;
  check(
    Array.isArray(list) && list.length > 0 && list.length <= 100,
    422,
    "Enter the bids",
  );
  check(
    list.filter((x) => x?.ours === true).length === 1,
    422,
    "Enter our bid once",
  );
  const rows = list.map((x) => {
    check(x && typeof x === "object", 422, "Enter the bids");
    const technical = x.technical ?? "PASSED";
    check(
      ["PASSED", "FAILED", "WAITING"].includes(technical),
      422,
      "Choose whether the bidder qualified",
    );
    return {
      ours: x.ours === true ? 1 : 0,
      name:
        x.ours === true ? null : text(x.name, "Enter the name of the bidder"),
      technical,
      // Our own figure is the one that was approved and submitted.
      quote_paise:
        x.ours === true ? bid.quote_paise : orNull(amount, x.quotePaise),
      source_note: note(x.note),
    };
  });
  check(
    rows.every((r) => r.technical !== "PASSED" || r.quote_paise > 0),
    422,
    "Check the amount",
  );
  const names = rows.map((r) => r.name?.toLowerCase());
  check(new Set(names).size === names.length, 422, "A bidder is there twice");
  const prices = rows
    .filter((r) => r.technical === "PASSED")
    .map((r) => r.quote_paise)
    .sort((x, y) => x - y);
  return atomic(deps.db, () => {
    const old = s.all(
        "SELECT * FROM tdr_bid_results WHERE company_id=? AND tender_id=?",
        s.c,
        t.id,
      ),
      kept = new Set();
    for (const { name, ...r } of rows) {
      const competitor = name === null ? null : competitorOf(s, name),
        same = old.find((o) => o.competitor_id === competitor);
      check(!same || !kept.has(same.id), 422, "A bidder is there twice");
      if (same) kept.add(same.id);
      s.save(
        "tdr_bid_results",
        {
          ...r,
          tender_id: t.id,
          competitor_id: competitor,
          rank:
            r.technical === "PASSED" ? prices.indexOf(r.quote_paise) + 1 : null,
          deleted_at: null,
        },
        same ?? null,
      );
    }
    for (const o of old)
      if (!o.deleted_at && !kept.has(o.id))
        s.save("tdr_bid_results", { deleted_at: instant(deps) }, o);
    if (t.stage === "SUBMITTED") {
      moveTender(s, t.id, "OPENED", { reason: bid.reference });
      emit(deps, a, resultAlert.event, {
        docType: "TDR_TENDER",
        docId: t.id,
        docNo: t.reference,
        projectId: t.filed_under,
        tenderId: t.id,
      });
    }
    return { id: t.id, bids: rows.length };
  });
}
export function addNegotiation(deps, a, id, b) {
  const { s, tender: t } = openTender(deps, a, id, edit, flag);
  check(can(a, "bd.submission.view"), 403, "Tender access denied");
  check(t.stage === "OPENED", 409, "The tender is at another stage");
  const held = day(b?.heldOn),
    fields = {
      tender_id: t.id,
      held_on: held,
      offer_paise: orNull(amount, b.offerPaise),
      note: text(b.note, "Enter what was said", 1000),
    };
  check(held <= today(deps), 422, "Check the date");
  return atomic(deps.db, () => {
    const round = s.one(
      "SELECT coalesce(max(round),0)+1 AS n FROM tdr_negotiations WHERE company_id=? AND tender_id=?",
      s.c,
      t.id,
    ).n;
    if (t.opportunity_id)
      moveOpportunity(s, t.opportunity_id, "NEGOTIATION", t.reference);
    return { id: s.save("tdr_negotiations", { ...fields, round }), round };
  });
}
export function closeLost(deps, a, id, b) {
  const { s, tender: t } = openTender(deps, a, id, edit, flag);
  const reason = text(b?.reason, "Say why we lost", 500);
  check(!openPaper(s, "tdr_awards", t.id), 409, "The award is made already");
  return atomic(deps.db, () => {
    moveTender(s, t.id, "LOST", { reason, lost_reason: reason });
    refundsDue(s, t.id);
    return { id: t.id, stage: "LOST" };
  });
}
const post = (path, right, run, status = 200) => [
  "post",
  path,
  right,
  run,
  status,
];
export const routes = [
  post(
    "/bd/tenders/:id/deposits",
    depositRight,
    (d, a, r, key) => createDeposit(d, a, r.params.id, r.body, key),
    201,
  ),
  post(
    "/bd/deposits/:id/submit",
    depositRight,
    (d, a, r, key) => submitDeposit(d, a, r.params.id, key),
    202,
  ),
  post("/bd/deposits/:id/issue", "bd.emd.instrument", (d, a, r) =>
    issueDeposit(d, a, r.params.id, r.body),
  ),
  post(
    "/bd/tenders/:id/submissions",
    bidRight,
    (d, a, r, key) => createSubmission(d, a, r.params.id, r.body, key),
    201,
  ),
  post("/bd/submissions/:id/checklist", bidRight, (d, a, r) =>
    tickBid(d, a, r.params.id, r.body),
  ),
  post(
    "/bd/submissions/:id/submit",
    bidRight,
    (d, a, r, key) => submitBid(d, a, r.params.id, key),
    202,
  ),
  post("/bd/submissions/:id/record", bidRight, (d, a, r) =>
    recordBid(d, a, r.params.id, r.body),
  ),
  [
    "put",
    "/bd/tenders/:id/results",
    edit,
    (d, a, r) => saveResults(d, a, r.params.id, r.body),
  ],
  post(
    "/bd/tenders/:id/negotiations",
    edit,
    (d, a, r) => addNegotiation(d, a, r.params.id, r.body),
    201,
  ),
  post("/bd/tenders/:id/lost", edit, (d, a, r) =>
    closeLost(d, a, r.params.id, r.body),
  ),
];
export const resolvers = (deps) => ({
  // Accounts gives and gets back the money of every tender.
  TDR_EMD: bdPaper(deps, {
    type: "TDR_EMD",
    table: "tdr_emd",
    right: "bd.emd.view",
    all: "bd.emd.view_all",
    tender,
    flag,
  }),
  TDR_SUBMISSION: bdPaper(deps, {
    type: "TDR_SUBMISSION",
    table: "tdr_submissions",
    right: "bd.submission.view",
    tender,
    flag,
    onApproved(s, row) {
      moveTender(s, row.tender_id, "READY", { reason: row.reference });
    },
  }),
});
