import { say, texts } from "../../../words/say.js";
const templates = [
  // The longer sentence comes first: the shorter one fits it too.
  "change below {amount}, no negative margin",
  "change below {amount}",
  "below {amount}, no negative margin",
  "for a change from {amount}, or below cost",
  "for a change from {amount}",
  "from {amount}, or below cost",
  "from {amount}, and for a final bill",
  "Approved, payment on hold: {words}",
  "Beyond {words}",
  "below {amount}",
  "In the plan, within budget and below {amount}",
  "measured {amount}",
  "{amount} allocated",
  "when it is not in the plan, over the budget, or from {amount}",
  "for a cash purchase from {amount}",
  "for a free issue to a subcontractor from {amount}",
  "for damaged material from {amount}",
  "between projects, from {amount}",
  "when it does not come back, or from {amount}",
  "from {amount}",
  "{name} on leave: with {cover} as cover",
  "{cover} stands in for {holder} until {date}",
  "In place of {holder}",
  "{item} until {role} sends it again",
  "{item} until {role} sends it",
  "{item} until {role} approves",
  "{item} until {role} checks",
  "{item} until {role} signs",
  "{item} until {role} answers",
];
const patterns = templates.map((key) => ({
  key,
  names: [...key.matchAll(/\{(\w+)\}/g)].map((m) => m[1]),
  match: new RegExp("^" + key.replace(/\{\w+\}/g, "(.+)") + "$"),
}));
export const approvalText = (language) => {
  function label(key) {
    if (language === "en" || !key) return key;
    if (texts.has(key)) return say(language, key);
    for (const { key: template, names, match } of patterns) {
      const found = match.exec(key);
      if (!found) continue;
      const values = Object.fromEntries(
        names.map((name, i) => {
          const value = found[i + 1];
          if (name === "role")
            return [
              name,
              value.split(" or ").map(label).join(say(language, " or ")),
            ];
          return [name, name === "item" ? label(value) : value];
        }),
      );
      return say(language, template, values);
    }
    return say(language, key);
  }
  return label;
};
