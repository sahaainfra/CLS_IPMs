import { check } from "../eng/validators.js";
// The sections that other modules add to My day. The list stands in a file of
// its own, so that a module may add its section before My day itself is loaded.
export const sections = new Map();
export function registerMyDaySection(code, fn) {
  check(!sections.has(code) && typeof fn === "function");
  sections.set(code, fn);
  return () => sections.delete(code);
}
