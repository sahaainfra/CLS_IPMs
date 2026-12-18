const matches = (value, pattern) =>
  typeof value === "string" && pattern.test(value);
export const validPrefix = (value) => matches(value, /^[A-Z]{2,6}$/);
export const validItemCode = (value) => matches(value, /^[A-Z]{2,6}-\d{5}$/);
export const validMachineCode = validItemCode;
export const validProject = (value) =>
  matches(value, /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/);
export function validWbsCode(value, project) {
  if (typeof value !== "string") return false;
  const [code, ...parts] = value.split(".");
  return (
    validProject(code) &&
    (project === undefined || code === project) &&
    /^\d{2}(?:\.\d{3}(?:\.\d{2})?)?$/.test(parts.join("."))
  );
}
// Project masks are data. A is an uppercase letter, # a digit, X either.
export function validActivityCode(code, mask) {
  if (
    typeof mask !== "string" ||
    !mask.length ||
    mask.length > 100 ||
    typeof code !== "string" ||
    code.length !== mask.length
  )
    return false;
  return [...mask].every((ch, i) =>
    ch === "A"
      ? /[A-Z]/.test(code[i])
      : ch === "#"
        ? /[0-9]/.test(code[i])
        : ch === "X"
          ? /[A-Z0-9]/.test(code[i])
          : ch === code[i],
  );
}
export function financialYear(date) {
  const ist = new Date(new Date(date).getTime() + 330 * 60000);
  const year = ist.getUTCFullYear() - (ist.getUTCMonth() < 3 ? 1 : 0);
  return year + "-" + String((year + 1) % 100).padStart(2, "0");
}
