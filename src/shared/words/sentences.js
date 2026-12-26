import { say, texts } from "./say.js";

// Legacy APIs can return a complete sentence. Match only the module's
// templates and preserve names, codes and measurements exactly as received.
export function sentences(dictionary) {
  const patterns = Object.keys(dictionary)
    .filter((key) => key.includes("{"))
    .map((key) => {
      const names = Array.from(key.matchAll(/\{(\w+)\}/g), (m) => m[1]);
      const parts = key
        .split(/\{\w+\}/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      return { key, names, parts };
    })
    .sort((a, b) => b.key.length - a.key.length);
  return (lang, text) => {
    if (typeof text !== "string" || lang === "en") return text;
    if (texts.has(text)) return say(lang, text);
    for (const { key, names, parts } of patterns) {
      if (!text.startsWith(parts[0]) || !text.endsWith(parts.at(-1))) continue;
      let pos = parts[0].length;
      const values = {};
      for (const [i, name] of names.entries()) {
        const separator = parts[i + 1];
        const end =
          i === names.length - 1
            ? text.length - separator.length
            : text.indexOf(separator, pos);
        if (end < pos) break;
        values[name] = text.slice(pos, end);
        pos = end + separator.length;
        if (i === names.length - 1) return say(lang, key, values);
      }
    }
    return undefined;
  };
}
