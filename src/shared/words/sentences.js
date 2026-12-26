import { templates } from "./templates.js";
import { say, texts } from "./say.js";

// Legacy APIs can return a complete sentence. Match only the module's
// templates and preserve names, codes and measurements exactly as received.
export function sentences(dictionary) {
  const match = templates(Object.keys(dictionary));
  return (lang, text) => {
    if (typeof text !== "string" || lang === "en") return text;
    if (texts.has(text)) return say(lang, text);
    const phrase = match(text);
    if (phrase) return say(lang, phrase.key, phrase.values);
  };
}
