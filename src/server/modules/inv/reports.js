import { createHash } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { fullDate } from "../../../shared/longDate.js";
import { cash } from "../../../shared/rupees.js";
import {
  adjustStates,
  bands,
  damagedBin,
  grnStates,
  issueKindWord,
  issueType,
  ledgerView,
  qualityStates,
  quietDays,
  reconWords,
  reportFlag,
  returnType,
  stockWords,
  storesReport,
  transferStates,
} from "../../../shared/stores.js";
import { storesReports } from "../../../shared/storesReports.js";
import { materialQuantities } from "../bud/ledger.js";
import { isEnabled } from "../core/flags.js";
import { ownReport } from "../core/ownedReports.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { store, today } from "../updates/store.js";
import { oneAdjustment, percentOf } from "./adjustments.js";
import { agedStock } from "./ageing.js";
import { expected, vendorName } from "./grns.js";
import { holdRule, categoryOf } from "./holds.js";
import { receiverOf } from "./issueRead.js";
import { linksOf, openMilli, apart } from "./noPo.js";
import { joined, periodBook, rateOf } from "./periodBook.js";
import { averageRate } from "./posting.js";
import { approvedFor, judged } from "./reconciliations.js";
import { placeFacts, projectFacts } from "./reorder.js";
import { oneRequisition } from "./requisitions.js";
import { listScraps } from "./scraps.js";
import { chooseProject, quantity } from "./service.js";
import { standardsOf, wastageOf } from "./standards.js";
import { recordOf } from "./vendorRecord.js";
import { expiredLots } from "./uses.js";
// Every report reads what its page reads. No figure is counted twice.
const text = (key, label, width = 18) => ({ key, label, width, type: "text" }),
  money = (key, label, width = 18) => ({ key, label, width, type: "money" });
const project = text("project", "Project", 9),
  storeName = text("store", "Store", 20),
  itemName = text("item", "Item", 24);
const sum = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
const totalsOf = (rows, ...keys) =>
  Object.fromEntries(keys.map((k) => [k, sum(rows, k)]));
const count = (n, word) => n + " " + word + (n === 1 ? "" : "s");
const qty = (milli, unit) =>
  milli == null ? null : quantity(milli) + " " + unit;
const signed = (milli, unit) =>
  (milli < 0 ? "−" : "+") + qty(Math.abs(milli), unit);
const day = (d) => (d ? fullDate(d) : null);
const percent = (n) =>
  n == null ? null : (Number.isInteger(n) ? n : n.toFixed(2)) + " %";
// "Cement 318.000 t. M-sand 176.000 m³": one sum for each item, never of two units.
const perItem = (rows, milli = "milli") =>
  [...Map.groupBy(rows, (r) => r.item + "|" + r.unit).values()]
    .map((list) => `${list[0].item} ${qty(sum(list, milli), list[0].unit)}`)
    .join(". ");
const splitBy = (rows, key, paise) =>
  [...Map.groupBy(rows, (r) => r[key] || "Not written")]
    .map(([name, list]) => `${name} ${cash(sum(list, paise))}`)
    .join(", ");
const itemOf = (s, id) => s.find("mdm_items", id);
// The posted lines of the issue slips of a period.
const issued = (c, more = "") =>
  c
    .sql(
      `SELECT l.*,l.id AS line,d.id AS slip,d.kind,d.purpose,d.day AS on_day,d.reference,d.project_id AS project,d.receiver_name,d.issued_to,d.plant_id,d.machine_id,d.subcontractor_id,d.wbs_code AS slip_wbs,
     x.name AS store,i.name AS item,l.quantity_milli-l.returned_milli AS net_milli
     FROM inv_issue_slips d JOIN inv_issues l ON l.slip_id=d.id JOIN inv_stores x ON x.id=l.inv_store_id JOIN mdm_items i ON i.id=l.item_id
     WHERE d.company_id=? AND d.project_id IN (SELECT value FROM json_each(?)) AND d.state='POSTED' AND d.deleted_at IS NULL AND l.deleted_at IS NULL
     AND (?='' OR l.inv_store_id=?) ${more} ORDER BY d.day,d.reference,l.position`,
      c.storeId,
      c.storeId,
    )
    .filter((r) => c.inPeriod(r.on_day));
const toOf = (c, r) =>
  receiverOf(c.s, { ...r, project_id: r.project, wbs_code: r.slip_wbs });
// The lines of the receipts of a period.
const received = (c, more = "") =>
  c
    .sql(
      `SELECT l.*,d.id AS grn,d.reference,d.project_id AS project,d.received_on,d.vendor_id,d.supplier_name,d.kind,d.order_id,d.state,d.settled_on,d.ordered_by,x.name AS store,i.name AS item,i.code AS item_code
     FROM inv_grns d JOIN inv_grn_lines l ON l.grn_id=d.id JOIN inv_stores x ON x.id=d.store_id JOIN mdm_items i ON i.id=l.item_id
     WHERE d.company_id=? AND d.project_id IN (SELECT value FROM json_each(?)) AND d.deleted_at IS NULL AND l.deleted_at IS NULL
     AND (?='' OR d.store_id=?) ${more} ORDER BY d.received_on,d.reference,l.position`,
      c.storeId,
      c.storeId,
    )
    .filter((r) => c.inPeriod(r.received_on));
const orderOf = (s, id) => (id ? s.find("proc_orders", id) : null);
const reports = {
  "stock-summary"(c) {
    const rows = c
      .sql(
        `SELECT k.*,x.name AS store,i.name AS item,i.code FROM inv_stock k JOIN inv_stores x ON x.id=k.store_id JOIN mdm_items i ON i.id=k.item_id
         WHERE k.company_id=? AND k.project_id IN (SELECT value FROM json_each(?)) AND (k.quantity_milli>0 OR k.damaged_milli>0) AND (?='' OR k.store_id=?) AND k.deleted_at IS NULL
         ORDER BY k.project_id,x.code,i.name`,
        c.storeId,
        c.storeId,
      )
      .map((k) => {
        const unit = c.unit(k.item_id);
        return {
          project: k.project_id,
          store: k.store,
          code: k.code,
          item: k.item,
          quantity: qty(k.quantity_milli, unit),
          damaged: k.damaged_milli ? qty(k.damaged_milli, unit) : "",
          average: averageRate(k.value_paise, k.quantity_milli),
          value: k.value_paise,
        };
      });
    return {
      columns: [
        project,
        storeName,
        text("code", "Item code", 13),
        itemName,
        text("quantity", "In stock", 16),
        text("damaged", "Damaged bin", 14),
        money("average", "Average rate", 14),
        money("value", "Value"),
      ],
      rows,
      totals: { item: count(rows.length, "line"), ...totalsOf(rows, "value") },
    };
  },
  "stock-movement"(c) {
    const { from, to } = c.month(),
      rows = c.codes.flatMap((code) => {
        const places = c.stores(code);
        return periodBook(c.s, {
          storeIds: places.map((x) => x.id),
          from,
          to,
        })
          .map((b) => {
            const unit = c.unit(b.itemId);
            return {
              project: code,
              store: places.find((x) => x.id === b.storeId).name,
              item: itemOf(c.s, b.itemId).name,
              opening: qty(b.opening.milli, unit),
              openingValue: b.opening.paise,
              in: qty(b.in.milli, unit),
              inValue: b.in.paise,
              out: qty(b.out.milli, unit),
              outValue: b.out.paise,
              closing: qty(b.closing.milli, unit),
              closingValue: b.closing.paise,
            };
          })
          .sort(
            (a, b) =>
              a.store.localeCompare(b.store) || a.item.localeCompare(b.item),
          );
      });
    return {
      from,
      to,
      columns: [
        project,
        storeName,
        itemName,
        text("opening", "Opening", 15),
        money("openingValue", "Opening value", 16),
        text("in", "In", 15),
        money("inValue", "In value", 16),
        text("out", "Out", 15),
        money("outValue", "Out value", 16),
        text("closing", "Closing", 15),
        money("closingValue", "Closing value", 16),
      ],
      rows,
      totals: {
        item: count(rows.length, "line"),
        ...totalsOf(
          rows,
          "openingValue",
          "inValue",
          "outValue",
          "closingValue",
        ),
      },
      notes:
        "The stock counted before the ERP is in the opening of its day. The damaged bin is not in the stock",
    };
  },
  "stock-ageing-and-value"(c) {
    const rows = c.codes.flatMap((code) => {
      const names = new Map(c.stores(code).map((x) => [x.id, x.name]));
      return agedStock(c.scope(code), c.storeId).map((r) => ({
        project: code,
        store: names.get(r.storeId),
        item: r.item,
        quantity: qty(r.quantityMilli, r.unit),
        last: day(r.lastOut) ?? "Never",
        days: String(r.days),
        band: bands[r.band],
        cost: r.costPaise,
        reduced: r.reducedPaise,
        current: r.currentPaise,
      }));
    });
    return {
      columns: [
        project,
        storeName,
        itemName,
        text("quantity", "In stock", 16),
        text("last", "Last issue", 13),
        text("days", "Days", 8),
        text("band", "Band", 14),
        money("cost", "Original value"),
        money("reduced", "Reduction so far"),
        money("current", "Value now"),
      ],
      rows,
      totals: {
        item: count(rows.length, "line"),
        ...totalsOf(rows, "cost", "reduced", "current"),
      },
    };
  },
  "reorder-and-ageing"(c) {
    const rows = c.codes.flatMap((code) => {
      const g = c.scope(code),
        facts = projectFacts(g),
        names = new Map(c.stores(code).map((x) => [x.id, x.name]));
      return agedStock(g, c.storeId).map((r) => {
        const f = placeFacts(g, facts, r.storeId, r.itemId),
          old = expiredLots(c.s, r.storeId, r.itemId, facts.day);
        return {
          project: code,
          store: names.get(r.storeId),
          item: r.item,
          quantity: qty(r.quantityMilli, r.unit),
          lasts: f.days === null ? "No use in 14 days" : count(f.days, "day"),
          minimum: f.minimumMilli ? qty(f.minimumMilli, r.unit) : "Not set",
          low:
            f.minimumMilli && r.quantityMilli < f.minimumMilli
              ? stockWords.LOW
              : "",
          moved: day(r.lastOut ?? r.since) ?? "",
          quiet: r.days > quietDays ? stockWords.QUIET : "",
          shelf: old.length ? qty(sum(old, "quantity_milli"), r.unit) : "",
        };
      });
    });
    return {
      columns: [
        project,
        storeName,
        itemName,
        text("quantity", "In stock", 16),
        text("lasts", "Lasts", 15),
        text("minimum", "Minimum", 15),
        text("low", "Below minimum", 15),
        text("moved", "Last issue", 13),
        text("quiet", "No movement", 20),
        text("shelf", "Past shelf life", 15),
      ],
      rows,
      totals: {
        item: count(rows.length, "line"),
        low: String(rows.filter((r) => r.low).length),
        quiet: String(rows.filter((r) => r.quiet).length),
        shelf: String(rows.filter((r) => r.shelf).length),
      },
    };
  },
  "received-without-po"(c) {
    const now = today(c.deps),
      rows = received(c, "AND d.kind='AWAITED' AND d.state='POSTED'").map(
        (l) => {
          const links = linksOf(c.s, l.id),
            orders = links.map((k) => orderOf(c.s, k.order_id)),
            open = openMilli(l),
            closing = c.s.one(
              "SELECT reason FROM inv_grn_closes WHERE company_id=? AND grn_line_id=? AND state='APPROVED' AND deleted_at IS NULL LIMIT 1",
              c.s.c,
              l.id,
            );
          return {
            project: l.project,
            reference: l.reference,
            on: day(l.received_on),
            supplier: vendorName(c.s, l),
            item: l.item,
            quantity: qty(l.accepted_milli, l.unit),
            used: qty(l.used_milli, l.unit),
            value: l.value_paise,
            by: c.s.person(l.ordered_by)?.name ?? "Not written",
            days: String(apart(l.received_on, l.settled_on ?? now)),
            order:
              orders.map((o) => `${o.reference}, ${o.state}`).join("; ") ||
              "None",
            bill: open > 0 ? "Held, " + cash(l.open_paise) : "Not held",
            closed: [
              l.linked_milli && "Linked to an order",
              l.returned_milli && "Returned to the supplier",
              closing && "Closed without a PO: " + closing.reason,
            ]
              .filter(Boolean)
              .join(". "),
          };
        },
      );
    return {
      columns: [
        project,
        text("reference", "Receipt", 11),
        text("on", "Date", 13),
        text("supplier", "Supplier", 20),
        itemName,
        text("quantity", "Received", 15),
        text("used", "Used so far", 15),
        money("value", "Value", 16),
        text("by", "Ordered by", 13),
        text("days", "Days without a PO", 10),
        text("order", "Order", 18),
        { ...text("bill", "Bill", 18), values: true },
        text("closed", "How it was closed", 24),
      ],
      rows,
      totals: {
        reference: count(new Set(rows.map((r) => r.reference)).size, "receipt"),
        ...totalsOf(rows, "value"),
      },
      valueNotes: rows.length
        ? `By supplier: ${splitBy(rows, "supplier", "value")}. By who ordered: ${splitBy(rows, "by", "value")}`
        : "",
    };
  },
  "no-test-report"(c) {
    const rows = received(
      c,
      "AND d.state='POSTED' AND l.used_milli>0 AND l.quality_state IN ('HOLD','NO_REPORT','FAILED')",
    ).map((l) => {
      const g = c.scope(l.project),
        uses = c.s.all(
          "SELECT DISTINCT doc_no,wbs_code FROM inv_stock_uses WHERE company_id=? AND grn_line_id=? AND deleted_at IS NULL ORDER BY moved_on,doc_no",
          c.s.c,
          l.id,
        ),
        item = itemOf(c.s, l.item_id),
        rule = holdRule(c.s, l.project, categoryOf(g, item)?.code ?? null);
      return {
        project: l.project,
        reference: l.reference,
        on: day(l.received_on),
        supplier: vendorName(c.s, l),
        item: l.item,
        quantity: qty(l.used_milli, l.unit),
        where: [
          ...new Set(
            uses.map((u) => (u.wbs_code ? u.wbs_code + " " : "") + u.doc_no),
          ),
        ].join(", "),
        quality: qualityStates[l.quality_state],
        who: l.quality_by
          ? `${c.s.person(l.quality_by)?.name}, ${day(l.quality_on)}` +
            (l.quality_reason ? ": " + l.quality_reason : "")
          : rule.hold
            ? "Not written"
            : `Hold off by ${c.s.person(rule.created_by)?.name}: ${rule.reason}`,
      };
    });
    return {
      columns: [
        project,
        text("reference", "Receipt", 11),
        text("on", "Date", 13),
        text("supplier", "Supplier", 20),
        itemName,
        text("quantity", "Used", 15),
        text("where", "Where it was used", 30),
        text("quality", "Test", 16),
        text("who", "Who let it go out", 30),
      ],
      rows,
      totals: { reference: count(rows.length, "line") },
      notes: "No test report is never a pass",
    };
  },
  "grn-register"(c) {
    // The unit of the store, and what was counted when the order has another.
    const bothUnits = (l, key) =>
      qty(l[key], l.unit) +
      (l.order_unit ? " (" + qty(l["order_" + key], l.order_unit) + ")" : "");
    const rows = received(c).map((l) => ({
      project: l.project,
      reference: l.reference,
      on: day(l.received_on),
      order: orderOf(c.s, l.order_id)?.reference ?? "No order",
      vendor: vendorName(c.s, l),
      store: l.store,
      item: l.item,
      delivered: bothUnits(l, "delivered_milli"),
      accepted: bothUnits(l, "accepted_milli"),
      short: l.short_milli ? qty(l.short_milli, l.unit) : "",
      rejected: l.rejected_milli ? qty(l.rejected_milli, l.unit) : "",
      value: l.state === "POSTED" ? l.value_paise : null,
      status: grnStates[l.state],
    }));
    return {
      columns: [
        project,
        text("reference", "Receipt", 11),
        text("on", "Date", 13),
        text("order", "Order", 11),
        text("vendor", "Vendor", 20),
        storeName,
        itemName,
        text("delivered", "Delivered", 15),
        text("accepted", "Accepted", 15),
        text("short", "Short", 13),
        text("rejected", "Rejected", 13),
        money("value", "Value", 16),
        text("status", "Status", 14),
      ],
      rows,
      totals: {
        reference: count(new Set(rows.map((r) => r.reference)).size, "receipt"),
        ...totalsOf(rows, "value"),
      },
      notes: "A receipt that is not posted has no value yet",
    };
  },
  "pending-receipts"(c) {
    const rows = c.codes.flatMap((code) => {
      const e = expected(c.deps, c.a, {
        projectId: code,
        ...(c.storeId && { storeId: c.storeId }),
      });
      return [...e.rows, ...e.short].map((r) => ({
        project: code,
        due: day(r.dueOn),
        order: r.reference,
        vendor: r.vendor,
        item: r.item,
        quantity: qty(r.quantityMilli, r.unit),
        received: qty(r.receivedMilli, r.unit),
        open: qty(r.openMilli, r.unit),
        status: r.lateDays > 0 ? `Late ${count(r.lateDays, "day")}` : r.label,
      }));
    });
    return {
      columns: [
        project,
        text("due", "Due", 13),
        text("order", "Order", 11),
        text("vendor", "Vendor", 24),
        itemName,
        text("quantity", "Due quantity", 16),
        text("received", "Received", 16),
        text("open", "Still to come", 16),
        text("status", "Status", 24),
      ],
      rows,
      totals: { order: count(rows.length, "delivery").replace("ys", "ies") },
    };
  },
  "vendor-record"(c) {
    const now = today(c.deps),
      // A vendor has a page in every project, and one record of the company.
      vendors = c
        .sql(
          `SELECT min(p.id) AS id,p.code,p.name FROM inv_grns d JOIN mdm_catalog p ON p.id=d.vendor_id WHERE d.company_id=? AND d.project_id IN (SELECT value FROM json_each(?))
           AND d.state='POSTED' AND d.deleted_at IS NULL GROUP BY p.code,p.name ORDER BY p.name`,
        )
        .map((v) => recordOf(c.s, v.id, 6, now))
        .filter((v) => v.receipts);
    const rows = vendors.map((v) => ({
      vendor: v.vendor,
      receipts: String(v.receipts),
      onTime: String(v.onTime),
      late: String(v.late),
      onTimePercent: percent(v.onTimePercent) ?? "No delivery date",
      short: percent(v.shortPercent) ?? "0 %",
      rejected: percent(v.rejectedPercent) ?? "0 %",
      word: v.word,
    }));
    return {
      columns: [
        text("vendor", "Vendor", 30),
        text("receipts", "Receipts", 12),
        text("onTime", "On time", 12),
        text("late", "Late", 12),
        text("onTimePercent", "On time", 16),
        text("short", "Short", 14),
        text("rejected", "Rejected", 14),
        text("word", "Record", 20),
      ],
      rows,
      totals: { vendor: count(rows.length, "vendor") },
      notes: "The last six months, in all projects of the company",
    };
  },
  "requisition-register"(c) {
    const rows = c
      .sql(
        "SELECT * FROM inv_requisitions WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND (?='' OR store_id=?) AND deleted_at IS NULL ORDER BY reference",
        c.storeId,
        c.storeId,
      )
      .map((r) => oneRequisition(c.deps, c.a, r.id))
      .filter((r) => c.inPeriod(r.raisedOn))
      .flatMap((r) =>
        r.lines.map((l) => ({
          project: r.project,
          reference: r.reference,
          on: day(r.raisedOn),
          by: r.raisedBy,
          needBy: day(r.needBy),
          wbs: l.wbsCode,
          item: l.item,
          quantity: qty(l.quantityMilli, l.unit),
          allocated: qty(l.allocatedMilli, l.unit),
          issued: qty(l.issuedMilli, l.unit),
          gate: l.gateWords,
          status: r.label,
        })),
      );
    return {
      columns: [
        project,
        text("reference", "Requisition", 12),
        text("on", "Raised on", 13),
        text("by", "Raised by", 13),
        text("needBy", "Need by", 13),
        text("wbs", "WBS code", 14),
        itemName,
        text("quantity", "Asked", 15),
        text("allocated", "Allocated", 15),
        text("issued", "Issued", 15),
        text("gate", "Budget check", 24),
        text("status", "Status", 16),
      ],
      rows,
      totals: {
        reference: count(
          new Set(rows.map((r) => r.reference)).size,
          "requisition",
        ),
      },
    };
  },
  "issue-register"(c) {
    const rows = issued(c).map((r) => ({
      project: r.project,
      on: day(r.on_day),
      reference: r.reference,
      kind: issueKindWord(r.kind, r.purpose),
      to: toOf(c, r).name,
      wbs: r.wbs_code,
      store: r.store,
      item: r.item,
      quantity: qty(r.quantity_milli, r.unit),
      returned: r.returned_milli ? qty(r.returned_milli, r.unit) : "",
      value: r.value_paise,
    }));
    return {
      columns: [
        project,
        text("on", "Date", 13),
        text("reference", "Slip", 11),
        text("kind", "Kind", 17),
        text("to", "Given to", 24),
        text("wbs", "WBS code", 14),
        storeName,
        itemName,
        text("quantity", "Quantity", 15),
        text("returned", "Returned", 14),
        money("value", "Value", 16),
      ],
      rows,
      totals: {
        reference: count(new Set(rows.map((r) => r.reference)).size, "slip"),
        ...totalsOf(rows, "value"),
      },
      notes: "The value is of the quantity that was issued",
    };
  },
  "issues-by-wbs"(c) {
    const rows = c.codes.flatMap((code) => {
      const g = c.scope(code),
        budget = materialQuantities(g).rows,
        // Issues out and returns in, straight from the stock ledger.
        moves = c.s
          .all(
            `SELECT wbs_code,item_id,moved_on,out_milli-in_milli AS milli,CASE WHEN out_milli>0 THEN value_paise ELSE -value_paise END AS paise FROM inv_stock_moves
             WHERE company_id=? AND project_id=? AND doc_type IN ('${issueType}','${returnType}') AND (?='' OR store_id=?) AND coalesce(bin,'')<>'${damagedBin}' ORDER BY wbs_code,item_id`,
            c.s.c,
            code,
            c.storeId,
            c.storeId,
          )
          .filter((m) => c.inPeriod(m.moved_on));
      return [
        ...Map.groupBy(moves, (m) => m.wbs_code + "~" + m.item_id).values(),
      ].map((list) => {
        const [m] = list,
          unit = c.unit(m.item_id),
          milli = sum(list, "milli"),
          lines = budget.filter(
            (l) => l.wbsCode === m.wbs_code && l.itemId === m.item_id,
          ),
          planned = sum(lines, "budgetMilli"),
          same = lines.length && lines.every((l) => l.unit === unit);
        return {
          project: code,
          wbs: m.wbs_code ?? "Not written",
          item: itemOf(c.s, m.item_id).name,
          costCode: lines[0]?.costCode ?? "",
          quantity: qty(milli, unit),
          budget: lines.length
            ? qty(planned, lines[0].unit)
            : "Not in the budget",
          share: same ? percent(percentOf(milli, planned)) : "",
          value: sum(list, "paise"),
        };
      });
    });
    return {
      columns: [
        project,
        text("wbs", "WBS code", 14),
        itemName,
        text("costCode", "Cost code", 13),
        text("quantity", "Issued, less returned", 18),
        text("budget", "Budget quantity", 18),
        text("share", "Used", 11),
        money("value", "Value"),
      ],
      rows,
      totals: { item: count(rows.length, "line"), ...totalsOf(rows, "value") },
      notes:
        "Used is told only where the store and the budget have the same unit",
    };
  },
  "plant-issues"(c) {
    const lines = issued(c, "AND d.kind='PLANT'"),
      rows = lines.map((r) => ({
        project: r.project,
        on: day(r.on_day),
        plant: toOf(c, r).name,
        reference: r.reference,
        item: r.item,
        quantity: qty(r.net_milli, r.unit),
        value: r.value_paise,
      }));
    return {
      columns: [
        project,
        text("on", "Date", 13),
        text("plant", "Plant", 24),
        text("reference", "Slip", 11),
        itemName,
        text("quantity", "Store gave", 16),
        money("value", "Value"),
      ],
      rows,
      totals: { item: count(rows.length, "line"), ...totalsOf(rows, "value") },
      notes: perItem(lines, "net_milli"),
    };
  },
  "diesel-issues"(c) {
    const lines = issued(c, "AND d.kind='MACHINE'").filter((r) =>
        ["l", "ltr"].includes(r.unit.toLowerCase()),
      ),
      rows = lines.map((r) => {
        const entry = c.s.one(
          `SELECT f.store_issue_line_id AS linked,f.store_milli,e.litres_milli FROM plant_fuel_receipts f JOIN plant_entries e ON e.id=f.id
           WHERE f.company_id=? AND e.project_id=? AND (f.store_issue_line_id=? OR (f.slip=? AND f.line=?)) AND f.deleted_at IS NULL AND e.deleted_at IS NULL ORDER BY f.store_issue_line_id IS NULL LIMIT 1`,
          c.s.c,
          r.project,
          r.line,
          r.reference,
          r.position + 1,
        );
        return {
          project: r.project,
          on: day(r.on_day),
          machine: toOf(c, r).name,
          reference: r.reference,
          item: r.item,
          quantity: qty(r.net_milli, r.unit),
          log: entry?.litres_milli ? qty(entry.litres_milli, r.unit) : "",
          match: !entry
            ? "No entry of the machine"
            : !entry.linked
              ? "Matched when the entry is approved"
              : entry.litres_milli === entry.store_milli
                ? "Matched"
                : "Differs",
          value: r.value_paise,
        };
      });
    return {
      columns: [
        project,
        text("on", "Date", 13),
        text("machine", "Machine", 26),
        text("reference", "Slip", 11),
        itemName,
        text("quantity", "Store gave", 16),
        text("log", "Machine entry", 16),
        text("match", "Match", 26),
        money("value", "Value"),
      ],
      rows,
      totals: { item: count(rows.length, "line"), ...totalsOf(rows, "value") },
      notes: perItem(lines, "net_milli"),
    };
  },
  "subcontractor-free-issue"(c) {
    const rows = issued(c, "AND d.kind='SUBCON'").map((r) => ({
      project: r.project,
      subcontractor: toOf(c, r).name,
      on: day(r.on_day),
      reference: r.reference,
      wbs: r.wbs_code,
      item: r.item,
      quantity: qty(r.quantity_milli, r.unit),
      returned: r.returned_milli ? qty(r.returned_milli, r.unit) : "",
      net: qty(r.net_milli, r.unit),
      recoverable: r.recovery_paise ?? 0,
    }));
    return {
      columns: [
        project,
        text("subcontractor", "Subcontractor", 24),
        text("on", "Date", 13),
        text("reference", "Slip", 11),
        text("wbs", "WBS code", 14),
        itemName,
        text("quantity", "Given", 15),
        text("returned", "Returned", 15),
        text("net", "Still with him", 15),
        money("recoverable", "Recoverable value"),
      ],
      rows,
      totals: {
        item: count(rows.length, "line"),
        ...totalsOf(rows, "recoverable"),
      },
      notes: "What is recovered from a bill comes with the subcontracts step",
    };
  },
  "material-reconciliation"(c) {
    const { from, to } = c.month(),
      rows = c.codes.flatMap((code) => {
        const g = c.scope(code),
          storeIds = c.stores(code).map((x) => x.id);
        return joined(periodBook(c.s, { storeIds, from, to })).flatMap((b) => {
          const item = { ...itemOf(c.s, b.itemId), unit: c.unit(b.itemId) },
            allowance = wastageOf(g, b.itemId),
            made = approvedFor(c.s, code, b.itemId, from, to);
          return standardsOf(g, storeIds, item, from, to).map((p) => {
            const j = judged([p], allowance, rateOf(b)),
              over = p.shouldMilli === null ? null : p.netMilli - p.shouldMilli;
            return {
              project: code,
              place: p.name,
              item: item.name,
              used: qty(p.netMilli, item.unit),
              should:
                p.shouldMilli === null ? "—" : qty(p.shouldMilli, item.unit),
              difference:
                over === null
                  ? ""
                  : (percent(percentOf(over, p.shouldMilli)) ??
                    signed(over, item.unit)),
              limit: percent(allowance / 100),
              word:
                j.word === "OVER"
                  ? "Over limit"
                  : j.word === "WITHIN"
                    ? "In limit"
                    : reconWords[j.word],
              excess: Math.max(0, j.excessPaise ?? 0),
              made: made.join(", "),
            };
          });
        });
      });
    return {
      from,
      to,
      columns: [
        project,
        text("place", "WBS, plant or machine", 22),
        itemName,
        text("used", "Used", 16),
        text("should", "Should have used", 17),
        text("difference", "Difference", 13),
        text("limit", "Limit", 9),
        text("word", "Result", 28),
        money("excess", "Above the limit", 16),
        text("made", "Reconciliation", 14),
      ],
      rows,
      totals: {
        item: count(rows.length, "line"),
        ...totalsOf(rows, "excess"),
      },
      notes:
        "The limits are settings that the owner confirms. A reconciliation is named when it is approved",
    };
  },
  transfers(c) {
    const rows = c.s
      .all(
        `SELECT l.*,t.reference,t.project_id AS project,t.to_project_id AS to_project,t.state,t.dispatched_on,t.received_on,t.created_at AS made,a.name AS from_name,b.name AS to_name,i.name AS item
         FROM inv_transfers t JOIN inv_transfer_lines l ON l.transfer_id=t.id JOIN inv_stores a ON a.id=t.from_store_id JOIN inv_stores b ON b.id=t.to_store_id JOIN mdm_items i ON i.id=l.item_id
         WHERE t.company_id=? AND (t.project_id IN (SELECT value FROM json_each(?)) OR t.to_project_id IN (SELECT value FROM json_each(?))) AND (?='' OR ? IN (t.from_store_id,t.to_store_id))
         AND t.deleted_at IS NULL AND l.deleted_at IS NULL ORDER BY t.reference,l.position`,
        c.s.c,
        JSON.stringify(c.codes),
        JSON.stringify(c.codes),
        c.storeId,
        c.storeId,
      )
      .filter((t) =>
        c.inPeriod(t.received_on ?? t.dispatched_on ?? t.made.slice(0, 10)),
      )
      .map((t) => ({
        reference: t.reference,
        from: t.from_name,
        to: t.to_name,
        item: t.item,
        sent: qty(t.dispatched_milli || t.quantity_milli, t.unit),
        out: day(t.dispatched_on) ?? "",
        road: t.state === "DISPATCHED" ? qty(t.dispatched_milli, t.unit) : "",
        received: t.received_on ? qty(t.received_milli, t.unit) : "",
        in: day(t.received_on) ?? "",
        lost: t.short_milli ? qty(t.short_milli, t.unit) : "",
        damaged: t.damaged_milli ? qty(t.damaged_milli, t.unit) : "",
        value: t.value_paise,
        status: transferStates[t.state],
      }));
    return {
      columns: [
        text("reference", "Transfer", 11),
        text("from", "From", 20),
        text("to", "To", 20),
        itemName,
        text("sent", "Quantity", 15),
        text("out", "Dispatched", 13),
        text("road", "On the road", 15),
        text("received", "Received", 15),
        text("in", "Received on", 13),
        text("lost", "Lost", 13),
        text("damaged", "Damaged", 13),
        money("value", "Value", 16),
        text("status", "Status", 14),
      ],
      rows,
      totals: {
        reference: count(
          new Set(rows.map((r) => r.reference)).size,
          "transfer",
        ),
        ...totalsOf(rows, "value"),
      },
    };
  },
  "count-differences"(c) {
    const rows = c
      .sql(
        "SELECT id FROM inv_adjustments WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND (?='' OR store_id=?) AND deleted_at IS NULL ORDER BY reference",
        c.storeId,
        c.storeId,
      )
      .map((r) => oneAdjustment(c.deps, c.a, r.id))
      .filter((a) =>
        c.inPeriod(a.postedOn ?? (a.count?.countedAt ?? a.madeAt).slice(0, 10)),
      )
      .flatMap((a) =>
        a.lines.map((l) => ({
          project: a.project,
          reference: a.reference,
          count: a.count?.reference ?? a.kindLabel,
          store: a.store,
          item: l.item,
          book: qty(l.bookMilli, l.unit),
          counted: qty(l.countedMilli, l.unit),
          difference: signed(l.differenceMilli, l.unit),
          share: percent(l.percent) ?? "",
          reason: [l.reasonLabel, l.note].filter(Boolean).join(". "),
          value: l.valuePaise,
          status:
            adjustStates[a.state] +
            (a.waitingWith.length ? " · " + a.waitingWith.join(", ") : ""),
        })),
      );
    return {
      columns: [
        project,
        text("reference", "Adjustment", 12),
        text("count", "Count", 13),
        storeName,
        itemName,
        text("book", "Book", 14),
        text("counted", "Counted", 14),
        text("difference", "Difference", 14),
        text("share", "Share", 10),
        text("reason", "Reason", 22),
        money("value", "Loss", 15),
        text("status", "Status", 24),
      ],
      rows,
      totals: {
        reference: count(
          new Set(rows.map((r) => r.reference)).size,
          "adjustment",
        ),
        ...totalsOf(rows, "value"),
      },
      notes:
        "A loss is positive. A blind count that is not sent yet is not in this report",
    };
  },
  scrap(c) {
    const names = new Set(
        c.codes.flatMap((code) => c.stores(code)).map((x) => x.name),
      ),
      rows = c.codes.flatMap((code) => {
        const all = [];
        for (let page = 1; ; page++) {
          const l = listScraps(c.deps, c.a, {
            projectId: code,
            page,
            size: 100,
          });
          all.push(...l.rows);
          if (all.length >= l.page.total || !l.rows.length) break;
        }
        return all
          .filter((r) => c.inPeriod(r.on) && names.has(r.store))
          .map((r) => ({
            project: code,
            on: day(r.on),
            store: r.store,
            item: r.item,
            scrap: r.scrapItem,
            wbs: r.wbsCode,
            slip: r.issue?.reference ?? "",
            quantity: qty(r.quantityMilli, r.unit),
            share: percent(r.share?.percent) ?? "",
            limit: percent(r.share?.limitPercent) ?? "",
            word: r.share?.over ? "Over limit" : "In limit",
            milli: r.quantityMilli,
            unit: r.unit,
          }));
      });
    return {
      columns: [
        project,
        text("on", "Date", 13),
        storeName,
        itemName,
        text("scrap", "Scrap item", 22),
        text("wbs", "WBS code", 14),
        text("slip", "Slip", 11),
        text("quantity", "Scrap", 14),
        text("share", "Scrap of the work", 13),
        text("limit", "Limit", 9),
        text("word", "Result", 12),
      ],
      rows: rows.map(({ milli: _, unit: __, ...r }) => r),
      totals: { item: count(rows.length, "record") },
      notes: perItem(rows),
    };
  },
};
const on = (deps, a, flag) =>
  isEnabled(deps.db, flag, deps.config.mode, a.companyId);
// The projects for which a person may run a report, or all reports.
function projectsFor(deps, a, right = storesReport) {
  check(a?.userId, 401, "Sign in required");
  check(on(deps, a, reportFlag), 404, "Page unavailable");
  return chooseProject(deps, a, "all", storesReport).projects.filter((p) =>
    can(a, right, { projectId: p.code }),
  );
}
const storesIn = (s, codes) =>
  s.all(
    "SELECT id,project_id AS project,name FROM inv_stores WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY project_id,code",
    s.c,
    JSON.stringify(codes),
  );
export function listStoresReports(deps, a) {
  const projects = projectsFor(deps, a),
    s = store(deps, a),
    codes = projects.map((p) => p.code);
  check(projects.length, 403, "Report access denied");
  const done = new Map(
    s
      .all(
        `SELECT r.report_key,r.generated_at,u.name FROM core_report_signoffs r JOIN iam_users u ON u.id=r.generated_by
         WHERE r.company_id=? AND r.report_key LIKE 'inv-%' AND r.deleted_at IS NULL AND (r.project_id IS NULL OR r.project_id IN (SELECT value FROM json_each(?)))
         ORDER BY r.generated_at`,
        s.c,
        JSON.stringify(codes),
      )
      .map((r) => [r.report_key, r]),
  );
  return {
    projects,
    stores: storesIn(s, codes).map((x) => ({
      ...x,
      items: s.all(
        "SELECT i.id,i.name FROM inv_stock k JOIN mdm_items i ON i.id=k.item_id WHERE k.company_id=? AND k.store_id=? AND k.deleted_at IS NULL ORDER BY i.name",
        s.c,
        x.id,
      ),
    })),
    reports: storesReports
      .filter(
        (r) => on(deps, a, r.flag) && projectsFor(deps, a, r.permission).length,
      )
      .map(({ permission: _, flag: __, logKey, ...r }) => {
        const d = done.get(logKey);
        return { ...r, last: d ? { name: d.name, at: d.generated_at } : null };
      }),
  };
}
export function storesReportData(deps, a, key, q = {}) {
  const report = storesReports.find((r) => r.key === key);
  check(projectsFor(deps, a).length, 403, "Report access denied");
  check(report, 404, "Unknown report");
  check(on(deps, a, report.flag), 404, "Page unavailable");
  const mine = projectsFor(deps, a, report.permission),
    { projectId = "all", from = "", to = "", storeId = "", format } = q;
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
  check(Object.hasOwn(reports, key), 422, "Choose one document");
  const s = store(deps, a),
    codes = mine
      .map((p) => p.code)
      .filter((code) => projectId === "all" || code === projectId),
    places = storesIn(s, codes);
  check(
    !storeId || (valid(storeId) && places.some((x) => x.id === storeId)),
    403,
    "Report access denied",
  );
  const units = new Map(),
    now = today(deps),
    data = reports[key]({
      deps,
      a,
      s,
      codes,
      storeId,
      sql: (query, ...more) =>
        s.all(query, s.c, JSON.stringify(codes), ...more),
      unit: (id) =>
        units.get(id) ??
        units
          .set(
            id,
            s.one(
              "SELECT coalesce(stock_unit,unit) AS unit FROM mdm_item_profiles WHERE company_id=? AND id=?",
              s.c,
              id,
            )?.unit ?? "",
          )
          .get(id),
      stores: (code) =>
        places.filter(
          (x) => x.project === code && (!storeId || x.id === storeId),
        ),
      scope: (code) => ({ deps, actor: a, s, projectId: code }),
      // A report of a period starts with this month.
      month: () => {
        const end = to || now;
        return { from: from || end.slice(0, 8) + "01", to: end };
      },
      inPeriod: (d) =>
        (!from && !to) || (!!d && (!from || d >= from) && (!to || d <= to)),
    });
  const values = codes.every((code) => can(a, ledgerView, { projectId: code })),
    columns = data.columns.filter(
      (c) => values || (c.type !== "money" && !c.values),
    ),
    hidden = data.columns.filter((c) => !columns.includes(c)).map((c) => c.key),
    keep = (row) =>
      Object.fromEntries(
        Object.entries(row).filter(([k]) => !hidden.includes(k)),
      );
  const result = {
    projectId: codes.length === 1 && projectId !== "all" ? codes[0] : projectId,
    name: storeId ? places.find((x) => x.id === storeId).name : null,
    columns: columns.map(({ values: _, ...c }) => c),
    rows: data.rows.map(keep),
    totals: keep(data.totals),
    notes: [
      data.notes,
      values && data.valueNotes,
      !data.rows.length && "No matching records",
    ]
      .filter(Boolean)
      .join(". "),
    single: null,
    signoff: null,
  };
  return {
    key,
    logKey: report.logKey,
    title: report.title,
    asOf: now,
    from: data.from ?? from,
    to: data.to ?? to,
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
ownReport("inv", storesReportData);
