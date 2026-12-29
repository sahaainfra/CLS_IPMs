// The two lists of BIM on paper, with the sign-off of the projects.
import { disciplines, reportColumns, requirementStates, versionStates } from "../../../shared/bim.js";
import { todayIST } from "../../../shared/today";
import { api } from "../../platform/api/client";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument } from "../../platform/print/reportDocument";
import { indianDay } from "./parts";
const paper = (key, title, project, user, columns, rows, filters = "") =>
  reportDocument({
    key,
    chain: "projects",
    title,
    project: !project || project === "all" ? "All" : project,
    period: todayIST(),
    filters,
    query: {},
    user,
    approved: false,
    columns,
    rows,
    totals: null,
  });
// The whole list, not only the page that is open.
export function ModelDownloads({ actor, scope, query, t }) {
  async function load() {
    const rows = [];
    let d;
    do {
      d = await api("bim/models", {
        project: scope || "all",
        query: { ...query, page: String(rows.length / 200 + 1), size: "200" },
      });
      rows.push(...d.rows);
    } while (d.rows.length && rows.length < d.total);
    return paper(
      "bim-models",
      "BIM models",
      scope,
      actor,
      reportColumns.models,
      rows.map((r) => ({
        title: r.title,
        building: r.building,
        discipline: disciplines[r.discipline],
        author: r.author ?? "",
        version: r.versionNo ?? "",
        state: r.sent ? "Waiting for release" : (versionStates[r.state] ?? "No file yet"),
        size: r.size ? Math.round((r.size / 1048576) * 100) / 100 : null,
        sentBy: r.sentBy ?? "",
        sentOn: indianDay(r.sentAt)?.slice(0, 10) ?? null,
      })),
    );
  }
  return <DownloadButtons report={load} t={t} />;
}
export const SheetDownloads = ({ actor, sheet, t }) => (
  <DownloadButtons
    t={t}
    report={() =>
      paper(
        "bim-requirements",
        "Model requirements sheet",
        sheet.projectId,
        actor,
        reportColumns.requirements,
        sheet.lines.map((l, i) => ({
          no: i + 1,
          words: l.words,
          source: [l.clause, l.page && "Page " + l.page].filter(Boolean).join(", "),
          state: requirementStates[l.state],
          note: l.note ?? "",
        })),
      )
    }
  />
);
