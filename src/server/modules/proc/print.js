import { randomUUID } from "node:crypto";
import { longDay, longTime, printPaper } from "../core/documentFormats.js";
import { changedWords, signatures } from "../core/signatures.js";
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
// names it with `docType` and `docId`; `outside` is the other party that signs
// in place of an approval, and `accepts` the one that signs beside our own people.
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
    accepts,
    // Boxes of a paper whose people are known without an approval chain.
    people,
    // Who made the paper, where that is not the person who prints it.
    maker,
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
    undefined,
    rest.q?.view !== "pages",
  );
  const boxes = signed.signOff.map((s) => ({
    ...s,
    at: readable(s.at),
    state: s.name ? "signed" : signed.approved ? "none" : "waiting",
  }));
  if (maker) Object.assign(boxes[0], maker);
  const signing = outside
    ? { boxes }
    : await signatures(g.deps, g.actor).sign(boxes, { docType, docId });
  return printPaper(g.deps, g.actor, {
    projectId: g.projectId,
    signed: signing,
    docType: issueType,
    docId: issueId,
    issued: signed.approved && !signing.changed,
    data: {
      ...data,
      signNote: signing.changed ? changedWords : data.signNote,
      people:
        people ??
        (outside
          ? [
              boxes[0],
              {
                role: "Accepted by the other party",
                state: "outside",
                org: outside,
              },
            ]
          : [
              ...signing.boxes,
              ...(accepts
                ? [
                    {
                      role: "Accepted by the other party",
                      state: "outside",
                      org: accepts,
                    },
                  ]
                : []),
            ]),
    },
    ...rest,
  });
}
export { longDay, longTime };
