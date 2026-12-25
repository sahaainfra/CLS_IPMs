import { createHash } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { ledger, materialQuantities } from "../bud/ledger.js";
import { isEnabled } from "../core/flags.js";
import { ownReport } from "../core/ownedReports.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { store, today } from "../updates/store.js";
import { fullDate } from "../../../shared/longDate.js";
import { cash as rupees } from "../../../shared/rupees.js";
import {
  amendFlag,
  comparisonType,
  ratesView,
  revisionType,
} from "../../../shared/procurement.js";
import { procReports, reportView } from "../../../shared/procurementReports.js";
import { listComparisons, oneComparison } from "./comparisons.js";
import { listFollowUps } from "./followUps.js";
import { orderLines } from "./gate.js";
import { listIndents, oneIndent } from "./indents.js";
import { listOpening, quantity } from "./openingOrders.js";
import { printedChange, shown } from "./orderRevisions.js";
import { listOrders, nameOf, oneOrder } from "./orders.js";
import { listPlans, onePlan } from "./plans.js";
import { purchaseRates } from "./rates.js";
import { listRfqs } from "./rfqs.js";
import { chooseProject } from "./service.js";
const text = (key, label, width = 18) => ({ key, label, width, type: "text" }),
  money = (key, label, width = 18) => ({ key, label, width, type: "money" }),
  number = (key, label, width = 10) => ({ key, label, width, type: "number" }),
  // A rate is for those who may see rates. The others get the report without.
  rate = (key, label) => ({ ...money(key, label), rate: true });
const project = text("project", "Project", 10),
  status = text("status", "Status", 16);
const sum = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
const totalsOf = (rows, ...keys) =>
  Object.fromEntries(keys.map((k) => [k, sum(rows, k)]));
const count = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const qty = (milli, unit) =>
  milli == null ? null : quantity(milli) + " " + unit;
const day = (d) => (d ? fullDate(d) : null);
const statusOf = (r) =>
  r.label + (r.waitingWith?.length ? " · " + r.waitingWith.join(", ") : "");
const bought = ["APPROVED", "ISSUED", "CLOSED"];
const oldest = (key) => (a, b) =>
  (a[key] ?? "").localeCompare(b[key] ?? "") ||
  a.reference.localeCompare(b.reference);
// Orders that were approved in the period. One placed before the ERP is in a
// report of its own and never counts as a purchase.
const purchases = (c) =>
  c
    .each((code) => listOrders(c.deps, c.a, { projectId: code }).rows)
    .filter(
      (o) =>
        o.type !== "OPENING" &&
        bought.includes(o.state) &&
        c.inPeriod(o.approvedOn),
    )
    .sort(oldest("approvedOn"));
// Rows that share a key, in the order in which they first come.
const grouped = (rows, key) => [...Map.groupBy(rows, key).values()];
const reports = {
  "purchase-plan"(c) {
    const inside = (month) =>
        (!c.from || month >= c.from.slice(0, 7)) &&
        (!c.to || month <= c.to.slice(0, 7)),
      plans = c
        .each((code) => listPlans(c.deps, c.a, { projectId: code }).rows)
        .filter((p) => inside(p.month))
        .sort(oldest("month"));
    const rows = plans.flatMap((p) =>
      onePlan(c.deps, c.a, p.id).lines.map((l) => ({
        project: p.project,
        plan: p.reference,
        month: p.month,
        wbs: l.wbsCode,
        item: l.item,
        quantity: qty(l.quantityMilli, l.unit),
        needBy: day(l.needBy),
        orderBy: day(l.orderBy) ?? "—",
        word: l.orderWord ?? "",
        gate: l.gateWords,
        status: l.label,
      })),
    );
    return {
      columns: [
        project,
        text("plan", "Plan", 11),
        text("month", "Month", 9),
        text("wbs", "WBS code", 11),
        text("item", "Item", 26),
        text("quantity", "Quantity", 17),
        text("needBy", "Need by", 13),
        text("orderBy", "Order by", 13),
        text("word", "Order now", 13),
        text("gate", "Budget check", 32),
        status,
      ],
      rows,
      totals: {
        plan: count(plans.length, "plan"),
        item: count(rows.length, "line"),
      },
      notes: plans.map((p) => p.reference + ": " + statusOf(p)).join(". "),
    };
  },
  "indent-register"(c) {
    const rows = c
      .each((code) => listIndents(c.deps, c.a, { projectId: code }).rows)
      .filter((i) => c.inPeriod(i.raisedOn))
      .sort(oldest("raisedOn"))
      .map((i) => ({
        project: i.project,
        reference: i.reference,
        on: day(i.raisedOn),
        by: i.raisedBy,
        needBy: day(i.needBy),
        item: i.item + (i.lines > 1 ? " +" + (i.lines - 1) : ""),
        purpose: i.purpose,
        amount: i.amountPaise,
        gate: i.gateWords,
        status: statusOf(i),
      }));
    return {
      columns: [
        project,
        text("reference", "Indent", 11),
        text("on", "Raised on", 13),
        text("by", "Raised by", 14),
        text("needBy", "Need by", 13),
        text("item", "Item", 24),
        text("purpose", "Purpose", 24),
        money("amount", "Amount"),
        text("gate", "Budget check", 30),
        status,
      ],
      rows,
      totals: {
        reference: count(rows.length, "indent"),
        ...totalsOf(rows, "amount"),
      },
    };
  },
  "indents-blocked"(c) {
    const rows = c
      .each((code) => listIndents(c.deps, c.a, { projectId: code }).rows)
      .filter((i) => i.stopped)
      .sort(oldest("reference"))
      .flatMap((i) =>
        oneIndent(c.deps, c.a, i.id)
          .lines.filter((l) => l.revision)
          .map((l) => ({
            project: i.project,
            reference: i.reference,
            by: i.raisedBy,
            wbs: l.wbsCode,
            item: l.item,
            quantity: qty(l.quantityMilli, l.unit),
            amount: l.amountPaise,
            short:
              l.leftAfterMilli < 0
                ? qty(-l.leftAfterMilli, l.unit)
                : l.leftAfterPaise < 0
                  ? c.cash(-l.leftAfterPaise)
                  : null,
            gate: l.gateWords,
            revision: l.revision.open
              ? "Rev " + l.revision.open.revision
              : "Not started",
          })),
      );
    return {
      columns: [
        project,
        text("reference", "Indent", 11),
        text("by", "Raised by", 14),
        text("wbs", "WBS code", 11),
        text("item", "Item", 26),
        text("quantity", "Quantity", 17),
        money("amount", "Amount"),
        text("short", "Short in the budget", 18),
        text("gate", "Budget check", 38),
        text("revision", "Budget revision", 14),
      ],
      rows,
      totals: {
        reference: count(new Set(rows.map((r) => r.reference)).size, "indent"),
        ...totalsOf(rows, "amount"),
      },
    };
  },
  "rfq-register"(c) {
    const rows = c
      .each((code) => listRfqs(c.deps, c.a, { projectId: code }).rows)
      .filter((r) => c.inPeriod(r.sentOn))
      .sort(oldest("sentOn"))
      .map((r) => ({
        project: r.project,
        reference: r.reference,
        sentOn: day(r.sentOn),
        closesOn: day(r.closesOn),
        items: r.items.join(", "),
        vendors: r.vendors.join(", "),
        asked: r.vendors.length,
        quotes: r.quotes,
        status: r.label,
      }));
    return {
      columns: [
        project,
        text("reference", "Request", 12),
        text("sentOn", "Sent on", 13),
        text("closesOn", "Closes on", 13),
        text("items", "Items", 30),
        text("vendors", "Vendors", 42),
        number("asked", "Asked"),
        number("quotes", "Quotations", 12),
        status,
      ],
      rows,
      totals: {
        reference: count(rows.length, "request"),
        ...totalsOf(rows, "asked", "quotes"),
      },
    };
  },
  "comparative-statement"(c) {
    const s = oneComparison(c.deps, c.a, c.id);
    return {
      projectId: s.project,
      name: s.reference,
      columns: [
        text("item", "Item", 26),
        text("quantity", "Quantity", 17),
        text("vendor", "Vendor", 26),
        rate("ratePaise", "Rate"),
        rate("extra", "Freight and other"),
        rate("landed", "Landed rate"),
        rate("budget", "Budget rate"),
        text("credit", "Credit", 11),
        text("delivery", "Delivery", 11),
        text("rank", "Rank", 8),
        text("chosen", "Quantity chosen", 17),
        text("reason", "Reason", 26),
      ],
      rows: s.lines.flatMap((l) =>
        l.offers.map((o) => ({
          item: l.item,
          quantity: qty(l.quantityMilli, l.unit),
          vendor: o.vendor,
          ratePaise: o.ratePaise,
          extra: o.freightPaise + o.otherPaise,
          landed: o.landedPaise,
          budget: l.budgetRatePaise,
          credit: count(o.creditDays, "day"),
          delivery: count(o.deliveryDays, "day"),
          rank: "L" + o.rank,
          chosen: o.chosenMilli ? qty(o.chosenMilli, l.unit) : null,
          reason: o.reason,
        })),
      ),
      totals: { item: "Total chosen", chosen: c.cash(s.amountPaise) },
      single: s.sent ? { docType: comparisonType, docId: s.id } : null,
    };
  },
  "cs-register"(c) {
    const found = c
      .each((code) => listComparisons(c.deps, c.a, { projectId: code }).rows)
      .filter((s) => c.inPeriod(s.madeOn))
      .sort(oldest("madeOn"));
    const rows = found.flatMap((s) =>
      oneComparison(c.deps, c.a, s.id).lines.flatMap((l) => {
        const row = {
            project: s.project,
            reference: s.reference,
            on: day(s.madeOn),
            item: l.item,
            quantity: qty(l.quantityMilli, l.unit),
            status: statusOf(s),
          },
          picked = l.offers.filter((o) => o.chosenMilli);
        return !picked.length
          ? [{ ...row, vendor: "Not chosen yet" }]
          : picked.map((o) => ({
              ...row,
              quantity: qty(o.chosenMilli, l.unit),
              vendor: o.vendor,
              word: o.rank > 1 ? "Not lowest" : "Lowest",
              landed: o.landedPaise,
              // A split of one item keeps its share of the value.
              amount:
                picked.length === 1
                  ? l.amountPaise
                  : Math.round((o.chosenMilli * o.landedPaise) / 1000),
              reason: o.reason,
            }));
      }),
    );
    return {
      columns: [
        project,
        text("reference", "Statement", 11),
        text("on", "Date", 13),
        text("item", "Item", 24),
        text("quantity", "Quantity", 17),
        text("vendor", "Vendor", 24),
        text("word", "Lowest", 11),
        rate("landed", "Landed rate"),
        money("amount", "Amount"),
        text("reason", "Reason", 28),
        status,
      ],
      rows,
      totals: {
        reference: count(found.length, "statement"),
        ...totalsOf(rows, "amount"),
      },
    };
  },
  "po-register"(c) {
    const rows = purchases(c).map((o) => ({
      project: o.project,
      month: o.approvedOn.slice(0, 7),
      reference: o.reference + " Rev " + o.revision,
      on: day(o.approvedOn),
      vendor: o.vendor,
      items: o.items.join(", "),
      taxable: o.amountPaise,
      cgst: o.cgstPaise,
      sgst: o.sgstPaise,
      igst: o.igstPaise,
      total: o.totalPaise,
      status: o.label,
    }));
    const orders = rows.length;
    // The kit adds up each project. The vendors and months are in the notes.
    const each = (title, key) =>
      title +
      ": " +
      grouped(rows, (r) => r[key])
        .map((g) => g[0][key] + " " + c.cash(sum(g, "taxable")))
        .join(", ");
    return {
      columns: [
        project,
        text("month", "Month", 9),
        text("reference", "Order", 15),
        text("on", "Approved on", 13),
        text("vendor", "Vendor", 24),
        text("items", "Items", 26),
        money("taxable", "Taxable value", 19),
        money("cgst", "CGST", 16),
        money("sgst", "SGST", 16),
        money("igst", "IGST", 16),
        money("total", "Total", 19),
        text("status", "Status", 11),
      ],
      rows,
      totals: {
        reference: count(orders, "order"),
        ...totalsOf(rows, "taxable", "cgst", "sgst", "igst", "total"),
      },
      notes:
        orders > 0 &&
        [
          "Without GST",
          each("Project", "project"),
          each("Month", "month"),
          each("Vendor", "vendor"),
        ].join(". "),
    };
  },
  "order-print"(c) {
    const o = oneOrder(c.deps, c.a, c.id);
    check(o.type !== "OPENING", 409, "This order has a paper of its own");
    const g = c.scope(o.project),
      change = printedChange(g, c.s.find("proc_orders", o.id));
    const rows = o.lines.map((l) => ({
      item: l.item,
      wbs: l.wbsCode,
      hsn: l.hsn,
      quantity: qty(l.quantityMilli, l.unit),
      ratePaise: l.ratePaise,
      freight: l.freightPaise,
      taxable: l.taxablePaise,
      gst: l.gstRate === null ? null : l.gstRate + " %",
      cgst: l.tax.cgst,
      sgst: l.tax.sgst,
      igst: l.tax.igst,
      total: l.totalPaise,
    }));
    return {
      projectId: o.project,
      name: o.reference + " Rev " + o.revision,
      columns: [
        text("item", "Item", 26),
        text("wbs", "WBS code", 11),
        text("hsn", "HSN", 9),
        text("quantity", "Quantity", 17),
        rate("ratePaise", "Rate"),
        rate("freight", "Freight"),
        money("taxable", "Taxable value"),
        text("gst", "GST", 8),
        money("cgst", "CGST", 16),
        money("sgst", "SGST", 16),
        money("igst", "IGST", 16),
        money("total", "Total"),
      ],
      rows,
      totals: {
        item: count(rows.length, "line"),
        ...totalsOf(rows, "taxable", "cgst", "sgst", "igst", "total"),
      },
      notes:
        "Vendor: " +
        o.vendor +
        ". Order date: " +
        fullDate(o.orderedOn) +
        ". GST: confirm with tax adviser",
      single: !o.sent
        ? null
        : change
          ? { docType: revisionType, docId: change.id }
          : { docType: o.route, docId: o.id },
    };
  },
  "open-orders"(c) {
    const rows = c
      .each((code) => listOrders(c.deps, c.a, { projectId: code }).rows)
      .filter((o) => ["APPROVED", "ISSUED"].includes(o.state))
      .sort(oldest("orderedOn"))
      .flatMap((o) =>
        orderLines(c.scope(o.project), o.id)
          .filter((l) => l.quantity_milli > l.received_milli)
          .map((l) => {
            const open = l.quantity_milli - l.received_milli;
            return {
              project: o.project,
              reference: o.reference,
              on: day(o.orderedOn),
              vendor: o.vendor,
              item: nameOf(c.scope(o.project), l),
              ordered: qty(l.quantity_milli, l.unit),
              received: qty(l.received_milli, l.unit),
              open: qty(open, l.unit),
              value: Math.round((l.taxable_paise * open) / l.quantity_milli),
              next: day(o.nextDelivery),
              status: o.label,
            };
          }),
      );
    return {
      columns: [
        project,
        text("reference", "Order", 11),
        text("on", "Order date", 13),
        text("vendor", "Vendor", 24),
        text("item", "Item", 26),
        text("ordered", "Ordered", 18),
        text("received", "Received", 18),
        text("open", "Still to come", 18),
        money("value", "Value still to come", 22),
        text("next", "Next delivery", 13),
        text("status", "Status", 11),
      ],
      rows,
      totals: {
        reference: count(new Set(rows.map((r) => r.reference)).size, "order"),
        ...totalsOf(rows, "value"),
      },
      notes: "Values without GST. Stores (Step 16) fills what is received",
    };
  },
  "order-amendments"(c) {
    const rows = c
      .each((code) => {
        const g = c.scope(code);
        return c.s
          .all(
            "SELECT r.*,o.reference FROM proc_order_revisions r JOIN proc_orders o ON o.id=r.order_id WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL AND o.deleted_at IS NULL",
            c.s.c,
            code,
          )
          .map((r) => {
            const order = c.s.find("proc_orders", r.order_id);
            return {
              ...shown(g, order, r),
              project: code,
              reference: r.reference,
              vendor: c.s.find("mdm_catalog", order.vendor_id).name,
              on: r.decided_on ?? r.created_at.slice(0, 10),
            };
          });
      })
      .filter((r) => c.inPeriod(r.on))
      .sort(oldest("on"))
      .map((r) => ({
        project: r.project,
        reference: r.reference,
        title: r.title,
        on: day(r.on),
        vendor: r.vendor,
        reason: r.reason,
        quantity: r.quantities
          .map((q) => (q.milli > 0 ? "+" : "") + qty(q.milli, q.unit))
          .join(", "),
        change: r.changePaise,
        amount: r.amountPaise,
        gate: r.gate.words,
        status: statusOf(r),
      }));
    return {
      columns: [
        project,
        text("reference", "Order", 11),
        text("title", "Revision", 13),
        text("on", "Date", 13),
        text("vendor", "Vendor", 24),
        text("reason", "Reason", 32),
        text("quantity", "Quantity difference", 20),
        money("change", "Difference"),
        money("amount", "Value after it"),
        text("gate", "Budget check", 24),
        status,
      ],
      rows,
      totals: {
        reference: count(rows.length, "change"),
        ...totalsOf(rows, "change"),
      },
      notes: "Values without GST",
    };
  },
  "delivery-follow-up"(c) {
    const lists = c.codes.map((code) =>
        listFollowUps(c.deps, c.a, {
          projectId: code,
          from: c.from,
          to: c.to,
        }),
      ),
      found = lists
        .flatMap((l) => l.rows)
        .filter((r) => r.state !== "RECEIVED")
        .sort(oldest("dueOn"));
    const late = found.filter((r) => r.state === "LATE").length;
    return {
      columns: [
        project,
        text("reference", "Order", 11),
        text("vendor", "Vendor", 24),
        text("item", "Item", 24),
        text("dueOn", "Due date", 13),
        text("quantity", "Quantity", 18),
        text("brought", "Delivered by vendor", 18),
        text("received", "Received", 14),
        text("status", "Status", 18),
        text("call", "Last call", 34),
        text("promised", "Promised date", 13),
      ],
      rows: found.map((r) => ({
        project: r.project,
        reference: r.reference,
        vendor: r.vendor,
        item: r.item,
        dueOn: day(r.dueOn),
        quantity: qty(r.quantityMilli, r.unit),
        brought: qty(r.vendorMilli, r.unit),
        received: qty(r.receivedMilli, r.unit) ?? "—",
        status:
          r.state === "LATE" ? "Late " + count(r.lateDays, "day") : r.label,
        call: r.last && [r.last.by, day(r.last.on), r.last.note].join(" · "),
        promised: day(r.last?.promisedOn),
      })),
      totals: {
        reference: count(found.length, "delivery").replace("ys", "ies"),
        status: late + " late",
      },
      notes:
        lists.find((l) => l.receivedNote) &&
        "Received: comes with Stores (Step 16)",
    };
  },
  "vendor-purchases"(c) {
    const rows = grouped(purchases(c), (o) => o.project + "\n" + o.vendor)
      .map((list) => ({
        project: list[0].project,
        vendor: list[0].vendor,
        orders: list.length,
        references: list.map((o) => o.reference).join(", "),
        taxable: sum(list, "amountPaise"),
        gst: sum(list, "gstPaise"),
        total: sum(list, "totalPaise"),
      }))
      .sort((a, b) => b.taxable - a.taxable);
    return {
      columns: [
        project,
        text("vendor", "Vendor", 32),
        number("orders", "Orders"),
        text("references", "Order", 40),
        money("taxable", "Taxable value"),
        money("gst", "GST"),
        money("total", "Total"),
      ],
      rows,
      totals: {
        vendor: count(rows.length, "row"),
        ...totalsOf(rows, "orders", "taxable", "gst", "total"),
      },
    };
  },
  "item-purchases"(c) {
    const lines = purchases(c).flatMap((o) => {
      const g = c.scope(o.project);
      return orderLines(g, o.id).map((l) => ({
        ...l,
        project: o.project,
        reference: o.reference,
        code: l.item_id ? c.s.find("mdm_items", l.item_id)?.code : null,
        item: nameOf(g, l),
      }));
    });
    const rows = grouped(lines, (l) =>
      [l.project, l.code ?? l.item, l.unit].join("\n"),
    ).map((list) => {
      const [first] = list,
        milli = sum(list, "quantity_milli"),
        taxable = sum(list, "taxable_paise");
      return {
        project: first.project,
        code: first.code,
        item: first.item,
        quantity: qty(milli, first.unit),
        average: Math.round((taxable * 1000) / milli),
        taxable,
        orders: [...new Set(list.map((l) => l.reference))].join(", "),
      };
    });
    return {
      columns: [
        project,
        text("code", "Item code", 13),
        text("item", "Item", 34),
        text("quantity", "Quantity", 20),
        rate("average", "Average rate"),
        money("taxable", "Taxable value"),
        text("orders", "Order", 30),
      ],
      rows,
      totals: {
        item: count(rows.length, "item"),
        ...totalsOf(rows, "taxable"),
      },
      notes: "Average rate: value without GST divided by the quantity",
    };
  },
  "budget-vs-committed"(c) {
    const by = "wbs_cost_code",
      ordered = new Set(
        c.s
          .all(
            "SELECT event_id FROM proc_order_lines WHERE company_id=? AND deleted_at IS NULL",
            c.s.c,
          )
          .map((l) => l.event_id),
      );
    // The heads that Procurement buys from, and any other line on which it has
    // an order, such as a service on a subcontract code.
    const linesOf = (g) => {
      const own = ledger(g, { module: "proc", by }),
        codes = new Set(own.map((r) => r.code));
      return [
        ...own,
        ...ledger(g, { by, documents: true }).filter(
          (r) =>
            !codes.has(r.code) &&
            r.documents.some((d) => ordered.has(d.event_id)),
        ),
      ];
    };
    const rows = c.each((code) =>
      linesOf(c.scope(code))
        .map((r) => ({
          project: code,
          reference: r.reference,
          wbs: r.code.split(" · ")[0],
          costCode: r.code.split(" · ")[1],
          budget: r.budget,
          committed: r.committed,
          actual: r.actual,
          balance: r.balance,
          used: r.usedPct + " %",
          status: r.status,
        }))
        .sort((a, b) => (a.wbs + a.costCode).localeCompare(b.wbs + b.costCode)),
    );
    return {
      columns: [
        project,
        text("wbs", "WBS code", 13),
        text("costCode", "Cost code", 13),
        money("budget", "Budget", 22),
        money("committed", "Committed", 22),
        money("actual", "Actual", 20),
        money("balance", "Balance", 22),
        text("used", "Used", 10),
        status,
      ],
      rows,
      totals: {
        wbs: count(rows.length, "line"),
        ...totalsOf(rows, "budget", "committed", "actual", "balance"),
      },
      notes: [
        ...new Set(rows.map((r) => r.project + ": " + r.reference)),
        "GST is not in the budget",
      ].join(". "),
    };
  },
  "material-budget-vs-ordered"(c) {
    const all = c.codes.map((code) => ({
      code,
      ...materialQuantities(c.scope(code)),
    }));
    const rows = all.flatMap(({ code, rows }) =>
      rows.map((r) => ({
        project: code,
        wbs: r.wbsCode,
        costCode: r.costCode,
        item: r.item,
        budget: qty(r.budgetMilli, r.unit),
        ordered: qty(r.committedMilli, r.unit),
        left: qty(r.leftMilli, r.unit),
        used: r.budgetMilli
          ? Math.round((10000 * r.committedMilli) / r.budgetMilli) / 100 + " %"
          : null,
        ratePaise: r.ratePaise,
      })),
    );
    return {
      columns: [
        project,
        text("wbs", "WBS code", 12),
        text("costCode", "Cost code", 11),
        text("item", "Item", 34),
        text("budget", "In the budget", 20),
        text("ordered", "Indented and ordered", 20),
        text("left", "Left", 20),
        text("used", "Used", 10),
        rate("ratePaise", "Budget rate"),
      ],
      rows,
      totals: { item: count(rows.length, "line") },
      notes: all
        .filter((x) => x.reference)
        .map((x) => x.code + ": " + x.reference)
        .join(". "),
    };
  },
  "last-purchase-rates"(c) {
    const { items } = purchaseRates(c.deps, c.a, { projectId: c.projectId });
    const rows = items.flatMap((i) =>
      purchaseRates(c.deps, c.a, { projectId: c.projectId, itemId: i.id })
        .rows.filter((r) => c.codes.includes(r.project))
        .map((r) => ({
          project: r.project,
          item: r.item,
          code: r.itemCode,
          vendor: r.vendor,
          on: day(r.on),
          reference: r.reference,
          unit: r.unit,
          ratePaise: r.ratePaise,
          landed: r.landedPaise,
          budget: r.budgetRatePaise,
          library: r.libraryRatePaise,
        })),
    );
    return {
      columns: [
        project,
        text("item", "Item", 26),
        text("code", "Item code", 13),
        text("vendor", "Vendor", 26),
        text("on", "Date", 13),
        text("reference", "Order", 11),
        text("unit", "Unit", 8),
        rate("ratePaise", "Rate"),
        rate("landed", "Landed rate"),
        rate("budget", "Budget rate"),
        rate("library", "Library rate"),
      ],
      rows,
      totals: { item: count(items.length, "item") },
      notes: "The last five rates of each item",
    };
  },
  "savings-vs-budget-rate"(c) {
    const rows = c
      .each((code) => listComparisons(c.deps, c.a, { projectId: code }).rows)
      .filter(
        (s) =>
          ["SUBMITTED", "APPROVED"].includes(s.state) && c.inPeriod(s.madeOn),
      )
      .sort(oldest("madeOn"))
      .flatMap((s) =>
        oneComparison(c.deps, c.a, s.id).lines.map((l) => {
          const saving = l.differencePaise === null ? null : -l.differencePaise,
            key = s.state === "APPROVED" ? "saving" : "waiting";
          return {
            project: s.project,
            reference: s.reference,
            item: l.item,
            vendor: l.offers
              .filter((o) => o.chosenMilli)
              .map((o) => o.vendor)
              .join(", "),
            quantity: qty(l.quantityMilli, l.unit),
            budget: l.budgetRatePaise,
            chosen: Math.round((l.amountPaise * 1000) / l.quantityMilli),
            [key]: saving,
            word:
              saving === null
                ? "Not in the budget"
                : saving > 0
                  ? "Below budget"
                  : saving < 0
                    ? "Above budget"
                    : "Same as budget",
            status: statusOf(s),
          };
        }),
      );
    return {
      columns: [
        project,
        text("reference", "Statement", 11),
        text("item", "Item", 26),
        text("vendor", "Vendor", 26),
        text("quantity", "Quantity", 17),
        rate("budget", "Budget rate"),
        rate("chosen", "Chosen rate"),
        money("saving", "Saving"),
        money("waiting", "Saving not approved yet", 20),
        text("word", "Against the budget", 16),
        status,
      ],
      rows,
      totals: {
        reference: count(
          new Set(rows.map((r) => r.reference)).size,
          "statement",
        ),
        ...totalsOf(rows, "saving", "waiting"),
      },
      notes:
        "Saving: value at the budget rate less value at the chosen landed rate. With a minus it is above the budget",
    };
  },
  "opening-orders"(c) {
    const orders = c.each((code) =>
      listOpening(c.deps, c.a, code).rows.map((o) => ({ ...o, project: code })),
    );
    const rows = orders.sort(oldest("orderedOn")).flatMap((o) =>
      o.lines.map((l) => ({
        project: o.project,
        reference: o.reference,
        on: day(o.orderedOn),
        vendor: o.vendor,
        item: l.name,
        wbs: l.wbs,
        costCode: l.costCode,
        quantity: qty(l.quantityMilli, l.unit),
        open: qty(l.openMilli, l.unit),
        ratePaise: l.ratePaise,
        amount: l.amountPaise,
        status: statusOf(o),
      })),
    );
    return {
      columns: [
        project,
        text("reference", "Order", 11),
        text("on", "Order date", 13),
        text("vendor", "Vendor", 24),
        text("item", "Item", 26),
        text("wbs", "WBS code", 11),
        text("costCode", "Cost code", 11),
        text("quantity", "Quantity", 18),
        text("open", "Still to come", 18),
        rate("ratePaise", "Rate"),
        money("amount", "Amount", 22),
        status,
      ],
      rows,
      totals: {
        reference: count(orders.length, "order"),
        ...totalsOf(rows, "amount"),
      },
      notes: "Values without GST",
    };
  },
};
const on = (deps, a, flag) =>
  isEnabled(deps.db, flag, deps.config.mode, a.companyId);
// The projects for which a person may run a report, or all reports.
function projectsFor(deps, a, right = reportView) {
  check(a?.userId, 401, "Sign in required");
  check(on(deps, a, amendFlag), 404, "Page unavailable");
  return chooseProject(deps, a, "all", reportView).projects.filter((p) =>
    can(a, right, { projectId: p.code }),
  );
}
export function listReports(deps, a) {
  const projects = projectsFor(deps, a),
    s = store(deps, a);
  check(projects.length, 403, "Report access denied");
  const last = s.all(
    `SELECT r.report_key,r.generated_at,u.name FROM core_report_signoffs r JOIN iam_users u ON u.id=r.generated_by
     WHERE r.company_id=? AND r.report_key LIKE 'proc-%' AND r.deleted_at IS NULL AND (r.project_id IS NULL OR r.project_id IN (SELECT value FROM json_each(?)))
     ORDER BY r.generated_at`,
    s.c,
    JSON.stringify(projects.map((p) => p.code)),
  );
  const done = new Map(last.map((r) => [r.report_key, r]));
  return {
    projects,
    reports: procReports
      .filter(
        (r) => on(deps, a, r.flag) && projectsFor(deps, a, r.permission).length,
      )
      .map(({ permission, flag, logKey, ...r }) => {
        const d = done.get(logKey);
        return { ...r, last: d ? { name: d.name, at: d.generated_at } : null };
      }),
  };
}
export function procReport(deps, a, key, q = {}) {
  const report = procReports.find((r) => r.key === key);
  const mine = projectsFor(deps, a, report?.permission);
  check(projectsFor(deps, a).length, 403, "Report access denied");
  check(report, 404, "Unknown report");
  check(on(deps, a, report.flag), 404, "Page unavailable");
  const { projectId = "all", from = "", to = "", format } = q;
  check(
    mine.length &&
      (projectId === "all" || mine.some((p) => p.code === projectId)),
    403,
    "Report access denied",
  );
  check(
    [from, to].every((d) => !d || date(d)) && (!from || !to || from <= to),
    422,
    "Check the period",
  );
  check(
    !format || ["xlsx", "pdf"].includes(format),
    422,
    "Choose Excel or PDF",
  );
  check(report.asks !== "one" || valid(q.id), 422, "Choose one document");
  const s = store(deps, a),
    codes = mine
      .map((p) => p.code)
      .filter((code) => projectId === "all" || code === projectId);
  const data = reports[key]({
    deps,
    a,
    s,
    projectId,
    codes,
    id: q.id,
    from,
    to,
    cash: rupees,
    scope: (code) => ({ deps, actor: a, s, projectId: code }),
    each: (read) => codes.flatMap(read),
    inPeriod: (d) =>
      (!from && !to) || (!!d && (!from || d >= from) && (!to || d <= to)),
  });
  if (data.projectId)
    check(codes.includes(data.projectId), 403, "Report access denied");
  const rates = codes.every((code) => can(a, ratesView, { projectId: code })),
    columns = data.columns.filter((c) => rates || !c.rate),
    hidden = data.columns.filter((c) => !columns.includes(c)).map((c) => c.key),
    keep = (row) =>
      Object.fromEntries(
        Object.entries(row).filter(([k]) => !hidden.includes(k)),
      );
  const result = {
    projectId: data.projectId ?? projectId,
    name: data.name ?? null,
    columns: columns.map(({ rate: _, ...c }) => c),
    rows: data.rows.map(keep),
    totals: keep(data.totals),
    notes: [data.notes, !data.rows.length && "No matching records"]
      .filter(Boolean)
      .join(". "),
    single: data.single ?? null,
    signoff: data.single ? workflow(deps).signoff(a, data.single) : null,
  };
  return {
    key,
    logKey: report.logKey,
    title: report.title,
    asOf: today(deps),
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
ownReport("proc", procReport);
