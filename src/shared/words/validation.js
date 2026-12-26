import avoid from "./avoid.json" with { type: "json" };
const slots = (s) =>
  [...s.matchAll(/\{\w+\}/g)]
    .map((m) => m[0])
    .sort()
    .join();
export function checkWording(check, word, language, text, short, reason) {
  check(
    word && word.kind !== "never_translated",
    422,
    "Unknown or protected word",
  );
  check(
    ["te", "hi"].includes(language),
    422,
    "Only Telugu and Hindi can change",
  );
  check(
    typeof reason === "string" && reason.length <= 500,
    422,
    "Check the reason",
  );
  for (const value of [text, ...(short ? [short] : [])]) {
    check(
      typeof value === "string" && value.trim() && value.length <= 1000,
      422,
      "Enter wording",
    );
    check(
      !/[<>\p{Cc}]|(?:https?:|www\.|javascript:|\w+\.\w{2,}\b)/iu.test(value),
      422,
      "Use plain text without links",
    );
    check(
      slots(value) === slots(word.en) &&
        !/[{}]/.test(value.replace(/\{\w+\}/g, "")),
      422,
      "Keep the same placeholders " + slots(word.en),
    );
    check(!/(?![0-9])\p{Nd}/u.test(value), 422, "Use digits 0 to 9");
    const local =
      language === "te" ? /\p{Script=Telugu}/u : /\p{Script=Devanagari}/u;
    check(
      local.test(value) &&
        !(
          language === "te" ? /\p{Script=Devanagari}/u : /\p{Script=Telugu}/u
        ).test(value),
      422,
      "Use the selected language",
    );
    check(
      !/(?:^|\s)(?:చేయి|చెయ్యి|చూడు|करो|चुनो|देखो|भेजो)[.!।]?$/u.test(value),
      422,
      "Use polite wording",
    );
    for (const part of value.split(/[^\p{L}\p{M}]+/u)) {
      const rule = avoid[language].find((r) =>
        r.avoid.some((prefix) => part.startsWith(prefix)),
      );
      check(
        !rule || reason.trim(),
        422,
        "Avoid " + part + ". Explain the exception",
      );
    }
  }
}
