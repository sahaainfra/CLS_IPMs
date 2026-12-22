import { check, valid } from "../eng/validators.js";
import { rows, own } from "./provision.js";
import { saveRecord } from "./service.js";

// Read decimal text exactly. Quantities and rates are scaled only once.
function integer(value, places) {
  const text = String(value ?? "").trim();
  if (!new RegExp("^\\d+(?:\\.\\d{1," + places + "})?$").test(text))
    return null;
  const [whole, decimal = ""] = text.split(".");
  const n = Number(whole + decimal.padEnd(places, "0"));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
export function importBoq(g, b) {
  check(
    !b.id && Array.isArray(b.cells) && b.cells.length && b.cells.length <= 200,
    422,
    "Enter 1 to 200 lines",
  );
  const wbs = rows(g.s, "proj_wbs", g.projectId),
    sites = rows(g.s, "proj_sites", g.projectId);
  const find = (list, ref) =>
    list.find((r) => r.code === ref || r.name === ref);
  const seen = new Set();
  const preview = b.cells.map((cells, i) => {
    check(
      Array.isArray(cells) &&
        [4, 5].includes(cells.length) &&
        cells.every((c) => typeof c === "string"),
      422,
      "Check BOQ columns",
    );
    const [code, unit, qty, rate, location] = cells.map((c) => c.trim());
    const item = find(wbs, code),
      site = location && find(sites, location);
    const quantityMilli = integer(qty, 3),
      ratePaise = integer(rate, 2);
    const amountPaise = Math.round((quantityMilli * ratePaise) / 1000);
    const problem = !item
      ? "Unknown WBS"
      : seen.has(item.id)
        ? "Duplicate WBS"
        : location && !site
          ? "Unknown location"
          : !valid(unit) ||
              !quantityMilli ||
              !ratePaise ||
              !Number.isSafeInteger(quantityMilli * ratePaise) ||
              !amountPaise
            ? "Check unit, quantity and rate"
            : "";
    if (item) seen.add(item.id);
    return {
      line: i + 1,
      title: item?.name ?? code,
      problem,
      wbsId: item?.id,
      siteId: site?.id,
      unit,
      quantityMilli,
      ratePaise,
      amountPaise,
    };
  });
  if (b.preview === true) return { preview };
  check(
    preview.every((r) => !r.problem),
    422,
    "Correct import errors",
  );
  return saveRecord(g, {
    title: b.title,
    description: b.description,
    due: b.due,
    lines: preview,
  });
}
export function mapBoq(g, b) {
  const current = own(g, "proj_records", b.id);
  check(current.kind === "VERSION", 422, "Select a BOQ");
  check(Number.isInteger(b.version), 422, "Supply the record version");
  check(current.created_by === g.s.me, 403, "Maker only");
  check(
    current.version === b.version &&
      ["DRAFT", "RETURNED"].includes(current.state),
    409,
    "Record locked or changed",
  );
  const source = rows(g.s, "proj_boq_lines", g.projectId).filter(
    (l) => l.record_id === b.id,
  );
  check(
    Array.isArray(b.mapping) &&
      b.mapping.length === source.length &&
      new Set(b.mapping.map((m) => m?.lineId)).size === source.length,
    422,
    "Map every line once",
  );
  const lines = b.mapping.map((m) => {
    const old = source.find((l) => l.id === m?.lineId);
    check(old && valid(m.siteId), 422, "Choose line and location");
    return {
      wbsId: m.wbsId,
      siteId: m.siteId,
      quantityMilli: old.quantity_milli,
      ratePaise: old.rate_paise,
      unit: old.unit,
    };
  });
  return saveRecord(g, {
    id: b.id,
    version: b.version,
    title: current.title,
    description: current.description,
    due: current.due_on,
    lines,
  });
}
