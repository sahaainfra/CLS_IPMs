import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { money, pct } from "./OrderList";
import { qty } from "./MeasurementEntry";
export function Comparison({ c, t }) {
  return (
    <div className="jmsStack">
      <div className="jmsSplit">
        <b>{c.code || c.itemCode || c.wbs}</b>
        {c.party} · {c.workOrder}
      </div>
      <div className="jmsSplit">
        {t("Client certified")}
        <strong>
          {c.clientQty == null
            ? t("Not billed to the client yet")
            : qty(c.clientQty, c.clientUnit) + " · " + money(c.clientAmount)}
        </strong>
      </div>
      <div className="jmsSplit">
        {t("Subcontractor")}
        <strong>
          {qty(c.quantity, c.unit)} · {money(c.amount)}
        </strong>
      </div>
      <div className="jmsSplit">
        {t(c.word)} {c.difference != null && qty(c.difference, c.unit)}
        <b>
          {t(c.margin < 0 ? "Negative margin" : "Margin")} · {money(c.margin)}{" "}
          {c.marginBp != null && pct(c.marginBp / 100)}
        </b>
      </div>
    </div>
  );
}
export function ClientBills({ projectId, t, firm }) {
  const [offset, move] = useState(0);
  const { data: d } = useServerData(true, "ctr/client-compare", projectId, {
    subcontractorId: firm,
    offset,
  });
  if (!d?.enabled || (!offset && !d.rows.length)) return null;
  return (
    <section className="panel padBox jmsPage jmsStack">
      <div className="jmsSplit">
        <h2>{t("Client vs subcontract")}</h2>
        {["xlsx", "pdf"].map((format) => (
          <a
            className="jmsDownload"
            key={format}
            download
            href={
              "/api/v1/ctr/client-compare?" +
              new URLSearchParams({ projectId, format, subcontractorId: firm })
            }
          >
            {t(format === "xlsx" ? "Excel" : "PDF")}
          </a>
        ))}
      </div>
      {d.rows.map((c) => (
        <Comparison key={c.id} c={c} t={t} />
      ))}
      {(offset > 0 || d.rows.length === d.limit) && (
        <div className="jmsActions">
          <button disabled={!offset} onClick={() => move(offset - d.limit)}>
            {t("Previous")}
          </button>
          <button
            disabled={d.rows.length < d.limit}
            onClick={() => move(offset + d.limit)}
          >
            {t("Next")}
          </button>
        </div>
      )}
    </section>
  );
}
