import { check, valid } from "../../eng/validators.js";
import { validateSize } from "../../../platform/files/media.js";
export function record(input) {
  const { entityType, entityId } = input;
  check(
    valid(entityType) &&
      /^[a-zA-Z][a-zA-Z0-9_]*$/.test(entityType) &&
      (valid(entityId) || Number.isSafeInteger(entityId)),
    422,
    "Record type and ID required",
  );
  return { entityType, entityId: String(entityId) };
}
export function facts(input) {
  const values = {};
  for (const key of [
    "purpose",
    "project_id",
    "site_id",
    "entity_type",
    "entity_id",
    "activity_code",
    "device_id",
    "taken_at",
    "lat",
    "lng",
    "accuracy_m",
    "stamped",
  ]) {
    const camel = key.replace(/_(.)/g, (_, c) => c.toUpperCase());
    const v = input[key] ?? input[camel];
    if (v == null || v === "") {
      values[key] = null;
      continue;
    }
    if (["lat", "lng", "accuracy_m"].includes(key)) {
      check(
        (typeof v === "number" ||
          (typeof v === "string" && /^-?\d+$/.test(v))) &&
          Number.isSafeInteger(+v),
        422,
        "GPS must use integer micro-degrees and accuracy in metres",
      );
      values[key] = +v;
    } else if (key === "stamped") {
      check([0, 1, true, false, "0", "1"].includes(v));
      values[key] = Number(v);
    } else {
      check(
        valid(v) ||
          (["entity_id", "project_id", "site_id"].includes(key) &&
            Number.isSafeInteger(v)),
      );
      values[key] = String(v).trim();
    }
  }
  const { lat, lng, taken_at, accuracy_m } = values;
  check(
    (lat == null) === (lng == null) &&
      Math.abs(lat) <= 90000000 &&
      Math.abs(lng) <= 180000000 &&
      (accuracy_m == null || accuracy_m >= 0),
    422,
    "Invalid GPS location",
  );
  if (taken_at) {
    check(
      /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(
        taken_at,
      ) && Number.isFinite(Date.parse(taken_at)),
      422,
      "Capture time needs a timezone",
    );
    values.taken_at = new Date(taken_at).toISOString();
  }
  check((values.entity_type == null) === (values.entity_id == null));
  values.stamped ??= 0;
  values.purpose ??= "OTHER";
  return values;
}
export function descriptor(input) {
  const { name, mime, size } = input;
  check(valid(name) && !/[\\/\x00-\x1f]/.test(name), 422, "Invalid file name");
  validateSize(mime, size);
  const meta = facts(input);
  return { name: meta.purpose === "ID_PROOF" ? "Document" : name, mime, size, meta };
}
export function linkInput(input) {
  const { entityType, entityId } = record(input);
  const { fileId, kind = "PROOF", caption = "" } = input;
  check(
    valid(fileId) &&
      valid(kind) &&
      typeof caption === "string" &&
      caption.length <= 1000,
  );
  return { entityType, entityId, fileId, kind, caption: caption.trim() };
}
export function filters(query) {
  const {
    projectId,
    purpose,
    from,
    to,
    entityType,
    page = "1",
    size = "50",
  } = query;
  for (const field of [projectId, purpose, entityType])
    check(field === undefined || valid(field));
  for (const date of [from, to])
    if (date !== undefined)
      check(
        typeof date === "string" &&
          /^\d{4}-\d\d-\d\d$/.test(date) &&
          Number.isFinite(Date.parse(date)) &&
          new Date(date).toISOString().slice(0, 10) === date,
      );
  check(!from || !to || from <= to);
  check(
    Number.isSafeInteger(+page) &&
      +page > 0 &&
      Number.isInteger(+size) &&
      +size > 0 &&
      +size <= 100,
  );
  return { projectId, purpose, from, to, entityType, page: +page, size: +size };
}
