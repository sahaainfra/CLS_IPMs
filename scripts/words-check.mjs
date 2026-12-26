import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

function* files(dir) {
  if (!existsSync(dir)) return;
  for (const file of readdirSync(dir, { withFileTypes: true })) {
    if (["__tests__", "tests", "demo", "node_modules"].includes(file.name))
      continue;
    const path = join(dir, file.name);
    if (file.isDirectory()) yield* files(path);
    else if (file.isFile()) yield path;
  }
}
const slots = (text) =>
  [...String(text).matchAll(/\{(\w+)\}/g)]
    .map((m) => m[1])
    .sort()
    .join(",");
const forms = (text) =>
  typeof text === "string" ? [text] : [text?.one, text?.other];
const base = (s) => s?.normalize("NFD").replaceAll("\u093c", "");
export function checkWords(root = process.cwd()) {
  const folder = "src/shared/words/",
    errors = [],
    warnings = [];
  const read = (file) => readFileSync(join(root, file), "utf8");
  const exceptions = JSON.parse(read("docs/erp/WORDS_EXCEPTIONS.json"));
  const fail = (file, key, reason, warn = false) => {
    if (
      exceptions.some(
        (e) =>
          e.file === file &&
          e.key === key &&
          e.reason?.trim() &&
          e.rule === reason,
      )
    )
      return;
    (warn ? warnings : errors).push(file + " [" + key + "] " + reason);
  };
  const avoid = JSON.parse(read(folder + "avoid.json"));
  const termFile = folder + "terms.json";
  const terms = new Map(),
    english = new Set(),
    keys = new Map(),
    meanings = new Map(),
    dotted = new Map();
  const check = (file, key, x, owner) => {
    for (const lang of ["en", "te", "hi"]) {
      const full = forms(x[lang]),
        short = x[lang + "_short"];
      if (full.some((s) => typeof s !== "string" || !s.trim())) {
        fail(file, key, "missing " + lang);
        continue;
      }
      for (const s of [...full, ...(short ? [short] : [])]) {
        if (/(?![0-9])\p{Nd}/u.test(s)) fail(file, key, "non-ASCII digit");
        if (lang === "en") continue;
        if (x.kind !== "never_translated" && forms(x.en).includes(s))
          fail(file, key, "unchanged " + lang);
        if (slots(s) !== slots(forms(x.en)[0]))
          fail(file, key, "placeholders differ");
        if (
          (lang === "te"
            ? /\p{Script=Devanagari}/u
            : /\p{Script=Telugu}/u
          ).test(s)
        )
          fail(file, key, "wrong script " + lang);
        if (/(?:^|\s)మరియు(?:\s|$)/u.test(s)) fail(file, key, "use a comma");
        if (
          full.includes(s) &&
          /(?:^|\s)(?:చేయి|చెయ్యి|చూడు|करो|चुनो|देखो|भेजो)[.!।]?$/u.test(s)
        )
          fail(file, key, "use polite wording");
        for (const word of s.split(/[^\p{L}\p{M}]+/u)) {
          if (!word) continue;
          if (lang === "hi" && dotted.has(word))
            fail(file, key, "missing dot in " + word);
          for (const rule of avoid[lang]) {
            if (rule.avoid.some((a) => word.startsWith(a)))
              fail(file, key, "avoid " + word, rule.look);
          }
        }
      }
    }
    const meaning = JSON.stringify([x.en, owner]);
    const signature = JSON.stringify([x.te, x.hi, x.te_short, x.hi_short]);
    if (meanings.has(meaning) && meanings.get(meaning) !== signature)
      fail(file, key, "conflicting wording");
    meanings.set(meaning, signature);
  };
  const list = JSON.parse(read(termFile));
  for (const term of list)
    for (const word of (term.hi || "").split(/[^\p{L}\p{M}]+/u)) {
      if (base(word) !== word.normalize("NFD")) dotted.set(base(word), word);
    }
  for (const t of list) {
    if (!t.id || terms.has(t.id))
      fail(termFile, t.id, "duplicate or absent term id");
    terms.set(t.id, t);
    english.add(t.en);
    check(termFile, t.id, t, t.context || "");
  }
  for (const path of files(join(root, folder, "text"))) {
    if (!path.endsWith(".json")) continue;
    const file = relative(root, path),
      raw = read(file);
    const tree = ts.parseJsonText(file, raw);
    const data = JSON.parse(raw);
    for (const prop of tree.statements[0].expression.properties) {
      const key = prop.name.text,
        x = data[key];
      if (keys.has(key)) fail(file, key, "duplicate key in " + keys.get(key));
      keys.set(key, file);
      if (x.term) {
        if (!terms.has(x.term)) fail(file, key, "unknown term");
        if (
          ["te", "hi", "te_short", "hi_short"].some((l) => Object.hasOwn(x, l))
        )
          fail(file, key, "wording beside term");
        continue;
      }
      if (english.has(x.en)) fail(file, key, "listed word needs term");
      check(file, key, x, x.context || key.split("|")[1] || "");
    }
  }
  for (const path of files(join(root, "src"))) {
    const file = relative(root, path);
    if (
      file.startsWith(folder) ||
      !/\.(jsx?|tsx?|json|css|html)$/.test(file) ||
      /\.(spec|test)\./.test(file)
    )
      continue;
    const source = read(file);
    source.split("\n").forEach((line, i) => {
      if (/[\p{Script=Telugu}\p{Script=Devanagari}]/u.test(line))
        fail(file, "line " + (i + 1), "wording outside shared words");
    });
    if (!/\.[jt]sx$/.test(file)) continue;
    const tree = ts.createSourceFile(
      file,
      source,
      ts.ScriptTarget.Latest,
      true,
    );
    function visit(n) {
      const target =
        ts.isJsxAttribute(n) &&
        ["aria-label", "placeholder", "title"].includes(n.name.text);
      const value = target
        ? n.initializer
        : ts.isJsxText(n) ||
            (ts.isJsxExpression(n) && !ts.isJsxAttribute(n.parent))
          ? n
          : null;
      const lit = value && ts.isJsxExpression(value) ? value.expression : value;
      if (lit && (ts.isJsxText(lit) || ts.isStringLiteralLike(lit))) {
        const text = lit.text.trim();
        if (/[a-zA-Z]/.test(text))
          fail(
            file,
            text,
            "literal JSX at line " +
              (tree.getLineAndCharacterOfPosition(n.getStart()).line + 1),
          );
      }
      ts.forEachChild(n, visit);
    }
    visit(tree);
  }
  return {
    errors,
    warnings,
    exceptions: exceptions.length,
    terms: terms.size,
    texts: keys.size,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const { errors, warnings, ...counts } = checkWords();
  for (const msg of warnings) console.warn("Warning", msg);
  for (const msg of errors) console.error(msg);
  console.log({ ...counts, errors: errors.length, warnings: warnings.length });
  if (errors.length) process.exitCode = 1;
}
