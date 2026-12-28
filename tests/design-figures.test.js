import test from "node:test";
import assert from "node:assert/strict";
import { createElement as h, Fragment } from "react";
import {
  figureColumns,
  isFigure,
  plainWords,
} from "../src/client/platform/workdesk/figures.js";

test("amounts, quantities and shares are figures", () => {
  for (const value of [
    12,
    "0",
    "1,234",
    "₹14,55,400.00",
    "-₹2,000.00",
    "− 12.5 m³",
    "83.3%",
    "10 %",
    "45 days",
    "₹62.10 / kg",
    "12.500 t",
    "₹148 Cr",
  ])
    assert.equal(isFigure(value), true, String(value));
});
test("codes, years, dates and words are not figures", () => {
  for (const value of [
    "2523",
    "2026-27",
    "28 Dec 2026",
    "28 Dec",
    "LVR-A.03.004",
    "WO-0005",
    "Not quoted",
    "12 to 15",
    null,
    "",
  ])
    assert.equal(isFigure(value), false, String(value));
});
test("a second line under the figure does not hide it", () => {
  const cell = h(Fragment, null, "12 t", h("small", null, "₹500 of budget"));
  assert.equal(isFigure(cell), true);
  assert.equal(plainWords(h("b", null, "RA-1", " · ", h("i", null, "v2"))), "RA-1 · v2");
});
test("a column is numeric when most of its filled cells are", () => {
  assert.deepEqual(
    figureColumns([
      ["Cement", "12 t", "—", "2523"],
      ["Steel", "—", "", "7214"],
      ["Sand", "4 m³", "₹40.00", "2505"],
    ]),
    [false, true, true, false],
  );
  assert.deepEqual(figureColumns([]), []);
});
