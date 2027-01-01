import { fullDate } from "../../../shared/longDate.js";
import { day } from "../../../shared/words/format.js";
import { say } from "../../../shared/words/say.js";
import { sentences } from "../../../shared/words/sentences.js";
import dictionary from "../../../shared/words/text/fin.json" with { type: "json" };
const sentence = sentences(dictionary);
const keys = {
  Open: "Open|status",
  Loading: "Loading|page",
  Balance: "Balance|bank",
  Receipt: "Receipt|money",
  Day: "Day|count",
  Event: "Event|books",
  Coverage: "Coverage|rule",
  Covered: "Covered|rule",
  "Not covered": "Not covered|rule",
  "Not yet": "Not yet|step",
};
export const finText = (lang) => (key) => {
  if (lang === "en" || typeof key !== "string") return key;
  const count = /^(\d+) (waiting|heads)$/.exec(key);
  if (count) return count[1] + " " + say(lang, count[2]);
  if (key.startsWith("Blocked: ")) {
    const reason = key
      .slice(9)
      .split(", ")
      .map((part) => {
        const rule = /^(.+) is (required|not allowed) on (\d+)$/.exec(part);
        if (rule)
          return say(
            lang,
            rule[2] === "required"
              ? "{name} is required on {code}"
              : "{name} is not allowed on {code}",
            { name: say(lang, rule[1]), code: rule[3] },
          );
        const start = /^(\d+) starts on (\d{4}-\d\d-\d\d)$/.exec(part);
        if (start && Number.isFinite(Date.parse(start[2])))
          return say(lang, "{code} starts on {date}", {
            code: start[1],
            date: day(start[2], lang),
          });
        return part;
      })
      .join(", ");
    return say(lang, "Blocked: {reason}", { reason });
  }
  if (key.startsWith("Used by ") && key.includes(" budget line"))
    return key
      .slice(8)
      .split(" and ")
      .map(
        (line, i) =>
          sentence(
            lang,
            "Used by " +
              (i ? line.replace(/^(\d+) on /, "$1 budget lines on ") : line),
          ) ?? line,
      )
      .join(", ");
  return sentence(lang, keys[key] ?? key) ?? say(lang, key);
};
export { fullDate };
