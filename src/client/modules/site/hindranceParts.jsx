// Small parts that the pages of the hindrance register share.
import { dayCount, hindranceStates } from "../../../shared/siteHindrance";
import "./hindrances.css";
// "Open" is also the word of a button. Where a language keeps the two apart, an
// open hindrance reads "not ended".
export const stateWord = (state, t) =>
  t(
    state === "OPEN" && t("Open") !== "Open"
      ? "Not ended"
      : hindranceStates[state],
  );
export const daysWord = (milli, t) =>
  dayCount(milli) + " " + t(milli === 1000 ? "day" : "days");
export const HindranceState = ({ row, t }) => (
  <span
    className="siteState"
    data-tone={
      row.state === "CLOSED"
        ? "good"
        : row.state === "OPEN" || (row.state === "DRAFT" && row.sentBack)
          ? "bad"
          : undefined
    }
    data-state={row.state}
  >
    {row.state === "DRAFT" && row.sentBack ? t("Sent back") : stateWord(row.state, t)}
  </span>
);
export const toldOf = (answer) =>
  answer.conflict
    ? "The server holds another version. Pick the one to keep."
    : answer.queued
      ? "Saved on this phone. It goes when there is signal."
      : "";
