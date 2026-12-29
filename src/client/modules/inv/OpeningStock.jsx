import { figureColumns, num } from "../../platform/workdesk/figures.js";
import { useRef, useState } from "react";
import {
  openingColumns,
  openingMax,
  openingPath,
  openingType,
} from "../../../shared/stores";
import { cash } from "../../../shared/rupees";
import { todayIST } from "../../../shared/today.js";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fileRows } from "../fin/readChart";
import { fullDate } from "../fin/words";
import { readSheet, saveTemplate } from "../proc/sheetFile";
import { PaperProtocol } from "./PaperProtocol";
import { NoStore } from "./NoStore";
import { quantity, storesText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./stores.css";
const tones = {
  APPROVED: "Done",
  SUBMITTED: "Waiting",
  RETURNED: "Late",
  REJECTED: "Late",
};
export default function OpeningStock({ actor, route, go, scope, hasPath }) {
  const t = storesText(actor.language),
    phone = usePhone();
  const [chosen, choose] = useState(""),
    [version, refresh] = useState(0);
  const { data, error } = useServerData(
    true,
    "inv/opening-stock",
    "",
    { projectId: scope === "all" ? chosen || "all" : scope },
    String(version),
    true,
  );
  const title = t("Stock before the ERP"),
    back = () => go(openingPath, "All", "", scope),
    again = () => refresh((n) => n + 1);
  if (!data)
    return (
      <div className="finMaster procPage storesPage">
        <PageHeader t={t} title={title} back={() => go("/")} />
        {error ? (
          <ApiState error={error} t={t} />
        ) : (
          <div className="panel padBox" role="status">
            {t("Loading")}
          </div>
        )}
      </div>
    );
  const stock = route.id && data.rows.find((r) => r.id === route.id);
  // The count sheet is prepared at a desk, so a phone shows the stock only.
  const importing =
    route.q === "import" && data.canImport && data.stores.length > 0 && !phone;
  const project = scope === "all" && data.projects.length > 1 && !stock && (
    <select
      className="singleProject"
      aria-label={t("Project")}
      value={data.project}
      onChange={(e) => choose(e.target.value)}
    >
      {data.projects.map((p) => (
        <option key={p.code} value={p.code}>
          {p.name}
        </option>
      ))}
    </select>
  );
  if (stock)
    return (
      <div className="finMaster procPage storesPage">
        <PageHeader
          t={t}
          title={stock.reference}
          parent={title}
          back={back}
          status={t(stock.label)}
        />
        <Stock {...{ stock, t }} />
        <PaperProtocol
          key={version}
          docType={openingType}
          docId={stock.id}
          language={actor.language}
          onChange={again}
        />
      </div>
    );
  return (
    <div className="finMaster procPage storesPage">
      <PageHeader
        t={t}
        title={importing ? t("Import stock") : title}
        parent={importing ? title : t("Stores")}
        back={importing ? back : () => go("/")}
        project={project}
        primary={
          data.canImport &&
          data.stores.length > 0 &&
          !importing &&
          !phone && (
            <button
              className="primary"
              onClick={() => go(openingPath, "All", "", scope, { q: "import" })}
            >
              {t("Import stock")}
            </button>
          )
        }
      />
      {importing ? (
        <ImportStock
          key={data.project}
          stores={data.stores}
          t={t}
          done={(id) => {
            again();
            go(openingPath, "All", id, scope);
          }}
        />
      ) : (
        <>
          {!data.stores.length && (
            <NoStore scope={data.project} {...{ go, hasPath, t }} />
          )}
          <List {...{ data, t, go, scope }} />
        </>
      )}
    </div>
  );
}
function List({ data, t, go, scope }) {
  return (
    <>
      {data.rows.length ? (
        <TreeTable
          columns={[
            "Number",
            "Store",
            "Stock as of",
            "Value",
            "Waiting with",
            "Status",
          ].map(t)}
          selected=""
          select={(id) => go(openingPath, "All", id, scope)}
          groups={[
            {
              id: "stock",
              label: "",
              flat: true,
              items: data.rows.map((o) => ({
                id: o.id,
                title: o.reference,
                detail: o.stores.join(", ") + " · " + cash(o.amountPaise),
                status: t(o.label),
                tone: tones[o.state],
                cells: [
                  o.stores.join(", "),
                  fullDate(o.asOf),
                  cash(o.amountPaise),
                  o.waitingWith.join(", ") || "—",
                  <span
                    key="status"
                    className={"status " + (tones[o.state] ?? "")}
                  >
                    {t(o.label)}
                  </span>,
                ],
              })),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("No stock entered yet")}</p>
      )}
      <p className="muted">
        {t(
          "This stock adds nothing to the cost of the project. Finance has it in the opening balances.",
        )}
      </p>
    </>
  );
}
function Stock({ stock, t }) {
  return (
    <section className="panel padBox">
      <dl className="finDimensions">
        {[
          ["Stock as of", fullDate(stock.asOf)],
          stock.postedOn && ["Posted on", fullDate(stock.postedOn)],
          ["Total", cash(stock.amountPaise)],
        ]
          .filter(Boolean)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>
                <b>{value}</b>
              </dd>
            </div>
          ))}
      </dl>
      <ul className="finRows">
        {stock.lines.map((l, i) => (
          <li key={i}>
            <span>
              <b>{l.item}</b> · {l.name}
              <small>
                {l.storeName}
                {l.bin && " · " + t("Bin") + " " + l.bin}
              </small>
              {l.lastMovedOn && (
                <small>
                  {t("Last moved")} {fullDate(l.lastMovedOn)}
                </small>
              )}
              {l.madeOn && (
                <small>
                  {t("Made")} {fullDate(l.madeOn)}
                </small>
              )}
              {l.reductionPaise > 0 && (
                <small>
                  {t("Value reduction so far")} {cash(l.reductionPaise)}
                </small>
              )}
            </span>
            <span className="procFigures">
              <b>{cash(l.valuePaise)}</b>
              <small>
                {quantity(l.quantityMilli, l.unit)} × {cash(l.ratePaise)}
              </small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
function ImportStock({ stores, t, done }) {
  const [storeId, place] = useState(stores[0]?.id ?? ""),
    [asOf, setDay] = useState(todayIST),
    [file, open] = useState(null),
    [result, show] = useState(null),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const request = useRef("");
  async function run(work) {
    lock(true);
    fail("");
    try {
      await work();
    } catch (x) {
      fail(x.message);
    } finally {
      lock(false);
    }
  }
  const send = (rows, dryRun, key) =>
    api("inv/opening-stock/import", {
      method: "POST",
      key,
      body: { storeId, asOf, rows, dryRun },
    });
  const load = (e) => {
    const chosen = e.target.files[0];
    if (!chosen) return;
    run(async () => {
      const cells = await fileRows(chosen).catch(() => []);
      if (cells.length < 2) throw Error("Check the file. No items were found");
      const rows = readSheet(cells, openingColumns, ["lastMovedOn", "madeOn"]);
      if (rows.length > openingMax)
        throw Error("Use a file with 1 to " + openingMax + " items");
      show(await send(rows, true));
      open({ name: chosen.name, rows });
      request.current = crypto.randomUUID();
    });
  };
  if (!result)
    return (
      <section className="panel padBox stack">
        <div className="storesStart">
          <label>
            {t("Store for rows without a store")}
            <select value={storeId} onChange={(e) => place(e.target.value)}>
              {stores.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Stock as of")}
            <input
              type="date"
              value={asOf}
              max={todayIST()}
              onChange={(e) => setDay(e.target.value)}
            />
          </label>
          <label className="finFile">
            {t("Excel or CSV file")}
            <input
              type="file"
              accept=".xlsx,.csv"
              onChange={load}
              disabled={busy || !storeId || !asOf}
            />
          </label>
        </div>
        <div className="finButtons procStart">
          <button
            type="button"
            onClick={() =>
              run(() =>
                saveTemplate("Stock", openingColumns, "stock-before-the-erp"),
              )
            }
            disabled={busy}
          >
            {t("Download the template")}
          </button>
        </div>
        {error && <p role="alert">{t(error)}</p>}
      </section>
    );
  const out = result.rows.length - result.ready;
  return (
    <section className="panel padBox stack">
      <p role="status">
        <b>{file.name}</b> · {result.ready} {t("ready to import")}
        {out > 0 && " · " + out + " " + t("left out")} ·{" "}
        {cash(result.totalPaise)}
      </p>
      <Rows
        t={t}
        className="storesRead"
        head={["Row", "Item", "Store", "Quantity", "Rate", "Value", "Result"]}
        rows={result.rows.map((r) => [
          r.line,
          r.item + (r.itemName ? " · " + r.itemName : ""),
          r.store ?? "—",
          r.ok ? quantity(r.quantityMilli, r.unit) : "—",
          r.ok ? cash(r.ratePaise) : "—",
          r.ok ? cash(r.valuePaise) : "—",
          <span key="word" className={"status " + (r.ok ? "Done" : "Late")}>
            {t(r.word)}
          </span>,
        ])}
      />
      {result.totals.length > 0 && (
        <>
          <h2>{t("Total by item")}</h2>
          <Rows
            t={t}
            className="storesTotals"
            head={["Item", "Quantity", "Value"]}
            rows={result.totals.map((r) => [
              r.item + " · " + r.name,
              quantity(r.quantityMilli, r.unit),
              cash(r.valuePaise),
            ])}
          />
        </>
      )}
      <div className="finButtons">
        <button type="button" disabled={busy} onClick={() => show(null)}>
          {t("Choose another file")}
        </button>
        <button
          className="primary"
          disabled={busy || !result.ready}
          onClick={() =>
            run(async () => {
              const made = await send(file.rows, false, request.current);
              done(made.document.id);
            })
          }
        >
          {t("Send for approval")}
        </button>
      </div>
      {error && <p role="alert">{t(error)}</p>}
    </section>
  );
}
const Rows = ({ t, head, rows, className }) => {
  const figures = figureColumns(rows);
  return (
    <div className={"finRates procCheck " + className}>
      <table>
        <thead>
          <tr>
            {head.map((label, i) => (
              <th key={label} scope="col" className={num(figures[i])}>
                {t(label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i}>
              {cells.map((c, n) => (
                <td key={n} className={num(figures[n])}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
