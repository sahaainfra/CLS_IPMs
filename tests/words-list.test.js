import assert from "node:assert/strict";
import test from "node:test";
import terms from "../src/shared/words/terms.json" with { type: "json" };
import avoid from "../src/shared/words/avoid.json" with { type: "json" };
import { say, texts, languages } from "../src/shared/words/say.js";
import { money, shortMoney, day } from "../src/shared/words/format.js";

test("each term has a unique ID and both wordings respect the avoid list", () => {
  const ids = new Set(terms.map((t) => t.id));
  assert.equal(ids.size, terms.length);
  for (const entry of texts.values())
    if (entry.term) assert.ok(ids.has(entry.term));
  for (const t of terms) {
    assert.ok(t.en && t.te && t.hi);
    for (const lang of ["te", "hi"]) {
      for (const rule of avoid[lang].filter((r) => !r.look)) {
        for (const word of t[lang].split(/\s+/))
          assert.ok(
            !rule.avoid.some((a) => word.startsWith(a)),
            t.id + " " + word,
          );
      }
    }
  }
});
test("sense, short text, values and missing English fallback", () => {
  assert.equal(say("hi", "Open|button"), "खोलें");
  assert.equal(say("te", "Open|status"), "ఇంకా ఉంది");
  assert.equal(say("hi", "Save", {}, { short: true }), "सेव");
  assert.equal(
    say("te", "Waiting with {name}", { name: "Ramesh P" }),
    "Ramesh P దగ్గర ఉంది",
  );
  assert.equal(say("hi", "Unknown {number}|label", { number: 0 }), "Unknown 0");
});
test("zero, one and two use the locale's plural rules", () => {
  const expected = [
    ["0 days", "1 day", "2 days"],
    ["0 రోజులు", "1 రోజు", "2 రోజులు"],
    ["0 दिन", "1 दिन", "2 दिन"],
  ];
  languages.forEach((l, i) =>
    assert.deepEqual(
      [0, 1, 2].map((count) => say(l, "{count} days", { count })),
      expected[i],
    ),
  );
});
test("India dates, digits and lakh and crore scales", () => {
  for (const l of languages)
    assert.equal(money(1234567800, l), "₹1,23,45,678.00");
  assert.deepEqual(
    languages.map((l) => day("2026-12-17T18:31:00Z", l)),
    ["18 Dec 2026", "18 డిసెంబర్ 2026", "18 दिसंबर 2026"],
  );
  assert.equal(shortMoney(123456700, "te"), "₹12.35 లక్షలు");
  assert.equal(shortMoney(123456700, "hi"), "₹12.35 लाख");
  assert.equal(shortMoney(4500000000, "te"), "₹4.5 కోట్లు");
  assert.equal(shortMoney(4500000000, "hi"), "₹4.5 करोड़");
});
