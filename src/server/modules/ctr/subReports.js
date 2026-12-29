import { createHash } from "node:crypto";
import { fullDate } from "../../../shared/longDate.js";
import { budgetWords, moneyView } from "../../../shared/subcontracts.js";
import {
  subReport,
  subReportFlag,
  subReports,
} from "../../../shared/subReports.js";
import { statementFlag } from "../../../shared/subStatements.js";
import { can } from "../../platform/authz/index.js";
import { entries } from "../bud/ledger.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { workList } from "../proc/workRfqs.js";
import { offset, store, today } from "../updates/store.js";
import { revisionList } from "./amendments.js";
import { listLetters } from "./balanceLetters.js";
import { budgetComparison } from "./budgetComparison.js";
import { listCertificates } from "./certificates.js";
import { getClosure, listClosures } from "./closure.js";
import { monthBefore, monthOf } from "./compliance.js";
import { dashboard } from "./dashboard.js";
import { listNotes } from "./debitNotes.js";
import { days, register as finance } from "./financeLedger.js";
import { reviewedSheet } from "./jmsReview.js";
import { firmsHere, labourOf, labourScope, month } from "./labour.js";
import { live as materialOf } from "./materialRecons.js";
import { register as measurements } from "./measurements.js";
import { getNoDues, listNoDues } from "./noDues.js";
import { subCompliance } from "./payCheck.js";
import { book, heldOf, statement } from "./statements.js";
import { approved, payableOf, sum, taken } from "./statementRows.js";
import { listBills } from "./subBills.js";
import { listSubcontractors } from "./subcontractors.js";
import { ctrOption } from "./values.js";
import { listOrders, readOrder } from "./workOrders.js";
// Every report reads what its page reads. No figure is counted twice.
const text = (key, label, width = 18) => ({ key, label, width, type: "text" }),
  money = (key, label, width = 17) => ({ key, label, width, type: "money" });
const project = text("project", "Project", 9),
  firm = text("firm", "Subcontractor", 22),
  order = text("order", "Work order", 11),
  state = text("status", "Status", 20);
const totalsOf = (rows, ...keys) =>
  Object.fromEntries(keys.map((k) => [k, sum(rows, k)]));
const count = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const quantity = (milli, unit = "") =>
  milli == null ? "" : ((milli / 1000).toFixed(3) + " " + unit).trim();
const day = (d) => (d ? fullDate(d.slice(0, 10)) : "");
const percent = (bp) => (bp == null ? "" : (bp / 100).toFixed(2) + " %");
const monthName = (m) => {
  const [, name, year] = fullDate(m + "-01").split(" ");
  return name + " " + year;
};
const orderWords = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  ISSUED: "Issued",
  CLOSED: "Closed",
  CANCELLED: "Cancelled",
  TO_SIGN: "Waiting for the signature",
  SIGNED: "Signed",
  NOT_AGREED: "Not agreed",
  CHECKED: "Checked",
  BILLED: "Billed",
  SUPERSEDED: "Replaced",
  REJECTED: "Rejected",
};
const wordOf = (x) => orderWords[x] ?? x;
// Every page of a list that answers fifty rows at a time.
function whole(read, list = "rows") {
  const rows = [];
  for (;;) {
    const page = read(rows.length),
      more = page[list];
    rows.push(...more);
    if (!more.length || rows.length >= (page.total ?? 0)) return rows;
  }
}
const average = (list) =>
  list.length
    ? (list.reduce((n, x) => n + x, 0) / list.length).toFixed(1)
    : "";
// The bills of the period as the bill-wise statement has them.
const billRows = (c) =>
  statement(c.deps, {
    actor: c.a,
    params: { kind: "billwise" },
    query: {
      projectId: c.asked,
      subcontractorId: c.firmId,
      workOrderId: c.orderId,
      ...c.month(),
    },
  }).rows;
const taxRows = (c, kind) =>
  statement(c.deps, {
    actor: c.a,
    params: { kind },
    query: {
      projectId: c.asked,
      subcontractorId: c.firmId,
      workOrderId: c.orderId,
      ...c.month(),
    },
  }).rows;
const cuts = [
  money("retention", "Retention", 15),
  money("advance", "Advance recovery", 15),
  money("material", "Material", 15),
  money("notes", "Debit notes", 14),
  money("tds", "TDS", 14),
  money("cess", "Labour cess", 14),
  money("other", "Other", 13),
];
// What the lists of measurements, bills and notes do not say themselves.
const lists = {
  sheets: (c) =>
    c.each(
      (code) =>
        measurements(c.deps, c.a, {
          projectId: code,
          workOrderId: c.orderId,
          from: c.from,
          to: c.to,
        }).rows,
    ),
  bills: (c) =>
    c.each((code) =>
      whole((skip) =>
        listBills(c.deps, {
          actor: c.a,
          query: {
            projectId: code,
            workOrderId: c.orderId,
            limit: 100,
            offset: skip,
          },
        }),
      ),
    ),
  finance: (c, page) =>
    c.each((code) =>
      whole((skip) =>
        finance(
          c.deps,
          { actor: c.a, query: { projectId: code, limit: 100, offset: skip } },
          page,
        ),
      ).filter((r) => c.mine(r.id)),
    ),
};
const reports = {
  "subcontractor-register"(c) {
    const rows = [
      ...new Map(
        c
          .each(
            (code) =>
              listSubcontractors(c.deps, c.a, { projectId: code }).rows,
          )
          .filter((r) => !c.firmId || r.id === c.firmId)
          .map((r) => [r.id, r]),
      ).values(),
    ].map((r) => {
      const pan = c.s.find("ctr_subcontractors", r.id).pan;
      return {
        code: r.reference,
        firm: r.name,
        class: r.class,
        status: r.label,
        trades: r.trades.join(", "),
        projects: r.projects.join(", "),
        pan: pan ? "•••• " + pan.slice(-4) : "Not seen",
        gstin: r.gstin || r.gst,
        tds: r.tds
          ? r.tds.section + " · " + percent(r.tds.rateBp)
          : "Not set",
        msme: r.msme ? r.msme[0] + r.msme.slice(1).toLowerCase() : "",
        licence: day(r.licenceTo),
        policy: day(r.policyTo),
        validTo: day(r.validTo),
        papers:
          [
            r.expired && count(r.expired, "expired"),
            r.due && r.due + " due",
            r.missing && r.missing + " missing",
          ]
            .filter(Boolean)
            .join(", ")
            .replace("expireds", "expired") || "In order",
        hold: r.hold || "",
      };
    });
    return {
      columns: [
        text("code", "Number", 10),
        firm,
        text("class", "Class", 6),
        text("status", "Status", 12),
        text("trades", "Trades", 24),
        text("projects", "Projects", 14),
        text("pan", "PAN", 11),
        text("gstin", "GSTIN", 12),
        text("tds", "TDS", 14),
        text("msme", "MSME", 8),
        text("licence", "Licence ends", 12),
        text("policy", "Policy ends", 12),
        text("validTo", "Approved until", 12),
        text("papers", "Papers", 14),
        text("hold", "On hold", 26),
      ],
      rows,
      totals: { firm: count(rows.length, "subcontractor") },
    };
  },
  "compliance-and-holds"(c) {
    // The compliance of a month is due in the month after it.
    const { from, to } = c.month(),
      last = monthBefore(month(to)),
      first = monthBefore(month(from)),
      months = [];
    for (let m = last; m >= first && months.length < 12; m = monthBefore(m))
      months.push(m);
    const rows = c.codes.flatMap((code) => {
      const papers = new Map(
        listSubcontractors(c.deps, c.a, { projectId: code }).rows.map((r) => [
          r.id,
          r,
        ]),
      );
      return months.flatMap((m) =>
        subCompliance(c.deps, {
          actor: c.a,
          query: { projectId: code, month: m },
        })
          .rows.filter((r) => !c.firmId || r.firmId === c.firmId)
          .map((r) => {
            const p = papers.get(r.firmId);
            return {
              project: code,
              firm: r.firm,
              month: monthName(m),
              due: day(r.dueOn),
              status: r.status,
              missing: r.items
                .filter((i) => !["OK", "WAIVED"].includes(i.state))
                .map((i) => i.label)
                .join(", "),
              verified: r.verified
                ? r.verified.by + ", " + day(r.verified.at)
                : "",
              licence: day(p?.licenceTo),
              policy: day(p?.policyTo),
              payment: r.payment.clear ? "Clear" : "On hold",
              hold: [...new Set([r.payment.words, p?.hold])]
                .filter(Boolean)
                .join(" · "),
            };
          }),
      );
    });
    return {
      columns: [
        project,
        firm,
        text("month", "Month", 10),
        text("due", "Due", 12),
        text("status", "Status", 14),
        text("missing", "Missing", 26),
        text("verified", "Verified", 20),
        text("licence", "Licence ends", 12),
        text("policy", "Policy ends", 12),
        text("payment", "Payment", 10),
        text("hold", "On hold", 34),
      ],
      rows,
      totals: { firm: count(rows.length, "line") },
      from,
      to,
    };
  },
  "subcontractor-performance"(c) {
    const bills = lists.bills(c),
      sheets = lists.sheets({ ...c, from: "", to: "" }),
      rows = c.codes.flatMap((code) =>
        c.firmsOf(code).flatMap((id) => {
          const [r] = dashboard(c.deps, c.a, id, { projectId: code }).rows,
            rating = r.ratings[0];
          return r.orders
            .filter((o) => !c.orderId || c.order.reference === o.reference)
            .map((o) => {
              const own = (list, key) =>
                  list.filter(
                    (x) => x.project === code && x[key] === o.reference,
                  ),
                checked = own(sheets, "order_no")
                  .map((m) => c.s.find("ctr_measurements", m.id))
                  .filter((m) => m.checked_on)
                  .map((m) => days(m.measured_to, m.checked_on)),
                passed = own(bills, "workOrder")
                  .map((b) => c.s.find("ctr_bills", b.id))
                  .filter((b) => b.approved_on)
                  .map((b) => days(b.billed_on, b.approved_on));
              return {
                project: code,
                firm: r.firm.name,
                order: o.reference,
                certified:
                  o.certified == null ? "" : o.certified.toFixed(2) + " %",
                elapsed: o.elapsed == null ? "" : o.elapsed.toFixed(2) + " %",
                status: o.pace,
                measured: average(checked),
                billed: average(passed),
                ncrs: String(r.site?.openNcrs.length ?? 0),
                penalties: r.safetyPenalties,
                rating: rating
                  ? rating.score + " · " + rating.band
                  : "Not rated",
                month: rating ? monthName(rating.period) : "",
              };
            });
        }),
      );
    return {
      columns: [
        project,
        firm,
        order,
        text("certified", "Certified", 11),
        text("elapsed", "Time gone", 11),
        text("status", "Progress", 14),
        text("measured", "Days to check a sheet", 12),
        text("billed", "Days to approve a bill", 12),
        text("ncrs", "Open NCRs", 9),
        money("penalties", "Safety penalties"),
        text("rating", "Rating", 13),
        text("month", "Rated for", 10),
      ],
      rows,
      totals: {
        firm: count(rows.length, "work order"),
        ...totalsOf(rows, "penalties"),
      },
    };
  },
  "labour-deployment"(c) {
    const { from, to } = c.month(),
      end = to >= c.now ? offset(c.now, -1) : to,
      rows = c.codes.flatMap((code) => {
        const g = labourScope(c.deps, c.a, code);
        if (!g.enabled) return [];
        return firmsHere(g, c.firmId).flatMap((f) => {
          const told = labourOf(g, f, from, end).rows;
          return [...Map.groupBy(told, (r) => month(r.day))].map(
            ([m, list]) => {
              const here = list.filter((r) => r.actual != null),
                word = monthOf(g, f, m);
              return {
                project: code,
                firm: f.name,
                month: monthName(m),
                committed: average(here.map((r) => r.committed)),
                actual: average(here.map((r) => r.actual)),
                reported: String(here.length),
                short: String(here.filter((r) => r.short).length),
                missing: String(
                  list.filter((r) => r.word === "Not reported").length,
                ),
                over: String(here.filter((r) => r.overLicence).length),
                status: word.status,
              };
            },
          );
        });
      });
    return {
      from,
      to,
      columns: [
        project,
        firm,
        text("month", "Month", 10),
        text("committed", "Promised a day", 12),
        text("actual", "Present a day", 12),
        text("reported", "Days reported", 11),
        text("short", "Days short", 10),
        text("missing", "Days not reported", 12),
        text("over", "Days over the licence", 12),
        text("status", "Compliance", 18),
      ],
      rows,
      totals: { firm: count(rows.length, "line") },
    };
  },
  "work-rfq-register"(c) {
    const rows = [];
    for (let page = 1; ; page++) {
      const list = workList(c.deps, c.a, {
        projectId: c.asked,
        page,
        size: 100,
      }).rows;
      rows.push(...list);
      if (list.length < 100) break;
    }
    return {
      columns: [
        project,
        text("reference", "Number", 12),
        text("scope", "Work", 44),
        text("closes", "Answers by", 12),
        text("asked", "Asked", 8),
        text("received", "Answered", 9),
        state,
      ],
      rows: rows.map((r) => ({
        project: r.projectId,
        reference: r.reference,
        scope: r.scope ?? r.title ?? "",
        closes: day(r.closesOn),
        asked: String(r.asked),
        received: String(r.received),
        status: r.label ?? wordOf(r.state),
      })),
      totals: { reference: count(rows.length, "request") },
    };
  },
  "work-order-register"(c) {
    const rows = c.orders.map((o) => ({
      project: o.projectId,
      order: o.reference,
      firm: o.subcontractor,
      work: o.title,
      type: o.supply,
      ordered: day(o.orderedOn),
      ends: day(o.endsOn),
      revision: String(c.s.find("ctr_work_orders", o.id).revision),
      value: o.amountPaise,
      certified: o.certifiedPaise,
      share: o.certifiedPct.toFixed(2) + " %",
      open: o.openPaise,
      status: o.waitingWith
        ? "Waiting with " + o.waitingWith
        : wordOf(o.state),
      budget: o.gateWord,
    }));
    return {
      columns: [
        project,
        order,
        firm,
        text("work", "Work", 26),
        text("type", "Kind", 16),
        text("ordered", "Ordered on", 12),
        text("ends", "Ends on", 12),
        text("revision", "Revision", 8),
        money("value", "Value"),
        money("certified", "Certified"),
        text("share", "Certified %", 10),
        money("open", "Open value"),
        state,
        text("budget", "Budget", 18),
      ],
      rows,
      totals: {
        order: count(rows.length, "order"),
        ...totalsOf(rows, "value", "certified", "open"),
      },
    };
  },
  "work-order-revisions"(c) {
    const rows = c.orders.flatMap((o) => {
      const all = revisionList(c.deps, c.a, o.id).rows,
        base = all.find((r) => r.kind === "BASELINE");
      // A change that was refused or withdrawn moves nothing after it.
      let value = base.amountPaise;
      return all
        .filter((r) => r !== base)
        .sort((a, b) => a.revision - b.revision)
        .map((r) => {
          const before = value;
          if (["APPROVED", "SUPERSEDED"].includes(r.state))
            value += r.difference;
          return {
            project: o.projectId,
            order: o.reference,
            firm: o.subcontractor,
            revision: String(r.revision),
            before,
            after: before + r.difference,
            difference: r.difference,
            reason: r.reason,
            approved: r.approvedBy.join(", "),
            status: r.waitingWith.length
              ? "Waiting with " + r.waitingWith.join(", ")
              : wordOf(r.state),
          };
        });
    });
    return {
      columns: [
        project,
        order,
        firm,
        text("revision", "Revision", 8),
        money("before", "Before"),
        money("after", "After"),
        money("difference", "Difference"),
        text("reason", "Reason", 40),
        text("approved", "Approved by", 24),
        state,
      ],
      rows,
      totals: {
        order: count(rows.length, "change"),
        ...totalsOf(rows, "difference"),
      },
    };
  },
  "back-to-back-margin"(c) {
    const rows = c.orders.flatMap((o) =>
      readOrder(c.deps, c.a, o.id).items.map((i) => {
        const client = i.basis === "Client",
          other = client ? i.clientRatePaise : i.budgetRatePaise,
          margin = other == null ? null : other - i.ratePaise;
        return {
          project: o.projectId,
          order: o.reference,
          firm: o.subcontractor,
          item: i.description,
          quantity: quantity(i.quantityMilli, i.unit),
          rate: i.ratePaise,
          basis: other == null ? "" : client ? "Client" : "Budget",
          other,
          margin,
          share:
            margin == null || !other
              ? ""
              : percent(Math.round((10000 * margin) / other)),
          total: i.marginPaise,
          status:
            i.negative || margin < 0
              ? "Negative margin"
              : margin == null
                ? "No rate to compare"
                : "",
        };
      }),
    );
    return {
      columns: [
        project,
        order,
        firm,
        text("item", "Item", 34),
        text("quantity", "Quantity", 16),
        money("rate", "Our rate", 14),
        text("basis", "Beside", 9),
        money("other", "Its rate", 14),
        money("margin", "Margin", 14),
        text("share", "Margin %", 10),
        money("total", "On the whole item"),
        text("status", "Status", 18),
      ],
      rows,
      totals: {
        order: count(rows.length, "item"),
        ...totalsOf(rows, "total"),
      },
    };
  },
  "closure-and-no-dues"(c) {
    const rows = c.codes.flatMap((code) => {
      const query = { projectId: code },
        ask = { actor: c.a, query },
        dues = new Map(
          listNoDues(c.deps, ask).rows.map((r) => [r.workOrderId, r]),
        ),
        done = listCertificates(c.deps, ask).rows;
      return listClosures(c.deps, ask)
        .rows.filter((o) => c.mine(o.id))
        .map((o) => {
          const x = getClosure(c.deps, { actor: c.a, params: { id: o.id } }),
            paper = dues.get(o.id),
            answers = paper
              ? getNoDues(c.deps, { actor: c.a, params: { id: paper.id } })
                  .rows
              : [],
            certificate = done.find(
              (r) => r.workOrderId === o.id || r.order === o.reference,
            );
          return {
            project: code,
            order: o.reference,
            firm: o.firm,
            ends: day(o.endsOn),
            status: o.word,
            open: x.rows
              .filter((r) => r.open)
              .map((r) => r.label)
              .join(", "),
            dues: paper
              ? paper.reference + " · " + paper.answered + " of " + paper.of
              : "Not asked",
            waiting: answers
              .filter((r) => !r.by)
              .map((r) => r.label)
              .join(", "),
            named: sum(answers, "amountPaise"),
            certificate: certificate
              ? certificate.reference + " · " + (certificate.word ?? "")
              : "",
            closed: day(o.closedOn),
          };
        });
    });
    return {
      columns: [
        project,
        order,
        firm,
        text("ends", "Ends on", 12),
        text("status", "Status", 14),
        text("open", "Still open", 38),
        text("dues", "No dues", 16),
        text("waiting", "Not answered", 20),
        money("named", "Amounts named", 15),
        text("certificate", "Certificate", 18),
        text("closed", "Closed on", 12),
      ],
      rows,
      totals: {
        order: count(rows.length, "order"),
        ...totalsOf(rows, "named"),
      },
    };
  },
  "measurement-register"(c) {
    const { from, to } = c.month(),
      rows = lists.sheets({ ...c, from, to }).flatMap((m) => {
        const x = reviewedSheet(c.deps, c.a, m.id);
        if (!c.mine(x.work_order_id)) return [];
        return x.lines.map((l) => ({
          project: m.project,
          sheet: m.reference,
          order: m.order_no,
          firm: m.name,
          from: day(m.measured_from),
          to: day(m.measured_to),
          item: l.description,
          place: l.location || m.location,
          wbs: l.wbs_code,
          quantity: quantity(l.quantity_milli, l.unit),
          amount: l.correction_of ? -l.amount_paise : l.amount_paise,
          signed: day(x.signed_at),
          checked: day(x.checked_on),
          status: wordOf(m.state),
        }));
      });
    return {
      from,
      to,
      columns: [
        project,
        text("sheet", "Sheet", 10),
        order,
        firm,
        text("from", "From", 12),
        text("to", "To", 12),
        text("item", "Item", 34),
        text("place", "Place", 20),
        text("wbs", "WBS", 14),
        text("quantity", "Quantity", 14),
        money("amount", "Amount"),
        text("signed", "Signed", 12),
        text("checked", "Checked", 12),
        state,
      ],
      rows,
      totals: {
        sheet: count(new Set(rows.map((r) => r.sheet)).size, "sheet"),
        ...totalsOf(rows, "amount"),
      },
    };
  },
  "ra-bill-register"(c) {
    const waiting = new Map(
        lists.bills({ ...c, orderId: "" }).map((b) => [b.id, b]),
      ),
      rows = billRows(c).map((b) => {
        const step = waiting.get(b.id)?.role,
          who = step && c.s.role(step, b.project)?.name;
        return {
          ...b,
          day: day(b.day),
          deductions: b.gross + b.gst - b.net,
          due: day(b.due),
          status: b.hold
            ? "On hold: " + b.hold
            : who
              ? "Waiting with " + who
              : b.status,
        };
      });
    return {
      ...c.month(),
      columns: [
        project,
        text("bill", "Bill", 10),
        text("ra", "RA no", 7),
        order,
        firm,
        text("day", "Date", 12),
        money("gross", "Gross"),
        money("gst", "GST", 15),
        ...cuts,
        money("deductions", "Deductions"),
        money("net", "Net payable"),
        text("due", "Due on", 12),
        text("status", "Status", 26),
      ],
      rows,
      totals: {
        bill: count(rows.length, "bill"),
        ...totalsOf(
          rows,
          "gross",
          "gst",
          ...cuts.map((x) => x.key),
          "deductions",
          "net",
        ),
      },
    };
  },
  "subcontractor-account"(c) {
    const rows = c.codes.flatMap((code) =>
      c.orders
        .filter(
          (o) =>
            o.projectId === code &&
            ["APPROVED", "ISSUED", "CLOSED"].includes(o.state),
        )
        .map((o) => {
          const x = book(c.deps, c.a, code, {
              firmId: o.subcontractorId,
              orderId: o.id,
              from: "0001-01-01",
              to: c.now,
            }),
            own = approved(x.bills),
            held = heldOf(x),
            gross = sum(own, "gross_paise"),
            net = sum(own, "net_paise"),
            gst = own.reduce((n, b) => n + taken(b, "CGST", "SGST", "IGST"), 0);
          return {
            project: code,
            firm: o.subcontractor,
            order: o.reference,
            before: sum(x.orders, "carried"),
            gross,
            gst,
            deductions: gross + gst - net,
            net,
            paid: "—",
            balance: payableOf(x),
            retention: held.retention + held.security,
            advance: held.advance,
            notes: sum(approved(x.notes), "amount_paise"),
          };
        }),
    );
    return {
      columns: [
        project,
        firm,
        order,
        money("before", "Certified before the ERP"),
        money("gross", "Gross"),
        money("gst", "GST", 15),
        money("deductions", "Deductions"),
        money("net", "Net payable"),
        text("paid", "Paid", 7),
        money("balance", "Balance"),
        money("retention", "Retention held"),
        money("advance", "Advance left"),
        money("notes", "Debit notes", 14),
      ],
      rows,
      totals: {
        firm: count(rows.length, "work order"),
        ...totalsOf(
          rows,
          "before",
          "gross",
          "gst",
          "deductions",
          "net",
          "balance",
          "retention",
          "advance",
          "notes",
        ),
      },
      notes: "Payments come with Finance (Step 23)",
    };
  },
  "deductions-summary"(c) {
    const keys = cuts.map((x) => x.key),
      rows = [
        ...Map.groupBy(
          billRows(c),
          (b) => [b.firm, b.project, month(b.day)].join("|"),
        ).values(),
      ].map((list) => ({
        project: list[0].project,
        firm: list[0].firm,
        month: monthName(month(list[0].day)),
        bills: list.map((b) => b.bill).join(", "),
        ...totalsOf(list, ...keys),
        total: list.reduce((n, b) => n + keys.reduce((m, k) => m + b[k], 0), 0),
      }));
    return {
      ...c.month(),
      columns: [
        project,
        firm,
        text("month", "Month", 10),
        text("bills", "Bills", 20),
        ...cuts,
        money("total", "Deductions"),
      ],
      rows,
      totals: {
        firm: count(rows.length, "line"),
        ...totalsOf(rows, ...keys, "total"),
      },
      notes: "Bills that wait for approval are counted too",
    };
  },
  "tds-and-gst"(c) {
    const gst = new Map(taxRows(c, "gst").map((r) => [r.bill, r])),
      tds = new Map(taxRows(c, "tds").map((r) => [r.bill, r])),
      rows = billRows(c).map((b) => {
        const t = tds.get(b.bill),
          x = gst.get(b.bill),
          f = c.s.find(
            "ctr_subcontractors",
            c.orders.find((o) => o.reference === b.order).subcontractorId,
          );
        return {
          project: b.project,
          bill: b.bill,
          day: day(b.day),
          firm: b.firm,
          pan: f.pan ? "•••• " + f.pan.slice(-4) : "Not seen",
          section: t?.section ?? "",
          rate: t ? percent(t.rateBp) : "",
          base: t?.base ?? 0,
          tds: t?.tds ?? 0,
          certificate: t?.certificate ?? "",
          invoice: x?.invoice || "No invoice yet",
          taxable: b.gross,
          gstRate: b.gst
            ? percent(Math.round((10000 * b.gst) / b.gross))
            : "",
          cgst: b.cgst,
          sgst: b.sgst,
          igst: b.igst,
        };
      });
    return {
      ...c.month(),
      columns: [
        project,
        text("bill", "Bill", 10),
        text("day", "Date", 12),
        firm,
        text("pan", "PAN", 11),
        text("section", "Section", 8),
        text("rate", "Rate", 8),
        money("base", "Base"),
        money("tds", "TDS", 14),
        text("certificate", "Certificate", 14),
        text("invoice", "Invoice", 16),
        money("taxable", "Taxable value"),
        text("gstRate", "GST rate", 9),
        money("cgst", "CGST", 14),
        money("sgst", "SGST", 14),
        money("igst", "IGST", 14),
      ],
      rows,
      totals: {
        bill: count(rows.length, "bill"),
        ...totalsOf(rows, "base", "tds", "taxable", "cgst", "sgst", "igst"),
      },
      notes: "Settings to be confirmed by the tax adviser",
    };
  },
  "retention-register"(c) {
    const rows = lists.finance(c, "retention").flatMap((o) =>
      o.parts
        .filter((p) => p.held || p.released)
        .map((p) => {
          const g = o.guarantees.find(
            (x) => x.purpose === "RETENTION" && !x.returned,
          );
          return {
            project: o.project,
            order: o.reference,
            firm: o.party,
            kind: p.kind === "SECURITY" ? "Security deposit" : "Retention",
            part: p.part,
            held: p.held,
            released: p.released,
            balance: p.balance,
            due: day(p.due),
            next: p.due ? p.next : 0,
            rule: p.rule,
            guarantee: g
              ? g.bank + " " + g.number + ", " + day(g.validTo)
              : "",
            status: o.papers
              .map((x) => x.reference + " · " + wordOf(x.state))
              .join(", "),
          };
        }),
    );
    return {
      columns: [
        project,
        order,
        firm,
        text("kind", "Kind", 14),
        text("part", "Part", 14),
        money("held", "Held"),
        money("released", "Released"),
        money("balance", "Balance"),
        text("due", "Release date", 12),
        money("next", "To release then"),
        text("rule", "Rule", 24),
        text("guarantee", "Guarantee in its place", 24),
        text("status", "Release", 18),
      ],
      rows,
      totals: {
        order: count(rows.length, "line"),
        ...totalsOf(rows, "held", "released", "balance", "next"),
      },
    };
  },
  "advance-register"(c) {
    const rows = lists
      .finance(c, "advances")
      .filter((o) => o.given || o.papers.length)
      .map((o) => {
        const g = o.guarantees.find(
          (x) => x.purpose === "ADVANCE" && !x.returned,
        );
        return {
          project: o.project,
          order: o.reference,
          firm: o.party,
          given: o.given,
          recovered: o.recovered,
          left: o.left,
          last: day(o.latest),
          guarantee: g ? g.bank + " " + g.number : "",
          amount: g?.amount ?? 0,
          ends: day(g?.validTo),
          status: g?.word ?? "No guarantee",
        };
      });
    return {
      columns: [
        project,
        order,
        firm,
        money("given", "Given"),
        money("recovered", "Recovered"),
        money("left", "Advance left"),
        text("last", "Last recovery", 12),
        text("guarantee", "Guarantee", 24),
        money("amount", "Guarantee amount"),
        text("ends", "Guarantee ends", 12),
        text("status", "Status", 18),
      ],
      rows,
      totals: {
        order: count(rows.length, "order"),
        ...totalsOf(rows, "given", "recovered", "left"),
      },
    };
  },
  "material-account"(c) {
    const rows = c.orders
      .filter((o) => ["APPROVED", "ISSUED", "CLOSED"].includes(o.state))
      .flatMap((o) =>
        materialOf(c.deps, { actor: c.a, params: { id: o.id } }).rows.map(
          (r) => ({
            project: o.projectId,
            order: o.reference,
            firm: o.subcontractor,
            item: r.name,
            wbs: r.wbs,
            unit: r.unit,
            issued: quantity(r.opening + r.issued),
            returned: quantity(r.returned),
            work: quantity(r.work),
            allowed: quantity(r.allowed),
            hand: quantity(r.inHand),
            excess: quantity(r.excess),
            rate: r.excess ? r.unitRate : null,
            recovery: r.recovery,
            status: r.word,
          }),
        ),
      );
    return {
      columns: [
        project,
        order,
        firm,
        text("item", "Item", 28),
        text("wbs", "WBS", 14),
        text("unit", "Unit", 6),
        text("issued", "Issued", 12),
        text("returned", "Returned", 11),
        text("work", "Work done", 12),
        text("allowed", "Allowed", 12),
        text("hand", "In hand", 10),
        text("excess", "Excess", 10),
        money("rate", "Rate", 14),
        money("recovery", "To recover", 15),
        text("status", "Status", 18),
      ],
      rows,
      totals: {
        order: count(rows.length, "item"),
        ...totalsOf(rows, "recovery"),
      },
    };
  },
  "debit-note-register"(c) {
    const rows = c
      .each((code) =>
        whole((skip) =>
          listNotes(c.deps, {
            actor: c.a,
            query: { projectId: code, limit: 100, offset: skip },
          }),
        ),
      )
      .filter(
        (n) =>
          c.inPeriod(n.day) &&
          (!c.firmId || n.firmId === c.firmId) &&
          (!c.orderId || n.order === c.order.reference),
      )
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((n) => ({
        project: n.project,
        note: n.reference,
        day: day(n.day),
        firm: n.firm,
        order: n.order,
        kind: n.kindLabel,
        words: n.words,
        asked: n.asked,
        amount: n.amount,
        answer: n.answer || "",
        status: n.status,
        bill: n.bill || "",
      }));
    return {
      columns: [
        project,
        text("note", "Number", 10),
        text("day", "Date", 12),
        firm,
        order,
        text("kind", "Kind", 16),
        text("words", "Reason", 34),
        money("asked", "Asked", 15),
        money("amount", "Decided amount", 15),
        text("answer", "Answer of the subcontractor", 28),
        text("status", "Status", 16),
        text("bill", "Taken on", 10),
      ],
      rows,
      totals: {
        note: count(rows.length, "note"),
        ...totalsOf(rows, "asked", "amount"),
      },
    };
  },
  "budget-vs-subcontract"(c) {
    const data = budgetComparison(c.deps, c.a, {
        projectId: c.asked,
        subcontractorId: c.firmId,
        workOrderId: c.orderId,
      }),
      costs = new Map(
        c.codes.map((code) => [
          code,
          Map.groupBy(
            entries(c.scope(code)),
            (e) => e.wbs_code + "|" + e.cost_code,
          ),
        ]),
      ),
      // Two budget lines of one work item and cost code share one ledger line.
      rows = [
        ...Map.groupBy(
          data.rows,
          (r) => [r.project, r.wbs, r.costCode].join("|"),
        ).values(),
      ].map((list) => {
        const [r] = list,
          docs = costs.get(r.project)?.get(r.wbs + "|" + r.costCode) ?? [],
          of = (kind, test) =>
            sum(
              docs.filter((e) => e.kind === kind && test(e.doc_no ?? "")),
              "open",
            ),
          order = (no) => /^WOP?-/.test(no),
          bill = (no) => /^SRA-/.test(no),
          committed = of("COMMITTED", order),
          certified = of("ACTUAL", bill),
          // Service and purchase orders may use the same budget line.
          others =
            of("COMMITTED", (no) => !order(no)) +
            of("ACTUAL", (no) => !bill(no)),
          budget = data.rights.budget ? sum(list, "budgetPaise") : null;
        return {
          project: r.project,
          wbs: r.wbs ?? "",
          work: r.name,
          code: r.costCode ?? "",
          budget,
          ordered: sum(list, "orderPaise"),
          before: sum(list, "billedPaise") - certified,
          committed,
          certified,
          others,
          balance:
            budget == null ? null : budget - committed - certified - others,
          used: percent(r.usedBp),
          status: budgetWords[r.word] ?? "",
        };
      });
    const all = data.rights.budget ? ["budget", "balance"] : [];
    return {
      columns: [
        project,
        text("wbs", "WBS", 14),
        text("work", "Work", 28),
        text("code", "Cost code", 10),
        ...(data.rights.budget ? [money("budget", "Budget", 18)] : []),
        money("ordered", "Ordered", 18),
        money("before", "Certified before the ERP", 18),
        money("committed", "Committed", 18),
        money("certified", "Certified in the ERP", 18),
        money("others", "Other orders and costs", 16),
        ...(data.rights.budget ? [money("balance", "Balance", 18)] : []),
        text("used", "Used %", 9),
        text("status", "Status", 20),
      ],
      rows,
      totals: {
        wbs: count(rows.length, "line"),
        ...totalsOf(
          rows,
          ...all,
          "ordered",
          "before",
          "committed",
          "certified",
          "others",
        ),
      },
    };
  },
  "payments-due-and-holds"(c) {
    const rows = lists
      .bills(c)
      .filter(
        (b) =>
          b.state === "APPROVED" &&
          b.paid < b.net &&
          (!c.firmId || b.firm === c.firmId),
      )
      .map((b) => ({ ...b, bill: c.s.find("ctr_bills", b.id) }))
      .sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""))
      .map((b) => ({
        project: b.project,
        bill: b.reference,
        firm: b.party,
        order: b.workOrder,
        approved: day(b.bill.approved_on),
        due: day(b.due),
        msme: day(b.bill.msme_on),
        net: b.net - b.paid,
        ready: b.hold ? 0 : b.net - b.paid,
        held: b.hold ? b.net - b.paid : 0,
        status: b.hold
          ? "On hold"
          : b.due && b.due < c.now
            ? "Overdue"
            : "To pay",
        hold: b.hold,
      }));
    return {
      columns: [
        project,
        text("bill", "Bill", 10),
        firm,
        order,
        text("approved", "Approved on", 12),
        text("due", "Due on", 12),
        text("msme", "MSME day", 12),
        money("net", "Net payable"),
        money("ready", "To pay"),
        money("held", "On hold"),
        text("status", "Status", 10),
        text("hold", "Reason", 40),
      ],
      rows,
      totals: {
        bill: count(rows.length, "bill"),
        ...totalsOf(rows, "net", "ready", "held"),
      },
      notes: "Payments come with Finance (Step 23)",
    };
  },
  "balance-confirmations"(c) {
    const words = {
        MADE: "Not sent yet",
        SENT: "Sent, no answer yet",
        AGREED: "Agreed",
        NOT_AGREED: "Not agreed",
      },
      { rows: letters, runs } = listLetters(c.deps, {
        actor: c.a,
        query: { projectId: c.asked },
      }),
      rows = letters
        .filter((x) => !c.firmId || x.subcontractorId === c.firmId)
        .map((x) => ({
          project: x.project,
          letter: x.reference,
          firm: x.subcontractor,
          asOf: day(x.asOf),
          balance: x.balance,
          sent: day(x.sentAt),
          status: words[x.state],
          answered: day(x.answeredAt),
          answer: x.answer,
          difference: x.difference,
          words: x.words ?? "",
          note: x.note ? (x.note.state === "OPEN" ? "Open" : "Closed") : "",
        })),
      due = runs.map((r) => r.due).filter(Boolean).sort()[0];
    return {
      columns: [
        project,
        text("letter", "Number", 10),
        firm,
        text("asOf", "On the day", 12),
        money("balance", "Balance"),
        text("sent", "Sent on", 12),
        text("status", "Status", 18),
        text("answered", "Answered on", 12),
        money("answer", "Their figure"),
        money("difference", "Difference"),
        text("words", "What is different", 30),
        text("note", "Reconciliation note", 12),
      ],
      rows,
      totals: { letter: count(rows.length, "letter") },
      notes: due ? "The next letters are due on " + day(due) : "",
    };
  },
};
const projectsFor = (deps, a, right) =>
  store(deps, a)
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      a.companyId,
    )
    .filter(
      (p) =>
        can(a, subReport, { projectId: p.code }) &&
        (!right || can(a, right, { projectId: p.code })),
    );
const on = (deps, a, flag) =>
  isEnabled(deps.db, flag, deps.config.mode, a.companyId);
// A report of an option shows for the projects that have it on.
const open = (deps, a, r) => {
  const s = store(deps, a);
  return on(deps, a, r.flag)
    ? projectsFor(deps, a, r.permission).filter(
        (p) => !r.option || ctrOption(s, p.code, r.option),
      )
    : [];
};
const allowed = (deps, a) => {
  check(a?.userId, 401, "Sign in required");
  check(on(deps, a, subReportFlag), 404, "Page unavailable");
  const projects = projectsFor(deps, a);
  check(projects.length, 403, "Report access denied");
  return projects;
};
// The papers a person may choose for a report about one document.
function papersOf(deps, a, projects) {
  const s = store(deps, a),
    codes = JSON.stringify(projects.map((p) => p.code)),
    list = (sql) => s.all(sql, s.c, codes),
    seesMoney = projects.every((p) => can(a, moneyView, { projectId: p.code }));
  const from = (table) =>
    `SELECT d.id,d.reference,d.project_id AS project,o.id AS "order",o.subcontractor_id AS firm FROM ${table} d JOIN ctr_work_orders o ON o.id=d.work_order_id WHERE d.company_id=? AND d.project_id IN (SELECT value FROM json_each(?)) AND d.deleted_at IS NULL ORDER BY d.reference DESC LIMIT 200`;
  return {
    "work-comparison": seesMoney
      ? list(
          "SELECT id,reference,project_id AS project FROM proc_comparisons WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND work_choice IS NOT NULL AND deleted_at IS NULL ORDER BY reference DESC LIMIT 200",
        )
      : [],
    "work-order-print": list(
      'SELECT id,reference,project_id AS project,id AS "order",subcontractor_id AS firm FROM ctr_work_orders WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY reference DESC LIMIT 200',
    ),
    "measurement-sheet": list(from("ctr_measurements")),
    "ra-bill-print": list(from("ctr_bills")),
  };
}
const choices = (s, codes) =>
  s.all(
    "SELECT o.id,o.reference,o.project_id AS project,o.subcontractor_id AS firm,p.name FROM ctr_work_orders o JOIN ctr_subcontractors r ON r.id=o.subcontractor_id JOIN mdm_catalog p ON p.id=r.partner_id WHERE o.company_id=? AND o.project_id IN (SELECT value FROM json_each(?)) AND o.deleted_at IS NULL ORDER BY p.name,o.reference",
    s.c,
    JSON.stringify(codes),
  );
export function listSubReports(deps, a) {
  const projects = allowed(deps, a),
    s = store(deps, a),
    codes = projects.map((p) => p.code),
    orders = choices(s, codes);
  const done = new Map(
    s
      .all(
        `SELECT r.report_key,r.generated_at,u.name FROM core_report_signoffs r JOIN iam_users u ON u.id=r.generated_by
         WHERE r.company_id=? AND (r.report_key LIKE 'ctr-%' OR r.report_key='client-vs-subcontract') AND r.deleted_at IS NULL AND (r.project_id IS NULL OR r.project_id IN (SELECT value FROM json_each(?)))
         ORDER BY r.generated_at`,
        s.c,
        JSON.stringify(codes),
      )
      .map((r) => [r.report_key, r]),
  );
  return {
    projects,
    orders,
    parties: [
      ...new Map(
        orders.map((o) => [o.firm, { id: o.firm, name: o.name }]),
      ).values(),
    ],
    papers: papersOf(deps, a, projects),
    statements:
      on(deps, a, statementFlag) &&
      projects.some((p) => can(a, moneyView, { projectId: p.code })),
    reports: subReports
      .filter((r) => open(deps, a, r).length)
      .map(({ permission: _, flag: __, option: ___, logKey, ...r }) => {
        const d = done.get(logKey);
        return { ...r, last: d ? { name: d.name, at: d.generated_at } : null };
      }),
  };
}
// The projects of one report that a person may read, and the choice of the page.
export function chosen(deps, a, key, q) {
  allowed(deps, a);
  const report = subReports.find((r) => r.key === key);
  check(report, 404, "Unknown report");
  check(on(deps, a, report.flag), 404, "Page unavailable");
  const mine = open(deps, a, report),
    { projectId = "all" } = q;
  check(
    mine.length &&
      (projectId === "all" || mine.some((p) => p.code === projectId)),
    403,
    "Report access denied",
  );
  return {
    report,
    asked: projectId,
    codes: mine
      .map((p) => p.code)
      .filter((code) => projectId === "all" || code === projectId),
  };
}
export function subReportData(deps, a, key, q = {}) {
  const { report, asked, codes } = chosen(deps, a, key, q),
    { from = "", to = "", subcontractorId = "", workOrderId = "" } = q,
    s = store(deps, a),
    now = today(deps);
  check(Object.hasOwn(reports, key), 422, "Choose one document");
  check(
    [from, to].every((d) => !d || date(d)) && (!from || !to || from <= to),
    422,
    "Check the period",
  );
  const known = choices(s, codes),
    one =
      workOrderId &&
      known.find((o) => [o.id, o.reference].includes(workOrderId));
  check(!workOrderId || one, 404, "Work order unavailable");
  check(
    !subcontractorId ||
      (valid(subcontractorId) &&
        (known.some((o) => o.firm === subcontractorId) ||
          key === "subcontractor-register")),
    404,
    "Subcontractor unavailable",
  );
  check(
    !one || !subcontractorId || one.firm === subcontractorId,
    422,
    "Choose a work order of this subcontractor",
  );
  const firmId = subcontractorId || one?.firm || "",
    // A project without the right or the option of this report stays out.
    wide = asked === "all" && codes.length === 1 ? codes[0] : asked;
  let orders;
  const c = {
    deps,
    a,
    s,
    codes,
    asked: wide,
    firmId,
    orderId: one?.id ?? "",
    order: one,
    from,
    to,
    now,
    each: (read) =>
      codes.flatMap((code) => read(code).map((r) => ({ project: code, ...r }))),
    mine: (id) => {
      const o = known.find((x) => x.id === id);
      return (
        o && (!one || o.id === one.id) && (!firmId || o.firm === firmId)
      );
    },
    nameOf: (id) => known.find((o) => o.firm === id)?.name ?? "",
    // The subcontractors who have an order in a project.
    firmsOf: (code) => [
      ...new Set(
        known
          .filter((o) => o.project === code && (!firmId || o.firm === firmId))
          .map((o) => o.firm),
      ),
    ],
    scope: (code) => ({ deps, actor: a, s, projectId: code }),
    get orders() {
      orders ??= listOrders(deps, a, { projectId: wide })
        .rows.filter((o) => codes.includes(o.projectId) && c.mine(o.id))
        .sort(
          (x, y) =>
            x.projectId.localeCompare(y.projectId) ||
            x.reference.localeCompare(y.reference),
        );
      return orders;
    },
    // A report of a period starts with this month.
    month: () => {
      const end = to || now;
      return { from: from || end.slice(0, 8) + "01", to: end };
    },
    inPeriod: (d) =>
      (!from && !to) || (!!d && (!from || d >= from) && (!to || d <= to)),
  };
  const data = reports[key](c),
    values = codes.every((code) => can(a, moneyView, { projectId: code })),
    columns = data.columns.filter((x) => values || x.type !== "money"),
    keep = (row) =>
      Object.fromEntries(
        columns
          .filter((x) => row[x.key] !== undefined)
          .map((x) => [x.key, row[x.key]]),
      );
  const result = {
    projectId: asked === "all" && codes.length === 1 ? codes[0] : asked,
    name: [firmId && c.nameOf(firmId), one?.reference]
      .filter(Boolean)
      .join(" · "),
    columns,
    rows: data.rows.map(keep),
    totals: keep(data.totals),
    notes: [data.notes, !data.rows.length && "No matching records"]
      .filter(Boolean)
      .join(". "),
    single: null,
    signoff: null,
  };
  const period = report.asks === "period";
  return {
    key,
    logKey: report.logKey,
    title: report.title,
    asOf: now,
    from: period ? (data.from ?? from) : undefined,
    to: period ? (data.to ?? to) : undefined,
    filters: { subcontractorId, workOrderId: one?.id ?? "" },
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
