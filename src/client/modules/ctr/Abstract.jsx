import { DeskSection } from "../../platform/workdesk/DeskParts";
import { ListChecks as SectionListChecks } from "lucide-react";
import { useState } from "react";
import { say } from "../../../shared/words/say";
import { useServerData } from "../../platform/shell/useNavigation";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { money, pct } from "./OrderList";
import { qty } from "./MeasurementEntry";
import { Tests } from "./Review";
import "./measurements.css";

function Summary({ d, t, go }) {
  const cols = [
    "Item",
    "Ordered",
    "Measured",
    "Billed",
    "Not billed",
    "Balance",
    "Done",
    "Budget",
  ];
  return (
    <div className="jmsStack">
      <section className="panel padBox jmsStack">
        <h2>
          {d.order?.reference} · {t("Abstract of quantities")}
        </h2>
        <table className="abstractTable">
          <thead>
            <tr>
              {cols.map((k, i) => (
                <th key={k} className={i ? "num" : undefined}>
                  {t(k)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {d.rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <b>{r.description}</b>
                  <small>
                    {r.code} · {r.wbs}
                  </small>
                  {r.parts.length > 1 && (
                    <DeskSection
                      title={t("BOQ item")}
                      icon={SectionListChecks}
                      initial={false}
                    >
                      {r.parts.map((x, i) => (
                        <div key={i}>
                          {x.order} · {qty(x.measured, r.unit)}
                        </div>
                      ))}
                      <b>
                        {t("Total")} {qty(r.total, r.unit)} /{" "}
                        {qty(r.boqQuantity, r.boqUnit)}
                      </b>
                    </DeskSection>
                  )}
                  {r.client != null && (
                    <small>
                      {t("Client certified")} {qty(r.client, r.unit)} ·{" "}
                      {t("Difference")} {qty(r.difference, r.unit)}
                    </small>
                  )}
                </td>
                {["ordered", "measured", "billed", "unbilled", "balance"].map(
                  (k, i) => (
                    <td className="num" data-label={t(cols[i + 1])} key={k}>
                      {qty(r[k], r.unit)}
                    </td>
                  ),
                )}
                <td className="num" data-label={t("Done")}>
                  <span>
                    {pct(r.done)}
                    <progress max="100" value={r.done} />
                  </span>
                </td>
                <td className="num" data-label={t("Budget")}>
                  <span>
                    {r.budget != null && qty(r.budget, r.budgetUnit)}
                    {r.budgetAmount != null && (
                      <small>{money(r.budgetAmount)}</small>
                    )}
                    <b>{t(r.word)}</b> {r.usage != null && pct(r.usage / 100)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!d.rows.length && <div>{t("No records")}</div>}
      </section>
      <div className="jmsColumns">
        <section className="panel padBox jmsStack">
          <h2>{t("Quantity reconciliation")}</h2>
          {d.reconciliation.map((x) => (
            <div className="jmsStack" key={x.wbs + x.unit}>
              <b>
                {x.wbs} · {t(x.word)}
              </b>
              <div>
                {t("Measured")} {qty(x.measured, x.unit)} · {t("Plan")}{" "}
                {x.plan == null ? "—" : qty(x.plan, x.unit)} ·{" "}
                {t("Client certified")}{" "}
                {x.client == null ? "—" : qty(x.client, x.unit)}
              </div>
            </div>
          ))}
        </section>
        <aside className="panel padBox jmsStack">
          <h2>{t("Check and approval")}</h2>
          {d.history.map((h) => (
            <div className="jmsStack" key={h.id}>
              <button
                className="workRow"
                onClick={() => go("/ctr/measurements", "All", h.id, d.project)}
              >
                {h.reference} ·{" "}
                {t(
                  {
                    TO_SIGN: "Waiting for signature",
                    TO_CHECK: "To check",
                    CHECKED: "Checked",
                    NOT_AGREED: "Not agreed",
                    APPROVED: "Approved",
                    DRAFT: "Draft",
                    BILLED: "Billed",
                  }[h.state] || h.state,
                )}
              </button>
              {h.qs && (
                <small>
                  {h.qs} · {h.pm}
                </small>
              )}
              <Tests tests={h.tests} t={t} />
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}
// Approved work whose hold point is not cleared yet. It cannot be billed before.
function Waiting({ d, t, go }) {
  return (
    <section className="panel padBox jmsStack" data-waiting={d.waiting.length}>
      <h2>{t("Waiting for RFI")}</h2>
      {d.waiting.map((l) => (
        <div key={l.id} className="jmsStack">
          <div>
            {l.order} · {l.reference} · {l.description}
          </div>
          <div className="jmsSplit">
            {l.location}
            <b>{qty(l.quantity, l.unit)}</b>
          </div>
          <div className="jmsSplit">
            {l.reason}
            {l.requestId && (
              <button
                type="button"
                onClick={() =>
                  go("/qa/inspection-requests", "All", l.requestId, d.project)
                }
              >
                {l.rfi}
              </button>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
function Pool({ d, t, go, holds }) {
  const orders = d.orders
    .map((o) => ({ ...o, lines: d.rows.filter((x) => x.workOrderId === o.id) }))
    .filter((o) => o.lines.length);
  if (!orders.length) return <p>{t("No records")}</p>;
  return orders.map((o) => (
    <section key={o.id} className="panel padBox jmsStack">
      <div className="jmsSplit">
        <h2>{o.reference}</h2>
        {!holds && d.canBill && (
          <button
            className="primary"
            onClick={() => go("/ctr/sub-bills/new", "All", o.id, d.project)}
          >
            {t("Make bill")}
          </button>
        )}
      </div>
      {o.lines.map((l) => (
        <div key={l.id} className="jmsStack">
          <button
            className="workRow"
            onClick={() =>
              go("/ctr/measurements", "All", l.measurementId, d.project)
            }
          >
            {l.reference} · {l.description}
          </button>
          <div className="jmsSplit">
            {l.location}
            <b>{qty(l.quantity, l.unit)}</b>
            {l.amount != null && <strong>{money(l.amount)}</strong>}
          </div>
          {l.holds.map((n) => (
            <div key={n.id} className="jmsWarning">
              {t("Held: open NCR")} {n.reference}, {n.severity} ·{" "}
              {t(
                {
                  OPEN: "Open",
                  RECTIFIED: "Rectified",
                  CLOSURE_REVIEW: "Closure review",
                  CONCESSION_REVIEW: "Concession review",
                }[n.status],
              )}{" "}
              · {n.age} {t("Days")}
            </div>
          ))}
        </div>
      ))}
    </section>
  ));
}
export default function Abstract({ actor, scope, route, go }) {
  const t = (k) => say(actor.language, k),
    [offset, move] = useState(0),
    [order, pick] = useState(""),
    [upTo, date] = useState("");
  const holds = route.path === "/ctr/ncr-holds",
    summary = route.path === "/ctr/measurement-abstract",
    key = route.path.slice(1);
  const query = { workOrderId: order, upTo, offset };
  const { data: d, error } = useServerData(true, key, scope || "all", query);
  const title = t(
    summary ? "Abstract of quantities" : holds ? "NCR holds" : "Ready to bill",
  );
  const download = (format) =>
    "/api/v1/" +
    key +
    "?" +
    new URLSearchParams({
      format,
      workOrderId: d.order.id,
      projectId: d.project,
      upTo: d.upTo,
    });
  return (
    <div className="jmsPage jmsStack">
      <PageHeader
        title={title}
        t={t}
        back={() => go("/ctr/sub", "All", "", scope)}
      />
      {!d ? (
        <p role="status">{t(error?.message || "Loading…")}</p>
      ) : (
        <>
          <div className="jmsActions">
            {(!scope || scope === "all") && (
              <select
                aria-label={t("Project")}
                value={d.project}
                onChange={(e) => {
                  move(0);
                  pick("");
                  go(route.path, "All", "", e.target.value);
                }}
              >
                {d.projects.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label={t("Work order")}
              value={summary ? d.order?.id : order}
              onChange={(e) => {
                move(0);
                pick(e.target.value);
              }}
            >
              {!summary && <option value="">{t("All")}</option>}
              {d.orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.reference}
                </option>
              ))}
            </select>
            {summary && d.order && (
              <>
                <label>
                  {t("Up to")}
                  <input
                    type="date"
                    value={upTo || d.upTo}
                    onChange={(e) => date(e.target.value)}
                  />
                </label>
                {["xlsx", "pdf"].map((f) => (
                  <a
                    key={f}
                    className="jmsDownload"
                    href={download(f)}
                    download
                  >
                    {t(f === "xlsx" ? "Excel" : "PDF")}
                  </a>
                ))}
              </>
            )}
          </div>
          {summary ? (
            <Summary {...{ d, t, go }} />
          ) : (
            <>
              <Pool {...{ d, t, go, holds }} />
              {d.waiting?.length > 0 && <Waiting {...{ d, t, go }} />}
              {(offset > 0 || d.total > d.limit) && (
                <div className="jmsActions">
                  <button
                    disabled={!offset}
                    onClick={() => move(Math.max(0, offset - d.limit))}
                  >
                    {t("Previous")}
                  </button>
                  <button
                    disabled={offset + d.limit >= d.total}
                    onClick={() => move(offset + d.limit)}
                  >
                    {t("Next")}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
