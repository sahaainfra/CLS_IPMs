import { useState } from "react";
import { formatField } from "../../../shared/payPages";
import { useServerData } from "../../platform/shell/useNavigation";
import { payText } from "./labels";
import "../updates/updates.css";
import "./pay.css";
const money = (v) => formatField("money", v);
export default function Slips({ actor, scope }) {
  const [lang, choose] = useState("en"),
    [busy, setBusy] = useState(false),
    [failure, fail] = useState("");
  async function download(id) {
    setBusy(true);
    fail("");
    try {
      const res = await fetch(
        "/api/v1/pay/my-payslips/" +
          encodeURIComponent(id) +
          "/pdf?lang=" +
          lang,
        { cache: "no-store" },
      );
      if (
        !res.ok ||
        !res.headers.get("content-type")?.includes("application/pdf")
      )
        throw Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = "payslip-" + lang + ".pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      fail(id);
    } finally {
      setBusy(false);
    }
  }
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
      {data && (
        <label>
          {t("PDF language")}
          <select value={lang} onChange={(e) => choose(e.target.value)}>
            {data.languages.map((k) => (
              <option key={k} value={k}>
                {{ en: "English", hi: "हिन्दी", te: "తెలుగు" }[k]}
              </option>
            ))}
          </select>
        </label>
      )}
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
            <button
              disabled={busy}
              className="primary"
              onClick={() => download(r.id)}
            >
              {t(failure === r.id ? "Try again" : "Download")}
            </button>
          </details>
        ))
      )}
    </section>
  );
}
