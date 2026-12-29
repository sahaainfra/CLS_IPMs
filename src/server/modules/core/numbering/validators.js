import {
  validActivityCode,
  validItemCode,
  validMachineCode,
  validPrefix,
  validProject,
  validWbsCode,
} from "../../../../shared/numbering.js";
import { check } from "../../eng/validators.js";
export function parsePreview({ series, projectId }) {
  check(
    typeof series === "string" &&
      /^(?:[A-Z][A-Z0-9_]{1,31}|(?:item|machine):[A-Z]{2,6})$/.test(series),
    422,
    "Invalid number series",
  );
  check(
    projectId === undefined || validProject(projectId),
    422,
    "Invalid project code",
  );
  return { series, projectId };
}
export function validateCode(type, code, { projectId, mask } = {}) {
  const ok =
    type === "item"
      ? validItemCode(code)
      : type === "machine"
        ? validMachineCode(code)
        : type === "wbs"
          ? validWbsCode(code, projectId)
          : type === "activity"
            ? validActivityCode(code, mask)
            : false;
  check(ok, 422, "Invalid " + type + " code");
  return code;
}
export function assertCategoryPrefixChange(previous, next, hasItems) {
  check(validPrefix(next), 422, "Use two to six uppercase letters");
  check(
    previous === next || !hasItems,
    409,
    "A category with items cannot change its prefix",
  );
}
export function definition(input) {
  const { series } = parsePreview(input);
  const code = series.includes(":");
  const prefix = input.prefix ?? series.split(":").at(-1);
  const padding = input.padding ?? (code ? 5 : 4),
    reset = input.reset ?? "NEVER",
    next = input.next_no ?? 1;
  const format = input.format ?? "{PREFIX}-{SEQ:" + padding + "}";
  check(
    Number.isInteger(padding) &&
      padding >= 1 &&
      padding <= 12 &&
      Number.isSafeInteger(next) &&
      next > 0 &&
      next <= 2147483646,
    422,
    "Invalid padding or first number",
  );
  check(
    typeof prefix === "string" &&
      /^[A-Z][A-Z0-9_]{1,31}$/.test(prefix) &&
      typeof format === "string" &&
      format.length <= 100 &&
      /^(?:\{(?:PREFIX|PROJECT|FY|YY|SEQ:(?:[1-9]|1[0-2]))\}|[A-Z0-9./_-])+$/.test(
        format,
      ) &&
      format.includes("{SEQ:" + padding + "}") &&
      format.match(/\{SEQ:/g)?.length === 1,
    422,
    "Invalid series format or padding",
  );
  check(
    reset === "NEVER" || (reset === "YEARLY" && /\{(FY|YY)\}/.test(format)),
    422,
    "Yearly reset requires financial year in the number",
  );
  if (code)
    check(
      prefix === series.split(":")[1] &&
        format === "{PREFIX}-{SEQ:5}" &&
        next <= 99999,
      422,
      "Invalid item or machine series",
    );
  return { series, prefix, padding, reset, format, next_no: next };
}
