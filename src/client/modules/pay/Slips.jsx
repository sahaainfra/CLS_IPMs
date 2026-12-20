import { useState } from "react";
import { formatField } from "../../../shared/payPages";
import { useServerData } from "../../platform/shell/useNavigation";
import { payText } from "./labels";
import "../updates/updates.css";
import "./pay.css";
const money = (v) => formatField("money", v);
export default function Slips({ actor, scope }) {
  const t = payText(actor.language),
    [count, refresh] = useState(0);
  const { data, error } = useServerData(
    actor.userId,
    "pay/my-payslips",
    scope,
    undefined,
    String(count),
  );
  return (
    <section className="updates payBook paySlips">
      <h1>{t("My Payslips")}</h1>
      {error ? (
        <div role="alert">
          {error.message}
          <button onClick={() => refresh(count + 1)}>{t("Try again")}</button>
        </div>
      ) : !data ? (
        <div role="status" className="setupLoading">
          <div className="panel" />
        </div>
      ) : !data.rows.length ? (
        <p>{t("No records")}</p>
      ) : (
        data.rows.map((r) => (
          <details className="panel" key={r.id}>
            <summary>
              <strong>
                {r.month} · {r.project}
              </strong>
              <div className="band">
                <b>{money(r.netPaise)}</b>
                {t(r.paid ? "Paid" : "Not yet")}
              </div>
            </summary>
            <p>
              {r.name} · {r.code} · {r.number}
            </p>
            {[
              ["Gross pay", r.grossPaise],
              ["Deductions", r.deductionsPaise],
              ["Net pay", r.netPaise],
            ].map(([label, value]) => (
              <div key={label} className="band">
                <span>{t(label)}</span>
                <b>{money(value)}</b>
              </div>
            ))}
          </details>
        ))
      )}
    </section>
  );
}
