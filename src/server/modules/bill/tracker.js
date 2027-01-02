// Where every bill is on the client's side (ERP-138): the steps of a bill with their day,
// their person and the word of the day, and the tracker of everything that waits with the
// client. Only a recorded paper or a receipt moves a step; nothing is marked done here.
import { billCheck, billSubmit, certificationFlag as flag, certificationRecord, clientSteps, homeView, receiptRecord } from "../../../shared/bill.js";
import { certsPath, dueOf, receiptsPath, reminderStates } from "../../../shared/billCert.js";
import { partnerOf } from "../fin/posting/parts.js";
import { guaranteesToAct } from "./figures.js";
import { link } from "./home.js";
import { interestOf } from "./lateInterest.js";
import { contractRules } from "./options.js";
import { openBills } from "./receipts.js";
import { billProjects, billScope, may } from "./service.js";
import { chainWords } from "../../../shared/billTerms.js";
import { offset } from "../updates/store.js";
const all = (g, sql, ...args) => g.s.all(sql, g.s.c, g.projectId, ...args);
// Who of the client does a step on this bill, as the contract names them.
export const chainOf = (terms, bill, step) =>
  terms?.certifyingChain.filter((c) => (c.step ?? chainWords[c.word]) === step && (!c.partId || !bill.billing_part_id || c.partId === bill.billing_part_id)).map((c) => c.by) ?? [];
// The accepted or newest certificate of each step of a bill.
export const certificatesOf = (g, billIds) =>
  Map.groupBy(
    all(
      g,
      "SELECT * FROM bill_certifications WHERE company_id=? AND project_id=? AND bill_id IN (SELECT value FROM json_each(?)) AND state NOT IN ('WITHDRAWN','RETURNED') AND deleted_at IS NULL ORDER BY created_at,rowid",
      JSON.stringify(billIds),
    ),
    (c) => c.bill_id,
  );
const names = { CHECKED: ["checked_by_name", "checked_on"], RECOMMENDED: ["recommended_by_name", "recommended_on"], CERTIFIED: ["certified_by_name", "certified_on"] };
// The steps of one bill in order. The contract has one day for the whole certification and
// one for the payment, so a check or a recommendation is expected by the first of them.
export function timeline(g, bill, terms, certificates = certificatesOf(g, [bill.id]).get(bill.id) ?? []) {
  const order = Object.keys(clientSteps),
    at = order.indexOf(bill.client_state),
    due = { PAID: bill.payment_due_on, CHECKED: bill.certification_due_on, RECOMMENDED: bill.certification_due_on, CERTIFIED: bill.certification_due_on };
  return order
    .slice(1)
    .filter((step) => step !== "RECOMMENDED" || chainOf(terms, bill, step).length || certificates.some((c) => c.stage === step))
    .map((step) => {
      const paper = certificates.findLast((c) => c.stage === step),
        [by, on] = names[step] ?? [],
        doneOn = { SUBMITTED: bill.submitted_on, PAID: bill.paid_on, CERTIFIED: bill.certified_on }[step] ?? paper?.[on] ?? null,
        done = at >= order.indexOf(step),
        dueOn = due[step] ?? null;
      return {
        step,
        done,
        doneOn: done ? doneOn : null,
        dueOn,
        by: paper?.[by] ?? (step === "SUBMITTED" ? bill.submission_ref : null),
        withWhom: done ? null : (chainOf(terms, bill, step).join(", ") || null),
        certificationId: paper?.id ?? null,
        ...dueOf({ dueOn, doneOn: done ? doneOn : null, done }, g.day),
      };
    });
}
// The next thing that the client owes us on a bill.
export const nextStep = (steps) => steps.find((s) => !s.done) ?? null;
// Who follows a step up: the person that is named for it, or the one of the project.
const person = (g, role) => g.s.role(role, g.projectId)?.name ?? null;
const week = (g) => offset(g.day, 7);
// Every open matter with the client of one project, the oldest day first.
export function trackerRows(g, terms) {
  const surveyor = person(g, "QS"),
    client = (terms?.client && partnerOf(g.s, terms.client)?.name) || null,
    manager = person(g, "BILLMGR"),
    owners = new Map(all(g, "SELECT f.bill_id,f.step,u.name FROM bill_followups f JOIN iam_users u ON u.id=f.owner_id WHERE f.company_id=? AND f.project_id=? AND f.deleted_at IS NULL").map((f) => [f.bill_id + f.step, f.name])),
    row = (id, kind, group, reference, more) => ({
      id,
      kind,
      group,
      projectId: g.projectId,
      projectName: g.projects[0].name,
      reference,
      title: null,
      amountPaise: null,
      withWhom: null,
      sinceOn: null,
      followUp: manager,
      link: null,
      ...more,
      ...dueOf({ dueOn: more.dueOn }, g.day),
    });
  const sent = all(g, "SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND state='SUBMITTED' AND deleted_at IS NULL ORDER BY certification_due_on,reference"),
    papers = certificatesOf(g, sent.map((b) => b.id)),
    open = openBills(g),
    reasons = shortReasons(g, open.map((b) => b.id));
  const rows = [
    ...sent.map((b) => {
      const next = nextStep(timeline(g, b, terms, papers.get(b.id) ?? [])),
        step = next.step === "PAID" ? "CERTIFIED" : next.step,
        waiting = papers.get(b.id)?.find((c) => c.stage === "CERTIFIED");
      return row("bill-" + b.id, "CERTIFICATION", "CERTIFICATION", b.reference, {
        billId: b.id,
        title: waiting ? "Certified, waits for our acceptance" : { CHECKED: "Check by the client", RECOMMENDED: "Recommendation", CERTIFIED: "Certification" }[step],
        amountPaise: b.gross_paise,
        withWhom: waiting ? null : (next.withWhom ?? client),
        dueOn: b.certification_due_on,
        sinceOn: b.submitted_on,
        followUp: owners.get(b.id + step) ?? surveyor,
        link: waiting ? `${certsPath}?${new URLSearchParams({ project: g.projectId, id: waiting.id })}` : link("/bill/client-bills", g.projectId, b.id),
      });
    }),
    ...open.map((b) => {
      const short = isShort(b);
      return row("pay-" + b.id, short ? "SHORT" : "PAYMENT", "PAYMENT", b.reference, {
        billId: b.id,
        title: short ? "Short payment" : "Payment",
        reason: short ? (reasons.get(b.id) ?? { kind: null }) : null,
        amountPaise: b.openPaise,
        withWhom: client,
        dueOn: b.dueOn,
        sinceOn: b.certifiedOn,
        followUp: owners.get(b.id + "PAID") ?? manager,
        link: `${receiptsPath}?${new URLSearchParams({ project: g.projectId, id: b.id })}`,
      });
    }),
    ...guaranteesToAct(g).map((x) =>
      row("bg-" + x.id, "GUARANTEE", "GUARANTEE", x.number, {
        title: x.word === "EXTENSION_NEEDED" ? "Guarantee ends before the work" : "Guarantee ends soon",
        amountPaise: x.amountPaise,
        dueOn: x.validTo,
        link: link("/bill/guarantees", g.projectId, x.id),
      }),
    ),
    ...all(
      g,
      "SELECT w.*,r.reference code,r.title name FROM bill_withheld w JOIN proj_records r ON r.id=w.milestone_id WHERE w.company_id=? AND w.project_id=? AND w.state IN ('WITHHELD','REFUND_ASKED') AND w.deleted_at IS NULL ORDER BY w.reference",
    ).map((w) =>
      row("wh-" + w.id, "REFUND", "REFUND", w.reference, {
        title: w.state === "REFUND_ASKED" ? "Refund asked" : "Withheld money",
        detail: w.code + " · " + w.name,
        amountPaise: w.amount_paise,
        withWhom: client,
        // The contract names no day for the refund.
        dueOn: null,
        sinceOn: w.asked_on,
        link: link("/bill/deductions", g.projectId, w.id) + "&q=withheld",
      }),
    ),
    ...all(g, "SELECT * FROM bill_extra_items WHERE company_id=? AND project_id=? AND state='WITH_CLIENT' AND deleted_at IS NULL ORDER BY sent_on,reference").map((x) =>
      row("ei-" + x.id, "EXTRA", "VARIATION", x.reference, { title: "Extra item", detail: x.description, amountPaise: x.amount_paise, withWhom: client, dueOn: null, sinceOn: x.sent_on, followUp: surveyor, link: link("/bill/deviations", g.projectId, x.id) }),
    ),
    ...all(g, "SELECT * FROM bill_deviation_statements WHERE company_id=? AND project_id=? AND state='WITH_CLIENT' AND deleted_at IS NULL ORDER BY sent_on,reference").map((x) =>
      row("ds-" + x.id, "DEVIATION", "VARIATION", x.reference, { title: "Deviation statement", detail: x.item_code + " " + x.description, withWhom: client, dueOn: null, sinceOn: x.sent_on, followUp: surveyor, link: link("/bill/deviations", g.projectId, x.id) }),
    ),
    ...all(g, "SELECT * FROM bill_disputes WHERE company_id=? AND project_id=? AND state='OPEN' AND deleted_at IS NULL ORDER BY opened_on,reference").map((x) =>
      row("dsp-" + x.id, "DISPUTE", "CERTIFICATION", x.reference, {
        title: "Dispute",
        detail: x.clause,
        amountPaise: x.amount_paise,
        withWhom: x.authority,
        dueOn: null,
        sinceOn: x.opened_on,
        followUp: person(g, "PM"),
        link: `${certsPath}?${new URLSearchParams({ project: g.projectId, id: x.certification_id })}`,
      }),
    ),
  ];
  return rows.map((r) => ({ ...r, waitedDays: r.sinceOn ? Math.max(0, Math.round((Date.parse(g.day) - Date.parse(r.sinceOn)) / 86400000)) : null }));
}
// Money came, and less than the net that the client certified.
export const isShort = (b) => b.receivedPaise > 0 && b.openPaise > 0;
// What the client said about a short payment: the newest paper of each bill.
export const shortReasons = (g, billIds) =>
  new Map(
    all(g, "SELECT * FROM bill_short_reasons WHERE company_id=? AND project_id=? AND bill_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY told_on,created_at,rowid", JSON.stringify(billIds)).map((r) => [
      r.bill_id,
      { kind: r.kind, words: r.words, toldOn: r.told_on, documentRef: r.document_ref, by: g.s.person(r.created_by)?.name ?? null },
    ]),
  );
// Every short payment of a project, for the other prompts of the step.
export const shortPayments = (g) => {
  const open = openBills(g).filter(isShort),
    reasons = shortReasons(g, open.map((b) => b.id));
  return open.map((b) => ({ billId: b.id, reference: b.reference, netPaise: b.netPaise, receivedPaise: b.receivedPaise, shortPaise: b.openPaise, dueOn: b.dueOn, ...dueOf({ dueOn: b.dueOn }, g.day), reason: reasons.get(b.id) ?? null }));
};
const inChip = (g, r) => ({
  WEEK: !!r.dueOn && r.dueOn <= week(g) && r.dueOn >= g.day,
  OVERDUE: r.word === "OVERDUE",
  CERTIFICATION: r.group === "CERTIFICATION",
  PAYMENT: r.group === "PAYMENT",
  GUARANTEE: r.group === "GUARANTEE",
  REFUND: r.group === "REFUND",
});
export const rulesIfApproved = (g) =>
  g.s.one("SELECT 1 FROM proj_contracts WHERE company_id=? AND project_id=? AND approval='APPROVED' AND deleted_at IS NULL", g.s.c, g.projectId) ? contractRules(g) : null;
export function getTracker(deps, { actor, query: q = {} }) {
  const scopes = billProjects(deps, actor, q.projectId, homeView, flag).map((p) => billScope(deps, actor, p.code, homeView, flag)),
    rules = new Map(scopes.map((g) => [g.projectId, rulesIfApproved(g)])),
    rows = scopes
      .flatMap((g) => trackerRows(g, rules.get(g.projectId)?.terms ?? null).map((r) => ({ ...r, chips: Object.entries(inChip(g, r)).filter(([, on]) => on).map(([k]) => k) })))
      .sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999") || a.reference.localeCompare(b.reference)),
    count = {};
  for (const r of rows) for (const k of ["ALL", ...r.chips]) count[k] = (count[k] ?? 0) + 1;
  return {
    today: scopes[0].day,
    rows,
    count,
    overduePaise: rows.filter((r) => r.group === "PAYMENT" && r.word === "OVERDUE").reduce((n, r) => n + r.amountPaise, 0),
    reminders: scopes.flatMap((g) => remindersShown(g)),
    interest: scopes.map((g) => interestOf(g, rules.get(g.projectId))).filter(Boolean),
    can: {
      record: scopes.filter((g) => may(g, certificationRecord)).map((g) => g.projectId),
      receive: scopes.filter((g) => may(g, receiptRecord)).map((g) => g.projectId),
      send: scopes.filter((g) => may(g, billSubmit)).map((g) => g.projectId),
      ask: scopes.filter((g) => [billCheck, certificationRecord, receiptRecord].some((x) => may(g, x))).map((g) => g.projectId),
    },
  };
}
// The letters that wait for a person, the newest first, and the ones that were sent.
const remindersShown = (g) =>
  all(
    g,
    `SELECT r.*,b.reference bill FROM bill_reminders r JOIN bill_bills b ON b.id=r.bill_id WHERE r.company_id=? AND r.project_id=? AND r.state IN (${Object.keys(reminderStates).slice(0, 3).map((s) => `'${s}'`)}) AND r.deleted_at IS NULL
     ORDER BY r.state='SENT',r.written_on DESC,r.reference DESC LIMIT 50`,
  ).map((r) => ({ id: r.id, projectId: g.projectId, reference: r.reference, bill: r.bill, billId: r.bill_id, kind: r.kind, level: r.level, state: r.state, writtenOn: r.written_on, sentOn: r.sent_on, amountPaise: r.amount_paise, subject: r.subject }));
export const routes = [["get", "/bill/tracker", homeView, getTracker]];
