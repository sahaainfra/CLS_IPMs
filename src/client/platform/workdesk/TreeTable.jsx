import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { usePhone } from "./PageHeader";

// Row IDs are stable across sorting and filtering. Only the opening cell is
// interactive on desktop, leaving amounts selectable and column labels intact.
export function TreeTable({ columns, groups, selected, select }) {
  const [closed, set] = useState(new Set());
  const phone = usePhone();
  function toggle(id) {
    set((before) => {
      const next = new Set(before);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  return (
    <div className="treeTable panel">
      <table>
        <thead>
          <tr>
            {columns.map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map(({ id, label, items, flat = false }) => {
          // A section that is only its own record needs no second heading.
          const open = flat || !closed.has(id);
          const Icon = open ? ChevronDown : ChevronRight;
          return (
            <tbody key={id}>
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
                    <tr className="treeRow" aria-selected={row.id === selected}>
                      <th scope="row" colSpan={phone ? columns.length : 1}>
                        <button
                          type="button"
                          aria-pressed={row.id === selected}
                          className="treeLeaf"
                          onClick={() => select(row.id)}
                        >
                          <span>
                            <b>{row.title}</b>
                            {phone && <small>{row.detail}</small>}
                          </span>
                          {phone && (
                            <span className="status">{row.status}</span>
                          )}
                        </button>
                      </th>
                      {!phone &&
                        row.cells.map((cell, i) => (
                          <td key={columns[i + 1]}>{cell}</td>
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
        })}
      </table>
    </div>
  );
}
