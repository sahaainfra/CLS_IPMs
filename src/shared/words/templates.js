// Match fixed separators literally. A period or parenthesis is not a regex.
// Try the most specific sentences before general ones such as "Check {field}".
export function templates(keys) {
  const patterns = keys
    .filter((key) => key.includes("{"))
    .map((key) => {
      const names = Array.from(key.matchAll(/\{(\w+)\}/g), (m) => m[1]);
      const parts = key.split(/\{\w+\}/);
      return { key, names, parts };
    })
    .sort((a, b) => b.key.length - a.key.length);
  return (text) => {
    if (typeof text !== "string") return;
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
        if (i === names.length - 1) return { key, values };
      }
    }
    return undefined;
  };
}
