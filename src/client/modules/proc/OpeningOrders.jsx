import { useRef, useState } from "react";
import {
  openingColumns,
  openingMax,
  openingPath,
  openingType,
} from "../../../shared/procurement";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fileRows } from "../fin/readChart";
import { fullDate } from "../fin/words";
import { procText, quantity } from "./words";
import "../fin/finance.css";
import "./proc.css";
const tones = {
  APPROVED: "Done",
  SUBMITTED: "Waiting",
  RETURNED: "Late",
  REJECTED: "Late",
};
async function template() {
  const { toWorkbook } = await import("../../platform/print/toXlsx");
  const made = toWorkbook([
    {
      name: "Orders",
      columns: openingColumns.map(([, label]) => ({ label, type: "" })),
      rows: [],
    },
  ]);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(made, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  link.download = "orders-before-the-erp.xlsx";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
// A date of Excel is a day number. A typed date keeps its day first.
function day(v) {
  const text = String(v ?? "").trim();
  if (/^\d{5}(\.0+)?$/.test(text))
    return new Date(Date.UTC(1899, 11, 30) + parseInt(text) * 86400000)
      .toISOString()
      .slice(0, 10);
  const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text);
  return m
    ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0")
    : text;
}
function read(cells) {
  const [head, ...rows] = cells;
  const plain = (v) =>
    String(v ?? "")
      .trim()
      .toLowerCase();
  const at = openingColumns.map(([key, label]) => [
    key,
    head.findIndex((h) => plain(h) === label.toLowerCase()),
  ]);
  if (at.some(([key, n]) => n < 0 && !["open", "dueOn"].includes(key)))
    throw Error("The file needs the columns of the template");
  return rows.map((r) =>
    Object.fromEntries(
      at.map(([key, n]) => [
        key,
        ["orderedOn", "dueOn"].includes(key)
          ? day(r[n])
          : String(r[n] ?? "").trim(),
      ]),
    ),
  );
}
export default function OpeningOrders({ actor, route, go, scope }) {
  const t = procText(actor.language),
    phone = usePhone();
  const [chosen, choose] = useState(""),
    [version, refresh] = useState(0);
  const { data, error } = useServerData(
    true,
    "proc/opening-orders",
    "",
    { projectId: scope === "all" ? chosen || "all" : scope },
    String(version),
    true,
  );
  const title = t("Orders placed before the ERP"),
    back = () => go(openingPath, "All", "", scope);
  if (!data)
    return (
      <div className="finMaster procPage">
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
  const order = route.id && data.rows.find((r) => r.id === route.id);
  // The file is prepared at a desk, so a phone shows the orders only.
  const importing = route.q === "import" && data.canImport && !phone;
  const project = scope === "all" && data.projects.length > 1 && !order && (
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
  if (order)
    return (
      <div className="finMaster procPage">
        <PageHeader
          t={t}
          title={order.reference}
          parent={title}
          back={back}
          status={t(order.label)}
        />
        <Order {...{ order, t }} />
        <section className="panel padBox">
          <ApprovalProtocol
            docType={openingType}
            docId={order.id}
            language={actor.language}
            onChange={() => refresh((n) => n + 1)}
          />
        </section>
      </div>
    );
  return (
    <div className="finMaster procPage">
      <PageHeader
        t={t}
        title={importing ? t("Import orders") : title}
        parent={importing ? title : t("Procurement")}
        back={importing ? back : () => go("/")}
        project={project}
        primary={
          data.canImport &&
          !importing &&
          !phone && (
            <button
              className="primary"
              onClick={() => go(openingPath, "All", "", scope, { q: "import" })}
            >
              {t("Import orders")}
            </button>
          )
        }
      />
      {importing ? (
        <ImportOrders
          key={data.project}
          project={data.project}
          t={t}
          done={() => {
            refresh((n) => n + 1);
            back();
          }}
        />
      ) : (
        <List {...{ data, t, go, scope }} />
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
            "Order",
            "Vendor",
            "Order date",
            "Amount",
            "Waiting with",
            "Status",
          ].map(t)}
          selected=""
          select={(id) => go(openingPath, "All", id, scope)}
          groups={[
            {
              id: "orders",
              label: "",
              flat: true,
              items: data.rows.map((o) => ({
                id: o.id,
                title: o.reference,
                detail: o.vendor + " · " + cash(o.amountPaise),
                status: t(o.label),
                tone: tones[o.state],
                cells: [
                  o.vendor,
                  fullDate(o.orderedOn),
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
        <p className="panel padBox">{t("No orders yet")}</p>
      )}
      <p className="muted">
        {t(
          "These orders are counted in the budget. They are not counted as spend of a month.",
        )}
      </p>
    </>
  );
}
function Order({ order, t }) {
  return (
    <section className="panel padBox">
      <dl className="finDimensions">
        {[
          ["Vendor", order.vendor],
          ["Order date", fullDate(order.orderedOn)],
          ["Total", cash(order.amountPaise)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>
              <b>{value}</b>
            </dd>
          </div>
        ))}
      </dl>
      <ul className="finRows">
        {order.lines.map((l, i) => (
          <li key={i}>
            <span>
              <b>{l.item}</b> · {l.name}
              <small>
                {l.wbs} · {t("Cost code")} {l.costCode}
              </small>
              {l.openMilli > 0 && (
                <small>
                  {t("Still to come")} {quantity(l.openMilli, l.unit)}
                </small>
              )}
            </span>
            <span className="procFigures">
              <b>{cash(l.amountPaise)}</b>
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
function ImportOrders({ project, t, done }) {
  const [file, open] = useState(null),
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
    api("proc/opening-orders/import", {
      method: "POST",
      key,
      body: { projectId: project, rows, dryRun },
    });
  const load = (e) => {
    const chosen = e.target.files[0];
    if (!chosen) return;
    run(async () => {
      const cells = await fileRows(chosen).catch(() => []);
      if (cells.length < 2) throw Error("Check the file. No orders were found");
      const rows = read(cells);
      if (rows.length > openingMax)
        throw Error("Use a file with 1 to " + openingMax + " orders");
      show(await send(rows, true));
      open({ name: chosen.name, rows });
      request.current = crypto.randomUUID();
    });
  };
  if (!result)
    return (
      <section className="panel padBox stack">
        <label className="finFile">
          {t("Excel or CSV file")}
          <input
            type="file"
            accept=".xlsx,.csv"
            onChange={load}
            disabled={busy}
          />
        </label>
        <div className="finButtons procStart">
          <button type="button" onClick={() => run(template)} disabled={busy}>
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
      <div className="finRates procCheck">
        <table>
          <thead>
            <tr>
              {["Row", "Vendor", "Item", "WBS code", "Amount", "Budget line"]
                .concat("Result")
                .map((label) => (
                  <th key={label} scope="col">
                    {t(label)}
                  </th>
                ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((r) => (
              <tr key={r.line}>
                <td>{r.line}</td>
                <td>{r.vendorName ?? r.vendor}</td>
                <td>
                  {r.item}
                  {r.itemName && " · " + r.itemName}
                </td>
                <td>{r.wbs}</td>
                <td>{r.ok ? cash(r.amountPaise) : "—"}</td>
                <td>{r.uses ? t(r.uses) : "—"}</td>
                <td>
                  <span className={"status " + (r.ok ? "Done" : "Late")}>
                    {t(r.word)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="finButtons">
        <button type="button" disabled={busy} onClick={() => show(null)}>
          {t("Choose another file")}
        </button>
        <button
          className="primary"
          disabled={busy || !result.ready}
          onClick={() =>
            run(async () => {
              await send(file.rows, false, request.current);
              done();
            })
          }
        >
          {t("Import")}
        </button>
      </div>
      {error && <p role="alert">{t(error)}</p>}
    </section>
  );
}
