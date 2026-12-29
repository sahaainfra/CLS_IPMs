// The options of Quality. The book of options (core/optionBook.js) keeps the
// values, their history and the refused changes.
import {
  alwaysOn,
  qaFlag as flag,
  qaOptions,
  settingsEdit,
} from "../../../shared/qa.js";
import { qaPageBuilt } from "../../../shared/qaPages.js";
import { holdEdit, holdPath } from "../../../shared/stores.js";
import { can } from "../../platform/authz/index.js";
import { optionBook } from "../core/optionBook.js";
import { holdRule } from "../inv/holds.js";
import { store } from "../updates/store.js";
import { qaProjects, qaScope } from "./service.js";
const book = optionBook({
  table: "qa_options",
  options: qaOptions,
  right: settingsEdit,
  flag,
  built: qaPageBuilt,
  denied: "Quality access denied",
  scope: qaScope,
  projects: qaProjects,
});
export const { optionOf } = book;
// The hold of received material until its test report is a rule of Stores. It has
// no second switch here: the page shows it and opens the page that changes it.
const whole = (deps, actor, answer) => ({
  ...answer,
  hold: {
    path: holdPath,
    projects: answer.projects.map((p) => ({
      projectId: p.code,
      on: !!holdRule(store(deps, actor), p.code, null).hold,
      canChange: can(actor, holdEdit, { projectId: p.code }),
    })),
  },
  always: alwaysOn.map(({ page, ...rule }) => ({
    ...rule,
    waits: !!page && !qaPageBuilt(page),
  })),
});
export const getSettings = (deps, r) =>
  whole(deps, r.actor, book.getSettings(deps, r));
export const putSettings = (deps, r) =>
  whole(deps, r.actor, book.putSettings(deps, r));
export const routes = [
  ["get", "/qa/settings", settingsEdit, getSettings],
  ["put", "/qa/settings", settingsEdit, putSettings],
];
