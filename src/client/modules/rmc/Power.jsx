import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useEffect, useState } from "react";
import { PhotoPicker } from "../../platform/workdesk/ScanPhotoSheet";
import { useServerData } from "../../platform/shell/useNavigation";
import { api } from "../../platform/api/client";
import { State, Pending, Facts, fmt, write } from "./Tools";
import { rmcText } from "./labels";
import "./rmc.css";
import "./operations.css";
import "./energy.css";

export const money = (n) =>
  n == null
    ? "—"
    : "₹" +
      (n / 100).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
const kwh = (n) => fmt(n / 1000) + " kWh";
function Bar({ values }) {
  const total = values.reduce((a, v) => a + v, 0);
  return total > 0 ? (
    <div className="energyBar" aria-hidden="true">
      {values.map((v, i) => (
        <span key={i} style={{ flexGrow: Math.max(0, v) }} />
      ))}
    </div>
  ) : null;
}
function Reading({ ctx, data, done }) {
  const { actor, t } = ctx,
    { plant: p, sites, month } = data;
  const [kind, meter] = useState("GRID"),
    [photo, set] = useState(null),
    [changed, toggle] = useState(false);
  const [busy, lock] = useState(false),
    [error, fail] = useState("");
  const now = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata",
  });
  async function submit(e) {
    e.preventDefault();
    if (!photo) return fail("Take a meter photo");
    const body = {
      ...Object.fromEntries(new FormData(e.currentTarget)),
      projectId: p.projectId,
      plantId: p.id,
      meterKind: kind,
      changed,
      metric: "ELECTRICITY",
    };
    lock(true);
    try {
      const r = await write(
        ctx,
        "hse/esg/readings",
        body,
        "POST",
        { fileId: photo },
        true,
      );
      done(
        r.queued
          ? t("Saved on this device")
          : t("Reading saved") + " · " + kwh(r.kwhMilli),
      );
    } catch (e) {
      fail(e.message);
      lock(false);
    }
  }
  return (
    <form className="rmcPath stack" onSubmit={submit}>
      <div className="fields">
        <label>
          {t("Meter")}
          <select value={kind} onChange={(e) => meter(e.target.value)}>
            <option value="GRID">{t("Grid meter")}</option>
            <option value="DG">{t("DG set")}</option>
          </select>
        </label>
        <label>
          {t("Date")}
          <input
            name="day"
            type="date"
            required
            min={month + "-01"}
            max={new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0))
              .toISOString()
              .slice(0, 10)}
            defaultValue={
              now.startsWith(month)
                ? now
                : data.energy.rows[0]?.day || month + "-01"
            }
          />
        </label>
        {!p.siteId && (
          <label>
            {t("Site")}
            <select name="siteId">
              {sites.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("Meter reading")} ({t("kWh")})
          <input
            required
            name="meterValue"
            inputMode="decimal"
            pattern="[0-9]+([.][0-9]{1,3})?"
          />
        </label>
        <div className="rmcProof">
          <PhotoPicker
            language={actor.language}
            context={{ projectId: p.projectId, purpose: "METER" }}
            label={t("Meter photo")}
            receive={({ file, facts }) => set({ file, facts })}
          />
          {photo && <small>{t("Photo ready")}</small>}
        </div>
      </div>
      <label className="energyCheck">
        <input
          type="checkbox"
          checked={changed}
          onChange={(e) => toggle(e.target.checked)}
        />
        {t("Meter changed")}
      </label>
      {changed && (
        <label>
          {t("Reason")}
          <input name="reason" required />
        </label>
      )}
      {error && <p role="alert">{t(error)}</p>}
      <button disabled={busy} className="primary">
        {t("Save reading")}
      </button>
    </form>
  );
}
function Costs({ data, t, go, hasPath }) {
  const [sent, receipt] = useState([]);
  const [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const { plant: p, month, closedMonths, rows, state } = data;
  const last = state === "CLOSED" ? month : closedMonths.find((m) => m < month);
  async function send() {
    lock(true);
    try {
      fail("");
      const result = await api("rmc/cost-report/send-to-library", {
        method: "POST",
        body: { projectId: p.projectId, plantId: p.id, month: last },
      });
      if (hasPath("/est/rates"))
        go("/est/rates", "All", "", p.projectId, {
          period: last,
          plantId: p.id,
        });
      else receipt(result.rows);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <section className="panel padBox stack">
      <div className="heading">
        <h2>{t("Cost for 1 m³")}</h2>
        <strong>
          {month} · {t(state)}
        </strong>
      </div>
      {!rows.length && <p>{t("No matching records")}</p>}
      {rows.map((r) => (
        <article key={r.grade} className="stack">
          <div className="heading">
            <strong>
              {r.grade} · {fmt(r.volumeMilli / 1000)} {t("m³")}
            </strong>
            <strong>{money(r.ratePaise)}/{t("m³")}</strong>
          </div>
          {r.provisional && (
            <small className="rmcWarning">
              {t("Incomplete costs")} · {fmt(r.missing)}{" "}
              {t("missing batch costs")}
            </small>
          )}
          <Bar values={Object.values(r.split)} />
          <dl className="energyLegend">
            {Object.entries(r.perM3).map(([k, v]) => (
              <div key={k}>
                <dt>{t(k[0].toUpperCase() + k.slice(1))}</dt>
                <dd>{money(v)}</dd>
              </div>
            ))}
          </dl>
        </article>
      ))}
      {sent.length > 0 && (
        <div role="status" className="stack">
          <strong>
            {t("Rate library")} · {last}
          </strong>
          {sent.map((row) => (
            <div key={row.id}>
              {t("Concrete")} {row.grade} {t("from own plant")} {p.code} ·{" "}
              {money(row.ratePaise)}/{t("m³")}
            </div>
          ))}
        </div>
      )}
      {data.canSend && !sent.length && (
        <div className="chips">
          <button disabled={busy || !last} className="primary" onClick={send}>
            {t("Send rates to rate analysis")}
          </button>
          <small>
            {last
              ? t("Closed period") + " · " + last
              : t("Close the cost period first")}
          </small>
        </div>
      )}
      {error && <p role="alert">{t(error)}</p>}
    </section>
  );
}
export default function Power({ actor, scope, go, route, hasPath }) {
  const t = rmcText(actor.language),
    [query, filter] = useState(
      route.listParams.plantId ? { plantId: route.listParams.plantId } : {},
    ),
    [rev, set] = useState(0),
    [message, tell] = useState("");
  const { data, error } = useServerData(
    actor.userId,
    "rmc/power-staff",
    scope,
    query,
    String(rev),
  );
  const refresh = () => set((v) => v + 1),
    ctx = { actor, t, scope, refresh };
  useEffect(() => {
    const synced = () => set((v) => v + 1);
    window.addEventListener("cls-files-synced", synced);
    return () => window.removeEventListener("cls-files-synced", synced);
  }, []);
  const { plant, energy: e, people } = data || {};
  function choose(next) {
    filter(next);
    tell("");
  }
  return (
    <section className="stack rmcRegister rmcOps">
      <PageHeader
        t={t}
        title={t("Materials, power and staff")}
        parent={t("Plant home")}
        back={() => go("/rmc/home", "All", "", scope)}
      />
      <Pending ctx={ctx} />
      {message && (
        <p role="status" className="rmcPath">
          {message}
        </p>
      )}
      {!data ? (
        <State error={error} t={t} retry={refresh} />
      ) : !plant ? (
        <p>{t("No matching records")}</p>
      ) : (
        <>
          <div className="rmcFilters">
            <label>
              {t("Plant")}
              <select
                value={plant.id}
                onChange={(ev) =>
                  choose({ plantId: ev.target.value, month: data.month })
                }
              >
                {data.plants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Month")}
              <input
                type="month"
                value={data.month}
                onChange={(ev) =>
                  ev.target.value &&
                  choose({ plantId: plant.id, month: ev.target.value })
                }
              />
            </label>
            <button
              onClick={() =>
                go("/rmc/consumption", "All", "", plant.projectId, {
                  plantId: plant.id,
                  period: "month",
                })
              }
            >
              {t("Materials")}
            </button>
          </div>
          <div className="energyPair">
            <section className="panel padBox stack">
              <div className="heading">
                <h2>{t("Power")}</h2>
                <strong>{kwh(e.kwhMilli)}</strong>
              </div>
              <Facts
                t={t}
                facts={{
                  "kWh for 1 m³": e.perM3 ?? "—",
                  Cost: money(e.amountPaise),
                }}
              />
              <Bar values={[e.gridMilli, e.dgMilli]} />
              <div className="heading">
                <span>
                  {t("Grid meter")} · {kwh(e.gridMilli)}
                </span>
                <span>
                  {t("DG set")} · {e.estimated && t("About") + " "}
                  {kwh(e.dgMilli)}
                </span>
              </div>
              <h3>{t("Last readings")}</h3>
              {!e.rows.length && <p>{t("No matching records")}</p>}
              {e.rows.slice(0, 4).map((r) => (
                <div key={r.id} className="heading">
                  <span>
                    {r.day} · {r.kind}
                  </span>
                  <strong>{kwh(r.meterMilli)}</strong>
                </div>
              ))}
              {data.canWrite && data.state === "OPEN" && (
                <details>
                  <summary>{t("Add meter reading")}</summary>
                  <Reading
                    ctx={ctx}
                    data={data}
                    done={(msg) => {
                      tell(msg);
                      refresh();
                    }}
                  />
                </details>
              )}
            </section>
            <section className="panel padBox stack">
              <div className="heading">
                <h2>{t("Plant staff")}</h2>
                <strong>{money(people.amountPaise)}</strong>
              </div>
              <Facts
                t={t}
                facts={{
                  "Cost for 1 m³": money(data.staffPerM3),
                  People: fmt(people.rows.length),
                }}
              />
              {!people.rows.length && <p>{t("No matching records")}</p>}
              {people.rows.map((r) => (
                <div className="heading" key={r.id}>
                  <div>
                    <strong>{r.name}</strong>
                    <p>
                      {t(r.role)} · {t(r.source)}
                    </p>
                  </div>
                  <b>{money(r.amountPaise)}</b>
                </div>
              ))}
            </section>
          </div>
          <Costs
            key={data.plant.id + data.month}
            {...{ data, t, go, hasPath }}
          />
        </>
      )}
    </section>
  );
}
