import { languageNames } from "../../../shared/words/say.js";
import { PageHeader } from "../../platform/workdesk/PageHeader";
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
  async function download({ id, month, project }) {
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
      a.download = ["payslip", month, project, lang].join("-") + ".pdf";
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
      <PageHeader
        t={t}
        title={t("My Payslips")}
        back={() => {
          location.hash = "/home?project=" + scope;
        }}
      />
      {data && (
        <label>
          {t("PDF language")}
          <select value={lang} onChange={(e) => choose(e.target.value)}>
            {data.languages.map((k) => (
              <option key={k} value={k}>
                {languageNames[k]}
              </option>
            ))}
          </select>
        </label>
      )}
      {error ? (
        <div role="alert">
          {t(error.message)}
          <button onClick={() => refresh(count + 1)}>{t("Try again")}</button>
        </div>
      ) : !data ? (
        <div role="status" className="setupLoading">
          <div className="panel" />
        </div>
      ) : !data.rows.length ? (
        <p>{t("No records")}</p>
      ) : (
        data.months.map((group) => (
          <details className="panel" key={group.month}>
            <summary>
              <strong>{group.month}</strong>
              <div className="band">
                <b>{money(group.netPaise)}</b>
                {t(group.paid ? "Paid" : "Not yet")}
              </div>
            </summary>
            {data.rows
              .filter((r) => r.month === group.month)
              .map((r) => (
                <article key={r.id}>
                  <div className="band">
                    <b>{r.project}</b>
                    {t(r.paid ? "Paid" : "Not yet")}
                  </div>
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
                    onClick={() => download(r)}
                  >
                    {t(failure === r.id ? "Try again" : "Download")}
                  </button>
                </article>
              ))}
          </details>
        ))
      )}
    </section>
  );
}
