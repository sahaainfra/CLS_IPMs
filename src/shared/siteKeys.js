// One name for "this work, on this day, for this activity, with these elements".
// The server, the phone's memory and its queue all use it, so a saved entry
// finds the same place again and a change clears exactly what it touches.
const part = (v) =>
  v == null || v === "" ? "-" : encodeURIComponent(String(v));
// The elements in one order, each once: the same picks always give one key.
export const elementList = (elements = []) =>
  [
    ...new Set(
      elements.map((e) => String(typeof e === "object" && e ? e.id : e).trim()),
    ),
  ]
    .filter(Boolean)
    .sort();
const names = [
  "companyId",
  "userId",
  "projectId",
  "workItemId",
  "day",
  "shift",
  "activityId",
];
export const siteKey = (scope) =>
  [
    "site",
    ...names.map((n) => part(scope[n])),
    elementList(scope.elements).map(encodeURIComponent).join("+") || "-",
  ].join("/");
export function readSiteKey(key) {
  const [head, ...rest] = String(key).split("/");
  if (head !== "site" || rest.length !== names.length + 1) return null;
  const value = (v) => (v === "-" ? null : decodeURIComponent(v));
  return {
    ...Object.fromEntries(names.map((n, i) => [n, value(rest[i])])),
    elements:
      rest.at(-1) === "-" ? [] : rest.at(-1).split("+").map(decodeURIComponent),
  };
}
// Does a change touch what is kept under a key? The change names only what it
// knows: { projectId } alone touches everything of the project.
export function touches(change, key) {
  const scope = readSiteKey(key);
  if (!scope) return false;
  return (
    names.every(
      (n) =>
        change[n] == null || scope[n] == null || String(change[n]) === scope[n],
    ) &&
    (!change.elements?.length ||
      !scope.elements.length ||
      elementList(change.elements).some((e) => scope.elements.includes(e)))
  );
}
