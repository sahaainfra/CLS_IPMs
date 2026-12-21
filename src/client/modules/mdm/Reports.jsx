import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument } from "../../platform/print/reportDocument";
import { categories, itemTypes } from "../../../shared/mdmPages";
import { mdmReports } from "../../../shared/mdmReports";
import { componentText } from "./labels";
import "./mdm.css";

const fmt = (n) => n.toLocaleString("en-IN");
const formatFilters = (f) => Object.values(f).filter(Boolean).join(" · ");
function buildReport(actor, title, key, project, filters, data) {
  return reportDocument({
    key,
    chain: "items",
    title,
    project: project === "all" ? "All" : project,
    period:
      [filters.from, filters.to].filter(Boolean).join(" – ") ||
      new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
    filters: formatFilters(filters),
    query: filters,
    user: actor,
    approved: false,
    ...data,
  });
}
export function ItemPrint({ actor, row, t }) {
  const doc = () =>
    buildReport(
      actor,
      t("Item") + " · " + row.code,
      "item-card",
      row.projectId,
      { itemId: row.id },
      {
        ...(row.requestId
          ? { docId: row.requestId, docType: "MDM_CHANGE" }
          : {}),
        filters: row.projectId,
        columns: ["code", "name", "category", "unit", "hsn", "gst"].map(
          (key, i) => ({
            key,
            label: ["Code", "Name", "Category", "Unit", "HSN/SAC", "GST"][i],
          }),
        ),
        rows: [{ code: row.code, ...row.fields }],
        totals: { code: "Total", name: 1 },
      },
    );
  return (
    <div className="mdmActions">
      <a
        className="mdmLink"
        href={
          "/api/v1/mdm/items/" +
          encodeURIComponent(row.id) +
          "/label.pdf?projectId=" +
          row.projectId
        }
      >
        {t("QR label")}
      </a>
      <DownloadButtons report={doc} t={t} />
    </div>
  );
}
function Report({ actor, scope, filters, r, t, access }) {
  const [progress, show] = useState("");
  async function load() {
    const rows = [];
    let first;
    try {
      for (let page = 1; ; page++) {
        const result = await api("mdm/" + r.path, {
          project: scope,
          query: { ...filters, report: r.key, page: String(page), size: "500" },
        });
        first ??= result;
        if (
          first.total !== result.total ||
          (!result.rows.length && rows.length < result.total)
        )
          throw Error("Refresh register");
        rows.push(...result.rows);
        show(fmt(rows.length) + " / " + fmt(result.total));
        if (rows.length >= result.total) break;
      }
      return buildReport(actor, r.title, r.key, scope, filters, {
        columns: first.columns,
        rows,
        totals: first.totals,
      });
    } finally {
      show("");
    }
  }
  return (
    <div className={"registerRow" + (!access ? " muted" : "")}>
      <span>{t(r.title)}</span>
      {access ? (
        <div>
          {progress && <small role="status">{progress}</small>}
          <DownloadButtons report={load} t={t} />
        </div>
      ) : (
        <small>{t("You don't have access")}</small>
      )}
    </div>
  );
}
export default function Reports({ actor, scope, go, route }) {
  const t = componentText(actor.language);
  const filters = route.listParams;
  const { data, error } = useServerData(
    actor.userId,
    "mdm/reports",
    scope,
    filters,
  );
  const update = (opts) => go(route.path, "All", "", scope, opts);
  return (
    <section className="mdmBook mdmReports">
      <div className="heading">
        <h1>{t("Item Master reports")}</h1>
        <button onClick={() => go("/admin/items")}>{t("Item Master")}</button>
      </div>
      <form
        key={JSON.stringify(filters)}
        className="panel padBox registerFilter"
        onSubmit={(e) => {
          e.preventDefault();
          update(
            Object.fromEntries(
              [...new FormData(e.currentTarget)].filter(([, v]) => v),
            ),
          );
        }}
      >
        {Object.entries({
          category: categories,
          itemType: itemTypes,
          status: [
            "ACTIVE",
            "INACTIVE",
            "SUPERSEDED",
            "SUBMITTED",
            "APPROVED",
            "RETURNED",
            "DRAFT",
            "REJECTED",
            "WITHDRAWN",
          ],
        }).map(([key, opts]) => (
          <label key={key}>
            {t(
              { category: "Category", itemType: "Item type", status: "Status" }[
                key
              ],
            )}
            <select name={key} defaultValue={filters[key] || ""}>
              <option value="">{t("All")}</option>
              {opts.map((o) => (
                <option key={o} value={o}>
                  {t(o)}
                </option>
              ))}
            </select>
          </label>
        ))}
        {["from", "to"].map((k) => (
          <label key={k}>
            {t(k === "from" ? "From" : "To")}
            <input type="date" name={k} defaultValue={filters[k] || ""} />
          </label>
        ))}
        <div className="mdmActions">
          <button className="primary">{t("Apply")}</button>
          <button type="button" onClick={() => update({})}>
            {t("Clear")}
          </button>
        </div>
      </form>
      {error ? (
        <p role="alert">{error.message}</p>
      ) : !data ? (
        <p role="status">{t("Loading")}</p>
      ) : (
        <>
          <div className="reportTiles">
            {[
              "Items in use",
              "New this month",
              "Duplicates open",
              "Missing HSN or GST",
            ].map((label, i) => (
              <div className="panel" key={label}>
                <span className="muted">{t(label)}</span>
                <strong>
                  {data.tiles[i] == null ? t("Restricted") : fmt(data.tiles[i])}
                </strong>
              </div>
            ))}
          </div>
          <div className="reportColumns">
            <aside className="panel padBox stack">
              <h2>{t("Items in use by category")}</h2>
              {data.chart.map((c) => (
                <div key={c.category}>
                  <div className="heading">
                    <span>{t(c.category)}</span>
                    <b>{fmt(c.count)}</b>
                  </div>
                  <progress value={c.count} max={data.tiles[0]} />
                </div>
              ))}
              {!data.chart.length && t("No matching records")}
              <p>{t("Dates filter new requests and rate changes.")}</p>
            </aside>
            <div className="stack">
              {["Items", "Checks", "Rates", "Suppliers"].map((group) => (
                <section className="panel" key={group}>
                  <h2 className="groupTitle">{t(group)}</h2>
                  {mdmReports
                    .filter((r) => r.group === group)
                    .map((r) => (
                      <Report
                        key={r.key + JSON.stringify(filters)}
                        {...{
                          scope,
                          filters,
                          r,
                          t,
                          actor,
                          access: data.access.includes(r.key),
                        }}
                      />
                    ))}
                </section>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
