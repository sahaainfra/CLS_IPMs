// Read only worksheet values. Never evaluate formulas, follow links or extract files.
export async function excelRows(file, sheet = "") {
  if (file.size > (sheet ? 20000000 : 5000000)) throw Error("Use an XLSX file under 5 MB");
  const data = await file.arrayBuffer(),
    view = new DataView(data);
  const u16 = (i) => view.getUint16(i, true),
    u32 = (i) => view.getUint32(i, true);
  const decoder = new TextDecoder(),
    entries = new Map();
  let end = data.byteLength - 22;
  while (end >= 0 && u32(end) !== 0x06054b50) end--;
  if (end < 0 || u16(end + 10) > 1024) throw Error("Invalid workbook");
  let p = u32(end + 16);
  for (let i = 0; i < u16(end + 10); i++) {
    if (u32(p) !== 0x02014b50) throw Error("Invalid workbook");
    const name = decoder.decode(new Uint8Array(data, p + 46, u16(p + 28)));
    entries.set(name, {
      offset: u32(p + 42),
      size: u32(p + 20),
      method: u16(p + 10),
    });
    p += 46 + u16(p + 28) + u16(p + 30) + u16(p + 32);
  }
  async function xml(name, selector = "") {
    const entry = entries.get(name);
    if (!entry) return [];
    const { offset, size, method } = entry;
    const start = offset + 30 + u16(offset + 26) + u16(offset + 28);
    const bytes = new Uint8Array(data, start, size);
    let stream = new Blob([bytes]).stream();
    if (method === 8)
      stream = stream.pipeThrough(new DecompressionStream("deflate-raw"));
    else if (method !== 0) throw Error("Invalid workbook");
    const reader = stream.getReader();
    let text = "",
      len = 0;
    const utf = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      len += value.length;
      if (len > (sheet ? 20000000 : 5000000)) {
        await reader.cancel();
        throw Error("Worksheet too large");
      }
      text += utf.decode(value, { stream: true });
    }
    if (/<!DOCTYPE/i.test(text)) throw Error("Invalid workbook");
    const doc = new DOMParser().parseFromString(
      text + utf.decode(),
      "application/xml",
    );
    if (doc.querySelector("parsererror")) throw Error("Invalid workbook");
    return Array.from(
      doc.querySelectorAll(selector || (name.includes("sharedStrings") ? "si" : "row")),
    );
  }
  const strings = (await xml("xl/sharedStrings.xml")).map((s) => s.textContent);
  let path = "xl/worksheets/sheet1.xml";
  if (sheet) {
    const tab = (await xml("xl/workbook.xml", "sheet")).find(t=>t.getAttribute("name")===sheet);
    const rel = (await xml("xl/_rels/workbook.xml.rels","Relationship")).find(r=>r.getAttribute("Id")===tab?.getAttribute("r:id"));
    const target = rel?.getAttribute("Target")||"";
    if(!/^(?:\/xl\/)?worksheets\/sheet[0-9]+\.xml$/.test(target)) throw Error("Choose a workbook with a Words sheet");
    path = target.startsWith("/")?target.slice(1):"xl/"+target;
  }
  const rows = await xml(path);
  if (!rows.length || rows.length > (sheet ? 10001 : 2001))
    throw Error("Use the first sheet with up to 2000 items");
  return rows.map((row) => {
    const fields = ["", "", "", ""];
    for (const [at, cell] of [...row.querySelectorAll("c")].entries()) {
      // A cell may leave its name out. Its place in the row then gives it.
      const name = cell.getAttribute("r") || String.fromCharCode(65 + at) + "1";
      if (!/^[A-Z]\d+$/.test(name)) continue;
      const val = cell.querySelector("v")?.textContent ?? "";
      const type = cell.getAttribute("t");
      fields[name.charCodeAt(0) - 65] =
        sheet && cell.querySelector("f") ? "=FORMULA" : type === "s"
          ? strings[Number(val)] || ""
          : type === "inlineStr"
            ? cell.textContent
            : val;
    }
    return fields;
  });
}
