export const defaults = {
  textSize: "normal",
  density: "compact",
  openGroups: [0, 2],
};
export function preferenceErrors(patch) {
  if (
    !patch ||
    Array.isArray(patch) ||
    typeof patch !== "object" ||
    !Object.keys(patch).length ||
    Object.keys(patch).some((k) => !Object.hasOwn(defaults, k))
  )
    return { form: "Choose a display setting." };
  const fields = {};
  if ("textSize" in patch && !["normal", "xl"].includes(patch.textSize))
    fields.textSize = "Choose normal or XL text.";
  if ("density" in patch && !["compact", "comfortable"].includes(patch.density))
    fields.density = "Choose compact or comfortable spacing.";
  if (
    "openGroups" in patch &&
    (!Array.isArray(patch.openGroups) ||
      patch.openGroups.length > 100 ||
      !patch.openGroups.every(
        (v) => Number.isInteger(v) && v >= 0 && v < 100,
      ) ||
      new Set(patch.openGroups).size !== patch.openGroups.length)
  )
    fields.openGroups = "Choose valid menu groups.";
  return fields;
}
