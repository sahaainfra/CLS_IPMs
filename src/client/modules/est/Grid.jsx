import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { Sheet } from "../../platform/workdesk/RecordFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { Field, LineEditor } from "./Builder";
import { rupees, num, useWrite, Pending } from "./common";
const modes = {
  ANALYSIS: "Rate analysis",
  RATE: "Typed rate",
  MANUAL: "Build-up",
  "": "Not priced",
};
function Price({ items, row, t, reload, close }) {
  const i = items[0],
    p = row.project,
    path = "estimates/" + row.id + "/items";
  const [mode, change] = useState(
      items.length > 1 ? "ANALYSIS" : i.mode || "ANALYSIS",
    ),
    [id, select] = useState(""),
    [rate, set] = useState(i.cost || 0),
    [markup, mark] = useState(i.markup || 0),
    [note, write] = useState(i.note || ""),
    [lines, update] = useState(i.lines || []),
    [preview, show] = useState(null),
    [query, search] = useState("");
  const choices = useServerData(i.id, "est/" + path + "/suggest-analysis", p, {
    itemId: i.id,
  });
  const list =
    choices.data?.rows.filter((a) =>
      [a.title, a.workItem, a.code, a.unit]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
    ) || [];
  const analysisId = list.find((a) => a.id === id)?.id || list[0]?.id;
  const info = useServerData(
    mode === "ANALYSIS" && analysisId,
    "mdm/rate-analyses/" + analysisId + "/builder",
    p,
  );
  const library = useServerData(mode === "MANUAL", "est/rate-sources", p);
  const { busy, save, error } = useWrite(t);
  const body = {
    projectId: p,
    version: row.version,
    items: items.map((x) => ({
      id: x.id,
      mode,
      analysisId,
      rate,
      lines,
      markup,
      note,
    })),
  };
  return (
    <Sheet label={i.wbs + " · " + t("Price")} close={close} busy={busy}>
      <div className="estPages estRecords stack" onChange={() => show(null)}>
        {items.map((x) => (
          <b key={x.id}>
            {x.code} · {x.title} · {x.unit}
          </b>
        ))}
        {items.length === 1 && (
          <DeskTabs>
            {["ANALYSIS", "MANUAL", "RATE"].map((k) => (
              <button
                key={k}
                aria-pressed={mode === k}
                onClick={() => {
                  change(k);
                  show(null);
                }}
              >
                {t(modes[k])}
              </button>
            ))}
          </DeskTabs>
        )}
        {mode === "ANALYSIS" ? (
          <>
            <Field label={t("Search")} value={query} onChange={search} />
            <Field
              label={t("Rate analysis")}
              options={list.map((x) => ({
                id: x.id,
                name:
                  x.code +
                  " · " +
                  x.title +
                  " · " +
                  x.day +
                  " · " +
                  rupees(x.unitRate),
              }))}
              value={analysisId}
              onChange={select}
            />
            {!list.length && <p>{t("No matching records")}</p>}
            {info.data && (
              <>
                <b>
                  {t("Cost")} · {rupees(info.data.cost)}
                </b>
                {info.data.parts.map((x) => (
                  <span key={x.type}>
                    {t(x.label)} · {x.share}%
                  </span>
                ))}
              </>
            )}
          </>
        ) : mode === "RATE" ? (
          <>
            <Field
              label={t("Cost rate")}
              value={rate}
              factor={100}
              onChange={set}
            />
            <Field label={t("Note")} value={note} onChange={write} />
          </>
        ) : (
          <LineEditor
            type=""
            lines={lines}
            onChange={update}
            library={library.data?.rows || []}
            t={t}
          />
        )}
        <Field
          label={t("Markup") + " %"}
          factor={1000}
          value={markup}
          onChange={mark}
        />
        {preview && (
          <b>
            {t("About")} {rupees(preview.rows[0].rate)}
          </b>
        )}
        {error}
        <div className="chips">
          <button onClick={close}>{t("Cancel")}</button>
          <button
            disabled={busy}
            onClick={() => save(path + "/preview", body, show)}
          >
            {t("Preview")}
          </button>
          <button
            disabled={busy}
            className="primary"
            onClick={() => save(path, body, reload, "PUT")}
          >
            {t("Save")}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
export function Grid({ navigation, row, t, go, route, reload }) {
  const phone = usePhone();
  const [selection, set] = useState([]),
    [editing, price] = useState(null);
  const { data, error } = useServerData(
    row.id,
    "est/estimates/" + row.id + "/items",
    row.project,
  );
  const filters = {
    all: ["All", () => true],
    unpriced: ["Not priced", (x) => !x.mode],
    stale: ["Out of date", (x) => x.stale],
    above: ["Above client", (x) => x.delta > 0],
    below: ["Below client", (x) => x.delta < 0],
    typed: ["Typed rate", (x) => x.mode === "RATE"],
  };
  const q = route.q || "",
    filter = Object.hasOwn(filters, q) ? q : "all";
  const [search, find] = useState(filter === "all" ? q : "");
  const open = (q) => go("/est/estimate", "All", row.id, row.project, { q });
  if (!data || error) return <Pending error={error} t={t} reload={reload} />;
  const rows = data.sections.flatMap((x) => x.items);
  const selected = rows.filter((x) => selection.includes(x.id));
  const copy = (x) => navigator.clipboard.writeText(x);
  return (
    <>
      <Toolbar
        search={navigation}
        t={t}
        filterSheet
        active={!!q}
        filters={
          <>
            {" "}
            <h2>
              {t("Items")} · {rows.length}
            </h2>
            <DeskTabs>
              {Object.entries(filters).map(([key, [label, test]]) => (
                <button
                  key={key}
                  aria-pressed={filter === key}
                  onClick={() => {
                    find("");
                    open(key === "all" ? "" : key);
                  }}
                >
                  {t(label)} ({rows.filter(test).length})
                </button>
              ))}
            </DeskTabs>
            <form
              className="estSearch"
              onSubmit={(e) => {
                e.preventDefault();
                open(search);
              }}
            >
              <input
                type="search"
                aria-label={t("Search")}
                placeholder={t("WBS")}
                value={search}
                onChange={(e) => find(e.target.value)}
              />
              <button>{t("Search")}</button>
            </form>
          </>
        }
      />{" "}
      {selected.length > 0 && (
        <button
          disabled={new Set(selected.map((x) => x.unit)).size > 1}
          onClick={() => price(selected)}
        >
          {t("Use one analysis for these")} · {selected.length}
        </button>
      )}
      {data.sections.map((s, index) => {
        const items = s.items
          .filter(filters[filter][1])
          .filter((x) =>
            [x.wbs, x.code, x.title]
              .join(" ")
              .toLowerCase()
              .includes(search.toLowerCase()),
          );
        if (!items.length) return null;
        return (
          <details
            className="panel boqSection"
            open={!!q || index === 0}
            key={s.code + q}
          >
            <summary>
              <b>
                {s.wbs} · {s.title} ({items.length})
              </b>
            </summary>
            <div className="priceTable">
              <table data-no-cards="" aria-label={s.title}>
                <thead>
                  <tr>
                    {!phone && <th>{t("WBS")}</th>}
                    <th>{t("Items")}</th>
                    <th className="num">
                      {t("Quantity")} × {t("Rates")}
                    </th>
                    <th className="num">{t("Selling value")}</th>
                    {row.canEdit && <th>{t("Price")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {items.map((x) => (
                    <tr className="priceGrid" key={x.id}>
                      {!phone && (
                        <td className="priceRef">
                          <button onClick={() => copy(x.wbs)}>{x.wbs}</button>
                        </td>
                      )}
                      <td className="priceItem">
                        <details>
                          <summary>
                            <span>
                              {x.code} · {x.title}
                            </span>
                          </summary>
                          {phone && (
                            <button onClick={() => copy(x.wbs)}>{x.wbs}</button>
                          )}
                          <p>
                            {t(modes[x.mode])}{" "}
                            {x.analysis && x.analysis + " v" + x.revision}{" "}
                            {x.stale && t("Out of date")}
                          </p>{" "}
                          <div>
                            {x.cost != null && (
                              <p>
                                {t("Cost")} {rupees(x.cost)} · {x.markup / 1000}
                                %
                              </p>
                            )}
                            {x.client != null && (
                              <span>
                                {t("Client")} {rupees(x.client)} · {t(x.word)}{" "}
                                {x.percent != null && Math.abs(x.percent) + "%"}{" "}
                                {x.check && t("Check")}
                              </span>
                            )}
                          </div>
                        </details>
                      </td>
                      <td className="num priceQty">
                        {num(x.quantity / 1000)} {x.unit} ×{" "}
                        {x.rate != null ? rupees(x.rate) : "—"}
                      </td>
                      <td className="num priceValue">
                        <b>{rupees(x.amount)}</b>
                      </td>
                      {row.canEdit && (
                        <td className="priceEdit">
                          <div className="chips">
                            <label>
                              <input
                                type="checkbox"
                                aria-label={x.wbs}
                                checked={selection.includes(x.id)}
                                onChange={(e) =>
                                  set(
                                    e.target.checked
                                      ? [...selection, x.id]
                                      : selection.filter((id) => id !== x.id),
                                  )
                                }
                              />
                            </label>{" "}
                            <button onClick={() => price([x])}>
                              {t("Price")}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th colSpan={phone ? 1 : 2}>
                      {s.title} · {s.items.length} {t("Items")}
                    </th>
                    <td>
                      {s.cost != null && t("Cost") + " " + rupees(s.cost)}
                    </td>
                    <td colSpan={row.canEdit ? 2 : 1}>
                      {t("Selling value")} {rupees(s.selling)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </details>
        );
      })}
      <div className="panel padBox stack">
        <details>
          <summary>
            <b>
              {t("Above client")} · {data.above} / {t("Below client")} ·{" "}
              {data.below}
            </b>
          </summary>
          {data.biggest.map((x) => (
            <button
              key={x.id}
              onClick={() => {
                find(x.wbs);
                open(x.wbs);
              }}
            >
              {x.wbs} · {t(x.word)} {Math.abs(x.percent)}%
            </button>
          ))}
        </details>
        {row.stale > 0 && (
          <details>
            <summary>
              {row.stale} · {t("Out of date")}
            </summary>
            {rows
              .filter((x) => x.stale)
              .map((x) => (
                <p key={x.id}>
                  {x.wbs} · {rupees(x.rate)} →{" "}
                  {x.next ? rupees(x.next) : t("Release required")}
                </p>
              ))}
          </details>
        )}
        {rows.length > 0 && (
          <details>
            <summary>{t("Priced BOQ")}</summary>
            <div className="chips">
              {["xlsx", "pdf", "csv"].map((f) => (
                <a
                  className="priceLink"
                  key={f}
                  href={
                    "/api/v1/est/estimates/" +
                    row.id +
                    "/priced-boq?projectId=" +
                    row.project +
                    "&format=" +
                    f
                  }
                >
                  {t("Priced BOQ")} · {f.toUpperCase()}
                </a>
              ))}
            </div>
          </details>
        )}
      </div>
      {editing && (
        <Price
          items={editing}
          {...{ row, t, reload }}
          close={() => price(null)}
        />
      )}
    </>
  );
}
