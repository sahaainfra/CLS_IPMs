import { PageHeader, Toolbar } from "../../platform/workdesk/PageHeader";
import { useState, useEffect, useRef } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { DownloadButtons } from "../../platform/print/DownloadButtons";
import { reportDocument } from "../../platform/print/reportDocument";
import { pageFor } from "../../../shared/rmcPages";
import { State, fmt, url, Facts } from "./Tools";
import { rmcText } from "./labels";
import "./reconcile.css";

const page = pageFor("consumption");
const views = { material: "By material", batch: "By batch", day: "By day" };
const weight = (n) => (n == null ? "—" : fmt(n / 1000));
const signed = (n) => (n == null ? "—" : (n > 0 ? "+" : "") + fmt(n) + "%");
const issue = (l, t) => (l.meter ? t("meter") : weight(l.issuedMilli));
const columns = [
  "Material",
  "Should use",
  "Plant used",
  "Store gave",
  "Over or under",
  "Status",
];
const text = (l, t) => [
  t(l.label) + " · kg",
  weight(l.theoreticalMilli),
  weight(l.actualMilli),
  issue(l, t),
  signed(l.percent),
  t(l.state),
];
function gapText(g, t) {
  if (!g) return "";
  const high = g.differenceMilli > 0;
  return [
    g.plant +
      " · " +
      t(g.label) +
      " " +
      t("was") +
      " " +
      weight(Math.abs(g.differenceMilli)) +
      " kg " +
      t(high ? "above the mix" : "below the mix"),
    g.codes.length
      ? g.codes.join(", ") + " " + t(high ? "weighed high" : "weighed low")
      : "",
    g.scale
      ? g.scale.name + " · " + t("Calibration due") + " " + g.scale.dueOn
      : "",
  ]
    .filter(Boolean)
    .join(". ");
}
function print(ctx) {
  const { actor, t, data, query, scope } = ctx;
  const rows = data.rows.flatMap((r) =>
    r.lines.map((l) => [
      r.plant,
      data.by === "material" ? data.from : r.title,
      ...text(l, t),
      weight(l.differenceMilli),
      weight(l.balanceMilli),
    ]),
  );
  return reportDocument({
    key: "rmc-consumption",
    chain: "plant",
    title: t(page.label),
    project: scope === "all" ? "All" : scope,
    period: data.to,
    query: { ...query, from: data.from, to: data.to, digest: data.digest },
    filters: [
      data.from + " – " + data.to,
      t(views[data.by]),
      t(query.status || "All"),
    ].join(" · "),
    user: actor,
    approved: false,
    columns: [
      "Plant",
      data.by === "material" ? "From" : views[data.by],
      ...columns,
      "Difference (kg)",
      "Store less used (kg)",
    ].map((label, i) => ({
      key: "c" + i,
      label: t(label),
      width: [22, 20, 18, 15, 15, 15, 15, 16, 15, 15][i],
    })),
    rows: rows.map((row) =>
      Object.fromEntries(row.map((v, i) => ["c" + i, v])),
    ),
    totals: { c0: t("Total"), c1: fmt(rows.length) },
    notes: [
      gapText(data.gap, t),
      data.by === "batch" && t("Only issues assigned to this batch are shown."),
    ]
      .filter(Boolean)
      .join(" "),
  });
}
function PlantStock({ plant, t }) {
  const [n, retry] = useState(0);
  const read = (key) => url("plants", plant.id) + "/" + key;
  const silos = useServerData(
    true,
    read("silos"),
    plant.projectId,
    undefined,
    String(n),
  );
  const scales = useServerData(
    true,
    read("scales"),
    plant.projectId,
    undefined,
    String(n),
  );
  if (!silos.data || !scales.data)
    return (
      <State
        error={silos.error || scales.error}
        t={t}
        retry={() => retry(n + 1)}
      />
    );
  return (
    <section className="panel padBox stack">
      <h3>
        {t("Silo stock")} · {plant.label}
      </h3>
      {!silos.data.rows.length && <p>{t("No readings")}</p>}
      <div className="rmcBins">
        {silos.data.rows.map((r) => (
          <div key={r.id}>
            <b>{r.name}</b>
            <strong>{weight(r.stockMilli)} {t("kg")}</strong>
            <small>{r.measuredOn}</small>
          </div>
        ))}
      </div>
      <details>
        <summary>{t("Scale calibration")}</summary>
        {scales.data.rows.map((r) => (
          <p key={r.id}>
            {r.name} · {t("Calibrated")} {r.calibratedOn} ·{" "}
            {t("Calibration due")} {r.dueOn}
          </p>
        ))}
      </details>
    </section>
  );
}
function Weights({ rows, t, choose = undefined, active = "" }) {
  return (
    <table className="rmcWeights" data-no-cards="">
      <thead>
        <tr>
          {columns.map((c) => (
            <th key={c} scope="col">
              {t(c)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr
            key={r.id || r.material}
            className={r.state === "Over limit" ? "excess" : ""}
          >
            {text(r, t).map((v, i) => (
              <td key={i}>
                {i > 0 && i < columns.length - 1 && (
                  <span className="weightLabel">{t(columns[i])}</span>
                )}
                {i === 0 && choose ? (
                  <button
                    className="workRow"
                    aria-expanded={active === r.id}
                    onClick={() => choose(r.id)}
                  >
                    <b>{v}</b>
                  </button>
                ) : i === 5 ? (
                  <strong>{v}</strong>
                ) : (
                  v
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function Results({ ctx }) {
  const { t, data, query, update, go } = ctx;
  const [id, set] = useState("");
  const detail = useRef(null);
  useEffect(() => {
    if (id) detail.current?.scrollIntoView({ block: "nearest" });
  }, [id]);
  const choose = (k) => set(id === k ? "" : k);
  const selected = data.rows.find((r) => r.id === id);
  const plants = data.choices.plants.filter(
    (p) => !query.plantId || query.plantId === p.id,
  );
  if (!data.total)
    return <p className="panel padBox">{t("No matching records")}</p>;
  const gap = data.gap;
  return (
    <>
      {data.by === "material" ? (
        plants.map((p) => {
          const rows = data.rows.filter((r) => r.plantId === p.id);
          if (!rows.length) return null;
          return (
            <section className="panel padBox stack" key={p.id}>
              <div className="heading">
                <h2>{p.label}</h2>
                <span>
                  {t("Material tolerance")} ±{fmt(rows[0].limit)}%
                </span>
              </div>
              <Weights rows={rows} t={t} choose={choose} active={id} />
              {selected?.plantId === p.id && (
                <article ref={detail} className="rmcDetail rmcPath stack">
                  <h3>
                    {t(selected.label)} · {t(selected.state)}
                  </h3>
                  <Facts
                    t={t}
                    facts={{
                      "Difference (kg)": weight(selected.differenceMilli),
                      "Store less used (kg)": weight(selected.balanceMilli),
                    }}
                  />
                  <button
                    onClick={() => update({ by: "batch", plantId: p.id })}
                  >
                    {t("By batch")}
                  </button>
                </article>
              )}
              {gap?.plantId === p.id && (
                <p
                  className={
                    gap.state === "Over limit" ? "rmcWarning" : "rmcPath"
                  }
                >
                  {gapText(gap, t)}
                </p>
              )}
            </section>
          );
        })
      ) : (
        <section className="panel stack">
          {data.by === "batch" && (
            <small className="padBox">
              {t("Only issues assigned to this batch are shown.")}
            </small>
          )}
          {data.rows.map((r) => (
            <div key={r.id}>
              <WorkRow
                row={{
                  ...r,
                  label: t(r.state),
                  status: r.state === "Over limit" ? "late" : "done",
                }}
                selected={r.id === id}
                expanded={r.id === id}
                onClick={() => choose(r.id)}
              />
              {r.id === id && (
                <article ref={detail} className="rmcDetail padBox stack">
                  <h3>
                    {r.title} · {t("Material tolerance")} ±{fmt(r.limit)}%
                  </h3>
                  <Weights rows={r.lines} t={t} />
                  {data.by === "batch" ? (
                    <button
                      onClick={() =>
                        go("/rmc/batches", "All", r.id, r.projectId)
                      }
                    >
                      {t("Open batch")}
                    </button>
                  ) : (
                    <button
                      onClick={() =>
                        update({
                          by: "batch",
                          plantId: r.plantId,
                          from: r.day,
                          to: r.day,
                        })
                      }
                    >
                      {t("By batch")}
                    </button>
                  )}
                </article>
              )}
            </div>
          ))}
        </section>
      )}
      {data.by === "material" &&
        plants.map((p) => <PlantStock key={p.id} plant={p} t={t} />)}
    </>
  );
}

export default function Reconcile({ actor, route, go, scope }) {
  const t = rmcText(actor.language),
    [n, retry] = useState(0),
    params = route.listParams;
  const tile = route.q === "overLimit";
  /** @type {Record<string,string>} */
  const query = {
    by: tile ? "batch" : "material",
    period: "today",
    ...(tile ? { status: "Over limit" } : {}),
    ...Object.fromEntries(
      Object.entries(params).filter(
        ([k, v]) =>
          v && ["from", "to", "by", "period", "plantId", "status"].includes(k),
      ),
    ),
  };
  const { data, error } = useServerData(
    actor.userId,
    "rmc/consumption",
    scope,
    query,
    String(n),
  );
  const update = (patch) =>
    go(
      page.path,
      "All",
      "",
      scope,
      Object.fromEntries(
        Object.entries({ ...query, ...patch }).filter(([, v]) => v),
      ),
    );
  const ctx = { actor, t, scope, data, query, update, go };
  return (
    <section className="stack rmcRegister rmcOps rmcReconcile">
      <PageHeader
        t={t}
        title={t(page.label)}
        parent={t("Plant home")}
        back={() => go("/rmc/home", "All", "", scope)}
      />
      <Toolbar
        t={t}
        active={!!(query.plantId || query.status || query.period !== "today")}
        filters={
          <>
            {" "}
            <label>
              {t("Plant")}
              <select
                aria-label={t("Plant")}
                value={query.plantId || ""}
                onChange={(e) => update({ plantId: e.target.value })}
              >
                <option value="">{t("All plants")}</option>
                {data?.choices.plants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Period")}
              <select
                aria-label={t("Period")}
                value={query.from ? "range" : query.period}
                onChange={(e) =>
                  update({ period: e.target.value, from: "", to: "" })
                }
              >
                {query.from && (
                  <option value="range">
                    {query.from} – {query.to}
                  </option>
                )}
                <option value="today">{t("Today")}</option>
                <option value="week">{t("This week")}</option>
                <option value="month">{t("This month")}</option>
              </select>
            </label>
            <label>
              {t("Status")}
              <select
                aria-label={t("Status")}
                value={query.status || ""}
                onChange={(e) => update({ status: e.target.value })}
              >
                <option value="">{t("All statuses")}</option>
                {["Over limit", "In limit", "Missing weight"].map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
            </label>
          </>
        }
        search={
          <div className="chips">
            {Object.entries(views).map(([k, label]) => (
              <button
                key={k}
                aria-pressed={query.by === k}
                onClick={() => update({ by: k, status: "" })}
              >
                {t(label)}
              </button>
            ))}
          </div>
        }
      />
      {data ? (
        <>
          <Results key={JSON.stringify(query)} ctx={ctx} />
          <small>
            {data.from === data.to ? data.to : data.from + " – " + data.to} ·{" "}
            {fmt(data.total)} {t("records")}
          </small>
          {data.total > 0 && (
            <DownloadButtons t={t} report={() => print(ctx)} />
          )}
        </>
      ) : (
        <State t={t} error={error} retry={() => retry(n + 1)} />
      )}
    </section>
  );
}
