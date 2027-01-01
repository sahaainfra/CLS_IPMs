import { createHash } from "node:crypto";
import {
  alertReport,
  bcaLevels,
  bcaReport,
  bcaWords,
} from "../../../shared/budgetActual.js";
import { fullDate } from "../../../shared/longDate.js";
import { cash } from "../../../shared/rupees.js";
import { ownReport } from "../core/ownedReports.js";
import { reportPaper } from "../core/reportPaper.js";
import { check } from "../eng/validators.js";
import { today } from "../updates/store.js";
import { budgetActual } from "./budgetActual.js";
import { listAlerts } from "./budgetAlerts.js";
// Budget against actual and the budget alerts as Excel and PDF, in the report
// standard of the ERP. The figures are those of the page.
const column = (key, label, width, type = undefined) => ({
  key,
  label,
  width,
  ...(type && { type }),
});
const measures = [
  column("budget", "Budget", 20, "money"),
  column("committed", "Committed open", 20, "money"),
  column("actual", "Actual", 20, "money"),
  column("balance", "Balance", 20, "money"),
  column("earned", "Earned", 20, "money"),
  column("variance", "Variance", 20, "money"),
  column("word", "Status", 16),
];
const figures = (r) => ({
  budget: r.budgetPaise,
  committed: r.committedPaise,
  actual: r.actualPaise,
  balance: r.balancePaise,
  earned: r.earnedPaise,
  variance: r.variancePaise,
  word: bcaWords[r.word] ?? "",
});
const sheets = {
  [bcaReport](deps, a, q) {
    const d = budgetActual(deps, a, { ...q, project: q.projectId });
    return {
      title: "Budget against committed against actual",
      name: d.budget
        ? d.budget.reference + " Rev " + d.budget.revision
        : "No approved budget",
      project: d.project,
      from: d.asOf,
      to: d.asOf,
      filters: { level: d.level, asOf: d.asOf },
      columns: [
        column("head", bcaLevels[d.level], 34),
        ...measures,
      ],
      rows: d.groups.flatMap((g) => [
        ...g.rows.map((r) => ({
          head: [r.code, r.name].filter(Boolean).join(" · "),
          ...figures(r),
        })),
        { head: "Total: " + g.name, ...figures(g.total) },
      ]),
      totals: { head: "Total", ...figures(d.total) },
      notes:
        "Earned is the budget of each work by the progress of its activities. It is known for today only.",
    };
  },
  [alertReport](deps, a, q) {
    const d = listAlerts(deps, a, { ...q, project: q.projectId });
    return {
      title: "Budget alerts",
      name: "",
      project: d.project,
      from: today(deps),
      to: today(deps),
      filters: {},
      columns: [
        column("day", "Date", 13),
        column("line", "Budget line", 40),
        column("level", "Level", 10),
        column("cause", "After", 16),
        column("budget", "Budget", 20, "money"),
        column("used", "Committed and actual", 20, "money"),
        column("over", "Over", 18, "money"),
        column("told", "Told to", 18),
        column("seen", "Seen by", 26),
        column("done", "What was done", 44),
      ],
      rows: d.rows.map((r) => ({
        day: fullDate(r.at.slice(0, 10)),
        line: [r.wbs, r.costCode, r.item].filter(Boolean).join(" · "),
        level: r.levelBp / 100 + " %",
        cause: r.cause,
        budget: r.budgetPaise,
        used: r.usedPaise,
        over: r.overPaise,
        told: r.toldTo ?? "",
        seen: r.seenBy
          ? r.seenBy + ", " + fullDate(r.seenAt.slice(0, 10))
          : "",
        done: r.releases
          .map((x) =>
            [x.number, releaseWords[x.state], cash(x.amountPaise), x.reason].join(
              " · ",
            ),
          )
          .join("; "),
      })),
      totals: null,
    };
  },
};
const releaseWords = {
  SUBMITTED: "Waiting",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
export function budgetSheet(deps, a, key, q) {
  const { project, ...sheet } = sheets[key](deps, a, q),
    result = {
      key,
      logKey: key,
      projectId: project,
      asOf: sheet.to,
      ...sheet,
    };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
export function budgetFile(deps, a, key, { project, ...q }) {
  check(["pdf", "xlsx"].includes(q.format), 422, "Choose Excel or PDF");
  return reportPaper(
    deps,
    a,
    budgetSheet(deps, a, key, { ...q, projectId: project }),
    { ...q, projectId: project, id: undefined },
  );
}
ownReport("fin-budget-actual", budgetSheet);
