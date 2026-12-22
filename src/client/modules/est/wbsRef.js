export function wbsRefFor(project, item) {
  const { section, code, estimateNumber, duplicate, position = 1 } = item;
  if (duplicate) return { code: null, word: "Check: same number twice" };
  const prefix =
    (project?.code || project || estimateNumber) +
    "." +
    String(section).padStart(2, "0");
  const word = project ? "" : "Temporary";
  if (item.wbs_code) return { code: item.wbs_code, word };
  if (!code) return { code: prefix, word };
  const m = /^(\d{1,2})\.(\d{1,3})(?:\.(\d{1,2})|([a-z]))?$/i.exec(code);
  const structured = m && Number(m[1]) === Number(section);
  // A section can receive more than 999 unstructured lines. Use valid
  // sub-item slots for overflow so that the project can accept each code.
  const extra = position - 1000;
  const index = structured
    ? m[2]
    : extra < 0
      ? position
      : 999 - Math.floor(extra / 99);
  const sub = structured
    ? m[3] || m[4]?.toLowerCase().charCodeAt(0) - 96
    : extra < 0
      ? 0
      : (extra % 99) + 1;
  return {
    code:
      prefix +
      "." +
      String(index).padStart(3, "0") +
      (sub ? "." + String(sub).padStart(2, "0") : ""),
    word: structured ? word : "Check",
  };
}
