import test from "node:test";
import assert from "node:assert/strict";
import { amountInWords, inr, qty } from "../src/shared/print/format.js";
test("amounts in words use crore, lakh and thousand, with paise", () => {
  for (const [paise, words] of [
    [0, "zero"],
    [100, "one"],
    [10000, "one hundred"],
    [10000000, "one lakh"],
    [
      466713600,
      "forty-six lakh sixty-seven thousand one hundred and thirty-six",
    ],
    [1000000001, "one crore and paise one"],
  ])
    assert.equal(amountInWords(paise), "Rupees " + words + " only");
});
test("money and quantity in Indian grouping", () => {
  assert.equal(inr(466713600), "46,67,136.00");
  assert.equal(inr(-1000000001), "-1,00,00,000.01");
  assert.equal(qty(12800000), "12,800.000");
});
