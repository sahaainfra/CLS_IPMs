import { useState, useRef } from "react";
import { api } from "../../platform/api/client";
import { ApiState } from "../../platform/workdesk/ApiState";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
export const num = (n) =>
  n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
export const rupees = (n) =>
  "₹" +
  (n / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const fmtDate = (s) =>
  s
    ? new Date(s).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "";
export function Pending({ t, error, reload }) {
  return error ? (
    <>
      <ApiState error={error} t={t} />
      <button onClick={reload}>{t("Try again")}</button>
    </>
  ) : (
    <div className="setupLoading" role="status" aria-label={t("Loading")}>
      <div className="panel" />
      <div className="panel" />
    </div>
  );
}
export function useWrite(t) {
  const [error, report] = useState(""),
    [busy, set] = useState(false);
  const receipt = useRef({ signature: "", key: "" });
  async function save(path, body, done, method = "POST") {
    if (busy) return;
    const signature = JSON.stringify([path, body]);
    if (receipt.current.signature !== signature)
      receipt.current = { signature, key: crypto.randomUUID() };
    set(true);
    report("");
    try {
      const result = await api(
        path.startsWith("/") ? path.slice(1) : "est/" + path,
        {
          method,
          body,
          key: receipt.current.key,
        },
      );
      receipt.current.signature = "";
      done(result);
    } catch (e) {
      report(
        t(
          e.status === 422 || e.status === 409
            ? e.message
            : e.status === 403
              ? "No permission"
              : "Try again",
        ),
      );
    } finally {
      set(false);
    }
  }
  return { save, busy, error: error && <p role="alert">{error}</p> };
}
export function Actions({ children }) {
  return (
    <>
      <div className="estWide"><div className="chips">{children}</div></div>
      <PhoneActionBar>{children}</PhoneActionBar>
    </>
  );
}
export function SelectEstimate({ data, route, go, scope, t }) {
  return (
    <label>
      {t("Estimate")}
      <select
        title={data.selected.title}
        value={data.selected.id}
        onChange={(e) => go(route.path, "All", e.target.value, scope)}
      >
        {data.options.map((r) => (
          <option key={r.id} value={r.id}>
            {r.project} · {r.code} {t("v")}{r.revision}
          </option>
        ))}
      </select>
      <small>{data.selected.title}</small>
    </label>
  );
}
export function Facts({ pairs }) {
  return (
    <dl className="facts estFacts">
      {pairs.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
