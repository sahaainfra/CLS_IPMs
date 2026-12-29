// The sections that other modules add to My day. This file imports nothing, so
// that a module may add its section before My day itself is loaded.
export const sections = new Map();
export function registerMyDaySection(code, fn) {
  if (sections.has(code) || typeof fn !== "function")
    throw Error("My day section " + code + " is there already or has no function");
  sections.set(code, fn);
  return () => sections.delete(code);
}
