import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { api } from "../../platform/api/client";
import { ApiState } from "../../platform/workdesk/ApiState";
import { plantText } from "./labels";
import "./plant.css";

const price = (n) =>
  n == null
    ? "—"
    : "₹" + (n / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const label = (month) =>
  new Date(month + "-01T00:00:00Z").toLocaleDateString("en-IN", {
    year: "numeric",
    month: "long",
    timeZone: "UTC",
  });
const prior = (month) =>
  new Date(Date.parse(month + "-01") - 86400000).toISOString().slice(0, 7);
function Breakdown({ m, t, hours }) {
  const km = m.meter === "KM";
  const fields = m.hired
    ? [
        ["Supplier", m.supplier],
        ["Agreed rate", price(m.agreedPaise) + " / " + t(m.hireBasis)],
        ["Working days", m.workingDays],
        ["Hours per day", hours],
        ["Fuel included", t(m.fuelIncluded ? "Yes" : "No")],
        ["Operator included", t(m.operatorIncluded ? "Yes" : "No")],
        ["GST", m.gst == null ? t("Check GST code") : m.gst + "%"],
        ["End date", m.ends],
      ]
    : [
        ["Owning", price(m.owningPaise)],
        ["Operator cost", price(m.operatorPaise)],
        ["Repairs", price(m.repairsPaise)],
        ["Diesel cost", price(m.dieselPaise)],
        ["Total", price(m.totalPaise)],
        [
          km ? "Distance" : "Hours",
          (m.hoursMilli / 1000).toLocaleString("en-IN") + (km ? " km" : " h"),
        ],
        ["Idle hours", m.idleMilli / 1000],
      ];
  return (
    <section className="panel padBox stack detail">
      <h2>
        {t("How the rate is made")} · {m.tag}
      </h2>
      <dl className="facts">
        {[
          ...fields,
          [km ? "Per km" : "Per hour", price(m.allInPaise)],
          ...(!m.hired
            ? [
                [
                  km ? "Per km, no diesel" : "Per hour, no diesel",
                  price(m.noDieselPaise),
                ],
              ]
            : []),
          ...(!km
            ? [["Per day", price(m.dayPaise) + " (" + hours + " h)"]]
            : []),
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{t(k)}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {m.hired && (
        <small>{t("GST shown separately · confirm with tax adviser")}</small>
      )}
    </section>
  );
}
export default function MachineRates({ actor, scope, go, hasPath }) {
  const t = plantText(actor.language);
  const [choice, change] = useState("latest"),
    [basis, unit] = useState("HOUR"),
    [diesel, fuel] = useState(false);
  const [focus, open] = useState(""),
    [picked, pick] = useState([]),
    [busy, wait] = useState(false),
    [message, say] = useState("");
  const first = useServerData(actor.userId, "plant/machine-rates", scope);
  const month = first.data?.month;
  const query = {
    basis,
    withDiesel: String(diesel),
    ...(choice === "last" && month ? { month: prior(month) } : {}),
    ...(choice === "average" ? { average: "3" } : {}),
  };
  const adjusted = useServerData(
    month && (choice !== "latest" || basis !== "HOUR" || diesel),
    "plant/machine-rates",
    scope,
    query,
  );
  const { data, error } =
    choice === "latest" && basis === "HOUR" && !diesel ? first : adjusted;
  const rows = data?.rows || [],
    current = rows.find((r) => r.machineId === focus) ?? rows[0];
  const maySend = rows.some((r) => r.maySend);
  function reset() {
    pick([]);
    say("");
  }
  async function send() {
    wait(true);
    say("");
    let count = 0;
    try {
      const selected = rows.filter((r) => picked.includes(r.machineId));
      for (const projectId of new Set(selected.map((r) => r.projectId))) {
        const batch = selected.filter((r) => r.projectId === projectId);
        const result = await api("plant/machine-rates/send-to-library", {
          method: "POST",
          body: {
            projectId,
            month: data.month,
            basis,
            withDiesel: diesel,
            machineIds: batch.map((r) => r.machineId),
          },
        });
        count += result.rows.length;
      }
      say(t("Sent to rate library") + " · " + count);
      pick([]);
    } catch (e) {
      say(t(e.message));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="plantRegister plantOps stack">
      <PageHeader
        t={t}
        title={t("Machine rates")}
        parent={t("Owning and Operating Cost")}
        back={() => go("/plant/owning-cost", "All", "", scope)}
      />
      {month && (
        <div className="plantRateFilters machineRateFilters panel padBox">
          <label>
            {t("Period")}
            <select
              value={choice}
              onChange={(e) => {
                reset();
                change(e.target.value);
              }}
            >
              <option value="latest">
                {label(month)} · {t("Closed")}
              </option>
              <option value="last">{label(prior(month))}</option>
              <option value="average">{t("3-month average")}</option>
            </select>
          </label>
          <label>
            {t("Basis")}
            <select
              value={basis}
              onChange={(e) => {
                reset();
                unit(e.target.value);
              }}
            >
              <option value="HOUR">{t("Per hour")}</option>
              <option value="DAY">{t("Per day")}</option>
            </select>
          </label>
          <label>
            {t("Own machines")}
            <select
              value={String(diesel)}
              onChange={(e) => {
                reset();
                fuel(e.target.value === "true");
              }}
            >
              <option value="false">{t("No diesel")}</option>
              <option value="true">{t("With diesel")}</option>
            </select>
          </label>
        </div>
      )}
      {error || first.error ? (
        <ApiState error={error || first.error} t={t} />
      ) : !data ? (
        <p>{t("Loading")}</p>
      ) : !rows.length ? (
        <p>{t("No approved costs for this period")}</p>
      ) : (
        <>
          <div className="plantSplit">
            <div className="stack">
              {[false, true].map((hired) => {
                const group = rows.filter((r) => r.hired === hired);
                return (
                  group.length > 0 && (
                    <section className="stack" key={String(hired)}>
                      <h2>
                        {t(hired ? "Current hire agreements" : "Own machines")}
                      </h2>
                      {group.map((m) => (
                        <article
                          key={m.machineId}
                          className={
                            "plantMetric" + (current === m ? " chosen" : "")
                          }
                        >
                          <div className="heading">
                            <button
                              aria-pressed={m === current}
                              onClick={() => open(m.machineId)}
                            >
                              {m.name} · {m.tag}
                            </button>
                            <strong>
                              {price(m.ratePaise)} / {t(m.unit)}
                            </strong>
                          </div>
                          {m.missingSplit ? (
                            <span>{t("Cost split required")}</span>
                          ) : m.hired ? (
                            <>
                              <span>
                                {m.supplier} · {price(m.agreedPaise)} /{" "}
                                {t(m.hireBasis)}
                              </span>
                              <small>
                                {t("Fuel included")} ·{" "}
                                {t(m.fuelIncluded ? "Yes" : "No")} ·{" "}
                                {t("Operator included")} ·{" "}
                                {t(m.operatorIncluded ? "Yes" : "No")} · {t("GST")}{" "}
                                {m.gst ?? "—"}%
                              </small>
                            </>
                          ) : (
                            <span>
                              {t(
                                m.meter === "KM"
                                  ? "Per km, no diesel"
                                  : "Per hour, no diesel",
                              )}{" "}
                              · {price(m.noDieselPaise)}
                            </span>
                          )}
                          {m.dayPaise != null && (
                            <small>
                              {t("Per day")} ({m.hoursPerDay} {t("h")}) ·{" "}
                              {price(m.dayPaise)}
                            </small>
                          )}
                          {m.highIdle && (
                            <strong className="plantWarning">
                              {t("High idle hours")}
                            </strong>
                          )}
                          {m.ending && (
                            <strong className="plantWarning">
                              {t("Hire ends this month")} · {m.ends}
                            </strong>
                          )}
                          {m.pendingLogs > 0 && (
                            <strong>
                              {t("Uncertified logs")} · {m.pendingLogs}
                            </strong>
                          )}
                          {m.maySend &&
                            choice !== "average" &&
                            m.ratePaise > 0 &&
                            m.classItem && (
                              <label>
                                <input
                                  type="checkbox"
                                  checked={picked.includes(m.machineId)}
                                  onChange={(e) => {
                                    say("");
                                    pick(
                                      e.target.checked
                                        ? [...picked, m.machineId]
                                        : picked.filter(
                                            (id) => id !== m.machineId,
                                          ),
                                    );
                                  }}
                                />
                                {t("Select")} · {m.tag}
                              </label>
                            )}
                        </article>
                      ))}
                    </section>
                  )
                );
              })}
            </div>
            {current && (
              <Breakdown m={current} t={t} hours={data.hoursPerDay} />
            )}
          </div>
          {maySend ? (
            choice === "average" ? (
              <p>{t("Choose one month to send")}</p>
            ) : (
              <button
                disabled={busy || !picked.length}
                className="primary"
                onClick={send}
              >
                {t("Send to rate library")} · {picked.length}
              </button>
            )
          ) : (
            <p>{t("Ask the estimator to send these rates")}</p>
          )}
          {message && <p role="status">{message}</p>}
          {hasPath("/admin/rate-library") && (
            <button onClick={() => go("/admin/rate-library", "All", "", scope)}>
              {t("Resource Rate Library")}
            </button>
          )}
        </>
      )}
    </section>
  );
}
