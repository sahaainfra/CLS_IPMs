// The options of Safety. The book of options (core/optionBook.js) keeps the
// values, their history and the refused changes.
import {
  alwaysOn,
  hseFlag as flag,
  hseOptions,
  settingsEdit,
} from "../../../shared/hse.js";
import { hsePageBuilt } from "../../../shared/hsePages.js";
import { check } from "../eng/validators.js";
import { optionBook } from "../core/optionBook.js";
import { hseProjects, hseScope } from "./service.js";
const book = optionBook({
  table: "hse_options",
  options: hseOptions,
  right: settingsEdit,
  flag,
  built: hsePageBuilt,
  denied: "Safety access denied",
  scope: hseScope,
  projects: hseProjects,
});
export const { optionOf } = book;
export const option = (g, key) => optionOf(g.s, g.projectId, "hse.opt." + key);
// Off: a project records and warns. No amount, debit note or posting is made for it, also
// not of a paper that waited while the option was switched off.
export const penaltiesOn = (g) => check(option(g, "penalties"), 409, "Penalties are off for this project");
export const whilePenaltiesOn = (g, row, { action }) => action === "approve" && penaltiesOn(g);
const whole = (answer) => ({
  ...answer,
  always: alwaysOn.map(({ page, ...rule }) => ({
    ...rule,
    waits: !!page && !hsePageBuilt(page),
  })),
});
export const getSettings = (deps, r) => whole(book.getSettings(deps, r));
export const putSettings = (deps, r) => whole(book.putSettings(deps, r));
export const routes = [
  ["get", "/hse/settings", settingsEdit, getSettings],
  ["put", "/hse/settings", settingsEdit, putSettings],
];
