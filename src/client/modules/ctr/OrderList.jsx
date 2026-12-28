import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { useState } from "react";
import { cash } from "../../../shared/rupees";
import { orderPath } from "../../../shared/workOrders";
import { useServerData } from "../../platform/shell/useNavigation";
import "./workOrders.css";
export const stateText = (state) =>
  state === "SUBMITTED"
    ? "Waiting for approval"
    : state[0] + state.slice(1).toLowerCase();
export const pct = (n) =>
  n == null ? "—" : (Number.isInteger(n) ? n : n.toFixed(2)) + " %";
export const money = (n) => (n == null ? "—" : cash(n));
const groups = {
  Live: ["APPROVED", "ISSUED", "ACCEPTED"],
  Waiting: ["SUBMITTED"],
  Drafts: ["DRAFT"],
  Closed: ["REJECTED", "WITHDRAWN", "CLOSED", "CANCELLED"],
};
export function ProcurementOrders({ scope, go, t }) {
  const { data, error } = useServerData(true, "ctr/work-orders", "", {
    projectId: scope || "all",
  });
  return (
    <div className="woPage">
      <p>{t("Make work orders in Subcontracts")}</p>
      {data ? (
        <OrderList data={data} go={go} t={t} procurement />
      ) : (
        error && <p role="alert">{t("Work orders unavailable")}</p>
      )}
    </div>
  );
}
export function OrderList({ data, go, t, procurement = false }) {
  const [tab, choose] = useState("Live");
  const list = (k) => data.rows.filter((r) => groups[k].includes(r.state));
  const rows = procurement
    ? data.rows.filter((r) => !groups.Closed.includes(r.state))
    : list(tab);
  return (
    <>
      {!procurement && (
        <DeskTabs className="woTabs">
          {Object.keys(groups).map((k) => (
            <button key={k} aria-pressed={tab === k} onClick={() => choose(k)}>
              {t(k)} {list(k).length}
            </button>
          ))}
        </DeskTabs>
      )}
      <section className="panel woRegister">
        {rows.map((r) => (
          <button
            className="woRow workRow"
            key={r.id}
            onClick={() => go(orderPath, "All", r.id, r.projectId)}
          >
            <span>
              <strong>{r.reference}</strong>
              <small>{r.projectId}</small>
            </span>
            <span>
              {r.subcontractor}
              <small>{t(r.supply)}</small>
            </span>
            {r.money && (
              <span>
                <small>{t("Value")}</small>
                {money(r.amountPaise)}
              </span>
            )}
            {r.money && !procurement && (
              <span>
                <small>
                  {t("Certified")} · {pct(r.certifiedPct)}
                </small>
                {t("Open")} {money(r.openPaise)}
              </span>
            )}
            <span
              className={r.gateWord === "Within budget" ? "woOK" : "woStop"}
            >
              {t(r.gateWord)}
            </span>
            <span>
              {t(stateText(r.state))}
              {r.waitingWith && (
                <small>
                  {t("Waiting with")} {r.waitingWith}
                </small>
              )}
            </span>
          </button>
        ))}
        {!rows.length && <p className="padBox">{t("No work orders here")}</p>}
      </section>
    </>
  );
}
