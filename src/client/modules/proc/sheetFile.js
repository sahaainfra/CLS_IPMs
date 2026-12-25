// The Excel template of a list that is brought into the ERP, and reading it
// back. A column is [key, heading], and [key, heading, false] where the
// file may leave it out.
export async function saveTemplate(name, columns, file) {
  const { toWorkbook } = await import("../../platform/print/toXlsx");
  const made = toWorkbook([
    {
      name,
      columns: columns.map(([, label]) => ({ label, type: "" })),
      rows: [],
    },
  ]);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(made, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  link.download = file + ".xlsx";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
// A date of Excel is a day number. A typed date keeps its day first.
function day(v) {
  const text = String(v ?? "").trim();
  if (/^\d{5}(\.0+)?$/.test(text))
    return new Date(Date.UTC(1899, 11, 30) + parseInt(text) * 86400000)
      .toISOString()
      .slice(0, 10);
  const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text);
  return m
    ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0")
    : text;
}
export function readSheet(cells, columns, dates) {
  const [head, ...rows] = cells;
  const plain = (v) =>
    String(v ?? "")
      .trim()
      .toLowerCase();
  const at = columns.map(([key, label, needed = true]) => [
    key,
    head.findIndex((h) => plain(h) === label.toLowerCase()),
    needed,
  ]);
  if (at.some(([, n, needed]) => n < 0 && needed))
    throw Error("The file needs the columns of the template");
  return rows.map((r) =>
    Object.fromEntries(
      at.map(([key, n]) => [
        key,
        dates.includes(key) ? day(r[n]) : String(r[n] ?? "").trim(),
      ]),
    ),
  );
}
