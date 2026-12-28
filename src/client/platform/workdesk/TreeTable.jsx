import { WorkRow } from "./WorkList";
import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { usePhone } from "./PageHeader";
import { figureColumns, num } from "./figures.js";

// Row IDs are stable across sorting and filtering. Only the opening cell is
// interactive on desktop, leaving amounts selectable and column labels intact.
// A wide table can stay a table on a phone, in its own scroll box.
export function TreeTable({
  columns,
  groups,
  selected,
  select,
  asTable = false,
}) {
  const [closed, set] = useState(new Set());
  const phone = usePhone() && !asTable;
  const figures = figureColumns(
    groups.flatMap(({ items }) => items.map((row) => row.cells)),
  );
  function toggle(id) {
    set((before) => {
      const next = new Set(before);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  return (
    <div className={"treeTable panel" + (asTable ? " asTable" : "")}>
      <table>
        <thead>
          <tr>
            {columns.map((label, i) => (
              <th key={label} scope="col" className={num(figures[i - 1])}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map(
          ({ id, label, items, flat = false, heading = "" }, index) => {
            // A section that is only its own record needs no second heading.
            const open = flat || !closed.has(id);
            const Icon = open ? ChevronDown : ChevronRight;
            return (
              <tbody key={id}>
                {heading && heading !== groups[index - 1]?.heading && (
                  <tr className="treeTop">
                    <th colSpan={columns.length} scope="rowgroup">
                      {heading}
                    </th>
                  </tr>
                )}
                {!flat && (
                  <tr>
                    <th colSpan={columns.length} scope="rowgroup">
                      <button
                        type="button"
                        className="treeBranch"
                        aria-expanded={open}
                        onClick={() => toggle(id)}
                      >
                        <Icon size={16} />
                        {label}
                      </button>
                    </th>
                  </tr>
                )}
                {open &&
                  items.map((row) => (
                    <Fragment key={row.id}>
                      <tr
                        className="treeRow"
                        aria-selected={row.id === selected}
                      >
                        <th scope="row" colSpan={phone ? columns.length : 1}>
                          {phone ? (
                            <WorkRow
                              record
                              row={{
                                title: row.title,
                                meta: row.detail,
                                label: row.status,
                                status: row.tone ?? "",
                              }}
                              selected={row.id === selected}
                              expanded={row.id === selected}
                              onClick={() => select(row.id)}
                            />
                          ) : (
                            <button
                              type="button"
                              aria-pressed={row.id === selected}
                              className="treeLeaf"
                              onClick={() => select(row.id)}
                            >
                              <span>
                                <b>{row.title}</b>
                              </span>
                            </button>
                          )}
                        </th>
                        {!phone &&
                          row.cells.map((cell, i) => (
                            <td
                              key={columns[i + 1]}
                              className={num(figures[i])}
                            >
                              {cell}
                            </td>
                          ))}
                      </tr>
                      {phone && row.id === selected && (
                        <tr>
                          <td colSpan={columns.length}>
                            <dl className="facts">
                              {row.cells.map((cell, i) => (
                                <div key={columns[i + 1]}>
                                  <dt>{columns[i + 1]}</dt>
                                  <dd>{cell}</dd>
                                </div>
                              ))}
                            </dl>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
              </tbody>
            );
          },
        )}
      </table>
    </div>
  );
}
