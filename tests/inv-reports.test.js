import baseline from "../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };
import test from "node:test";
import assert from "node:assert/strict";
import { actor, login } from "./helpers/catchup.js";
import {
  awaited,
  bridge,
  inside,
  itemRow,
  lake,
  moment,
  refuses,
  row,
  storeId,
  use,
} from "./helpers/receipts.js";
import { itemCard } from "../src/server/modules/inv/itemCard.js";
import { storesReportFile } from "../src/server/modules/inv/reportFiles.js";
import {
  listStoresReports,
  storesReportData,
} from "../src/server/modules/inv/reports.js";
import { storesReports } from "../src/shared/storesReports.js";
const now = moment("2026-12-18T06:00Z"),
  mahesh = actor("mahesh.r"),
  period = { from: "2026-12-01", to: "2026-12-18" };
const run = (reportKey, q = {}, who = mahesh) =>
  storesReportData(now, who, reportKey, { ...period, ...q });
const idOf = (table, reference) =>
  row(`SELECT id FROM ${table} WHERE reference=?`, reference).id;
const asked = (r) =>
  ({
    "grn-print": { id: idOf("inv_grns", "GRN-0002") },
    "issue-slip": { id: idOf("inv_issue_slips", "ISS-0001") },
    "item-card": {
      storeId: storeId("LVR-YD"),
      itemId: itemRow("20 mm aggregate").id,
    },
  })[r.key] ?? {};
const downloads = () =>
  row("SELECT count(*) AS n FROM core_report_signoffs WHERE deleted_at IS NULL")
    .n;
test("the 22 reports are in their five groups", () => {
  assert.equal(storesReports.length, 22);
  assert.equal(listStoresReports(now, mahesh).reports.length, 22);
  assert.equal(new Set(storesReports.map((r) => r.logKey)).size, 22);
});
test("each report makes an Excel file and a PDF, and the last download shows", async () => {
  const api = await login("ramesh.p");
  for (const r of storesReports) {
    const q = new URLSearchParams({ projectId: lake, ...period, ...asked(r) }),
      path = "inv/reports/" + r.key + "?" + q + "&format=";
    const pdf = await api(path + "pdf"),
      { bytes } = await storesReportFile(now, actor("ramesh.p"), r.key, {
        ...Object.fromEntries(q),
        format: "xlsx",
      });
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF", r.key);
    assert.equal(bytes.subarray(0, 2).toString(), "PK", r.key);
    const pages = await api(path + "pdf&view=pages");
    assert.ok(pages.pages.length, r.key);
    assert.equal(pages.faults, 0, r.key);
  }
  const { reports } = await api("inv/reports");
  assert.equal(reports.length, 22);
  assert.ok(reports.every((r) => r.last?.name === "Ramesh P"));
});
test("a preview writes nothing, a file writes one row of the download log", async () => {
  const before = downloads(),
    file = (more) =>
      storesReportFile(now, mahesh, "stock-summary", {
        projectId: lake,
        ...more,
      });
  await file({ format: "pdf", view: "pages" });
  assert.equal(downloads(), before);
  await file({ format: "xlsx" });
  assert.equal(downloads(), before + 1);
  const admin = await login("sridhar.v"),
    log = await admin("core/report-downloads?reportKey=inv-stock-summary");
  assert.match(JSON.stringify(log), /Mahesh R/);
});
test("a list signed from its own page keeps to its figures", async () => {
  const api = await login("ramesh.p"),
    q = new URLSearchParams({ projectId: lake, ...period }),
    r = await api("inv/reports/stock-movement?" + q);
  const body = {
    reportKey: r.logKey,
    projectId: lake,
    period: r.asOf,
    filters: { digest: r.digest, ...period },
    fileName: `${r.logKey}-2026-12-18-${lake}.xlsx`,
    rowCount: r.rows.length,
  };
  const { signOff } = await api("core/report-signoffs", "POST", body);
  assert.deepEqual(
    signOff.map((x) => x.name),
    ["Ramesh P", "", ""],
  );
  const changed = { ...body, filters: { ...body.filters, digest: "x" } };
  await api("core/report-signoffs", "POST", changed, 409);
});
test("the movement of the period is the one of the demo, to the paisa", () => {
  const at = (projectId) => run("stock-movement", { projectId }).totals;
  assert.deepEqual(at(lake), {
    item: "6 lines",
    openingValue: 586929900,
    inValue: 80649000,
    outValue: 477030000,
    closingValue: 190548900,
  });
  const nh = at(bridge);
  assert.equal(nh.openingValue, 401080000);
  assert.equal(nh.closingValue, 174535200);
  assert.equal(nh.outValue, 202344800 + 24200000);
});
test("closing of the movement is the stock, and the card of each item", () => {
  const { rows, totals } = run("stock-movement"),
    now_ = row(
      "SELECT count(*) AS n,sum(value_paise) AS v FROM inv_stock WHERE quantity_milli>0 AND deleted_at IS NULL",
    );
  assert.equal(totals.closingValue, now_.v);
  assert.equal(run("stock-summary").totals.value, now_.v);
  const aggregate = rows.find((r) => r.item === "20 mm aggregate"),
    card = itemCard(now, mahesh, {
      storeId: storeId("LVR-YD"),
      itemId: itemRow("20 mm aggregate").id,
      ...period,
    });
  assert.equal(aggregate.closingValue, card.closing.valuePaise);
  assert.equal(aggregate.inValue, card.totals.inPaise);
  assert.equal(aggregate.outValue, card.totals.outPaise);
});
test("issues by work agree with the stock ledger and the budget", () => {
  const { rows, totals } = run("issues-by-wbs"),
    moved = row(
      "SELECT sum(value_paise) AS v FROM inv_stock_moves WHERE doc_type='INV_ISSUE' AND out_milli>0",
    );
  assert.equal(totals.value, moved.v);
  const steel = rows.find((r) => r.project === bridge && r.wbs === "NH44-B.02");
  assert.equal(steel.quantity, "9.400 MT");
  assert.equal(steel.budget, "230.400 MT");
  assert.equal(steel.share, "4.08 %");
});
test("the plant, the count and the transfer are the ones of the demo", () => {
  assert.equal(
    run("plant-issues", { projectId: lake, to: "2026-12-17" }).notes,
    "Cement OPC 53 grade 318.000 t. 20 mm aggregate 548.000 m³. M-sand 176.000 m³",
  );
  const [difference] = run("count-differences", { projectId: lake }).rows;
  assert.equal(difference.reference, "ADJ-0001");
  assert.equal(difference.difference, "−6.400 m³");
  assert.equal(difference.value, 928000);
  assert.match(difference.status, /Ramesh P/);
  const [road] = run("transfers").rows;
  assert.equal(road.road, "40.000 t");
  assert.equal(road.received, "");
  const last = run("diesel-issues", { projectId: bridge }).rows.at(-1);
  assert.deepEqual([last.log, last.match], ["180.000 L", "Matched"]);
});
test("used beside allowed has a word, and none without a standard", () => {
  const { rows } = run("material-reconciliation", { projectId: lake }),
    cement = rows.find((r) => r.item === "Cement OPC 53 grade"),
    steel = rows.find((r) => r.item.startsWith("TMT"));
  assert.deepEqual(
    [cement.used, cement.should, cement.limit, cement.word],
    ["318.000 t", "65.100 t", "2.50 %", "Over limit"],
  );
  assert.deepEqual(
    [steel.used, steel.should, steel.limit, steel.word],
    ["26.800 MT", "—", "3 %", "Needs progress quantities"],
  );
});
test("material without an order and without a test report is listed", () => {
  inside(() => {
    const morning = moment("2026-12-18T05:00Z"),
      made = awaited(morning, {
        orderedBy: row("SELECT id FROM iam_users WHERE login='kiran.j'").id,
      });
    use(morning, "LVR-YD", "M-sand", 60000, "LVR-A.01");
    const report = run("received-without-po", { projectId: lake }),
      [r] = report.rows;
    assert.deepEqual(
      [r.reference, r.item, r.quantity, r.used, r.order, r.closed],
      [made.reference, "M-sand", "100.000 m³", "60.000 m³", "None", ""],
    );
    assert.match(report.notes, /By supplier: Sai Krishna Aggregates ₹/);
    assert.match(report.notes, /By who ordered: Kiran J/);
    const [used] = run("no-test-report", { projectId: lake }).rows;
    assert.equal(used, undefined);
  });
});
test("quantities without values for whoever may not see values", () => {
  const ramesh = actor("ramesh.p"),
    right = "inv.ledger.view",
    roles = baseline[right];
  baseline[right] = roles.filter((r) => r !== "PM");
  try {
    const { reports } = listStoresReports(now, ramesh);
    assert.ok(reports.length < 22);
    assert.ok(!reports.some((r) => r.key === "stock-summary"));
    refuses(() => run("stock-summary", {}, ramesh), 403, /denied/);
    const issues = run("issue-register", {}, ramesh);
    assert.ok(issues.rows.length);
    assert.doesNotMatch(JSON.stringify(issues), /"value"|₹|"money"/);
    const { columns } = run("received-without-po", {}, ramesh);
    assert.ok(!columns.some((c) => ["bill", "value"].includes(c.key)));
  } finally {
    baseline[right] = roles;
  }
  // A Site Engineer runs no report.
  refuses(() => listStoresReports(now, actor("kiran.j")), 403, /denied/);
});
test("a person without the right and a wrong question are refused", async () => {
  const api = await login("kavitha.n");
  await api("inv/reports", "GET", undefined, 403);
  for (const r of storesReports)
    await api("inv/reports/" + r.key + "?format=pdf", "GET", undefined, 403);
  const ramesh = await login("ramesh.p"),
    ask = (path, status) =>
      ramesh("inv/reports/" + path, "GET", undefined, status);
  await ask("stock-summary?projectId=NH44-B", 403);
  await ask("stock-movement?from=2026-12-18&to=2026-12-01", 422);
  await ask("nothing", 404);
  await ask("stock-summary?format=doc", 422);
  await ask("grn-print?format=pdf", 422);
  await ask("stock-summary?storeId=" + storeId("NH44-MS"), 403);
});
test("one document carries the names of its approval", async () => {
  const pages = await storesReportFile(now, mahesh, "grn-print", {
    id: idOf("inv_grns", "GRN-0002"),
    format: "pdf",
    view: "pages",
  });
  const words = pages.pages
    .flatMap((p) => p.ops)
    .filter((o) => o.t === "text")
    .map((o) => o.s)
    .join(" ");
  assert.match(words, /Naresh P/);
  // Its photos are on the paper, small.
  const shown = pages.pages
    .flatMap((p) => p.ops)
    .filter((o) => o.t === "image" && o.name.startsWith("photo"));
  assert.ok(shown.length >= 1, "no photo");
  assert.ok(shown.every((o) => pages.images[o.name]));
});
