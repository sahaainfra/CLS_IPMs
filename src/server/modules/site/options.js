// The options of Site work. The book of options (core/optionBook.js) keeps the
// values, their history and the refused changes.
import {
  settingsEdit,
  siteFlag as flag,
  siteOptions,
} from "../../../shared/site.js";
import { sitePageBuilt } from "../../../shared/sitePages.js";
import { optionBook } from "../core/optionBook.js";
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
export const routes = [
  ["get", "/site/settings", settingsEdit, getSettings],
  ["put", "/site/settings", settingsEdit, putSettings],
];
