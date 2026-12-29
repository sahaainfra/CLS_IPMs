import { figureColumns, num } from "../../platform/workdesk/figures.js";
import { useWords } from "../../platform/LanguagePicker.jsx";
import { FigureTile } from "../../platform/workdesk/HomeWidgets";
import { currency as money } from "./home/homeConfig";
import { resourceGroup, wbsRef } from "./budgetSplit";
export const pct = (n) => (n == null ? "—" : n.toFixed(2) + " %");
export function Table({ heads, rows }) {
  const figures = figureColumns(rows);
  return (
    <div className="budScroll">
      <table data-no-cards="">
        <thead>
          <tr>
            {heads.map((h, i) => (
              <th key={h} className={num(figures[i])}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i}>
              {cells.map((c, j) => (
                <td key={j} className={num(figures[j])}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Facts({ values }) {
  return (
    <dl className="facts">
      {Object.entries(values).map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{typeof v === "number" ? money(v) : v}</dd>
        </div>
      ))}
    </dl>
  );
}
/** One figure strip; whole rupees on phone open from the tile. */
export function Tiles({ values }) {
  return (
    <div className="stats">
      {Object.entries(values).map(([label, value]) => (
        <FigureTile
          key={label}
          label={label}
          {...(typeof value === "number"
            ? { value: money(value), paise: value }
            : { value })}
        />
      ))}
    </div>
  );
}
export function Lines({ lines, edit = undefined, revision = 0 }) {
  const word = useWords();
  return (
    <Table
      heads={[
        "WBS",
        "Group",
        "Resource",
        "Quantity",
        "Rate",
        "Amount",
        "Cost code",
        "Adjustment",
      ]}
      rows={lines.map((l) => [
        wbsRef(l),
        resourceGroup(l),
        l.resource,
        (l.quantity_milli / 1000).toLocaleString("en-IN") + " " + l.unit,
        money(l.rate_paise),
        l.rate_paise ? (
          money(l.amount_paise)
        ) : (
          <b className="missing">{word("Rate required")}</b>
        ),
        <>
          {l.cost_code} {word("· default code")}
        </>,
        <>
          {revision > 0 && !l.generated_paise && (
            <strong>
              {word("New in Rev")} {revision}
            </strong>
          )}
          {l.reason && (
            <>
              <s>{money(l.generated_paise)}</s> {l.reason} · {l.updated_by}
            </>
          )}
          {edit && <button onClick={() => edit(l)}>{word("Edit line")}</button>}
        </>,
      ])}
    />
  );
}
