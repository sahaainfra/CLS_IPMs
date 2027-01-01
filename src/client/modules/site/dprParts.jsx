// Parts that the pages of the daily progress report share.
import { dprSections as sectionWords, dprStates } from "../../../shared/siteDpr";
import { fullDate } from "../../../shared/longDate";
import { compareWith } from "./SiteQueue";
import "./labour.css";
import "./dpr.css";
export const percent = (bp) => (bp / 100).toFixed(bp % 100 ? 2 : 0) + " %";
export const DprState = ({ row, t }) => (
  <span
    className="siteState"
    data-state={row.state}
    data-tone={
      row.state === "APPROVED"
        ? "good"
        : row.sentBack && row.state === "DRAFT"
          ? "bad"
          : undefined
    }
  >
    {t(
      row.sentBack && row.state === "DRAFT" ? "Sent back" : dprStates[row.state],
    )}
  </span>
);
/** The records behind the figures of a section, each once, with the way to them.
 * A row names its record in words. */
export function Records({ sources, projectId, hasPath, go, t }) {
  const list = [
    ...new Map(
      sources.filter((x) => x.path && hasPath(x.path)).map((x) => [x.id, x]),
    ).values(),
  ];
  if (!list.length) return null;
  return (
    <div className="siteButtons dprRecords">
      <small>{t("From")}</small>
      {list.map(({ path, id, ref }) => (
        <button
          key={id}
          type="button"
          aria-label={t("From") + " " + ref}
          // The list of the machine logs has no page for one log.
          onClick={() =>
            go(path, "All", path === "/plant/logs" ? "" : id, projectId)
          }
        >
          {ref}
        </button>
      ))}
    </div>
  );
}
// The words of the phone beside the ones of the server.
compareWith("site/dprs", (mine, now, t) => [
  [t("Date"), mine.day ? fullDate(mine.day) : fullDate(now.day), fullDate(now.day)],
  ...[
    ...new Set([
      ...Object.keys(mine.remarks ?? {}),
      ...Object.keys(now.remarks ?? {}),
    ]),
  ].map(
    (k) =>
      /** @type {[string,string,string]} */ ([
        t("Remarks") + " · " + t(sectionWords[k]),
        mine.remarks?.[k] || "—",
        now.remarks?.[k] || "—",
      ]),
  ),
  [
    t("State"),
    t(mine.send ? dprStates.SUBMITTED : dprStates.DRAFT),
    t(dprStates[now.state] ?? "—"),
  ],
]);
