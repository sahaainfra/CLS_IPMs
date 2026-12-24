import { scope } from "./access.js";
import { store } from "../updates/store.js";
import { categoryAccounts } from "../fin/itemCategories.js";
import { check, valid } from "../eng/validators.js";
import { can } from "../../platform/authz/index.js";
import { itemTypes } from "../../../shared/mdmPages.js";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { QRCodeWriter, BarcodeFormat } from "@zxing/library";

export function issued(s, p, prefix) {
  const sql =
    " FROM mdm_items WHERE company_id=? AND project_id=? AND code LIKE ?";
  const args = [s.c, p, prefix + "-%"];
  return {
    count: s.one("SELECT count(*) AS n" + sql, ...args).n,
    lastCodes: s
      .all("SELECT code" + sql + " ORDER BY code DESC LIMIT 5", ...args)
      .map((x) => x.code),
  };
}
export function protectPrefix(s, r) {
  if (r.page !== "categories" || !r.source_id) return;
  const old = s.find("mdm_catalog", r.source_id);
  if (old.code !== r.code)
    check(
      !issued(s, r.project_id, old.code).count,
      409,
      "Codes already given with " + old.code + "; make a new category",
    );
}
export function categoryList(deps, a, q) {
  const { projects } = scope(deps, a, "categories", q.projectId);
  check(q.withCounts === undefined || ["true", "false"].includes(q.withCounts));
  const s = store(deps, a),
    accounts = categoryAccounts(s);
  const rows = projects.flatMap((p) =>
    s
      .all(
        "SELECT * FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='categories' AND state='APPROVED' AND deleted_at IS NULL ORDER BY name",
        s.c,
        p.code,
      )
      .map((r) => {
        const f = JSON.parse(r.details),
          u = s.person(f.steward);
        return {
          id: r.id,
          projectId: p.code,
          code: r.code,
          name: r.name,
          group: f.category,
          steward: u?.name,
          designation: u?.designation,
          status: r.state,
          allowedTypes: f.allowedTypes?.split(",") || itemTypes,
          // Finance gives the accounts. An older typed value stays until then.
          gl: accounts.get(r.code) ?? (f.gl || ""),
          hsn: f.hsn,
          ...(q.withCounts === "true" ? issued(s, p.code, r.code) : {}),
        };
      }),
  );
  return { rows };
}
export function history(deps, a, id, q) {
  const { projects } = scope(deps, a, "categories", q.projectId);
  check(valid(id));
  const s = store(deps, a),
    r = s.find("mdm_catalog", id);
  check(
    r?.page === "categories" && projects.some((p) => p.code === r.project_id),
    404,
    "Category not found",
  );
  const records = s.all(
    "SELECT id,source_id FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='categories' AND deleted_at IS NULL",
    s.c,
    r.project_id,
  );
  const ids = new Set([id]);
  for (const key of ids)
    for (const row of records) {
      if (row.id === key && row.source_id) ids.add(row.source_id);
      if (row.source_id === key) ids.add(row.id);
    }
  const rows = s
    .all(
      `SELECT a.record_id AS id,a.created_by AS userId, u.name AS who,a.created_at AS at,a.before_json,a.after_json FROM core_audit a LEFT JOIN iam_users u ON u.company_id=a.company_id AND u.id=a.created_by WHERE a.company_id=? AND a.entity='mdm_catalog' AND a.record_id IN (${[...ids].map(() => "?").join()}) ORDER BY a.created_at DESC,a.id`,
      s.c,
      ...ids,
    )
    .map(({ before_json, after_json, ...row }) => {
      const before = JSON.parse(before_json),
        after = JSON.parse(after_json);
      const fields = JSON.parse(after.details),
        old = JSON.parse(before?.details || "{}");
      return {
        ...row,
        status: after.state,
        changes: Object.keys(fields)
          .filter((k) => old[k] !== fields[k])
          .map((key) => ({
            key,
            before: old[key] ?? null,
            after: fields[key],
          })),
      };
    });
  return {
    rows,
    ...issued(s, r.project_id, r.code),
    gl: categoryAccounts(s).get(r.code) ?? (JSON.parse(r.details).gl || ""),
  };
}
export function labelSize(deps, a, b) {
  scope(deps, a, "categories");
  const s = store(deps, a);
  const old = s.find("mdm_label_settings", s.c);
  const editable = can(a, "mdm.item.category.edit", { projectId: null });
  if (b) {
    check(editable, 403, "Company permission required");
    check(
      b.version === (old?.version ?? 0),
      409,
      "Check the latest label size",
    );
    check(
      Number.isInteger(b.width) &&
        b.width >= 40 &&
        b.width <= 150 &&
        Number.isInteger(b.height) &&
        b.height >= 20 &&
        b.height <= 100,
      422,
      "Size must be 40–150 by 20–100 mm",
    );
    s.save(
      "mdm_label_settings",
      { width_mm: b.width, height_mm: b.height },
      old,
      s.c,
    );
    return labelSize(deps, a);
  }
  return {
    key: "mdm.label.size",
    width: old?.width_mm ?? 50,
    height: old?.height_mm ?? 25,
    version: old?.version ?? 0,
    editable,
  };
}
export function itemRecord(deps, a, id, p) {
  const { projects } = scope(deps, a, "items", p);
  check(valid(id));
  const r = store(deps, a).find("mdm_items", id);
  check(
    r && projects.some((x) => x.code === r.project_id),
    404,
    "Item not found",
  );
  return r;
}
export async function label(deps, a, id, p) {
  const item = itemRecord(deps, a, id, p);
  const { width, height } = labelSize(deps, a);
  const doc = await PDFDocument.create(),
    mm = 72 / 25.4;
  const page = doc.addPage([width * mm, height * mm]);
  const matrix = new QRCodeWriter().encode(
    item.code,
    BarcodeFormat.QR_CODE,
    1,
    1,
    new Map(),
  );
  const size = Math.min(height, width * 0.48) * mm,
    cell = size / matrix.getWidth();
  for (let y = 0; y < matrix.getHeight(); y++)
    for (let x = 0; x < matrix.getWidth(); x++)
      if (matrix.get(x, y))
        page.drawRectangle({
          x: x * cell,
          y: (height * mm + size) / 2 - (y + 1) * cell,
          width: cell + 0.02,
          height: cell + 0.02,
        });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const [i, text] of [
    item.code,
    item.name.replace(/[^ -~]/g, "").slice(0, 26),
    item.project_id,
  ].entries()) {
    page.drawText(text, {
      font,
      x: size,
      y: (height * mm) / 2 + 10 - i * 11,
      size: Math.min(
        i === 0 ? 10 : 8,
        (width * mm - size - 3) / font.widthOfTextAtSize(text, 1),
      ),
    });
  }
  return { code: item.code, bytes: Buffer.from(await doc.save()) };
}
