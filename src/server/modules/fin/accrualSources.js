import { moneyType } from "../../../shared/finGuarantees.js";
import { commissionDue } from "./guarantees/money.js";
import {
  accrualAccounts,
  monthEnds,
  monthFrom,
  monthlyHeads,
} from "../../../shared/budgetActual.js";
import { expenseHeads } from "../../../shared/payables.js";
import { distribute } from "../../../client/modules/bud/saleByWbs.js";
import { actions } from "../plant/actions.js";
import { entries as machineLog } from "../plant/entries.js";
import { quote } from "../plant/rent.js";
import { unbilledWork } from "../site/measures.js";
import { grniRows } from "./ap.js";
import { matchBill } from "./apMatch.js";
import { partnerOf } from "./posting/parts.js";
// What a month has used and no approved bill has brought, source by source. Each
// answer is read again from the papers; nothing here writes.
//
// The receipt of goods and the measurement of a subcontractor enter the books on
// their own day, and the bill takes them out. So their lines are `SOURCE`: the
// run shows and confirms them and writes nothing a second time. For the rest no
// paper is in the books yet. The run writes those (`RUN`) on the last day of the
// month and takes them back on the first day of the next.
const inMonth = (day, month) => String(day ?? "").startsWith(month);
const openBill = "('DRAFT','SUBMITTED','RETURNED')";
// ---------- goods ----------
function received(s, projectId, end) {
  const rows = grniRows(s, [projectId], end),
    lines = new Map(
      s
        .all(
          "SELECT l.id,l.rate_paise,l.wbs_code,l.cost_code,d.kind,d.posted_on,c.code partner FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id LEFT JOIN mdm_catalog c ON c.id=d.vendor_id WHERE l.company_id=? AND l.project_id=?",
          s.c,
          projectId,
        )
        .map((l) => [l.id, l]),
    ),
    // Goods of an awaited order whose rate nobody has given. They have no value yet.
    open = s.all(
      `SELECT l.id,d.id grn_id,d.reference,d.posted_on,d.supplier_name supplier,i.name item,l.unit,l.accepted_milli FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id JOIN mdm_items i ON i.id=l.item_id
       WHERE l.company_id=? AND l.project_id=? AND d.kind='AWAITED' AND d.state='POSTED' AND d.posted_on<=? AND d.settled_on IS NULL AND l.rate_source='NONE' AND l.provisional_rate=0 AND l.accepted_milli>0 AND l.deleted_at IS NULL AND d.deleted_at IS NULL`,
      s.c,
      projectId,
      end,
    );
  return [
    ...rows.map((r) => {
      const l = lines.get(r.id),
        awaited = l.kind === "AWAITED";
      return {
        kind: awaited ? "PO_AWAITED" : "RECEIVED",
        posted: "SOURCE",
        sourceType: "INV_GRN",
        sourceId: r.id,
        paperId: r.grnId,
        sourceNo: r.grnNo,
        sourceOn: l.posted_on,
        partner: { code: l.partner ?? null, name: r.supplier || null },
        title: r.item,
        basis: awaited ? "PROVISIONAL" : "ORDER_RATE",
        wbs: l.wbs_code,
        costCode: l.cost_code,
        quantityMilli: r.openMilli,
        unit: r.unit,
        ratePaise: l.rate_paise,
        paise: r.openPaise,
      };
    }),
    ...open.map((r) => ({
      kind: "PO_AWAITED",
      posted: "SOURCE",
      sourceType: "INV_GRN",
      sourceId: r.id,
      paperId: r.grn_id,
      sourceNo: r.reference,
      sourceOn: r.posted_on,
      partner: { code: null, name: r.supplier || null },
      title: r.item,
      basis: "RATE_OPEN",
      quantityMilli: r.accepted_milli,
      unit: r.unit,
      paise: 0,
    })),
  ];
}
// ---------- work of subcontractors ----------
function workDone(s, projectId, end) {
  return [
    ...Map.groupBy(unbilledWork(s, projectId, end), (r) => r.item_id).values(),
  ].map((rows) => {
    const last = rows.at(-1);
    return {
      kind: "WORK_DONE",
      posted: "SOURCE",
      sourceType: "CTR_WO",
      sourceId: last.item_id,
      sourceNo: last.order_no,
      sourceOn: last.day,
      partner: { code: last.partner_code, name: last.partner_name },
      title: last.description,
      basis: "MEASURED",
      wbs: last.wbs_code,
      costCode: last.cost_code,
      commitment: last.event_id,
      quantityMilli: rows.reduce((n, r) => n + r.quantity_milli, 0),
      unit: last.unit,
      ratePaise: last.rate_paise,
      paise: rows.reduce((n, r) => n + r.accrued_paise, 0),
      sheets: [...new Set(rows.map((r) => r.reference))],
    };
  });
}
// ---------- services ----------
const service = (x) => ({ kind: "SERVICE", posted: "RUN", ...x });
function hired(s, projectId, month, end) {
  const papers = actions(s, projectId),
    logs = machineLog(s, projectId),
    billed = new Set([
      ...papers
        .filter(
          (b) =>
            b.kind === "hire-bill" &&
            b.state === "APPROVED" &&
            inMonth(b.day, month),
        )
        .map((b) => b.agreement_id),
      ...s
        .all(
          "SELECT l.agreement_id id FROM fin_ap_bill_lines l JOIN fin_ap_bills b ON b.id=l.bill_id WHERE l.company_id=? AND l.month=? AND l.agreement_id IS NOT NULL AND b.state='APPROVED' AND b.approved_on<=? AND l.deleted_at IS NULL AND b.deleted_at IS NULL",
          s.c,
          month,
          end,
        )
        .map((r) => r.id),
    ]);
  return papers
    .filter(
      (x) =>
        x.kind === "hire-agreements" &&
        x.state === "APPROVED" &&
        !billed.has(x.id) &&
        x.day <= end &&
        x.through_on >= month + "-01",
    )
    .flatMap((x) => {
      const q = quote(s, x, month, logs),
        paise = Math.max(
          0,
          q.rentPaise + q.mobilisationPaise - q.deductionsPaise,
        );
      return paise
        ? [
            service({
              sourceType: "PLANT_HIRE_AGREEMENT",
              sourceId: x.id,
              sourceNo: x.number,
              sourceOn: q.certified.at(-1)?.day ?? null,
              partner: partnerOf(s, x.note),
              title: x.machine + " (" + x.tag + ")",
              basis: "LOG",
              account: accrualAccounts.service,
              machine: x.machine_id,
              quantityMilli: q.unitsMilli + q.extraMilli,
              unit: q.basis.toLowerCase(),
              ratePaise: q.ratePaise,
              paise,
            }),
          ]
        : [];
    });
}
// A bill of a hire or a service that is entered and not approved: what the log,
// or the person who had the work done, allows.
function serviceBills(s, projectId, month, end, covered) {
  const bills = s.all(
    `SELECT b.* FROM fin_ap_bills b WHERE b.company_id=? AND b.project_id=? AND b.kind IN ('HIRE','SERVICE') AND b.invoice_date<=? AND (b.state IN ${openBill} OR (b.state='APPROVED' AND b.approved_on>?)) AND b.deleted_at IS NULL ORDER BY b.number`,
    s.c,
    projectId,
    end,
    end,
  );
  return bills.flatMap((b) => {
    const lines = s.all(
        "SELECT * FROM fin_ap_bill_lines WHERE company_id=? AND bill_id=? AND deleted_at IS NULL ORDER BY position",
        s.c,
        b.id,
      ),
      match = matchBill(s, b, lines);
    return lines.flatMap((l, i) => {
      const paise = Math.min(l.taxable_paise, match[i].okPaise);
      if (!paise || covered.has(l.agreement_id)) return [];
      const order =
        l.order_line_id && s.find("proc_order_lines", l.order_line_id);
      return [
        service({
          sourceType: "FIN_AP_BILL",
          sourceId: l.id,
          paperId: b.id,
          sourceNo: b.number,
          sourceOn: b.invoice_date,
          partner: { code: b.partner_code, name: b.partner_name },
          title: l.description,
          basis: b.kind === "HIRE" ? "LOG" : "BILL_WAITS",
          account: accrualAccounts.service,
          machine: l.machine_id,
          wbs: l.wbs_code,
          costCode: l.cost_code,
          commitment: order?.event_id ?? null,
          quantityMilli: l.quantity_milli,
          unit: l.unit,
          ratePaise: l.rate_paise,
          paise,
        }),
      ];
    });
  });
}
const tested = (s, projectId, month) =>
  s
    .all(
      `SELECT t.*,c.code partner_code,c.name partner_name FROM qa_test_requests t LEFT JOIN mdm_catalog c ON c.id=t.laboratory_id WHERE t.company_id=? AND t.project_id=? AND t.state='DONE' AND t.amount_paise>0 AND substr(t.done_on,1,7)=? AND t.deleted_at IS NULL
       AND NOT EXISTS(SELECT 1 FROM core_posting_queue q WHERE q.company_id=t.company_id AND q.event_name='qa.post.testing_accrual' AND q.doc_id=t.id AND q.journal_id IS NOT NULL)
       AND NOT EXISTS(SELECT 1 FROM fin_ap_bill_lines l JOIN fin_ap_bills b ON b.id=l.bill_id JOIN proc_order_lines o ON o.id=l.order_line_id WHERE o.order_id=t.order_id AND b.state NOT IN ('REJECTED','WITHDRAWN') AND l.deleted_at IS NULL AND b.deleted_at IS NULL) ORDER BY t.reference`,
      s.c,
      projectId,
      month,
    )
    .map((t) =>
      service({
        sourceType: "QA_TEST_REQUEST",
        sourceId: t.id,
        sourceNo: t.reference,
        sourceOn: t.done_on,
        partner: { code: t.partner_code, name: t.partner_name },
        title: t.title,
        basis: "TEST",
        account: accrualAccounts.test,
        wbs: t.wbs_code,
        paise: t.amount_paise,
      }),
    );
// ---------- expenses ----------
const placeOf = (l) => ({
  project: l.project_id,
  wbs: l.wbs_code,
  costCode: l.cost_code,
  budgetLine: l.budget_line_id,
  department: l.department,
  site: l.site,
  branch: l.branch,
});
/** The cost lines of the journal of a bill, as a later entry repeats them. */
export const costLines = (s, billId) =>
  s
    .all(
      `SELECT l.*,a.code account FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id
       WHERE l.company_id=? AND j.source_type='FIN_AP_DIRECT' AND j.source_id=? AND a.kind='EXPENSE' AND l.debit_paise>0 AND j.reverses_id IS NULL AND NOT EXISTS(SELECT 1 FROM fin_journals r WHERE r.reverses_id=j.id) ORDER BY l.line_no`,
      s.c,
      billId,
    )
    .map((l) => ({ account: l.account, paise: l.debit_paise, ...placeOf(l) }));
const sum = (rows) => rows.reduce((n, r) => n + r.paise, 0);
function expenses(s, projectId, month, end) {
  const bills = s.all(
      "SELECT * FROM fin_ap_bills WHERE company_id=? AND project_id=? AND kind='DIRECT' AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL ORDER BY invoice_date,number",
      s.c,
      projectId,
    ),
    approved = (b) => b.state === "APPROVED" && b.approved_on <= end,
    sameAs = (b) => (x) =>
      x.partner_code === b.partner_code &&
      x.expense_head === b.expense_head &&
      x.place === b.place,
    of = (m) => bills.filter((b) => inMonth(b.invoice_date, m)),
    before = of(monthFrom(month, -1)),
    earlier = of(monthFrom(month, -2)),
    now = of(month),
    linesOf = (b) =>
      s.all(
        "SELECT * FROM fin_ap_bill_lines WHERE company_id=? AND bill_id=? AND deleted_at IS NULL ORDER BY position",
        s.c,
        b.id,
      ),
    // An accrual that a person entered as a voucher stands for its cost code.
    typed = new Set(
      vouchersOf(s, projectId, month).flatMap((v) =>
        v.lines.map((l) => l.cost_code),
      ),
    ),
    line = (b, more) => ({
      kind: "EXPENSE",
      posted: "RUN",
      partner: { code: b.partner_code, name: b.partner_name },
      title: expenseHeads[b.expense_head]?.label ?? b.expense_head,
      paperId: b.id,
      sourceNo: b.number,
      sourceOn: b.invoice_date,
      ...more,
    });
  return [
    // Entered and not approved by the end of the month.
    ...bills
      .filter((b) => b.invoice_date <= end && !approved(b))
      .map((b) => {
        const entry = linesOf(b).map((l) => ({
          account:
            b.place === "HO" ? accrualAccounts.office : accrualAccounts.expense,
          ownAccount: b.place !== "HO",
          project: b.place === "HO" ? null : b.project_id,
          department: b.department,
          wbs: l.wbs_code,
          costCode: l.cost_code,
          budgetLine: l.budget_line_id,
          // GST that gives no credit is a cost with the bill.
          paise:
            l.taxable_paise +
            (l.itc_blocked
              ? l.cgst_paise + l.sgst_paise + l.igst_paise + l.reverse_paise
              : 0),
        }));
        return line(b, {
          sourceType: "FIN_AP_DIRECT",
          sourceId: b.id,
          basis: "BILL_WAITS",
          entry,
          paise: sum(entry),
        });
      }),
    // A monthly cost whose bill has not come: the bill of the month before.
    ...before
      .filter(
        (b) =>
          approved(b) &&
          (monthlyHeads.includes(b.expense_head) || earlier.some(sameAs(b))) &&
          !now.some(sameAs(b)),
      )
      .flatMap((b) => {
        const entry = costLines(s, b.id);
        return entry.length && !entry.some((l) => typed.has(l.costCode))
          ? [
              line(b, {
                // The bill of the month before is no paper of this month.
                sourceType: "FIN_AP_DIRECT",
                sourceId: b.id + ":" + month,
                basis: "LAST_BILL",
                entry,
                paise: sum(entry),
              }),
            ]
          : [];
      }),
  ];
}
/** The accruals of a month that a person entered as manual vouchers (ERP-161). */
export const vouchersOf = (s, projectId, month) =>
  s
    .all(
      "SELECT v.* FROM fin_vouchers v WHERE v.company_id=? AND v.project_id=? AND v.reason='ACCRUAL' AND v.state='APPROVED' AND substr(v.voucher_on,1,7)=? AND v.deleted_at IS NULL ORDER BY v.number",
      s.c,
      projectId,
      month,
    )
    .map((v) => ({
      ...v,
      lines: s.all(
        "SELECT l.*,a.kind FROM fin_voucher_lines l JOIN fin_accounts a ON a.id=l.account_id WHERE l.company_id=? AND l.voucher_id=? AND a.kind='EXPENSE' AND l.deleted_at IS NULL",
        s.c,
        v.id,
      ),
    }));
// ---------- costs paid in advance ----------
/** What each month takes of a cost that is spread, to the paisa. */
export const sharesOf = (spread) =>
  distribute(spread.amount_paise, Array(spread.months).fill(1));
function spreadShares(s, projectId, month) {
  return s
    .all(
      "SELECT x.*,b.number bill_no,b.partner_code,b.partner_name FROM fin_spreads x JOIN fin_ap_bills b ON b.id=x.bill_id WHERE x.company_id=? AND x.project_id=? AND x.state='CONFIRMED' AND x.first_month<=? AND x.deleted_at IS NULL ORDER BY x.number",
      s.c,
      projectId,
      month,
    )
    .flatMap((x) => {
      const shares = sharesOf(x),
        entry = JSON.parse(x.entry);
      return shares.flatMap((paise, i) => {
        const own = monthFrom(x.first_month, i),
          id = x.id + ":" + own;
        // A month that no run has taken yet comes with the next run.
        if (
          own > month ||
          s.one(
            "SELECT 1 FROM fin_accruals WHERE company_id=? AND kind='SPREAD' AND source_id=? AND state='CONFIRMED' AND deleted_at IS NULL",
            s.c,
            id,
          )
        )
          return [];
        return [
          {
            kind: "SPREAD",
            posted: "RUN",
            sourceType: "FIN_SPREAD",
            sourceId: id,
            paperId: x.id,
            sourceNo: x.number,
            sourceOn: own + "-01",
            partner: { code: x.partner_code, name: x.partner_name },
            title: x.nature,
            basis: "MONTH",
            entry: shared(entry, paise),
            paise,
          },
        ];
      });
    });
}
// The commission of a bank guarantee, by the days of each month (ERP-171).
const commissions = (s, projectId, month) =>
  commissionDue(s, projectId, month).map((x) => {
    const entry = [{ account: accrualAccounts.commission, project: x.project, paise: x.paise }];
    return {
      kind: "SPREAD",
      posted: "RUN",
      sourceType: moneyType,
      sourceId: x.id + ":" + x.month,
      paperId: x.id,
      sourceNo: x.reference + " · " + x.guarantee,
      sourceOn: x.month + "-01",
      partner: null,
      title: "GUARANTEE",
      basis: "MONTH",
      entry,
      paise: x.paise,
    };
  });
/** The lines of an entry for another amount, in the same proportion. */
export function shared(entry, paise) {
  const parts = distribute(
    paise,
    entry.map((l) => l.paise),
  );
  return entry.map((l, i) => ({ ...l, paise: parts[i] }));
}
/** Every line of the run of a month. */
export function collect(s, projectId, month) {
  const [, end] = monthEnds(month),
    machines = hired(s, projectId, month, end);
  return [
    ...received(s, projectId, end),
    ...workDone(s, projectId, end),
    ...machines,
    ...serviceBills(
      s,
      projectId,
      month,
      end,
      new Set(machines.map((m) => m.sourceId)),
    ),
    ...tested(s, projectId, month),
    ...expenses(s, projectId, month, end),
    ...spreadShares(s, projectId, month),
    ...commissions(s, projectId, month),
  ].map((x) => ({
    ...x,
    ...(x.posted === "RUN" && {
      entry: x.entry ?? [
        {
          account: x.account,
          ownAccount: x.account === accrualAccounts.service,
          project: projectId,
          wbs: x.wbs ?? null,
          costCode: x.costCode ?? null,
          machine: x.machine ?? null,
          paise: x.paise,
        },
      ],
    }),
  }));
}
/** The goods and the work of a day that stand in the actual cost without a bill. */
export const openOn = (s, projectId, day) => [
  ...received(s, projectId, day).filter((r) => r.paise),
  ...workDone(s, projectId, day),
];
