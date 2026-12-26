import terms from "./terms.json" with { type: "json" };
import common from "./text/common.json" with { type: "json" };
import aliases from "./text/aliases.json" with { type: "json" };

export const languages = ["en", "te", "hi"];
export const texts = new Map(Object.entries({ ...common, ...aliases }));
const glossary = new Map(terms.map((term) => [term.id, term]));
const plurals = new Map(languages.map((l) => [l, new Intl.PluralRules(l)]));
const missing = new Set();

export function say(language, key, values = {}, { short = false } = {}) {
  const lang = languages.includes(language) ? language : "en";
  const entry = texts.get(key);
  if (
    !entry &&
    !missing.has(key) &&
    (import.meta.env?.DEV ||
      (typeof process !== "undefined" &&
        (process.env.NODE_ENV !== "production" ||
          process.env.NODE_TEST_CONTEXT)))
  ) {
    missing.add(key);
    console.warn("Missing translation", key);
  }
  const source = entry?.term ? glossary.get(entry.term) : entry;
  const english = entry?.en || String(key).split("|")[0];
  const text =
    lang === "en"
      ? english
      : (short && source?.[lang + "_short"]) || source?.[lang] || english;
  const phrase =
    typeof text === "string"
      ? text
      : text[plurals.get(lang).select(Number(values.count))] || text.other;
  return phrase.replace(/\{(\w+)\}/g, (token, name) =>
    Object.hasOwn(values, name) ? String(values[name]) : token,
  );
}
