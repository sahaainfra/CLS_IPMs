// The addresses of the register: list, drawing, revisions, release, elements,
// the drawings of the site and the import.
import {
  drawingCreate,
  drawingImport,
  drawingRelease,
  drawingView,
} from "../../../shared/engg.js";
import { atomic } from "../updates/store.js";
import { ownReport } from "../core/ownedReports.js";
import { compareRevisions, drawingPage, revisionFile } from "./drawingPage.js";
import { addElements, listElements, removeElement } from "./elements.js";
import { importRegister } from "./importRegister.js";
import { releaseRevision, submitForIssue } from "./issue.js";
import { addRevision, createDrawing, setFile } from "./register.js";
import {
  listDrawings,
  registerFile,
  registerSheet,
  siteDrawings,
} from "./registerList.js";
export const importPath = "/engg/drawings/import";
ownReport("engg", (deps, actor, _key, q) => registerSheet(deps, actor, q));
// A new revision comes with its file when the person has it at hand.
const newRevision = (deps, r, key) =>
  atomic(deps.db, () => {
    const id = addRevision(deps, r.actor, r.body);
    if (r.body.fileId) setFile(deps, r.actor, id, r.body.fileId, key + "-file");
    return { id };
  });
export const routes = [
  ["get", "/engg/drawings", drawingView, listDrawings],
  ["get", "/engg/drawings/export", drawingView, (d, r) => registerFile(d, r.actor, r.query)],
  ["get", "/engg/drawings/compare", drawingView, compareRevisions],
  ["get", "/engg/drawings/:id", drawingView, drawingPage],
  ["get", "/engg/site-drawings", drawingView, siteDrawings],
  ["get", "/engg/elements", drawingView, listElements],
  ["get", "/engg/revisions/:id/file", drawingView, revisionFile],
  ["post", "/engg/drawings", drawingCreate, (d, r) => ({ id: createDrawing(d, r.actor, r.body) }), 201],
  ["post", importPath, drawingImport, importRegister, 201],
  ["post", "/engg/revisions", drawingCreate, newRevision, 201],
  [
    "post",
    "/engg/revisions/:id/file",
    drawingCreate,
    (d, r, key) => ({ id: setFile(d, r.actor, r.params.id, r.body?.fileId, key) }),
  ],
  [
    "post",
    "/engg/revisions/:id/submit",
    drawingCreate,
    (d, r, key) => {
      submitForIssue(d, r, key);
      return { id: r.params.id };
    },
  ],
  [
    "post",
    "/engg/revisions/:id/release",
    drawingRelease,
    (d, r) => ({ id: releaseRevision(d, r) }),
  ],
  ["post", "/engg/revisions/:id/elements", drawingCreate, addElements, 201],
  ["delete", "/engg/elements/:id", drawingCreate, removeElement],
];
// A drawing opens in the reader of the browser.
export const showFile = (res, { bytes, mime, name }) =>
  res
    .set({
      "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'",
      "Content-Disposition": "inline; filename*=UTF-8''" + encodeURIComponent(name),
    })
    .type(mime)
    .send(bytes);
