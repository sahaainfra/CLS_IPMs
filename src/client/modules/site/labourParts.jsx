// Small parts that the pages of the daily labour share.
import { Minus, Plus } from "lucide-react";
import { labourStates } from "../../../shared/siteLabour";
import { compareWith } from "./SiteQueue";
import "./labour.css";
export const percent = (bp) => (bp / 100).toFixed(2) + " %";
export const LabourState = ({ row, t }) => (
  <span
    className="siteState"
    data-state={row.state}
    data-tone={
      row.reversed_at || (row.sent_back && row.state === "DRAFT")
        ? "bad"
        : row.state === "APPROVED"
          ? "good"
          : undefined
    }
  >
    {t(
      row.reversed_at
        ? "Corrected"
        : row.sent_back && row.state === "DRAFT"
          ? "Sent back"
          : labourStates[row.state],
    )}
  </span>
);
// Short, Excess or Balanced, with the people and the per cent that are missing.
export const ShortWord = ({ row, t }) =>
  row.word ? (
    <span className="labourWord" data-word={row.word}>
      {t(row.word)}
      {row.short?.missing > 0 &&
        ` ${row.short.missing} (${percent(row.short.bp)})`}
    </span>
  ) : null;
// A number with a button on each side, large enough for a thumb. An empty value
// is "not entered", which is not the same as nobody.
export function Stepper({ label, value, change, step = 1, most = 10000 }) {
  const set = (n) =>
    change(Math.min(most, Math.max(0, Math.round(n * 1000) / 1000)));
  return (
    <span className="labourStep">
      <button
        type="button"
        aria-label={label + " −"}
        disabled={!value}
        onClick={() => set((value ?? 0) - step)}
      >
        <Minus size={16} aria-hidden="true" />
      </button>
      <input
        type="number"
        inputMode={step === 1 ? "numeric" : "decimal"}
        min="0"
        max={most}
        step={step === 1 ? 1 : 0.001}
        aria-label={label}
        value={value ?? ""}
        onChange={(e) =>
          e.target.value === "" ? change(null) : set(Number(e.target.value))
        }
      />
      <button
        type="button"
        aria-label={label + " +"}
        onClick={() => set((value ?? 0) + step)}
      >
        <Plus size={16} aria-hidden="true" />
      </button>
    </span>
  );
}
// The rows by a key, in the order they came. Older phones have no Map.groupBy.
/** @returns {[string, any[]][]} */
export function byKey(rows, keyOf) {
  const groups = new Map();
  for (const r of rows)
    groups.set(keyOf(r), [...(groups.get(keyOf(r)) ?? []), r]);
  return [...groups];
}
const people = (lines, kind) =>
  String(
    (lines ?? [])
      .filter((l) => l.category === kind)
      .reduce((n, l) => n + l.headcount, 0),
  );
// Both versions of a paper that changed while this phone had no signal.
const beside = (mine, now, kind) =>
  /** @type {[string,string]} */ ([
    people(mine.lines, kind),
    people(now.lines, kind),
  ]);
compareWith("site/labour", (mine, now, t) => [
  [t("Our gang"), ...beside(mine, now, "OWN_GANG")],
  [t("Hired labour"), ...beside(mine, now, "HIRED")],
  [t("Subcontractors"), ...beside(mine, now, "SUBCONTRACTOR")],
  [
    t("State"),
    t(mine.send ? labourStates.SUBMITTED : labourStates.DRAFT),
    t(labourStates[now.state] ?? "—"),
  ],
]);
