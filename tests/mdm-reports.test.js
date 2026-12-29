import test from "node:test";
import assert from "node:assert/strict";
import { login, db } from "./helpers/catchup.js";
import { advance } from "./helpers/auth.js";
import { PDFDocument } from "pdf-lib";
import { splitGst } from "../src/client/platform/tax/gst.js";
import { mdmReports } from "../src/shared/mdmReports.js";
import { toXlsx } from "../src/client/platform/print/toXlsx.js";
import { spawnSync } from "node:child_process";
const p = "LVR-A";
test("category history, counts, immutable issued prefix, access and size of QR PDFs", async () => {
  const get = await login("gopal.r"),
    denied = await login("kiran.j"),
    pm = await login("ramesh.p");
  const root = "mdm/item-categories";
  const data = await get(root + "?withCounts=true&projectId=" + p);
  const c = data.rows.find((x) => x.code === "CEM");
  assert.deepEqual(c.lastCodes, ["CEM-00019", "CEM-00004"]);
  assert.equal(c.count, 2);
  const url = root + "/" + c.id + "/history",
    log = await get(url);
  assert.ok(log.rows.length >= 3 && log.rows.every((x) => x.at && x.who));
  const row = await get("mdm/pages/categories/record?id=" + c.id);
  const edit = {
    ...row,
    reason: "Change the prefix",
    reasonType: "CORRECTION",
    fields: { ...row.fields, code: "CC" },
  };
  await get("mdm/pages/categories", "PUT", edit, 409);
  await pm("mdm/pages/categories", "PUT", edit, 403);
  await get(root + "?withCounts=yes", "GET", undefined, 422);
  await get(url + "?projectId=NH44-B", "GET", undefined, 404);
  const label = "mdm/items/CLS:CEM-00019/label.pdf",
    size = "mdm/label-settings";
  for (const path of [root, url, label, size])
    await denied(path, "GET", undefined, 403);
  const dim = async () =>
    (await PDFDocument.load(await get(label))).getPage(0).getSize();
  const first = await dim();
  assert.equal(Math.round((first.width * 25.4) / 72), 50);
  assert.equal(Math.round((first.height * 25.4) / 72), 25);
  assert.equal((await get(size)).key, "mdm.label.size");
  const b = { version: 0, width: 65, height: 38 };
  await pm(size, "PUT", b, 403);
  await get(size, "PUT", { ...b, width: 3 }, 422);
  await get(size, "PUT", b);
  assert.equal(Math.round(((await dim()).width * 25.4) / 72), 65);
  await get(label + "?projectId=NH44-B", "GET", undefined, 404);
});
test("dated lookups, automatic GST, override, closed-code refusal and supplier split", async () => {
  advance(16 * 60 * 1000);
  const get = await login("gopal.r"),
    pm = await login("ramesh.p"),
    no = await login("kiran.j");
  const path = "mdm/tax/gst?",
    gst = "mdm/items/CLS:CEM-00019/gst?date=";
  for (const [day, code] of [
    ["2025-09-21", "GST28"],
    ["2025-09-22", "GST18"],
  ]) {
    assert.equal((await get(path + "hsn=2523&date=" + day)).code, code);
    assert.equal((await get(gst + day + "&supplierState=TS")).code, code);
  }
  assert.equal((await get(path + "code=GST18")).rate, 18);
  await get(path + "code=GST12", "GET", undefined, 404);
  await get(path + "hsn=2523&date=2026-02-29", "GET", undefined, 422);
  await pm(path + "code=GST18&projectId=NH44-B", "GET", undefined, 403);
  const tax = gst + "2026-12-01&supplierState=";
  const local = await get(tax + "Telangana"),
    other = await get(tax + "37");
  assert.deepEqual(
    [
      local.amount,
      local.cgst,
      local.sgst,
      local.igst,
      local.total,
      other.igst,
      other.total,
    ],
    [42000, 3780, 3780, 0, 49560, 7560, 49560],
  );
  await get(tax + "UNKNOWN", "GET", undefined, 422);
  await pm(tax + "TS", "GET", undefined, 403);
  for (const endpoint of [
    tax + "TS",
    path + "code=GST18",
    "mdm/tax/overview",
    "mdm/pages/states",
  ])
    await no(endpoint, "GET", undefined, 403);
  await get("mdm/tax/overview?date=999", "GET", undefined, 422);
  await pm("mdm/tax/overview?projectId=NH44-B", "GET", undefined, 403);
  await get(gst + "2025-09-22&projectId=NH44-B", "GET", undefined, 404);
  const overview = (await get("mdm/tax/overview?projectId=LVR-A"))[0];
  assert.equal(overview.rows.find((r) => r.code === "GST18").count, 4);
  assert.equal(overview.rows.filter((r) => r.closed).length, 2);
  const categoryId = (
    await get("mdm/pages/items?projectId=LVR-A")
  ).categories.find((r) => r.code === "CEM").id;
  const req = {
    projectId: p,
    categoryId,
    name: "New cement trial",
    itemType: "Material",
    unit: "KG",
    hsn: "2523",
    reason: "Test tax master",
    attributes: {
      Grade: { value: "53", unit: "" },
      "Pack size": { value: "50", unit: "KG" },
    },
    acknowledgeDuplicates: true,
  };
  for (const code of ["GST12", "GST28"])
    await get("mdm/items", "POST", { ...req, gst: code }, 422);
  const result = await get("mdm/items", "POST", req);
  assert.equal(
    (await get("mdm/pages/items/record?id=" + result.id)).fields.gst,
    "GST18",
  );
  const changed = await get("mdm/items", "POST", {
    ...req,
    name: "Another trial",
    gst: "GST5",
  });
  assert.equal(
    (await get("mdm/pages/items/record?id=" + changed.id)).fields.hsnDefault,
    "GST18",
  );
  const flag = db.prepare(
    "UPDATE core_feature_flags SET enabled=? WHERE flag='ff.mdm.p0602' AND scope='company'",
  );
  flag.run(0);
  try {
    await get(path + "hsn=2523", "GET", undefined, 404);
    await get("mdm/pages/states", "GET", undefined, 404);
  } finally {
    flag.run(1);
  }
});
test("integer paise split handles zero, 5%, 18%, interstate and an odd paise", () => {
  assert.deepEqual(splitGst(100, 0, true), {
    cgst: 0,
    sgst: 0,
    igst: 0,
    total: 100,
  });
  assert.deepEqual(splitGst(100, 5, true), {
    cgst: 3,
    sgst: 2,
    igst: 0,
    total: 105,
  });
  assert.deepEqual(splitGst(42000, 18, false), {
    cgst: 0,
    sgst: 0,
    igst: 7560,
    total: 49560,
  });
  assert.deepEqual(splitGst(10, 5, true), {
    cgst: 1,
    sgst: 0,
    igst: 0,
    total: 11,
  });
});
test("all item report groups, filters, role masking, totals, signed downloads and Excel content", async () => {
  advance(16 * 60 * 1000);
  const get = await login("gopal.r"),
    pm = await login("ramesh.p"),
    denied = await login("kiran.j");
  const admin = await login("sridhar.v");
  await denied("mdm/reports", "GET", undefined, 403);
  await pm("mdm/reports?projectId=NH44-B", "GET", undefined, 403);
  await get("mdm/reports?from=2025-03-01&to=2024-02-01", "GET", undefined, 422);
  await get("mdm/reports/invalid", "GET", undefined, 422);
  const summary = await get("mdm/reports");
  assert.equal(summary.tiles[0], 6420);
  assert.equal(summary.tiles[2], 14);
  assert.equal(summary.tiles[3], 23);
  assert.equal(
    summary.chart.reduce((n, r) => n + r.count, 0),
    6420,
  );
  const requests =
    8 +
    db.prepare("SELECT count(*) n FROM mdm_changes WHERE page='items'").get().n;
  // Every partner of the two projects with the three drawing consultants and the client at Bhopal, the test laboratory of Quality, and the nine changes of the demo.
  const totals = [6420, 8, requests, 23, 0, 8, 14, requests, 16, 12, 28, 9];
  for (const [i, r] of mdmReports.entries()) {
    const url = "mdm/" + r.path + "?report=" + r.key;
    await denied(url, "GET", undefined, 403);
    await pm(url + "&projectId=NH44-B", "GET", undefined, 403);
    await get(url + "&page=-1", "GET", undefined, 422);
    const data = await get(url);
    assert.equal(data.total, totals[i], r.key);
    const keyed = "mdm/reports/" + r.key;
    await denied(keyed, "GET", undefined, 403);
    assert.deepEqual((await get(keyed + "?size=1")).totals, data.totals);
    if (r.key === "items-by-category") assert.equal(data.totals.count, 6420);
    assert.ok(data.columns.length && data.totals.project === "Total");
  }
  await pm("mdm/duplicates", "GET", undefined, 403);
  await pm("mdm/partners/register", "GET", undefined, 403);
  await pm("mdm/items/register?projectId=NH44-B", "GET", undefined, 403);
  const rates = await pm("mdm/resource-rates");
  assert.ok(
    !rates.columns.some((c) => c.key === "rate") &&
      !rates.rows.some((r) => "rate" in r),
  );
  assert.equal((await get("mdm/items?status=INACTIVE")).total, 0);
  const sample = await get(
    "mdm/items/register?projectId=LVR-A&category=Electrical&size=4&page=2",
  );
  assert.equal(sample.total, 920);
  assert.equal(sample.rows.length, 4);
  for (const ext of ["xlsx", "pdf"]) {
    const b = {
      reportKey: "item-register",
      projectId: p,
      period: "2026-12",
      fileName: "item-register-2026-12-20-" + p + "." + ext,
      filters: { category: "Electrical" },
      rowCount: 920,
    };
    const url = "core/report-signoffs",
      key = crypto.randomUUID();
    await denied(url, "POST", b, 403);
    await get(url, "POST", { ...b, rowCount: 3 }, 409);
    const result = await get(url, "POST", b, 200, key);
    assert.equal((await get(url, "POST", b, 200, key)).id, result.id);
    assert.equal(
      db
        .prepare("SELECT count(*) n FROM core_report_signoffs WHERE id=?")
        .get(result.id).n,
      1,
    );
    assert.deepEqual(
      result.signOff.map((x) => x.designation),
      ["Storekeeper", "Procurement Manager", "Director"],
    );
    assert.deepEqual(
      result.signOff.map((x) => x.name),
      ["Gopal R", "", ""],
    );
    const logged = await admin("core/report-downloads?reportKey=item-register");
    assert.deepEqual(
      logged.filter((x) => x.id === result.id),
      [result],
    );
    assert.equal(
      db
        .prepare(
          "SELECT COUNT(*) n FROM core_audit WHERE entity='core_report_signoffs' AND record_id=?",
        )
        .get(result.id).n,
      1,
    );
    const book = toXlsx({
      ...result,
      ...sample,
      project: p,
      title: "Item register",
      filters: "Electrical",
    });
    const verify = spawnSync(
      "python",
      [
        "-c",
        `import zipfile,sys,io
sheet=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())).read('xl/worksheets/sheet1.xml')
assert all(x in sheet for x in [b'Total',b'Generated by',b'Approved by',b'Authorised by'])`,
      ],
      { input: Buffer.from(await book.arrayBuffer()) },
    );
    assert.equal(verify.status, 0, String(verify.stderr));
    if (ext === "xlsx") {
      const grouped = await get(
        "mdm/items/register?category=Plumbing&size=1000",
      );
      const workbook = toXlsx({
        ...result,
        ...grouped,
        project: "All",
        title: "Item register",
        filters: "Plumbing",
      });
      const sheets = spawnSync(
        "python",
        [
          "-c",
          `import sys,io,zipfile,xml.etree.ElementTree as E
z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))
totals=[]
for i in range(1,4):
 rows=E.fromstring(z.read('xl/worksheets/sheet%d.xml'%i)).findall('.//{*}row')
 total=' '.join(rows[-6].itertext())
 assert total=='Total '+str(len(rows)-10), total
 totals.append(total)
assert sorted(totals)==['Total 180','Total 610','Total 790']`,
        ],
        { input: Buffer.from(await workbook.arrayBuffer()) },
      );
      assert.equal(sheets.status, 0, String(sheets.stderr));
    }
  }
});
