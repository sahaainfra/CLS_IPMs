import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actor, db } from "./helpers/catchup.js";
import {
  all,
  decide,
  inside,
  itemRow,
  key,
  lake,
  moment,
  photo,
  postIt,
  receive,
  refuses,
  row,
  storeId,
  vendorId,
} from "./helpers/receipts.js";
import { noOrderStart, oneGrn } from "../src/server/modules/inv/grns.js";
import { expiredLots } from "../src/server/modules/inv/uses.js";
import { requestItem } from "../src/server/modules/mdm/items.js";
import { factsOf } from "../src/server/modules/mdm/itemFacts.js";
import { readPage, writePage } from "../src/server/modules/mdm/pages.js";
import { unitsOf } from "../src/server/modules/mdm/units.js";
import { store } from "../src/server/modules/updates/store.js";
import { revisions } from "../src/server/platform/revisions/index.js";
const now = moment("2026-12-18T06:00Z"),
  scrap = "TMT cut pieces";
const category = () =>
  row(
    "SELECT id FROM mdm_catalog WHERE page='categories' AND state='APPROVED' AND project_id=? AND code='CEM'",
    lake,
  ).id;
// A new cement is asked for, and the steward of its category approves it.
function approved(more = {}) {
  const { id } = requestItem(now, actor("gopal.r"), {
    projectId: lake,
    categoryId: category(),
    name: "Cement PSC white 25 kg",
    itemType: "Material",
    unit: "KG",
    hsn: "2523",
    gst: "GST18",
    attributes: {
      Grade: { value: "43", unit: "" },
      "Pack size": { value: "25", unit: "KG" },
    },
    conversions: [{ unit: "BAG", factor: "25" }],
    shelfLife: "90",
    reason: "Tile joints of Tower A",
    acknowledgeDuplicates: true,
    ...more,
  });
  decide(now, "padma.l", "MDM_CHANGE", id);
  const itemId = row("SELECT item_id i FROM mdm_item_specs WHERE id=?", id).i;
  return row("SELECT * FROM mdm_items WHERE id=?", itemId);
}
const s = store(now, actor("naresh.p"));
const came = (item, madeOn, deps = now) => {
  const { id } = receive(deps, "naresh.p", {
    storeId: storeId("LVR-MS"),
    withoutOrder: true,
    kind: "PO_TO_COME",
    vendorId: vendorId("GCA"),
    lines: [
      { itemCode: item.code, deliveredMilli: 500000, madeOn, wbsCode: "LVR-A.01" },
    ],
  });
  photo(deps, "naresh.p", id);
  postIt(deps, "naresh.p", id);
  return id;
};
const change = (item, fields, more = {}) => {
  const page = readPage(now, actor("padma.l"), "items", {
    projectId: lake,
    id: item.id,
  }, true);
  return writePage(
    now,
    actor("padma.l"),
    "items",
    {
      projectId: lake,
      id: item.id,
      version: page.version,
      fields: { ...page.fields, ...fields },
      reasonType: "CORRECTION",
      reason: "The maker prints another shelf life",
      ...more,
    },
    "edit",
  );
};
const send = (r) =>
  writePage(
    now,
    actor("padma.l"),
    "items",
    { projectId: lake, id: r.id, version: r.version },
    "submit",
  );
const agree = (r) => {
  decide(now, "lakshmi.v", "MDM_CHANGE", r.id);
  decide(now, "suresh.b", "MDM_CHANGE", r.id);
};
test("an approved item brings its shelf life, stock unit and other units to Stores", () =>
  inside(() => {
    const item = approved({ scrapItem: itemRow(scrap)?.code ?? "" });
    assert.deepEqual(factsOf(s, item.id), {
      stockUnit: "KG",
      otherUnits: "BAG = 25",
      shelfLife: "90",
      scrapItem: itemRow(scrap)?.code ?? "",
    });
    // The receipt without an order offers it, and asks for the date.
    assert.ok(
      noOrderStart(now, actor("naresh.p"), { projectId: lake }).items.some(
        (i) => i.code === item.code && i.unit === "KG" && i.shelfLifeDays === 90,
      ),
    );
    refuses(() => came(item), 422, /Enter the manufacture date/);
    const id = came(item, "2026-12-01"),
      [line] = oneGrn(now, actor("ramesh.p"), id).lines;
    assert.equal(
      row("SELECT made_on d FROM inv_lots WHERE source_id=?", line.id).d,
      "2026-12-01",
    );
    const old = (day) =>
      expiredLots(s, storeId("LVR-MS"), item.id, day).length;
    assert.deepEqual([old("2027-02-28"), old("2027-03-02")], [0, 1]);
  }));
test("an item that is not kept in stock gets no stock unit", () =>
  inside(() => {
    const item = approved({ stock: false, shelfLife: "", conversions: [] });
    assert.deepEqual(factsOf(s, item.id), {
      stockUnit: "",
      otherUnits: "",
      shelfLife: "",
      scrapItem: "",
    });
  }));
test("the facts change through the approval of Finance, and not before it", () =>
  inside(() => {
    const item = approved(),
      open = change(item, { shelfLife: "60", otherUnits: "BAG = 24.5" });
    send(open);
    decide(now, "lakshmi.v", "MDM_CHANGE", open.id);
    assert.equal(factsOf(s, item.id).shelfLife, "90");
    decide(now, "suresh.b", "MDM_CHANGE", open.id);
    assert.deepEqual(factsOf(s, item.id), {
      stockUnit: "KG",
      otherUnits: "BAG = 24.5",
      shelfLife: "60",
      scrapItem: "",
    });
    // The page shows what is in force, and the history both.
    const page = readPage(now, actor("padma.l"), "items", {
      projectId: lake,
      id: item.id,
    }, true);
    assert.equal(page.fields.shelfLife, "60");
    assert.equal(page.specification.shelfLife, undefined);
    const history = revisions(now).history(actor("padma.l"), {
      entityType: "MDM_CHANGE",
      entityKey: page.history[0].entityKey,
    });
    assert.equal(history.length, 2);
    assert.deepEqual(
      all(
        "SELECT factor_micro f,replaced_on IS NULL now FROM mdm_item_units WHERE item_id=? ORDER BY f",
        item.id,
      ),
      [
        { f: 24500000, now: 1 },
        { f: 25000000, now: 0 },
      ],
    );
  }));
test("a change that does not name them leaves them as they are", () =>
  inside(() => {
    const item = approved(),
      page = readPage(now, actor("padma.l"), "items", {
        projectId: lake,
        id: item.id,
      }, true),
      { name, category, unit, hsn, gst } = page.fields,
      open = writePage(
        now,
        actor("padma.l"),
        "items",
        {
          projectId: lake,
          id: item.id,
          version: page.version,
          fields: { name: name + " new", category, unit, hsn, gst },
          reasonType: "CORRECTION",
          reason: "The name of the maker changed",
        },
        "edit",
      );
    send(open);
    agree(open);
    assert.equal(factsOf(s, item.id).shelfLife, "90");
    assert.equal(unitsOf(s, item.id).length, 1);
  }));
test("the stock unit stays once Stores has moves, and wrong facts are refused", () =>
  inside(() => {
    const item = approved();
    for (const [fields, word] of [
      [{ stockUnit: "XYZ" }, /approved stock unit/],
      [{ otherUnits: "BAG 25" }, /like bag = 0.05/],
      [{ otherUnits: "BAG = 0" }, /like bag = 0.05/],
      [{ otherUnits: "KG = 2" }, /without the stock unit/],
      [{ otherUnits: "BAG = 25\nBAG = 26" }, /different approved units/],
      [{ otherUnits: "ROLL = 25" }, /different approved units/],
      [{ shelfLife: "9.5" }, /whole days/],
      [{ scrapItem: item.code }, /another item/],
      [{ scrapItem: "NOT-1" }, /another item/],
    ])
      refuses(() => change(item, fields), 422, word);
    const early = change(item, { stockUnit: "BAG", otherUnits: "" });
    send(early);
    decide(now, "lakshmi.v", "MDM_CHANGE", early.id);
    came(item, "2026-12-01");
    // Material came in while the change waited.
    refuses(
      () => decide(now, "suresh.b", "MDM_CHANGE", early.id),
      409,
      /moves of this item in KG/,
    );
  }));
test("the scrap item of the page is used when cut pieces come back", () =>
  inside(() => {
    const pieces = row(
        "SELECT i.code FROM mdm_item_profiles p JOIN mdm_items i ON i.id=p.scrap_item_id WHERE i.project_id=? LIMIT 1",
        lake,
      ).code,
      item = approved({ scrapItem: pieces });
    assert.equal(factsOf(s, item.id).scrapItem, pieces);
    refuses(
      () => approved({ name: "Other cement white", scrapItem: "NOT-1" }),
      422,
      /another item/,
    );
  }));
test("items approved before are filled once from their request", () =>
  inside(() => {
    const item = approved(),
      kept = approved({ name: "Grout cement grey 25 kg", shelfLife: "30" }),
      clear = (id) => {
        db.prepare("DELETE FROM mdm_item_units WHERE item_id=?").run(id);
        db.prepare(
          "UPDATE mdm_item_profiles SET stock_unit=NULL,shelf_life_days=NULL WHERE id=?",
        ).run(id);
      },
      sql = readFileSync(
        new URL(
          "../migrations/20261228171000_mdm_item_units.up.sql",
          import.meta.url,
        ),
        "utf8",
      ),
      fill = () => {
        for (const part of sql.split(";"))
          if (/^\s*(--.*\n\s*)*(UPDATE|INSERT)/.test(part)) db.exec(part);
        return db.prepare("SELECT total_changes() n").get().n;
      };
    clear(item.id);
    clear(kept.id);
    // A value that is there is never replaced, and a stock unit that differs
    // from the request gets no factor.
    db.prepare(
      "UPDATE mdm_item_profiles SET stock_unit='BAG',shelf_life_days=45 WHERE id=?",
    ).run(kept.id);
    const first = fill();
    assert.deepEqual(factsOf(s, item.id), {
      stockUnit: "KG",
      otherUnits: "BAG = 25",
      shelfLife: "90",
      scrapItem: "",
    });
    assert.deepEqual(factsOf(s, kept.id), {
      stockUnit: "BAG",
      otherUnits: "",
      shelfLife: "45",
      scrapItem: "",
    });
    assert.equal(fill(), first);
    assert.ok(key());
  }));
