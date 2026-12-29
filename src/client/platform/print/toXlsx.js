import { standard, resolveStandard } from "./printStandard.js";
const bytes = (s) => new TextEncoder().encode(s);
function word(value, length = 2) {
  return Array.from({ length }, (_, i) => (value >>> (8 * i)) & 255);
}
const long = (n) => word(n, 4);
function zipParts(files) {
  const local = [],
    central = [];
  let offset = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = bytes(path),
      body = text instanceof Uint8Array ? Uint8Array.from(text) : bytes(text);
    let crc = -1;
    for (const byte of body) {
      crc ^= byte;
      for (let i = 0; i < 8; i++)
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    const header = [
      20,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      33,
      0,
      ...long(~crc),
      ...long(body.length),
      ...long(body.length),
      ...word(name.length),
      0,
      0,
    ];
    const head = new Uint8Array([80, 75, 3, 4, ...header, ...name]);
    local.push(head, body);
    central.push(
      80,
      75,
      1,
      2,
      20,
      0,
      ...header,
      ...Array(10).fill(0),
      ...long(offset),
      ...name,
    );
    offset += head.length + body.length;
  }
  const count = word(local.length / 2);
  return [
      ...local,
      new Uint8Array(central),
      new Uint8Array([
        80,
        75,
        5,
        6,
        0,
        0,
        0,
        0,
        ...count,
        ...count,
        ...long(central.length),
        ...long(offset),
        0,
        0,
      ]),
    ];
}
export function zip(
  files,
  mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
) {
  return new Blob(zipParts(files), { type: mime });
}
const escape = (s) =>
  String(s ?? "")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function cell(v, type = "", bold = false) {
  if (type === "date" && v) v = Date.parse(v) / 86400000 + 25569;
  if (Number.isFinite(v))
    return (
      '<c s="' +
      ((type === "money" ? 2 : type === "date" ? 4 : 0) + Number(bold)) +
      '"><v>' +
      v +
      "</v></c>"
    );
  return (
    '<c s="' +
    Number(bold) +
    '" t="inlineStr"><is><t xml:space="preserve">' +
    (/^[=+@-]/.test(v) ? "'" : "") +
    escape(v) +
    "</t></is></c>"
  );
}
const ns = "http://schemas.openxmlformats.org/";
const main = ns + "spreadsheetml/2006/main";
const rel = ns + "officeDocument/2006/relationships";
const types = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
const styles =
  '<styleSheet xmlns="' +
  main +
  '"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##,##0"/><numFmt numFmtId="165" formatCode="dd-mmm-yyyy"/></numFmts><fonts count="2"><font><name val="' +
  standard.font +
  '"/><color rgb="FF' +
  standard.ink.slice(1) +
  '"/></font><font><b/><name val="' +
  standard.font +
  '"/><color rgb="FF' +
  standard.ink.slice(1) +
  '"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF' +
  standard.fill.slice(1) +
  '"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6">' +
  [0, 0, 164, 164, 165, 165]
    .map(
      (id, i) =>
        '<xf fontId="' +
        (i % 2) +
        '" numFmtId="' +
        id +
        '" applyNumberFormat="1" applyFont="1" applyFill="1" fillId="' +
        (i % 2 ? 2 : 0) +
        '" xfId="0"/>',
    )
    .join("") +
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
function sheet(doc, project) {
  const standard = resolveStandard(doc.printSettings);
  const rows = doc.rows.filter(
    (r) => project === doc.project || r.project === project,
  );
  const row = (values) => "<row>" + values.join("") + "</row>";
  const data = (r, total = false) =>
    row(
      doc.columns.map((c) => {
        const sum =
          total && project !== doc.project && typeof r[c.key] === "number";
        return cell(
          sum
            ? c.aggregate === "count"
              ? rows.length
              : rows.reduce((n, item) => n + (item[c.key] || 0), 0)
            : r[c.key],
          c.type,
          total,
        );
      }),
    );
  return (
    '<worksheet xmlns="' +
    main +
    '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="' +
    Math.max(4, doc.columns.length) +
    '" width="32" customWidth="1"/></cols><sheetData>' +
    row([
      cell(doc.company.name, "", true),
      cell(doc.company.address),
      cell(doc.company.gstin),
      cell([doc.company.pan, doc.company.cin].filter(Boolean).join(" · ")),
    ]) +
    row([
      cell(
        [
          doc.title,
          doc.period,
          project,
          doc.approved ? "" : "NOT APPROVED",
        ].join(" · "),
      ),
    ]) +
    row([]) +
    row(doc.columns.map((c) => cell(c.label, "", true))) +
    rows
      .map((r) =>
        doc.photos
          ? data(r).replace("<row>", '<row ht="80" customHeight="1">')
          : data(r),
      )
      .join("") +
    data(doc.totals, true) +
    row([cell(doc.notes)]) +
    doc.signOff
      .map((s) =>
        row([s.role, s.name, s.designation, s.at].map((v) => cell(v))),
      )
      .join("") +
    row([cell(doc.filters), cell(standard.footer), cell(doc.generatedAt)]) +
    "</sheetData><pageMargins " +
    ["left", "right", "top", "bottom"]
      .map((side) => side + '="' + standard.margin / 25.4 + '"')
      .join(" ") +
    ' header="0.2" footer="0.2"/><pageSetup paperSize="' +
    (standard.paper === "A3" || doc.paper === "A3" ? 8 : 9) +
    '" orientation="' +
    (doc.orientation === "portrait" ? "portrait" : "landscape") +
    '"/><headerFooter><oddFooter>&amp;L' +
    escape(doc.generatedAt) +
    "&amp;RPage &amp;P of &amp;N</oddFooter></headerFooter></worksheet>"
  );
}
const drawingColumns = [
  ["number", "Drawing number"],
  ["revision", "Revision"],
  ["title", "Title"],
  ["status", "Status"],
  ["issued", "Issued"],
].map(([key, label]) => ({ key, label }));
export function toXlsx(doc) {
  const projects = [...new Set(doc.rows.map((r) => r.project).filter(Boolean))];
  const names =
    doc.project === "All" && projects.length > 1
      ? ["All", ...projects]
      : [doc.project];
  const relation = (i, type, path) =>
    '<Relationship Id="rId' +
    i +
    '" Type="' +
    rel +
    "/" +
    type +
    '" Target="' +
    path +
    '"/>';
  const relations = (xml) =>
    '<Relationships xmlns="' +
    ns +
    'package/2006/relationships">' +
    xml +
    "</Relationships>";
  const override = (path, type) =>
    '<Override PartName="/xl/' +
    path +
    '.xml" ContentType="' +
    types +
    type +
    '+xml"/>';
  const files = {
    "_rels/.rels": relations(relation(1, "officeDocument", "xl/workbook.xml")),
    "xl/styles.xml": doc.paise ? styles.replace("#,##,##0", "#,##,##0.00") : styles,
  };
  let sheets = "",
    links = relation(0, "styles", "styles.xml"),
    parts = override("workbook", "sheet.main") + override("styles", "styles");
  if(doc.gstRows?.length)names.push("With GST");
  if(doc.micro?.length)names.push("Micro milestones");
  if(doc.drawings?.length)names.push("Drawing references");
  names.forEach((name, i) => {
    const id = i + 1,
      path = "worksheets/sheet" + id;
    sheets +=
      '<sheet name="' +
      escape(name) +
      '" sheetId="' +
      id +
      '" r:id="rId' +
      id +
      '"/>';
    links += relation(id, "worksheet", path + ".xml");
    parts += override(path, "worksheet");
    files["xl/" + path + ".xml"] = name==="With GST"?sheet({...doc,project:name,rows:doc.gstRows,totals:{},title:name},name):name==="Drawing references"?sheet({...doc,project:name,rows:doc.drawings,columns:drawingColumns,totals:{},title:name},name):name==="Micro milestones"?sheet({...doc,project:name,rows:doc.micro,totals:{},title:name},name):sheet(doc, name);
  });
  if (doc.photos) {
    const drawing = ns + "drawingml/2006/";
    let anchors = "",
      images = "",
      index = 0;
    doc.rows.forEach((row, i) =>
      doc.columns.forEach(({ key }, col) => {
        const bytes = doc.photos[row[key]];
        if (!bytes) return;
        const id = ++index,
          ext = bytes[0] === 137 ? "png" : "jpeg",
          path = "media/photo" + id + "." + ext;
        files["xl/" + path] = bytes;
        images += relation(id, "image", "../" + path);
        anchors += `<xdr:oneCellAnchor><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${i + 4}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="1300000" cy="950000"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="Proof ${id}"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
      }),
    );
    files["xl/drawings/proof.xml"] =
      `<xdr:wsDr xmlns:xdr="${drawing}spreadsheetDrawing" xmlns:a="${drawing}main" xmlns:r="${rel}">${anchors}</xdr:wsDr>`;
    files["xl/drawings/_rels/proof.xml.rels"] = relations(images);
    files["xl/worksheets/_rels/sheet1.xml.rels"] = relations(
      relation(1, "drawing", "../drawings/proof.xml"),
    );
    files["xl/worksheets/sheet1.xml"] = files[
      "xl/worksheets/sheet1.xml"
    ].replace(
      "</worksheet>",
      `<drawing xmlns:r="${rel}" r:id="rId1"/></worksheet>`,
    );
    parts +=
      '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/xl/drawings/proof.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>';
  }
  files["xl/workbook.xml"] =
    '<workbook xmlns="' +
    main +
    '" xmlns:r="' +
    rel +
    '"><sheets>' +
    sheets +
    "</sheets></workbook>";
  files["xl/_rels/workbook.xml.rels"] = relations(links);
  files["[Content_Types].xml"] =
    '<Types xmlns="' +
    ns +
    'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    parts +
    "</Types>";
  return zip(files);
}
// A plain workbook: one sheet per register, headings first, no report frame.
// Returns the parts of the file for the server.
export function toWorkbook(sheets) {
  const relationships = (xml) =>
    '<Relationships xmlns="' + ns + 'package/2006/relationships">' + xml + "</Relationships>";
  const link = (id, type, path) =>
    '<Relationship Id="rId' + id + '" Type="' + rel + "/" + type + '" Target="' + path + '"/>';
  const part = (path, type) =>
    '<Override PartName="/xl/' + path + '.xml" ContentType="' + types + type + '+xml"/>';
  const files = {
    "_rels/.rels": relationships(link(1, "officeDocument", "xl/workbook.xml")),
    "xl/styles.xml": styles
      .replace("#,##,##0", "#,##,##0.00")
      .replace("dd-mmm-yyyy", "dd mmm yyyy"),
  };
  let tabs = "",
    links = link(0, "styles", "styles.xml"),
    parts = part("workbook", "sheet.main") + part("styles", "styles");
  sheets.forEach(({ name, columns, rows }, i) => {
    const id = i + 1,
      path = "worksheets/sheet" + id,
      row = (values) => "<row>" + values.join("") + "</row>";
    tabs += '<sheet name="' + escape(name) + '" sheetId="' + id + '" r:id="rId' + id + '"/>';
    links += link(id, "worksheet", path + ".xml");
    parts += part(path, "worksheet");
    files["xl/" + path + ".xml"] =
      '<worksheet xmlns="' + main +
      '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="' +
      Math.max(1, columns.length) + '" width="22" customWidth="1"/></cols><sheetData>' +
      row(columns.map((c) => cell(c.label, "", true))) +
      rows.map((r) => row(columns.map((c, n) => cell(r[n], c.type)))).join("") +
      "</sheetData></worksheet>";
  });
  files["xl/workbook.xml"] =
    '<workbook xmlns="' + main + '" xmlns:r="' + rel + '"><sheets>' + tabs + "</sheets></workbook>";
  files["xl/_rels/workbook.xml.rels"] = relationships(links);
  files["[Content_Types].xml"] =
    '<Types xmlns="' + ns +
    'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    parts + "</Types>";
  return zipParts(files);
}
