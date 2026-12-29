import { responses } from "../../../shared/engg";
import { letterWords } from "../../../shared/enggMovement";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { rev } from "./drawingParts";
// What the pages of the transmittals, the copies and the queries share.
const tones = {
  WAITING: "wait",
  SUBMITTED: "wait",
  A: "good",
  B: "good",
  C: "bad",
  D: "bad",
  WITHDRAWN: "none",
  DRAFT: "none",
};
// The answers in a narrow row. The record and the wide list have the full words.
const shortAnswers = { A: "Approved", B: "With comments", C: "Resubmit", D: "Rejected" };
export const letterWord = (x, t, narrow = false) =>
  Object.hasOwn(responses, x.stands)
    ? x.stands + " " + t((narrow ? shortAnswers : responses)[x.stands])
    : x.overdue
      ? t("Overdue")
      : x.stands === "DRAFT" && x.sentBack
        ? t("Sent back")
        : x.stands === "DRAFT" && x.onRelease
          ? t("Waits for release")
          : t(letterWords[x.stands]);
export const LetterState = ({ x, t }) => (
  <span
    className="enggState"
    data-tone={x.overdue || (x.stands === "DRAFT" && x.sentBack) ? "bad" : tones[x.stands]}
  >
    {letterWord(x, t)}
  </span>
);
export const queryTone = (x) =>
  x.overdue || (x.state === "DRAFT" && x.word === "Sent back")
    ? "bad"
    : { CLOSED: "good", WITHDRAWN: "none" }[x.state] ?? "wait";
export const QueryState = ({ x, t }) => (
  <span className="enggState" data-tone={queryTone(x)}>
    {t(x.word)}
  </span>
);
// The beginning of a long remark. The record has all of it.
export const start = (text, most = 60) =>
  text.length > most ? text.slice(0, most).replace(/\s+\S*$/, "") + "…" : text;
export const drawingNames = (list) =>
  list.map((x) => x.number + " " + rev(x.revision)).join(", ");
// Figures that open their list. The pressed one opens the whole list again.
export function Tiles({ label, tiles, at, choose, t }) {
  return (
    <section className="dspPipe moveTiles">
      <div className="stats" role="group" aria-label={label}>
        {tiles.map(([key, word, count]) => (
          <button
            key={key}
            type="button"
            data-tile={key}
            aria-pressed={at === key}
            onClick={() => choose(at === key ? "" : key)}
          >
            <span>{t(word)}</span>
            <strong>{count}</strong>
          </button>
        ))}
      </div>
    </section>
  );
}
export const Views = ({ label, views, at, choose, t }) => (
  <DeskTabs label={label}>
    {views.map(([key, word, count]) => (
      <button key={key || "ALL"} type="button" aria-pressed={at === key} onClick={() => choose(key)}>
        {t(word)} {count}
      </button>
    ))}
  </DeskTabs>
);
export const Fact = ({ name, children }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);
// A list as a table on a computer and as two-line rows on a phone or a tablet.
export function MoveTable({ columns, rows, open, name = "" }) {
  return (
    <table className={"dspTable moveTable " + name}>
      <thead>
        <tr>
          {columns.map(([key, name]) => (
            <th key={key}>{name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((x) => (
          <tr key={x.id} onClick={() => open(x)}>
            {columns.map(([key, , cell], n) => (
              <td key={key}>
                {n ? (
                  cell(x)
                ) : (
                  <button
                    type="button"
                    className="dspOpen"
                    onClick={(e) => {
                      e.stopPropagation();
                      open(x);
                    }}
                  >
                    {cell(x)}
                  </button>
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
