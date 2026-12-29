import { submittalStages } from "../../../shared/engg";
// What the list and the record of a design submittal say in the same words.
// The short names of the stages, for a step, a badge and a heading.
export const stageNames = {
  ...submittalStages,
  OUR_CHECK: "Our check",
  PROOF_CHECK: "Proof check",
  IFC: "IFC",
};
export const nameOf = (x) =>
  x.drawingNo + (x.revision ? " Rev " + x.revision : "");
// "13 of 14 days", "4 days", or a dash before it has come.
export const dayLine = (x, t) =>
  x.days === null
    ? "—"
    : x.allowed === null
      ? t.count("{count} days", x.days)
      : t(x.days + " of " + x.allowed + " days");
// On time or Late, what holds it, and the day it is due.
export function DayWord({ x, t, dates }) {
  return (
    <span className="dspWord">
      {x.word && (
        <span
          className="enggState"
          data-tone={x.word === "Late" ? "bad" : "good"}
        >
          {t(x.word)}
        </span>
      )}
      {x.heldBy && (
        <span className="enggState" data-tone="bad">
          {t("Held by " + x.heldBy)}
        </span>
      )}
      {x.dueOn && (
        <small>
          {t(x.since ? "Due on" : "Planned for")} {dates(x.dueOn)}
        </small>
      )}
      {!x.word && !x.heldBy && !x.dueOn && "—"}
    </span>
  );
}
