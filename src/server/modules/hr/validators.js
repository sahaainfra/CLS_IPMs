import { check, valid } from "../eng/validators.js";
import { validProject } from "../../../shared/numbering.js";
export const date = (s) =>
  typeof s === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;
export function parseQuery({
  projectId = "all",
  q = "",
  designation = "",
  sort = "",
  group = "",
  page = "1",
  size = "8",
  id = "",
  chip = "All",
}) {
  check(validProject(projectId) || projectId === "all", 422, "Invalid project");
  check(
    typeof q === "string" &&
      q.length <= 120 &&
      typeof designation === "string" &&
      designation.length < 50 &&
      typeof id === "string" &&
      id.length <= 100,
    422,
    "Invalid filter",
  );
  check(
    ["", "name"].includes(sort) &&
      ["", "job"].includes(group) &&
      ["All", "Late", "Waiting", "Done"].includes(chip),
    422,
    "Invalid sort or group",
  );
  check(
    [page, size].every(
      (v) => typeof v === "string" && /^[1-9]\d{0,5}$/.test(v),
    ) && +size <= 100,
    422,
    "Invalid page",
  );
  return {
    projectId,
    q: q.trim().toLowerCase(),
    designation,
    sort,
    group,
    page: +page,
    size: +size,
    id,
    chip,
  };
}
export function parseWrite(action, b, key) {
  check(b && validProject(b.projectId), 422, "Project required");
  check(
    valid(key) && /^[\w-]{1,100}$/.test(key),
    422,
    "Idempotency-Key required",
  );
  const base = { projectId: b.projectId };
  if (action.startsWith("edit") || action === "submit") {
    check(
      Number.isSafeInteger(b.version) && b.version > 0,
      422,
      "Version required",
    );
    base.version = b.version;
  }
  if (action === "submit") return base;
  if (action.endsWith("Employee")) {
    const { name, designationId = "", joined = "" } = b;
    check(valid(name) && name.length <= 80, 422, "Full name required");
    check(
      typeof designationId === "string" && designationId.length <= 40,
      422,
      "Invalid designation",
    );
    check(joined === "" || date(joined), 422, "Invalid joining date");
    return { ...base, name: name.trim(), designationId, joined };
  }
  const { title, positions, due, justification, urgent = false, owner } = b;
  check(
    valid(title) &&
      title.length <= 80 &&
      Number.isInteger(positions) &&
      positions > 0 &&
      Number.isSafeInteger(positions * 1000) &&
      date(due) &&
      valid(justification) &&
      typeof urgent === "boolean" &&
      valid(owner),
    422,
    "Invalid requisition details",
  );
  return {
    ...base,
    title: title.trim(),
    positions,
    due,
    justification: justification.trim(),
    urgent,
    owner,
  };
}
