import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempDisposableSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { checkWords } from "../scripts/words-check.mjs";

const term = { id: "file", en: "File", te: "ఫైల్", hi: "फ़ाइल" };
const valid = {
  en: "Save {name}",
  te: "{name} సేవ్ చేయండి",
  hi: "{name} सेव करें",
  state: "new",
};
function fixture({
  entry = valid,
  extra = {},
  code = "",
  terms = [term],
  rules = [],
  exceptions = [],
} = {}) {
  const dir = mkdtempDisposableSync(join(tmpdir(), "words-"));
  try {
    const put = (file, data) =>
      writeFileSync(
        join(dir.path, file),
        typeof data === "string" ? data : JSON.stringify(data),
      );
    const root = "src/shared/words/";
    mkdirSync(join(dir.path, root, "text"), { recursive: true });
    mkdirSync(join(dir.path, "docs/erp"), { recursive: true });
    put("docs/erp/WORDS_EXCEPTIONS.json", exceptions);
    put(root + "terms.json", terms);
    put(root + "avoid.json", { te: rules, hi: [] });
    put(root + "text/a.json", { "Save {name}": entry });
    put(root + "text/b.json", extra);
    put("src/Page.jsx", code);
    return checkWords(dir.path);
  } finally {
    dir.remove();
  }
}
test("valid translations and labels use the shared lookup", () => {
  assert.deepEqual(
    fixture({
      code: 'const x=<button title={say(lang,"File")}>{say(lang,"Save {name}",values)}</button>',
      extra: { File: { en: "File", term: "file" } },
    }).errors,
    [],
  );
});
for (const [reason, changes] of [
  ["missing te", { te: "" }],
  ["missing hi", { hi: undefined }],
  ["unchanged hi", { hi: valid.en }],
  ["unknown term", { term: "missing" }],
  ["wording beside term", { term: "file" }],
  ["listed word needs term", { en: "File" }],
  ["placeholders differ", { te: "సేవ్ చేయండి" }],
  ["non-ASCII digit", { hi: "{name} १" }],
  ["wrong script te", { te: "{name} नाम" }],
  ["wrong script hi", { hi: "{name} పేరు" }],
  ["use a comma", { te: "{name} మరియు పేరు" }],
  ["use polite wording", { hi: "{name} चुनो" }],
  ["use polite wording", { te: "{name} సేవ్ చేయి" }],
  ["missing dot", { hi: "{name} फाइल" }],
])
  test("reject " + reason + " " + JSON.stringify(changes), () => {
    const result = fixture({ entry: { ...valid, ...changes } });
    assert.ok(
      result.errors.some(
        (m) => m.includes("a.json [Save {name}]") && m.includes(reason),
      ),
      result.errors.join("\n"),
    );
  });
test("reject duplicate keys, ids and conflicting meanings", () => {
  assert.match(
    fixture({ extra: { "Save {name}": valid } }).errors.join(),
    /duplicate key/,
  );
  assert.match(fixture({ terms: [term, term] }).errors.join(), /term id/);
  assert.match(
    fixture({
      extra: { another: { ...valid, te: "{name} మార్చండి" } },
    }).errors.join(),
    /conflicting wording/,
  );
});
test("avoid prefixes warn only for review rules", () => {
  const rules = [{ avoid: ["సేవ్"], look: true }];
  assert.equal(fixture({ rules }).warnings.length, 1);
  assert.equal(fixture({ rules }).errors.length, 0);
  rules[0].look = false;
  assert.match(fixture({ rules }).errors.join(), /avoid/);
});
test("parser detects English text, names and field hints and excludes comments", () => {
  const result = fixture({
    code: '// <div>Comment</div>\nconst x=<div title="Title" aria-label={"Label"} placeholder="Hint">Text</div>;const y="భాష";',
  });
  assert.equal(
    result.errors.filter((m) => m.includes("literal JSX")).length,
    4,
  );
  assert.match(result.errors.join(), /outside shared words/);
});
