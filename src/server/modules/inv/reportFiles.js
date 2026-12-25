import { createHash } from "node:crypto";
import {
  exceptionType,
  grnType,
  issueType,
  ledgerView,
} from "../../../shared/stores.js";
import { fullDate } from "../../../shared/longDate.js";
import { can } from "../../platform/authz/index.js";
import { reportPaper } from "../core/reportPaper.js";
import { check, valid } from "../eng/validators.js";
import { store, today } from "../updates/store.js";
import { printGrn } from "./grnPrint.js";
import { oneGrn } from "./grns.js";
import { itemCardFile } from "./itemCard.js";
import { printIssue } from "./issuePrint.js";
import { oneIssue, protocolOf } from "./issueRead.js";
import { storesReportData, listStoresReports } from "./reports.js";
import { quantity } from "./service.js";
// A Stores report as a file of the print kit. With `view=pages` it is the
// preview, and the download log stays as it was. A receipt, a slip and an item
// card have a paper of their own.
const text = (key, label, width = 18) => ({ key, label, width, type: "text" }),
  money = (key, label, width = 16) => ({ key, label, width, type: "money" });
const signers = (list) =>
  list
    .filter(([, name]) => name)
    .map((x) => x.join(" "))
    .join(". ");
const papers = {
  "grn-print": {
    pdf: printGrn,
    data(deps, actor, id) {
      const d = oneGrn(deps, actor, id);
      return {
        d,
        logKey: "inv-grn",
        title: "Goods receipt",
        types: [grnType, exceptionType],
        columns: [
          text("item", "Item", 28),
          text("delivered", "Delivered"),
          text("accepted", "Accepted"),
          text("short", "Short"),
          text("rejected", "Rejected"),
          text("quality", "Test", 20),
          money("rate", "Rate"),
          money("value", "Value"),
        ],
        rows: d.lines.map((l) => ({
          item: l.item,
          delivered: quantity(l.deliveredMilli) + " " + l.unit,
          accepted: quantity(l.acceptedMilli) + " " + l.unit,
          short: quantity(l.shortMilli) + " " + l.unit,
          rejected: quantity(l.rejectedMilli) + " " + l.unit,
          quality: l.quality ?? "Not posted",
          rate: l.ratePaise,
          value: l.valuePaise,
        })),
        notes: `${d.vendor}. ${d.store.name}. Received on ${fullDate(d.receivedOn)}. ${d.label}. ${d.photos.length} ${d.photos.length === 1 ? "photo" : "photos"} kept in the ERP. ${signers(
          [
            ["Received by", d.receivedBy],
            ["Checked by", d.checkedBy],
          ],
        )}`,
      };
    },
  },
  "issue-slip": {
    pdf: printIssue,
    data(deps, actor, id) {
      const d = oneIssue(deps, actor, id);
      return {
        d,
        logKey: "inv-issue",
        title: "Issue slip",
        types: [issueType],
        columns: [
          text("item", "Item", 28),
          text("store", "Store", 22),
          text("wbs", "WBS code"),
          text("quantity", "Quantity"),
          text("returned", "Returned"),
          money("rate", "Rate"),
          money("value", "Value"),
        ],
        rows: d.lines.map((l) => ({
          item: l.item,
          store: l.store,
          wbs: l.wbsCode,
          quantity: quantity(l.quantityMilli) + " " + l.unit,
          returned: quantity(l.returnedMilli) + " " + l.unit,
          rate: l.ratePaise,
          value: l.valuePaise,
        })),
        notes: `${d.kindLabel}: ${d.to.name}, ${d.to.who}. ${fullDate(d.issuedOn)}. ${d.label}. ${signers(
          [
            ["Issued by", d.issuedBy],
            ["Received by", d.acknowledgement?.name],
          ],
        )}`,
      };
    },
  },
};
function paperSheet(deps, actor, key, id, q) {
  const { d, types, columns, rows, notes, logKey, title } = papers[key].data(
      deps,
      actor,
      id,
    ),
    g = { deps, actor, s: store(deps, actor), projectId: d.project },
    values =
      can(actor, ledgerView, { projectId: d.project }) &&
      rows.every((r) => r.value !== null),
    // A paper that nobody had to approve names its people in its notes.
    docType = types.find((t) => protocolOf(g, t, d.id)),
    kept = columns.filter((c) => values || c.type !== "money");
  const result = {
    projectId: d.project,
    name: d.reference,
    columns: kept,
    rows: rows.map((r) =>
      Object.fromEntries(kept.map((c) => [c.key, r[c.key]])),
    ),
    totals: {
      item: rows.length + (rows.length === 1 ? " line" : " lines"),
      ...(values && { value: rows.reduce((n, r) => n + r.value, 0) }),
    },
    notes,
    single: docType ? { docType, docId: d.id } : null,
  };
  return reportPaper(
    deps,
    actor,
    {
      key,
      logKey,
      title,
      asOf: today(deps),
      ...result,
      digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
    },
    q,
  );
}
export async function storesReportFile(deps, actor, key, q = {}) {
  // Whoever may not run reports is told so before anything is read.
  const { reports } = listStoresReports(deps, actor),
    own = Object.hasOwn(papers, key);
  check(["xlsx", "pdf"].includes(q.format), 422, "Choose Excel or PDF");
  if (!own && key !== "item-card") {
    const data = storesReportData(deps, actor, key, q);
    // The box at the top of a paper is narrow. A long key is shorter there.
    const short = { "subcontractor-free-issue": "subcon-free-issue" }[key];
    return reportPaper(deps, actor, data, q, short);
  }
  check(
    reports.some((r) => r.key === key),
    403,
    "Report access denied",
  );
  if (key === "item-card") return itemCardFile(deps, actor, q);
  check(valid(q.id), 422, "Choose one document");
  return q.format === "pdf"
    ? papers[key].pdf(deps, actor, q.id, q)
    : paperSheet(deps, actor, key, q.id, q);
}
