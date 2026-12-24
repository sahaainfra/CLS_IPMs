import { useRef, useState } from "react";
import { api } from "../../platform/api/client";
import { StepBar } from "../../platform/workdesk/StepBar";
import { setupPath } from "../../../shared/finance";
import { fileRows, guessColumns, importFields } from "./readChart";
const words = {
  new: "New",
  changed: "Changed",
  same: "No change",
  error: "Error",
};
const tones = { new: "Progress", changed: "Waiting", same: "", error: "Late" };
// File, map, check. The accounts then go through a change request.
export function ImportAccounts({ t, go, back }) {
  const [file, open] = useState(null),
    [columns, map] = useState(guessColumns([])),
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
  const load = (e) => {
    const chosen = e.target.files[0];
    if (!chosen) return;
    run(async () => {
      const rows = await fileRows(chosen).catch(() => []);
      if (rows.length < 2)
        throw Error("Check the file. No accounts were found");
      open({ name: chosen.name, rows });
      map(guessColumns(rows[0]));
    });
  };
  const check = () =>
    run(async () => {
      const rows = file.rows
        .slice(1)
        .map((cells) =>
          Object.fromEntries(
            importFields
              .filter(([key]) => columns[key] >= 0)
              .map(([key]) => [key, String(cells[columns[key]] ?? "")]),
          ),
        );
      show(
        await api("fin/accounts/import-check", {
          method: "POST",
          body: { rows },
        }),
      );
      request.current = crypto.randomUUID();
    });
  const send = (e) => {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get("reason")).trim();
    run(async () => {
      const change = await api("fin/changes", {
        method: "POST",
        key: request.current,
        body: {
          reason,
          title: "Accounts from the file " + file.name,
          items: result.items,
        },
      });
      go(setupPath, "All", change.id);
    });
  };
  return (
    <section className="panel padBox stack finImport">
      <StepBar
        steps={["File", "Map", "Check"].map(t)}
        current={result ? 2 : file ? 1 : 0}
      />
      {!file && (
        <>
          <label className="finFile">
            {t("Excel, CSV or Tally XML file")}
            <input
              type="file"
              accept=".xlsx,.csv,.xml"
              onChange={load}
              disabled={busy}
            />
          </label>
          <p>
            <a href="/api/v1/fin/accounts/export" download>
              {t("Download the chart as CSV")}
            </a>
          </p>
        </>
      )}
      {file && !result && (
        <>
          <p>
            <b>{file.name}</b> · {file.rows.length - 1}{" "}
            {t(file.rows.length === 2 ? "account" : "accounts")}
          </p>
          <div className="fields finForm">
            {importFields.map(([key, label]) => (
              <label key={key}>
                {t(label)}
                <select
                  value={columns[key]}
                  onChange={(e) =>
                    map({ ...columns, [key]: Number(e.target.value) })
                  }
                >
                  <option value={-1}>{t("Not in the file")}</option>
                  {file.rows[0].map((head, i) => (
                    <option key={i} value={i}>
                      {head || i + 1}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="finButtons">
            <button onClick={() => open(null)}>{t("Back")}</button>
            <button
              className="primary"
              disabled={busy || columns.code < 0}
              onClick={check}
            >
              {t("Check")}
            </button>
          </div>
        </>
      )}
      {result && (
        <>
          <p role="status">
            <b>
              {result.count.new} {t("new")}, {result.count.changed}{" "}
              {t("changed")}, {result.count.errors}{" "}
              {t(result.count.errors === 1 ? "error" : "errors")}
            </b>
          </p>
          <ul className="finRows">
            {result.rows
              .filter((r) => r.result !== "same")
              .map((r) => (
                <li key={r.line}>
                  <span>
                    {r.code || t("Row") + " " + r.line} · {r.name}
                    {r.message && <small>{t(r.message)}</small>}
                  </span>
                  <span className={"status " + tones[r.result]}>
                    {t(words[r.result])}
                  </span>
                </li>
              ))}
          </ul>
          {result.count.errors > 0 && (
            <p>{t("Correct the rows with an error in the file first.")}</p>
          )}
          <form className="fields finForm" onSubmit={send}>
            {!result.count.errors && result.items.length > 0 && (
              <label className="wide">
                {t("Reason")}
                <textarea name="reason" required maxLength={500} rows={2} />
              </label>
            )}
            <div className="wide finButtons">
              <button type="button" onClick={() => show(null)}>
                {t("Back")}
              </button>
              {!result.count.errors && result.items.length > 0 ? (
                <button className="primary" disabled={busy}>
                  {t("Send for approval")}
                </button>
              ) : (
                <button type="button" onClick={back}>
                  {t("Close")}
                </button>
              )}
            </div>
          </form>
        </>
      )}
      {error && <p role="alert">{t(error)}</p>}
    </section>
  );
}
