// Parts that the pages of the daily progress report share.
import { dprSections as sectionWords, dprStates } from "../../../shared/siteDpr";
import { fullDate } from "../../../shared/longDate";
import { compareWith } from "./SiteQueue";
import { amount } from "./deskParts";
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
// Done against planned of one work, with its per cent.
export const DoneText = ({ x }) => (
  <>
    {amount(x.doneMilli)}
    {x.plannedMilli ? " / " + amount(x.plannedMilli) : ""} {x.unit}
    {x.shareBp !== null && x.shareBp !== undefined && " · " + percent(x.shareBp)}
  </>
);
/** The record that a figure comes from, and the way to it. */
export function From({ source, projectId, hasPath, go, t }) {
  const { path, id, ref } = source;
  return path && hasPath(path) ? (
    <button
      type="button"
      className="dprFrom"
      aria-label={t("From") + " " + ref}
      // The list of the machine logs has no page for one log.
      onClick={() =>
        go(path, "All", path === "/plant/logs" ? "" : id, projectId)
      }
    >
      {ref}
    </button>
  ) : (
    <small className="dprRef">{ref}</small>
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
