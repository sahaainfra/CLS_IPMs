import { figureColumns, num } from "../../platform/workdesk/figures.js";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { reportDocument, display } from "../../platform/print/reportDocument";
import {
  DownloadButtons,
  prepareDownload,
} from "../../platform/print/DownloadButtons";
import { downloadRequest } from "../../platform/print/signOff";
import { zip } from "../../platform/print/toXlsx";
import { State, fmt, Facts } from "./Tools";
import { rmcText } from "./labels";
import "./rmc.css";
import "./operations.css";
import "./energy.css";
const isProof = (k) => k === "ticket" || k === "pour";
function Proof({ id, label }) {
  const { data, error } = useServerData(id, "core/files/" + id);
  return data ? (
    <a href={data.downloadUrl}>
      <img alt={label} src={data.thumbnailUrl} />
    </a>
  ) : (
    <small>{error ? "—" : "…"}</small>
  );
}
function Preview({ result: r, t, compact = false }) {
  const [limit, set] = useState(
    compact ? (window.innerWidth >= 1000 ? 5 : 1) : 12,
  );
  if (!r.rows.length) return <p>{t("No matching records")}</p>;
  const figures = figureColumns(
    r.rows.map((row) => r.columns.map((c) => display(row[c.key], c.type))),
  );
  return (
    <>
      <table className="energyPreview" data-no-cards="">
        <thead>
          <tr>
            {r.columns.map((c, n) => (
              <th key={c.key} className={num(figures[n])}>
                {t(c.label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[
            ...r.rows.slice(0, limit),
            ...(limit >= r.rows.length ? [r.totals] : []),
          ].map((row, i) => (
            <tr key={i}>
              {r.columns.map((c, n) => (
                <td
                  key={c.key}
                  data-label={t(c.label)}
                  className={num(figures[n])}
                >
                  {row[c.key] == null ? (
                    "—"
                  ) : isProof(c.key) ? (
                    <Proof id={row[c.key]} label={t(c.label)} />
                  ) : (
                    display(row[c.key], c.type)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {limit < r.rows.length && (
        <button onClick={() => set(limit + 12)}>
          {t("Show more")} · {fmt(limit)} / {fmt(r.rows.length)}
        </button>
      )}
    </>
  );
}
async function documentFor(ctx, key, r) {
  const { actor, t, scope, q } = ctx;
  const { docType, docId, projectId } = r.single || {};
  if (docId) {
    const history = await api("workflow/protocol/signoff", {
      query: { docType, docId },
    });
    if (history.status !== "APPROVED" || history.projectId !== projectId)
      throw Error("Approval changed");
  }
  const photos = {};
  const rows = [];
  for (const row of r.rows) {
    const item = { ...row };
    if (key === "received")
      for (const k of ["ticket", "pour"])
        if (row[k]) {
          const f = await api("core/files/" + row[k]),
            res = await fetch(f.thumbnailUrl);
          if (!res.ok) throw Error("Photo unavailable");
          const tag = k + " " + (rows.length + 1);
          photos[tag] = new Uint8Array(await res.arrayBuffer());
          item[k] = tag;
        }
    rows.push(item);
  }
  return reportDocument({
    key: "bplant-" + key,
    chain: "bplant",
    title: t(r.title),
    project: projectId || (scope === "all" ? "All" : scope),
    period: r.from + " – " + r.to,
    filters: t(r.title),
    query: { ...q, from: r.from, to: r.to, digest: r.digest },
    docType,
    docId,
    user: actor,
    columns: r.columns.map((c) => ({ ...c, label: t(c.label) })),
    rows,
    totals: r.totals,
    photos: Object.keys(photos).length ? photos : undefined,
    notes: r.monthly
      ? t("Full months overlapping the selected period")
      : t(r.title),
  });
}
function Pack({ ctx, keys }) {
  const { t, q, scope } = ctx;
  const [busy, set] = useState(false),
    [error, fail] = useState(false);
  async function download() {
    set(true);
    fail(false);
    try {
      const files = {};
      for (const k of keys) {
        const result = await api("rmc/reports/" + k, {
          project: scope,
          query: q,
        });
        const doc = await documentFor(ctx, k, result);
        for (const ext of ["xlsx", "pdf"]) {
          const { fileName, blob } = await prepareDownload(
            doc,
            downloadRequest(doc, ext),
          );
          files[fileName] = new Uint8Array(await blob.arrayBuffer());
        }
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(zip(files, "application/zip"));
      a.download = "plant-reports.zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      fail(true);
    } finally {
      set(false);
    }
  }
  return (
    <div className="chips">
      <button
        className="primary"
        disabled={busy || !keys.length}
        onClick={download}
      >
        {t("Download pack")} · {keys.length}
      </button>
      {busy && <span role="status">{t("Preparing files…")}</span>}
      {error && <button onClick={download}>{t("Try again")}</button>}
    </div>
  );
}
export default function Reports({ actor, scope, go }) {
  const t = rmcText(actor.language);
  const [period, choose] = useState("month"),
    [plantId, plant] = useState(""),
    [key, select] = useState(""),
    [keys, mark] = useState([]),
    [version, set] = useState(0);
  const q = { period, ...(plantId && { plantId }) },
    ctx = { actor, scope, q, t };
  const menu = useServerData(
    actor.userId,
    "rmc/reports",
    scope,
    q,
    String(version),
  );
  const report = useServerData(
    key && actor.userId,
    "rmc/reports/" + key,
    scope,
    q,
    String(version),
  );
  const m = menu.data,
    r = report.data;
  const num = (n) => (n == null ? "—" : fmt(n));
  return (
    <section className="stack rmcRegister rmcOps">
      <PageHeader
        t={t}
        title={t("Plant reports")}
        parent={t(key ? "Back" : "Plant home")}
        back={() => (key ? select("") : go("/rmc/home", "All", "", scope))}
      />
      {!m || (key && !r) ? (
        <State
          error={menu.error || report.error}
          retry={() => set(version + 1)}
          t={t}
        />
      ) : (
        <>
          <div className="rmcFilters">
            <label>
              {t("Plant")}
              <select
                aria-label={t("Plant")}
                value={plantId}
                onChange={(e) => plant(e.target.value)}
              >
                <option value="">{t("All plants")}</option>
                {m.plants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Period")}
              <select
                aria-label={t("Period")}
                value={period}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="month">{t("This month")}</option>
                <option value="today">{t("Today")}</option>
                <option value="year">{t("Year")}</option>
              </select>
            </label>
            <small>
              {m.from} – {m.to}
            </small>
          </div>
          {key ? (
            <section className="panel padBox stack">
              <div className="heading">
                <h2>{t(r.title)}</h2>
                <DownloadButtons
                  t={t}
                  report={() => documentFor(ctx, key, r)}
                />
              </div>
              {r.monthly && (
                <small>
                  {t("Full months overlapping the selected period")}
                </small>
              )}
              <Preview result={r} t={t} />
            </section>
          ) : (
            <>
              <div className="panel padBox">
                <Facts
                  t={t}
                  facts={{
                    [period === "month" ? "Concrete this month" : "Concrete"]:
                      num(m.tiles.made) + " m³",
                    "Loads sent": num(m.tiles.sent),
                    "Cement over mix": num(m.tiles.cement) + " kg",
                    "Power for 1 m³":
                      m.tiles.intensity == null
                        ? null
                        : num(m.tiles.intensity) + " kWh",
                  }}
                />
              </div>
              {m.trips && (
                <section className="panel padBox stack">
                  <h2>{t("Transit mixer trips")}</h2>
                  <Preview result={m.trips} compact t={t} />
                </section>
              )}
              <div className="heading">
                <h2>
                  {t("Reports")} · {m.reports.length}
                </h2>
                <Pack ctx={ctx} keys={keys} />
              </div>
              <div className="energyPair">
                {[...new Set(m.reports.map((r) => r.group))].map((group) => (
                  <section key={group} className="panel padBox stack">
                    <h3>{t(group)}</h3>
                    {m.reports
                      .filter((r) => r.group === group)
                      .map((r) => (
                        <div className="energyOption" key={r.key}>
                          <input
                            type="checkbox"
                            aria-label={t("Select") + " " + t(r.title)}
                            checked={keys.includes(r.key)}
                            onChange={(e) =>
                              mark(
                                e.target.checked
                                  ? [...keys, r.key]
                                  : keys.filter((k) => k !== r.key),
                              )
                            }
                          />
                          <button
                            aria-label={t(r.title)}
                            onClick={() => {
                              select(r.key);
                              window.scrollTo(0, 0);
                            }}
                          >
                            {t(r.title)}
                          </button>
                        </div>
                      ))}
                  </section>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
