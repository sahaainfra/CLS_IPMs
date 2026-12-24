import { PageHeader, HeaderActions } from "../../platform/workdesk/PageHeader";
import { Warnings } from "./Bank";
import { useState, useRef } from "react";
import { pages, fields, formatField } from "../../../shared/payPages";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { StepBar } from "../../platform/workdesk/StepBar";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument } from "../../platform/print/reportDocument";
import { payText } from "./labels";
import "../updates/updates.css";
import "./pay.css";
const scale = (type) =>
  ["money", "optionalMoney"].includes(type)
    ? 100
    : ["quantity", "rate"].includes(type)
      ? 1000
      : type === "integer"
        ? 1
        : 0;
const money = (n) => formatField("money", n);
const state = (r) =>
  ({
    DRAFT: "Draft",
    SUBMITTED: "Waiting",
    APPROVED: "Approved",
    REJECTED: "Rejected",
    RETURNED: "Returned",
    WITHDRAWN: "Withdrawn",
  })[r.state] || r.state;
function Download({ t, label, rows, scope }) {
  const report = reportDocument({
    key: "pay-register",
    chain: "payroll",
    title: t(label),
    company: { name: "" },
    user: { name: "" },
    period: rows[0].effective_on.slice(0, 7),
    project: scope,
    filters: t(label),
    totals: { label: t("Rows"), value: rows.length },
    columns: [
      ["number", "Number", 16],
      ["details", "Details", 42],
      ["date", "Effective date", 15],
      ["state", "Status", 12],
      ["amount", "Amount", 15],
    ].map(([key, name, width]) => ({ key, label: t(name), width })),
    rows: rows.map((r) => ({
      number: r.doc_no,
      details: [
        r.project_id,
        r.title,
        ...Object.entries(r.details)
          .filter(([, v]) => v != null)
          .map(
            ([key, v]) =>
              t(fields[key]) + " " + formatField(pages[r.kind].fields[key], v),
          ),
        r.kind === "statutory" ? t("Confirm with tax adviser") : "",
        r.variance != null ? t("Variance") + " " + money(r.variance) : "",
      ]
        .filter(Boolean)
        .join(" · "),
      date: r.effective_on,
      state: t(state(r)),
      amount: money(r.amount_paise),
    })),
  });
  return <DownloadButtons report={report} t={t} />;
}
function Editor({ data, k, t, row, cancel, save, busy }) {
  const [p, select] = useState(row?.project_id || data.editable[0]);
  const inputs = Object.entries(pages[k].fields);
  const submit = (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    const details = Object.fromEntries(
      inputs.map(([key, type]) => {
        const v = String(values[key] || ""),
          unit = scale(type);
        return [key, v === "" ? null : unit ? Math.round(Number(v) * unit) : v];
      }),
    );
    save({
      projectId: p,
      title: values.title,
      effectiveOn: values.effectiveOn,
      version: row?.version,
      details,
    });
  };
  return (
    <form className="panel" onSubmit={submit}>
      <b>{t(row ? "Edit draft" : "New record")}</b>
      <div className="tiles">
        <label>
          {t("Project")}
          <select
            value={p}
            onChange={(e) => select(e.target.value)}
            disabled={!!row}
          >
            {data.editable.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        <label>
          {t("Effective date")}
          <input
            name="effectiveOn"
            type="date"
            required
            defaultValue={row?.effective_on}
          />
        </label>
      </div>
      <label>
        {t("Title")}
        <input
          name="title"
          required
          maxLength={180}
          defaultValue={row?.title}
        />
      </label>
      <div className="tiles">
        {inputs.map(([key, type]) => {
          const prev = row?.details[key],
            unit = scale(type),
            optional =
              String(type).startsWith("optional") ||
              type === "rate" ||
              type === "source";
          const attrs = {
            name: key,
            required: !optional,
            defaultValue: prev != null && unit ? prev / unit : (prev ?? ""),
          };
          return (
            <label key={key}>
              {t(fields[key])}
              {["money", "optionalMoney"].includes(type) ? " (₹)" : ""}
              {Array.isArray(type) ? (
                <select {...attrs}>
                  {type.map((v) => (
                    <option key={v} value={v}>
                      {t(v)}
                    </option>
                  ))}
                </select>
              ) : type === "source" ? (
                <select key={p} {...attrs}>
                  <option value="">{t("Select an approved run")}</option>
                  {data.sources
                    .filter(
                      (x) =>
                        x.project_id === p &&
                        (!x.reserved || x.reserved === row?.id),
                    )
                    .map((x) => (
                      <option key={x.doc_no} value={x.doc_no}>
                        {x.doc_no} · {x.person} · {money(x.amount_paise)} ·{" "}
                        {t(x.method)}
                      </option>
                    ))}
                </select>
              ) : ["staff", "worker"].includes(type) ? (
                <select key={p} {...attrs}>
                  <option value="">{t("Select")}</option>
                  {data.people
                    .filter(
                      (person) =>
                        person.project_id === p &&
                        (person.kind === "Staff") === (type === "staff"),
                    )
                    .map((person) => (
                      <option key={person.code} value={person.code}>
                        {person.code} · {person.name}
                      </option>
                    ))}
                </select>
              ) : unit ? (
                <input
                  {...attrs}
                  type="number"
                  min="0"
                  step={1 / unit}
                  inputMode="decimal"
                />
              ) : (
                <input
                  {...attrs}
                  type={
                    ["date", "optionalDate"].includes(type) ? "date" : "text"
                  }
                  maxLength={200}
                />
              )}
            </label>
          );
        })}
      </div>
      <div className="band">
        <button type="button" onClick={cancel}>
          {t("Cancel")}
        </button>
        <button className="primary" disabled={busy}>
          {t("Save draft")}
        </button>
      </div>
    </form>
  );
}
function Detail({ r, t, allow, edit, submit, go, busy }) {
  const action = (
    <button disabled={busy} onClick={submit}>
      {t("Submit for approval")}
    </button>
  );
  return (
    <section className="panel stack payDetail">
      <div className="band">
        <b>{r.doc_no}</b>
        <strong>{t(state(r))}</strong>
      </div>
      <h2>{r.title}</h2>
      <small>
        {r.project_id} · {r.effective_on}
      </small>
      <StepBar
        steps={[t("Draft"), t("Review"), t("Approved")]}
        current={r.state === "APPROVED" ? 2 : r.state === "DRAFT" ? 0 : 1}
      />
      {["runs", "wage-runs"].includes(r.kind) && (
        <Warnings key={r.id + r.version} {...{ r, t }} />
      )}
      <dl className="payFields">
        {Object.entries(r.details).map(([key, v]) => (
          <div key={key}>
            <dt>{t(fields[key])}</dt>
            <dd>
              {v === "Cash against receipt"
                ? t("Pay in cash")
                : t(formatField(pages[r.kind].fields[key], v))}
            </dd>
          </div>
        ))}
      </dl>
      {r.amount_paise != null && (
        <div className="band tag">
          <b>
            {t(["runs", "wage-runs"].includes(r.kind) ? "Net pay" : "Amount")}
          </b>
          <strong>{money(r.amount_paise)}</strong>
        </div>
      )}
      {r.kind === "runs" && (
        <small>
          {t("Variance")} ·{" "}
          {r.variance == null ? t("No prior approved pay") : money(r.variance)}
        </small>
      )}
      {allow && r.state === "DRAFT" && (
        <>
          <button onClick={edit}>{t("Edit draft")}</button>
          <div className="webAct">{action}</div>
          <PhoneActionBar>{action}</PhoneActionBar>
        </>
      )}
      {r.state !== "DRAFT" && (
        <button
          onClick={() =>
            go("/work/approvals", "All", r.id, r.project_id, { q: r.docType })
          }
        >
          {t("Review approvals")}
        </button>
      )}
    </section>
  );
}
export default function Pages({ route, actor, go, scope }) {
  const k = route.path.split("/").pop(),
    def = pages[k],
    t = payText(actor.language),
    url = "pay/pages/" + k;
  const request = useRef(null);
  const [count, refresh] = useState(0),
    [editing, edit] = useState(
      route.tab === "new" ? "new" : route.tab === "cash" ? route.id : "",
    ),
    [id, select] = useState(route.id),
    [busy, lock] = useState(false),
    [msg, show] = useState(""),
    [query, search] = useState(""),
    [filter, apply] = useState("");
  const { data, error } = useServerData(
    actor.userId,
    url,
    scope,
    { q: filter },
    String(count),
    true,
  );
  const retry = () => refresh((n) => n + 1);
  if (error)
    return (
      <div className="updates" role="alert">
        {error.message}
        <button onClick={retry}>{t("Try again")}</button>
      </div>
    );
  if (!data)
    return (
      <div className="setupLoading" role="status" aria-label={t("Loading")}>
        <div className="panel" />
        <div className="panel" />
      </div>
    );
  const rows = data.rows,
    r = rows.find((x) => x.id === id) || rows[0],
    newRow = editing === "new";
  async function send(path, method, body) {
    if (busy) return;
    lock(true);
    show("");
    try {
      const signature = JSON.stringify([path, method, body]);
      if (request.current?.signature !== signature)
        request.current = { key: crypto.randomUUID(), signature };
      const next = await api(path, { method, body, key: request.current.key });
      request.current = null;
      select(next.docId || next.id || id);
      edit("");
      search("");
      apply("");
      show(t(next.instanceId ? "Submitted" : "Saved"));
      retry();
    } catch (e) {
      show(t(e.message));
    } finally {
      lock(false);
    }
  }
  const form =
    editing &&
    data.editable.length > 0 &&
    (newRow ||
      (editing === r?.id &&
        r.state === "DRAFT" &&
        data.editable.includes(r.project_id) &&
        r.created_by === actor.userId));
  return (
    <div className="updates payBook" aria-busy={busy}>
      <PageHeader
        t={t}
        title={t(def.label)}
        back={() => (form ? edit("") : go("/pay/home"))}
        icon={
          !form &&
          data.editable.length > 0 && (
            <button
              aria-label={t("New record")}
              className="primary"
              onClick={() => {
                show("");
                edit("new");
              }}
            >
              + <span className="nonphone">{t("New record")}</span>
            </button>
          )
        }
      />
      {k === "statutory" && (
        <small className="taxNote">{t("Confirm with tax adviser")}</small>
      )}
      {msg && (
        <div className="panel resultNote" role="status">
          {msg}
          <button onClick={() => show("")}>{t("Close")}</button>
        </div>
      )}
      {form ? (
        <Editor
          key={editing}
          {...{ data, k, t, busy }}
          row={
            newRow
              ? null
              : route.tab === "cash" && ["runs", "wage-runs"].includes(k)
                ? {
                    ...r,
                    details: { ...r.details, mode: "Cash against receipt" },
                  }
                : r
          }
          cancel={() => edit("")}
          save={(b) =>
            send(newRow ? url : url + "/" + r.id, newRow ? "POST" : "PUT", b)
          }
        />
      ) : (
        <>
          <div className="kitToolbar payToolbar">
            <form
              className="band"
              onSubmit={(e) => {
                e.preventDefault();
                apply(query);
              }}
            >
              <input
                aria-label={t("Search")}
                type="search"
                value={query}
                placeholder={t("Search")}
                onChange={(e) => {
                  search(e.target.value);
                  if (!e.target.value) apply("");
                }}
              />
              <button>{t("Search")}</button>
            </form>
            {!!rows.length && data.canDownload && (
              <HeaderActions t={t} limit={0}>
                <Download {...{ t, label: def.label, rows, scope }} />
              </HeaderActions>
            )}
          </div>
          <div className="split">
            <div className="panel stack payRegister">
              <b>
                {t("Records")} · {rows.length}
              </b>
              {!rows.length && t("No records")}
              {rows.map((item) => (
                <div className="stack" key={item.id}>
                  <button
                    className="payRow"
                    aria-pressed={r?.id === item.id}
                    onClick={() => {
                      select(item.id);
                      show("");
                    }}
                  >
                    <span>
                      {item.project_id} · {item.doc_no}
                    </span>
                    <b>{item.title}</b>
                    <small>
                      {item.effective_on} · {t(state(item))}
                      {item.amount_paise != null &&
                        " · " + money(item.amount_paise)}
                    </small>
                  </button>
                  {item.id === id && (
                    <div className="payInline">{detail()}</div>
                  )}
                </div>
              ))}
            </div>
            <div className="paySide">{r && detail()}</div>
          </div>
        </>
      )}
    </div>
  );
  function detail() {
    return (
      <Detail
        {...{ r, t, busy, go }}
        allow={
          data.editable.includes(r.project_id) && r.created_by === actor.userId
        }
        edit={() => edit(r.id)}
        submit={() =>
          send(url + "/" + r.id + "/submit", "POST", { version: r.version })
        }
      />
    );
  }
}
