import { core } from "../index.js";

export function value(key, n, t = (s) => s) {
  const number = typeof n === "number" ? n.toLocaleString("en-IN") : t(n);
  return key === "holidays" ? number + " " + t("days") : number;
}
export function rowToItem({ permission, ...row }, t = (s) => s) {
  return {
    ...row,
    openPermission: permission,
    step: row.stepBar.at,
    title: t(row.title),
    label: t(row.label),
    date: new Date(row.due).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      timeZone: "Asia/Kolkata",
    }),
  };
}
export const homeConfig = {
  titleKey: "Company set-up",
  subtitleKey:
    "Company details, financial years, number series, parameters and holidays",
  mainAction: {
    tile: "series",
    labelKey: "New number series",
    to: core[3].path + "?tab=new",
    permission: "core.numbering.create",
  },
  value,
  rowToItem,
  tiles: [
    ["series", "Number series", 3, ""],
    ["fy", "Financial year", 2, ""],
    ["holidays", "Holidays 2027", 0, "", "/calendar"],
    ["checks", "Set-up checks open", 4, "error"],
  ].map(([key, labelKey, i, tone, to]) => ({
    key,
    labelKey,
    to: to ?? core[i].path,
    permission: core[i].permission,
    tone,
  })),
};
