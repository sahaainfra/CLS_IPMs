import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { importColumns, importDates, importMax } from "../../../shared/enggRegister";
import { api } from "../../platform/api/client";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { fileRows } from "../fin/readChart";
import { readSheet, saveTemplate } from "../proc/sheetFile";
import "./engg.css";
import "./register.css";
// Brings a register from Excel. The server reads every row first and says what
// is wrong. Only the rows that are right come in.
export function ImportRegister({ data, scope, t, back, done }) {
  const projects = data.projects.filter((p) => data.canImport.includes(p.code)),
    [projectId, choose] = useState(
      scope && scope !== "all" ? scope : (projects[0]?.code ?? ""),
    ),
    [file, open] = useState(null),
    [result, show] = useState(null),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    request = useRef("");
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
  const send = (rows, dryRun, key) =>
    api("engg/drawings/import", {
      method: "POST",
      key,
      body: { projectId, rows, dryRun },
    });
  const load = (e) => {
    const chosen = e.target.files[0];
    if (!chosen) return;
    run(async () => {
      const cells = await fileRows(chosen).catch(() => []);
      if (cells.length < 2) throw Error("Check the file. No rows were found");
      const rows = readSheet(cells, importColumns, importDates);
      if (rows.length > importMax) throw Error("Use a file with 1 to " + importMax + " rows");
      show(await send(rows, true));
      open({ name: chosen.name, rows });
      request.current = crypto.randomUUID();
    });
  };
  const out = result ? result.rows.length - result.ready : 0;
  return (
    <div className="enggPage regPage">
      <PageHeader
        title={t("Import drawings")}
        parent={t("Drawing register")}
        t={t}
        glyph={<Upload />}
        back={back}
      />
      <section className="enggCard regImport">
        {!result ? (
          <div className="enggForm">
            {projects.length > 1 && (!scope || scope === "all") && (
              <label>
                {t("Project")}
                <select value={projectId} onChange={(e) => choose(e.target.value)}>
                  {projects.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {t("Excel or CSV file")}
              <input type="file" accept=".xlsx,.csv" onChange={load} disabled={busy} />
            </label>
            <p>
              {t(
                "A drawing that was issued for construction on paper comes in as in use. Every other one waits for its approval.",
              )}
            </p>
            {error && <p role="alert">{t(error)}</p>}
            <div className="enggActs">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(() => saveTemplate("Drawings", importColumns, "drawing-register"))
                }
              >
                {t("Download template")}
              </button>
            </div>
          </div>
        ) : (
          <div className="enggForm">
            <p role="status">
              <b>{file.name}</b> · {result.ready} {t("ready to import")}
              {out > 0 && " · " + out + " " + t("left out")}
            </p>
            <ul className="enggRows">
              {result.rows.map((r) => (
                <li key={r.line}>
                  <div>
                    <b>{r.number || "—"}</b>
                    <small>
                      {t("Row")} {r.line} · {r.title || "—"}
                    </small>
                  </div>
                  <span className="enggState" data-tone={r.ok ? "good" : "bad"}>
                    {t(r.word)}
                  </span>
                </li>
              ))}
            </ul>
            {error && <p role="alert">{t(error)}</p>}
            <div className="enggActs">
              <button type="button" disabled={busy} onClick={() => show(null)}>
                {t("Choose another file")}
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy || !result.ready}
                onClick={() =>
                  run(async () => done(await send(file.rows, false, request.current)))
                }
              >
                {t("Import")}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
