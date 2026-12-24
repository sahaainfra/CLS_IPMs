import { dimensions } from "../../../shared/finance.js";
import { excelRows } from "../est/excel.js";
// Turns a CSV, Excel or Tally XML file into rows of cells, headings first.
export function csvRows(text) {
  const rows = [[]];
  let cell = "",
    quoted = false;
  const end = () => {
    rows.at(-1).push(cell);
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += c;
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") end();
    else if (c === "\n") {
      end();
      rows.push([]);
    } else if (c !== "\r") cell += c;
  }
  end();
  return rows.filter((r) => r.some((v) => v.trim()));
}
// Tally keeps a ledger name, its group and other names. A code is one of them.
function tallyRows(text) {
  if (/<!DOCTYPE/i.test(text)) throw Error("Invalid file");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw Error("Invalid file");
  const ledgers = [...doc.querySelectorAll("LEDGER")].map((ledger) => {
    const names = [...ledger.querySelectorAll("NAME")].map((n) =>
      n.textContent.trim(),
    );
    return [
      names.find((n) => /^\d{6}$/.test(n)) ?? "",
      ledger.getAttribute("NAME") ?? names[0] ?? "",
      ledger.querySelector("PARENT")?.textContent.trim() ?? "",
    ];
  });
  return ledgers.length ? [["Code", "Name", "Group"], ...ledgers] : [];
}
export async function fileRows(file) {
  if (file.size > 5000000) throw Error("Use a file under 5 MB");
  if (/\.xlsx$/i.test(file.name)) return excelRows(file);
  // Tally writes its file in UTF-16.
  const bytes = new Uint8Array(await file.arrayBuffer()),
    wide = bytes[0] === 0xff && bytes[1] === 0xfe,
    text = new TextDecoder(wide ? "utf-16le" : "utf-8").decode(bytes);
  return /\.xml$/i.test(file.name) ? tallyRows(text) : csvRows(text);
}
export const importFields = [
  ["code", "Account code"],
  ["name", "Name"],
  ["group", "Account group"],
  ...dimensions,
];
const guesses = {
  code: ["code", "account code"],
  name: ["name", "account name", "ledger"],
  group: ["group", "account group", "parent"],
};
export const guessColumns = (head) =>
  Object.fromEntries(
    importFields.map(([key, label]) => [
      key,
      head.findIndex((h) =>
        (guesses[key] ?? [label.toLowerCase()]).includes(
          String(h ?? "")
            .trim()
            .toLowerCase(),
        ),
      ),
    ]),
  );
