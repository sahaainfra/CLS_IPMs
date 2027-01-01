import { BarcodeFormat, EncodeHintType, QRCodeWriter } from "@zxing/library";
import { can } from "../../platform/authz/index.js";
import { printFonts } from "../../platform/print/fonts.js";
import { createFaces, renderPdf } from "../../../shared/print/renderPdf.js";
import {
  itemsPath,
  labelEntity,
  ledgerView,
  placeKey,
  placeParts,
  stockFlag as flag,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { store, today } from "../updates/store.js";
import { invScope } from "./service.js";
// QR labels for the shelves of a store: 24 on an A4 sheet, 70 by 37 mm each.
const across = 3,
  down = 8,
  width = 70,
  height = 37,
  sheet = across * down,
  most = 20 * sheet,
  ink = "#000000";
export const matrix = (text) => {
  const m = new QRCodeWriter().encode(
    text,
    BarcodeFormat.QR_CODE,
    0,
    0,
    new Map([[EncodeHintType.MARGIN, 0]]),
  );
  return Array.from({ length: m.getHeight() }, (_, y) =>
    Array.from({ length: m.getWidth() }, (_, x) =>
      m.get(x, y) ? "1" : "0",
    ).join(""),
  );
};
// The bin an item was last put in.
const binOf = (s, storeId, itemId) =>
  s.one(
    `SELECT b.id,b.code FROM (
      SELECT l.bin_id,d.received_on AS day FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id
       WHERE l.company_id=? AND d.store_id=? AND l.item_id=? AND d.state='POSTED' AND l.bin_id IS NOT NULL AND l.deleted_at IS NULL
      UNION ALL SELECT l.bin_id,o.as_of FROM inv_opening_lines l JOIN inv_opening_stock o ON o.id=l.opening_id
       WHERE l.company_id=? AND l.store_id=? AND l.item_id=? AND o.state='APPROVED' AND l.bin_id IS NOT NULL AND l.deleted_at IS NULL
     ) x JOIN inv_bins b ON b.id=x.bin_id WHERE b.deleted_at IS NULL ORDER BY x.day DESC LIMIT 1`,
    s.c,
    storeId,
    itemId,
    s.c,
    storeId,
    itemId,
  );
const ids = (list) => [
  ...new Set(
    String(list ?? "")
      .split(",")
      .filter(Boolean),
  ),
];
// One label for each item asked for. With bins, for the items kept in them.
export function labelsOf(deps, actor, { storeId, itemIds, binIds } = {}) {
  check(actor?.userId, 401, "Sign in required");
  const s = store(deps, actor),
    place = valid(storeId) && s.find("inv_stores", storeId);
  check(place, 404, "Store unavailable");
  invScope(deps, actor, place.project_id, ledgerView, flag);
  const items = ids(itemIds),
    bins = ids(binIds);
  check(items.length || bins.length, 422, "Choose the items");
  check(items.length <= most, 422, "Choose fewer items");
  check(
    bins.every((id) => s.find("inv_bins", id)?.store_id === place.id),
    422,
    "Check the bin",
  );
  const kept = s.all(
      `SELECT DISTINCT i.id,i.code,i.name,i.project_id,coalesce(p.stock_unit,p.unit) AS unit FROM mdm_items i LEFT JOIN mdm_item_profiles p ON p.id=i.id
       WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL AND (i.id IN (SELECT item_id FROM inv_stock WHERE store_id=? AND deleted_at IS NULL)
       OR i.id IN (SELECT item_id FROM inv_reorder_levels WHERE store_id=? AND deleted_at IS NULL)) ORDER BY i.code`,
      s.c,
      place.project_id,
      place.id,
      place.id,
    ),
    labels = kept
      .filter((i) => !items.length || items.includes(i.id))
      .map((i) => ({ ...i, bin: binOf(s, place.id, i.id) }))
      .filter((i) => !bins.length || bins.includes(i.bin?.id))
      .map((i) => ({
        code: i.code,
        name: i.name,
        unit: i.unit,
        bin: i.bin?.code ?? null,
        store: place.name,
        qr: labelEntity + ":" + placeKey(place.id, i.id),
      }));
  check(labels.length, 422, "No item to print");
  check(
    !items.length || bins.length || labels.length === items.length,
    422,
    "Check store and item",
  );
  return { place, labels };
}
// Words that fit the width, at most two lines.
function wrap(measure, words, pt, room) {
  const lines = [""];
  for (const word of words.split(" ")) {
    const next = (lines.at(-1) + " " + word).trim();
    if (measure(next, pt, true) * (25.4 / 72) <= room || !lines.at(-1))
      lines[lines.length - 1] = next;
    else lines.push(word);
  }
  return lines.length > 2
    ? [lines[0], lines.slice(1).join(" ").slice(0, 18) + "…"]
    : lines;
}
export async function printLabels(deps, actor, q = {}) {
  check(!q.format || q.format === "pdf", 422, "Labels are printed as PDF");
  const { place, labels } = labelsOf(deps, actor, q),
    [lib, { default: fontkit }, fonts] = await Promise.all([
      import("pdf-lib"),
      import("@pdf-lib/fontkit"),
      printFonts(),
    ]),
    faces = createFaces(fontkit, fonts),
    qrs = Object.fromEntries(labels.map((l) => [l.qr, matrix(l.qr)])),
    size = 27,
    room = width - size - 11;
  const pages = Array.from(
    { length: Math.ceil(labels.length / sheet) },
    (_, n) => ({
      w: 210,
      h: 297,
      ops: labels.slice(n * sheet, (n + 1) * sheet).flatMap((l, i) => {
        const x = (i % across) * width + 5,
          y = Math.floor(i / across) * height + 5.5,
          left = x + size + 3,
          text = (s, dy, pt, bold = false) => ({
            t: "text",
            s,
            x: left,
            y: y + dy,
            pt,
            bold,
            color: ink,
          }),
          name = wrap(faces.measure, l.name, 9.5, room),
          under = 9 + name.length * 4;
        return [
          { t: "qr", name: l.qr, x, y, size },
          text(l.code, 3.5, 9, true),
          ...name.map((s, k) => text(s, 8.5 + k * 4, 9.5, true)),
          text("Unit: " + l.unit, under + 1.5, 8.5),
          ...(l.bin ? [text("Bin: " + l.bin, under + 5.5, 8.5)] : []),
          text(place.code, 26.5, 8.5),
        ];
      }),
    }),
  );
  return {
    fileName: `labels-${place.code}-${today(deps)}.pdf`,
    bytes: Buffer.from(
      await renderPdf(
        { lib, fontkit, fonts, faces, qrs, title: "Labels · " + place.name },
        pages,
      ),
    ),
    faults: [...faces.missing],
  };
}
// The Scan button reads the label and opens the item card.
export const labelFiles = (deps) => (actor, id) => {
  const parts = placeParts(id),
    s = store(deps, actor),
    place = parts && s.find("inv_stores", parts[0]),
    item = parts && s.find("mdm_items", parts[1]);
  if (
    !place ||
    item?.project_id !== place.project_id ||
    !isEnabled(deps.db, flag, deps.config.mode, actor.companyId)
  )
    return null;
  return {
    projectId: place.project_id,
    name: item.name,
    canView: can(actor, ledgerView, { projectId: place.project_id }),
    canAttach: false,
    link:
      itemsPath + "?" + new URLSearchParams({ id, project: place.project_id }),
  };
};
