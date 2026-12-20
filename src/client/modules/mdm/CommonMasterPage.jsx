import { useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, ChevronRight, Search } from "lucide-react";
import {
  calculations,
  componentTypes,
  switches,
} from "../../../shared/payComponents";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { RevisionBadge } from "../../platform/workdesk/RevisionBadge";
import { words } from "../revisions/labels";
import { componentText } from "./labels";
import "../updates/updates.css";
import "./payComponents.css";
const path = "pay/components";
function RevisionForm({ row, reasons, t, rev, after }) {
  const [busy, setBusy] = useState(false),
    [error, show] = useState("");
  const request = useRef(null);
  async function submit(e) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const { reasonType, reason, ...values } = Object.fromEntries(fields);
    const changes = {
      ...values,
      order: Number(values.order),
      ...Object.fromEntries(switches.map((key) => [key, fields.has(key)])),
    };
    const body = {
      projectId: row.projectId,
      revisionId: row.revisionId,
      reasonType,
      reason,
      changes,
    };
    const signature = JSON.stringify(body);
    if (request.current?.signature !== signature)
      request.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    show("");
    try {
      await api(path + "/" + row.id + "/revisions", {
        method: "POST",
        body,
        key: request.current.key,
      });
      after();
    } catch (err) {
      show(err.message);
      setBusy(false);
    }
  }
  return (
    <details className="panel padBox">
      <summary>{t("Start revision")}</summary>
      <form onSubmit={submit}>
        <label>
          {t("Name")}
          <input name="name" required maxLength={200} defaultValue={row.name} />
        </label>
        <div className="componentFields">
          {[
            { key: "type", label: "Component type", values: componentTypes },
            { key: "calculation", label: "Calculation", values: calculations },
          ].map(({ key, label, values }) => (
            <label key={key}>
              {t(label)}
              <select name={key} defaultValue={row[key]}>
                {values.map((v) => (
                  <option key={v} value={v}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            {t("Effective from")}
            <input
              type="date"
              name="effectiveFrom"
              required
              defaultValue={row.effectiveFrom}
              min={row.effectiveFrom}
            />
          </label>
          <label>
            {t("Order")}
            <input
              type="number"
              name="order"
              required
              defaultValue={row.order}
              min="0"
              max="2147483647"
            />
          </label>
        </div>
        <div className="componentSwitches">
          {switches.map((key) => (
            <label key={key}>
              <input type="checkbox" name={key} defaultChecked={row[key]} />
              {t(key)}
            </label>
          ))}
        </div>
        <label>
          {rev("reasonType")}
          <select required name="reasonType" defaultValue="">
            <option value="">{rev("choose")}</option>
            {reasons.map((r) => (
              <option key={r.code} value={r.code}>
                {rev(r.code)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {rev("reason")}
          <textarea
            name="reason"
            required
            minLength={10}
            maxLength={2000}
            placeholder={rev("hint")}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {t("Submit for approval")}
        </button>
      </form>
    </details>
  );
}
function History({ row, t, actor, go, back }) {
  const [count, refresh] = useState(0);
  const { data, error } = useServerData(
    actor.userId,
    path + "/" + row.id + "/history",
    row.projectId,
    undefined,
    String(count),
  );
  const rev = words(actor.language);
  const latest = data?.rows.find((r) => r.inForce);
  return (
    <>
      <div className="heading">
        <h1>
          {row.code} · {row.name}
        </h1>
        <button onClick={back}>
          <ArrowLeft size={16} />
          {t("Back to list")}
        </button>
      </div>
      <p>
        {row.projectId} · {t("Revision history")}
      </p>
      {error ? (
        <p role="alert">{error.message}</p>
      ) : !data ? (
        <p role="status">{t("Loading")}</p>
      ) : (
        <>
          {latest?.canRevise && !data.rows.some((r) => r.open) && (
            <RevisionForm
              {...{
                row: { ...row, ...latest.summary, revisionId: latest.id },
                reasons: data.reasons,
                t,
                rev,
                after: () => refresh((n) => n + 1),
              }}
            />
          )}
          {data.rows.map((r) => (
            <article className="panel padBox stack" key={r.id}>
              <div className="heading">
                <RevisionBadge revision={r} language={actor.language} />
                <button
                  onClick={() =>
                    go("/work/approvals", "All", r.recordId, row.projectId, {
                      q: r.entityType,
                    })
                  }
                >
                  {t("Review approvals")}
                </button>
              </div>
              <h2>
                {r.summary.name} · {t(r.summary.type)}
              </h2>
              <p>
                {t("Effective from")} · {r.effectiveFrom} ·{" "}
                {t(r.summary.calculation)} · {t("Order")} {r.summary.order}
              </p>
              <div className="componentSwitches">
                {switches.map((k) => (
                  <span key={k}>
                    {t(k)} · {t(r.summary[k] ? "Yes" : "No")}
                  </span>
                ))}
              </div>
              {r.revNo > 0 && (
                <p>
                  {rev(r.reasonType)} · {r.reason}
                </p>
              )}
            </article>
          ))}
        </>
      )}
    </>
  );
}
export default function CommonMasterPage({ actor, scope, go }) {
  const t = componentText(actor.language);
  const [q, search] = useState(""),
    [type, filter] = useState(""),
    [row, select] = useState(null),
    [count, refresh] = useState(0);
  const { data, error } = useServerData(
    actor.userId,
    path,
    scope,
    { q, ...(type ? { type } : {}) },
    String(count),
  );
  return (
    <section className="updates payMaster">
      {row ? (
        <History
          {...{
            actor,
            row,
            go,
            t,
            back: () => {
              select(null);
              refresh((n) => n + 1);
            },
          }}
        />
      ) : (
        <>
          <div className="heading">
            <h1>{t("Pay components")}</h1>
            <span className="muted">
              {scope === "all" ? t("Both projects") : scope}
            </span>
          </div>
          <div className="masterTools">
            <label className="componentSearch">
              <Search size={18} />
              <input
                type="search"
                aria-label={t("Search by code or name")}
                placeholder={t("Search by code or name")}
                maxLength={120}
                value={q}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <div className="band" role="group" aria-label={t("Component type")}>
              {[...componentTypes, ""].map((key, i) => (
                <button
                  key={key}
                  aria-pressed={type === key}
                  onClick={() => filter(key)}
                >
                  {t(["Earnings", "Deductions", "Employer share", "All"][i])}
                </button>
              ))}
            </div>
          </div>
          <div className="panel masterList">
            {error ? (
              <div role="alert" className="padBox">
                {error.message}
                <button onClick={() => refresh((n) => n + 1)}>
                  {t("Try again")}
                </button>
              </div>
            ) : !data ? (
              <p role="status" className="padBox">
                {t("Loading")}
              </p>
            ) : !data.rows.length ? (
              <p className="padBox">{t("No matching components")}</p>
            ) : (
              data.rows.map((r) => (
                <article key={r.id}>
                  <button className="masterName" onClick={() => select(r)}>
                    <span className="tag">{r.code}</span>
                    <strong>
                      {r.name}
                      {scope === "all" && (
                        <small className="muted"> · {r.projectId}</small>
                      )}
                    </strong>
                    <ChevronRight size={16} />
                  </button>
                  <div className="masterMeta">
                    <span className="muted">{t(r.type)}</span>
                    <span className={r.active ? "isActive" : "muted"}>
                      {t(r.active ? "Active" : "Inactive")}
                    </span>
                  </div>
                  <a href={"#/payroll/components?project=" + r.projectId}>
                    {t("Used in salary structures")}
                    <ArrowUpRight size={16} />
                  </a>
                </article>
              ))
            )}
          </div>
        </>
      )}
    </section>
  );
}
