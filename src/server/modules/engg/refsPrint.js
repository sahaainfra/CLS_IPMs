// "Drawing references" on a paper: number, revision, title, what became of the
// revision up to the day of the print, and a code that opens the file.
import { filePath } from "../../../shared/engg.js";
import { fullDate } from "../../../shared/longDate.js";
import { linkCode } from "../../platform/print/checkCode.js";
import { store } from "../updates/store.js";
import { refStates } from "./refLookup.js";
import { revName } from "./service.js";
const status = (x) =>
  x?.supersededAt
    ? `superseded on ${fullDate(x.supersededAt)} by ${revName(x.supersededBy ?? "—")}`
    : (x?.statusWord ?? "Not usable");
// refs: the drawing_refs_json of one record or of many. Spread the answer into
// the data of the paper: { drawings, qrs }.
export function drawingRefsBlock({ deps, actor, projectId, refs }) {
  const list = [...new Map(refs.map((x) => [x.revisionId, x])).values()].sort(
      (a, b) =>
        a.drawingNo.localeCompare(b.drawingNo) ||
        a.revision.localeCompare(b.revision, "en", { numeric: true }),
    ),
    states = list.length
      ? refStates(store(deps, actor), projectId, list)
      : new Map();
  return {
    drawings: list.map((x, n) => ({
      number: x.drawingNo,
      revision: revName(x.revision),
      title: x.title,
      status: status(states.get(x.revisionId)),
      issued: fullDate(states.get(x.revisionId)?.issuedAt),
      code: "drawing" + n,
    })),
    qrs: Object.fromEntries(
      list.map((x, n) => [
        "drawing" + n,
        linkCode(
          `${deps.config.origin ?? ""}/#${filePath}?id=${x.revisionId}&project=${projectId}`,
        ),
      ]),
    ),
  };
}
