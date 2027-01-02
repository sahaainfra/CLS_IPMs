// The options of Site work. The book of options (core/optionBook.js) keeps the
// values, their history and the refused changes.
import {
  settingsEdit,
  siteFlag as flag,
  siteOptions,
} from "../../../shared/site.js";
import { sitePageBuilt } from "../../../shared/sitePages.js";
import { optionBook } from "../core/optionBook.js";
import { store } from "../updates/store.js";
import { siteProjects, siteScope } from "./service.js";
const book = optionBook({
  table: "site_options",
  options: siteOptions,
  right: settingsEdit,
  flag,
  built: sitePageBuilt,
  denied: "Site work access denied",
  // Called later: the service of the module reads its options from here.
  scope: (...a) => siteScope(...a),
  projects: (...a) => siteProjects(...a),
});
export const { optionOf, getSettings, putSettings } = book;
// The hindrance register has a page only where a project keeps one.
export const registerKept = (deps, actor, projects) => {
  const s = store(deps, actor);
  return projects.some((p) => optionOf(s, p.code, "site.opt.hindrance"));
};
// The page of the productivity goes with its option.
export const productivityKept = (deps, actor, projects) => {
  const s = store(deps, actor);
  return projects.some((p) => optionOf(s, p.code, "site.opt.productivity"));
};
export const routes = [
  ["get", "/site/settings", settingsEdit, getSettings],
  ["put", "/site/settings", settingsEdit, putSettings],
];
