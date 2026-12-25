import { randomUUID } from "node:crypto";
import { longDay, printPaper } from "../core/documentFormats.js";
import { reports } from "../core/reports.js";
import { today } from "../updates/store.js";
// "17/12/2026, 10:00:00 am" of the sign-off as "17 Dec 2026, 10:00 am".
const readable = (at) =>
  at.replace(
    /(\d+)\/(\d+)\/(\d{4}), (\d+:\d+):\d+ ([ap]m)/gi,
    (_, d, m, y, time, half) =>
      longDay(`${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`) +
      ", " +
      time +
      " " +
      half,
  );
// One procurement paper with its sign-off. A paper with an approval of its own
// names it with `docType` and `docId`; `outside` is the other party that signs.
export async function paper(
  g,
  {
    reportKey,
    filters,
    docType,
    docId,
    issueType = docType,
    issueId = docId,
    outside,
    data,
    ...rest
  },
) {
  const signed = reports(g.deps, g.actor).create(
    {
      reportKey,
      period: today(g.deps).split("-").reverse().join("."),
      projectId: g.projectId,
      fileName:
        [reportKey, today(g.deps).slice(0, 7), g.projectId].join("-") + ".pdf",
      rowCount: data.lines.length,
      filters,
      docType,
      docId,
    },
    randomUUID(),
  );
  const boxes = signed.signOff.map((s) => ({
    ...s,
    at: readable(s.at),
    state: s.name ? "signed" : "waiting",
  }));
  return printPaper(g.deps, g.actor, {
    projectId: g.projectId,
    docType: issueType,
    docId: issueId,
    issued: signed.approved,
    data: {
      ...data,
      people: outside
        ? [
            boxes[0],
            {
              role: "Accepted by the other party",
              state: "outside",
              org: outside,
            },
          ]
        : boxes,
    },
    ...rest,
  });
}
export { longDay };
