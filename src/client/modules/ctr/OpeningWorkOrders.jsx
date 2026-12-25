import { useRef, useState } from "react";
import {
  openingColumns,
  openingDates,
  openingMax,
  openingPath,
  openingType,
} from "../../../shared/subcontracts";
import { cash } from "../../../shared/rupees";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { TreeTable } from "../../platform/workdesk/TreeTable";
import { fileRows } from "../fin/readChart";
import { fullDate } from "../fin/words";
import { Shell } from "../proc/parts";
import { readSheet, saveTemplate } from "../proc/sheetFile";
import { Facts, ProjectChoice, Rows } from "./parts";
import { percent, quantity, subText } from "./words";
import "../fin/finance.css";
import "../proc/proc.css";
import "./subcontracts.css";
const tones = {
  APPROVED: "Done",
  CLOSED: "Done",
  SUBMITTED: "Waiting",
  RETURNED: "Late",
  REJECTED: "Late",
};
export default function OpeningWorkOrders({
  actor,
  route,
  go,
  scope,
  hasPath,
}) {
  const t = subText(actor.language),
    phone = usePhone();
  const [chosen, choose] = useState(""),
    [version, refresh] = useState(0);
  const { data, error } = useServerData(
    true,
    "ctr/opening-work-orders",
    "",
    { projectId: scope === "all" ? chosen || "all" : scope },
    String(version),
    true,
  );
  const title = t("Work orders placed before the ERP"),
    back = () => go(openingPath, "All", "", scope),
    again = () => refresh((n) => n + 1);
  if (!data) return <Shell {...{ title, back: () => go("/"), error, t }} />;
  const order = route.id && data.rows.find((r) => r.id === route.id);
  // The file is prepared at a desk, so a phone shows the work orders only.
  const importing = route.q === "import" && data.canImport && !phone;
  if (order)
    return (
      <div className="finMaster procPage subPage">
        <PageHeader
          t={t}
          title={order.reference}
          parent={title}
          back={back}
          status={t(order.label)}
        />
        {hasPath?.("/ctr/sub-dashboard") && (
          <button
            onClick={() =>
              go(
                "/ctr/subcontractors/" + order.subcontractorId + "/dashboard",
                "All",
                "",
                data.project,
              )
            }
          >
            {t("Open dashboard")}
          </button>
        )}
        <Order {...{ order, t }} />
        <ApprovalProtocol
          key={version}
          docType={openingType}
          docId={order.id}
          language={actor.language}
          onChange={again}
        />
      </div>
    );
  return (
    <div className="finMaster procPage subPage">
      <PageHeader
        t={t}
        title={importing ? t("Import work orders") : title}
        parent={importing ? title : t("Subcontracts")}
        back={importing ? back : () => go("/")}
        project={<ProjectChoice {...{ data, scope, choose, t }} />}
        primary={
          data.canImport &&
          !importing &&
          !phone && (
            <button
              className="primary"
              onClick={() => go(openingPath, "All", "", scope, { q: "import" })}
            >
              {t("Import work orders")}
            </button>
          )
        }
      />
      {importing ? (
        <Import
          key={data.project}
          projectId={data.project}
          t={t}
          done={(documents) => {
            again();
            go(
              openingPath,
              "All",
              documents.length === 1 ? documents[0].id : "",
              scope,
            );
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
            "Number",
            "Subcontractor",
            "Value",
            "Certified to date",
            "Open value",
            "Retention held",
            "Advance left",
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
                detail:
                  o.subcontractor + " · " + t("Open") + " " + cash(o.openPaise),
                status: t(o.label),
                tone: tones[o.state],
                cells: [
                  o.subcontractor,
                  cash(o.amountPaise),
                  cash(o.certifiedPaise),
                  cash(o.openPaise),
                  cash(o.retentionPaise),
                  cash(o.advanceLeftPaise),
                  <span
                    key="status"
                    className={"status " + (tones[o.state] ?? "")}
                    title={o.waitingWith.join(", ")}
                  >
                    {t(o.label)}
                  </span>,
                ],
              })),
            },
          ]}
        />
      ) : (
        <p className="panel padBox">{t("No work orders entered yet")}</p>
      )}
      <p className="muted subNote">
        {t(
          "Only the open value goes to committed. These orders never count in Spend this month. Finance has the certified work in the opening balances.",
        )}
      </p>
    </>
  );
}
function Order({ order: o, t }) {
  return (
    <section className="panel padBox stack">
      <Facts
        t={t}
        rows={[
          ["Subcontractor", o.subcontractor + " · " + o.registration],
          ["Work order", o.paperNo + " · " + fullDate(o.orderedOn)],
          ["Type", t(o.type)],
          o.endsOn && ["End date", fullDate(o.endsOn)],
          o.waitingWith.length > 0 && [
            "Waiting with",
            o.waitingWith.join(", "),
          ],
          ["Value", cash(o.amountPaise)],
          ["Certified to date", cash(o.certifiedPaise)],
          ["Open value", cash(o.openPaise)],
          ["Retention held", cash(o.retentionPaise)],
          o.retentionDueOn && ["Retention due", fullDate(o.retentionDueOn)],
          o.securityPaise > 0 && [
            "Security deposit held",
            cash(o.securityPaise),
          ],
          ["Advance left", cash(o.advanceLeftPaise)],
          o.guaranteeTo && ["Bank guarantee valid to", fullDate(o.guaranteeTo)],
          o.lastBillNo && [
            "Last bill",
            o.lastBillNo + (o.lastBillOn ? " · " + fullDate(o.lastBillOn) : ""),
          ],
        ]}
      />
      {o.items.length > 0 && (
        <ul className="finRows">
          {o.items.map((l, i) => (
            <li key={i}>
              <span>
                <b>{l.description}</b>
                <small>
                  {l.wbs} · {l.costCode}
                </small>
                <small>
                  {t("Certified")} {quantity(l.certifiedMilli, l.unit)} ={" "}
                  {cash(l.certifiedPaise)}
                </small>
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
      )}
      {o.freeIssue.length > 0 && (
        <>
          <h2>{t("Material given free")}</h2>
          <ul className="finRows">
            {o.freeIssue.map((f) => (
              <li key={f.name}>
                <span>
                  <b>{f.name}</b>
                  <small>
                    {t("Allowance")} {percent(f.allowanceBp)}
                  </small>
                </span>
                <span className="procFigures">
                  <b>
                    {t("With them")} {quantity(f.leftMilli, f.unit)}
                  </b>
                  <small>
                    {t("Given")} {quantity(f.issuedMilli, f.unit)}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
function Import({ projectId, t, done }) {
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
    api("ctr/opening-work-orders/import", {
      method: "POST",
      key,
      body: { projectId, rows, dryRun },
    });
  const load = (e) => {
    const chosen = e.target.files[0];
    if (!chosen) return;
    run(async () => {
      const cells = await fileRows(chosen).catch(() => []);
      if (cells.length < 2) throw Error("Check the file. No rows were found");
      const rows = readSheet(cells, openingColumns, openingDates);
      if (rows.length > openingMax)
        throw Error("Use a file with 1 to " + openingMax + " rows");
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
          <button
            type="button"
            onClick={() =>
              run(() =>
                saveTemplate(
                  "Work orders",
                  openingColumns,
                  "work-orders-before-the-erp",
                ),
              )
            }
            disabled={busy}
          >
            {t("Download template")}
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
        {out > 0 && " · " + out + " " + t("left out")} · {t("Open value")}{" "}
        {cash(result.totalPaise)}
      </p>
      {result.orders.length > 0 && (
        <Rows
          t={t}
          className="subOrders"
          head={[
            "Work order",
            "Subcontractor",
            "Value",
            "Certified to date",
            "Open value",
            "Retention held",
            "Advance left",
          ]}
          rows={result.orders.map((o) => [
            o.orderNo +
              (o.closed ? " · " + t("Closed") : "") +
              (o.leftOut ? " · " + t("Rows left out:") + " " + o.leftOut : ""),
            o.name,
            cash(o.amountPaise),
            cash(o.certifiedPaise),
            cash(o.openPaise),
            cash(o.retentionPaise),
            cash(o.advanceLeftPaise),
          ])}
        />
      )}
      <Rows
        t={t}
        className="subRead"
        head={["Row", "Work order", "Work", "Value", "Certified", "Result"]}
        rows={result.rows.map((r) => [
          r.line,
          r.orderNo || "—",
          r.description || r.name || r.subcontractor || "—",
          r.ok ? cash(r.amountPaise) : "—",
          r.ok ? cash(r.certifiedPaise) : "—",
          <span key="word" className={"status " + (r.ok ? "Done" : "Late")}>
            {t(r.word)}
          </span>,
        ])}
      />
      <div className="finButtons">
        <button type="button" disabled={busy} onClick={() => show(null)}>
          {t("Choose another file")}
        </button>
        <button
          className="primary"
          disabled={busy || !result.ready}
          onClick={() =>
            run(async () =>
              done((await send(file.rows, false, request.current)).documents),
            )
          }
        >
          {t("Import")}
        </button>
      </div>
      {error && <p role="alert">{t(error)}</p>}
    </section>
  );
}
