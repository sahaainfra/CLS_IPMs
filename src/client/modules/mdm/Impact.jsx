import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { api } from "../../platform/api/client";
import { rupees, num } from "../est/common";
import { recordPath } from "./ratePaths";
export function Impact({ data, t, go, rateBar }) {
  const [id, choose] = useState(data.items[0]?.id),
    [result, show] = useState(null),
    [busy, set] = useState(false),
    [error, fail] = useState("");
  const item = data.items.find((r) => r.id === id);
  async function calculate(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body = {
      projectId: item.project,
      item: id,
      date: String(form.get("date")),
      newRate: String(form.get("price")),
    };
    set(true);
    fail("");
    show(null);
    try {
      show(await api("mdm/rate-analyses/impact", { method: "POST", body }));
    } catch (e) {
      fail(
        e.status === 422
          ? t("Check the rate and effective date")
          : t("Try again"),
      );
    } finally {
      set(false);
    }
  }
  return (
    <>
      <PageHeader
        title={t("Rate change impact")}
        detail={rateBar}
        t={t}
        back={() => go("/mdm/home")}
      />
      {item ? (
        <form
          className="panel padBox stack"
          onSubmit={calculate}
          onChange={() => {
            show(null);
            fail("");
          }}
        >
          <fieldset className="raImpact" disabled={busy}>
            <label>
              {t("Resource")}
              <select value={id} onChange={(e) => choose(e.target.value)}>
                {data.items.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.project} · {r.code}
                  </option>
                ))}
              </select>
              <small>
                {item.name} · {rupees(item.ratePaise)} / {item.unit}
              </small>
            </label>
            <label>
              {t("New rate")} (₹)
              <input
                key={id}
                name="price"
                type="number"
                min="0.01"
                max="1000000"
                step="0.01"
                required
                defaultValue={(item.ratePaise / 100).toFixed(2)}
              />
            </label>
            <label>
              {t("Effective date")}
              <input type="date" name="date" required defaultValue={data.day} />
            </label>
            <button className="primary">
              {t(busy ? "Loading" : error ? "Try again" : "Calculate impact")}
            </button>
          </fieldset>
          <small>{t("Preview only. Saved rates stay unchanged.")}</small>
          {error && <p role="alert">{error}</p>}
        </form>
      ) : (
        <p>{t("No matching records")}</p>
      )}
      {result && (
        <div className="stack raResult" aria-live="polite">
          {result.estimates && (
            <section className="panel padBox stack">
              <h2>
                {t("Open estimates")} · {result.estimates.length}
              </h2>
              {result.estimates.map((e) => (
                <div className="estLine" key={e.id}>
                  <span>
                    {e.code} · {e.title}
                  </span>
                  <b>{rupees(e.differencePaise)}</b>
                </div>
              ))}
              <div className="estLine estTotal">
                <span>{t("Total change")}</span>
                <b>{rupees(result.totalChangePaise)}</b>
              </div>
            </section>
          )}
          <h2>
            {t("Rate analyses")} · {result.rows.length}
          </h2>
          {!result.rows.length && <p>{t("No matching records")}</p>}
          {result.rows.map((r) => (
            <article className="panel padBox stack" key={r.id}>
              <div className="heading">
                <b>
                  {r.code} · {t("v")}{r.version} · {r.title}
                </b>
                <button
                  onClick={() => go(recordPath, "All", r.id, item.project)}
                >
                  {t("Open")}
                </button>
              </div>
              <div className="estLine">
                <span>{t("Old unit rate")}</span>
                <b>{rupees(r.oldUnitPaise)}</b>
              </div>
              <div className="estLine">
                <span>{t("New unit rate")}</span>
                <b>{rupees(r.newUnitPaise)}</b>
              </div>
              <div className="estLine">
                <b>
                  {t(r.direction)}{" "}
                  {r.percent != null && num(Math.abs(r.percent)) + "%"}
                </b>
                <b>{rupees(r.differencePaise)}</b>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
