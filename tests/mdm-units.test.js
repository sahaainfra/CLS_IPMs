import test from "node:test";
import assert from "node:assert/strict";
import { db, actor } from "./helpers/catchup.js";
import {
  all,
  inside,
  itemRow,
  lake,
  moment,
  row,
} from "./helpers/receipts.js";
import {
  convert,
  convertRate,
  factorFrom,
  factorOf,
  factorText,
  fromBaseUp,
  saveUnits,
  unitsOf,
} from "../src/server/modules/mdm/units.js";
import { store } from "../src/server/modules/updates/store.js";
const now = moment("2026-12-18T06:00Z"),
  s = store(now, actor("naresh.p")),
  cement = () => itemRow("Cement OPC 53 grade").id,
  sand = () => itemRow("M-sand").id;
test("a factor is an exact whole number of millionths", () => {
  for (const [text, micro] of [
    ["0.05", 50000],
    ["1", 1000000],
    ["0.000001", 1],
    ["35.314667", 35314667],
    ["1000", 1000000000],
  ]) {
    assert.equal(factorFrom(text), micro);
    assert.equal(factorText(micro), text);
  }
  for (const wrong of ["", "0", "-1", "0.0000001", "1e3", "abc", "0.0", null])
    assert.equal(factorFrom(wrong), null);
});
test("quantities and rates by the item's own factor, both ways", () => {
  assert.equal(factorOf(s, cement(), "bag"), 50000);
  assert.equal(factorOf(s, cement(), "T"), 1000000);
  assert.equal(convert(s, cement(), 3200000, "bag", "t"), 160000);
  assert.equal(convert(s, cement(), 160000, "t", "bag"), 3200000);
  assert.equal(convert(s, cement(), 1000, "t", "t"), 1000);
  assert.equal(convertRate(s, cement(), 30900, "bag", "t"), 618000);
  assert.equal(convertRate(s, cement(), 618000, "t", "bag"), 30900);
  // No factor, no figure.
  assert.equal(convert(s, cement(), 1000, "roll", "t"), null);
  assert.equal(convert(s, sand(), 1000, "bag", "m³"), null);
  assert.equal(convertRate(s, sand(), 1000, "bag", "m³"), null);
  // Rounded once, to the thousandth, and up where it has to be enough.
  assert.equal(convert(s, cement(), 33333, "bag", "t"), 1667);
  assert.equal(fromBaseUp(1, 300000), 4);
  assert.equal(fromBaseUp(150000, 50000), 3000000);
  // More than a floating point number holds exactly.
  assert.equal(
    convert(s, cement(), 9007199254740991, "bag", "t"),
    450359962737050,
  );
});
test("a factor that changes stays as history, and the same factor writes nothing", () =>
  inside(() => {
    const item = itemRow("Cement OPC 53 grade"),
      rows = () =>
        all(
          "SELECT unit,factor_micro,replaced_on FROM mdm_item_units WHERE item_id=? ORDER BY factor_micro",
          item.id,
        );
    const was = db.prepare("SELECT total_changes() n").get().n;
    saveUnits(now, s, item, [{ unit: "bag", factor: 50000 }]);
    assert.equal(db.prepare("SELECT total_changes() n").get().n, was);
    saveUnits(now, s, item, [
      { unit: "bag", factor: 40000 },
      { unit: "kg", factor: 1000 },
    ]);
    assert.deepEqual(rows(), [
      { unit: "kg", factor_micro: 1000, replaced_on: null },
      { unit: "bag", factor_micro: 40000, replaced_on: null },
      { unit: "bag", factor_micro: 50000, replaced_on: "2026-12-18" },
    ]);
    assert.equal(convert(s, item.id, 1000, "bag", "kg"), 40000);
    assert.throws(() =>
      s.save("mdm_item_units", {
        item_id: item.id,
        unit: "bag",
        factor_micro: 1,
      }),
    );
  }));
test("the demo gives the cement of Lakeview its bags once", () => {
  assert.deepEqual(
    unitsOf(s, cement()).map((u) => [u.unit, u.factor_micro]),
    [["bag", 50000]],
  );
  assert.equal(
    row(
      "SELECT count(*) n FROM mdm_item_units u JOIN mdm_items i ON i.id=u.item_id WHERE i.project_id<>? AND u.created_by<>'migration'",
      lake,
    ).n,
    0,
  );
});
