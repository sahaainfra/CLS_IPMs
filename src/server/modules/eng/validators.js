export function check(ok, status = 422, message = "Invalid workflow request") {
  if (!ok) throw Object.assign(Error(message), { status });
}
export const valid = (value) =>
  typeof value === "string" && value.trim().length > 0 && value.length <= 200;
export const validDocumentType = (type) =>
  valid(type) && (type === "pay.component" || /^[A-Z][A-Z0-9_]+$/.test(type));
export function parseDocument({ docType, docId }) {
  check(
    validDocumentType(docType) &&
      (valid(docId) || Number.isSafeInteger(docId)),
  );
  return [docType, String(docId)];
}
export function parseAction(body) {
  const { action, comment = body?.remark ?? "" } = body ?? {};
  check(
    ["approve", "return", "reject", "acknowledge"].includes(action) &&
      typeof comment === "string" &&
      comment.length <= 2000,
  );
  check(
    action !== "return" || comment.trim().length >= 5,
    422,
    "Send back requires at least five characters",
  );
  return [action, comment.trim() || null];
}
export function parseList({
  status = "waiting",
  page = "1",
  size = "25",
  search = "",
  sort = "desc",
  projectId,
}) {
  check(
    ["waiting", "sent-back", "done"].includes(status) &&
      ["asc", "desc"].includes(sort) &&
      typeof search === "string" &&
      (!projectId || valid(projectId)),
  );
  check(
    Number.isSafeInteger(+page) &&
      +page > 0 &&
      Number.isInteger(+size) &&
      +size >= 1 &&
      +size <= 100,
  );
  return {
    status,
    page: +page,
    size: +size,
    search: search.toLowerCase(),
    sort,
    projectId,
  };
}
