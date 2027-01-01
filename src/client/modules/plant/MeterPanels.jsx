import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { ApiState } from "../../platform/workdesk/ApiState";
import { api } from "../../platform/api/client";

const n = (value) =>
  value == null ? "—" : (value / 1000).toLocaleString("en-IN");
function Facts({ labels, t }) {
  return (
    <dl className="facts">
      {labels.map(([k, v]) => (
        <div key={k}>
          <dt>{t(k)}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
export function ShiftHistory({ row, t, actor, refresh }) {
  const { data, error } = useServerData(
    actor.userId,
    "plant/logs/" + row.id + "/history",
    row.projectId,
  );
  if (error) return <ApiState error={error} t={t} />;
  if (!data) return <p>{t("Loading")}</p>;
  const d = data.details;
  return (
    <>
      <h3>{t("Shift sign-off")}</h3>
      <ol className="plantChain">
        {data.steps.map((s) => (
          <li key={s.code} className={s.at ? "done" : ""}>
            <strong>{t(s.label)}</strong> · {t(s.state)}
            {s.at && (
              <small>
                {s.by} ·{" "}
                {new Date(s.at).toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </small>
            )}
          </li>
        ))}
      </ol>
      {row.docType === "PLANT_LOG" && (
        <small>
          {t("No step can be skipped. The verifier cannot certify this shift.")}
        </small>
      )}
      {d.operator && (
        <Facts
          t={t}
          labels={[
            ["Operator", d.operator],
            ["Working hours", d.working],
            ["Idle hours", d.idle],
            ["Idle reason", d.idleReason || "—"],
            ["Work (WBS)", d.wbsCode || "—"],
            ["Breakdown hours", d.breakdown],
            ["Diesel (L)", d.diesel],
            ["Of which idle (L)", d.idleDiesel],
            ["Diesel slip", d.slip || "—"],
          ]}
        />
      )}
      <div className="plantLinks">
        {data.photos.map((f) => (
          <a key={f.position} href={f.url} target="_blank" rel="noreferrer">
            {t(
              f.position === "opening"
                ? "Opening meter photo"
                : "Closing meter photo",
            )}
          </a>
        ))}
      </div>
      {row.docType && (
        <ApprovalProtocol
          docType={row.docType}
          docId={row.id}
          language={actor.language}
          onChange={refresh}
          approveLabel={
            row.docType === "PLANT_LOG"
              ? t(data.steps[1]?.state === "WAITING" ? "Verify" : "Certify")
              : undefined
          }
          returnLabel={t("Send back")}
        />
      )}
    </>
  );
}
function Review({ r, t, refresh }) {
  const [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function submit(e) {
    e.preventDefault();
    wait(true);
    try {
      await api("plant/fuel/anomalies", {
        method: "POST",
        body: {
          projectId: r.projectId,
          machineId: r.machineId,
          from: r.from,
          to: r.to,
          action: r.explanation ? "confirm" : "explain",
          explanation: new FormData(e.currentTarget).get("explanation"),
        },
      });
      refresh();
    } catch (err) {
      fail(err.message);
    } finally {
      wait(false);
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <h3>{r.title}</h3>
      <div>
        {t("Running")} {n(r.runningRate)} {t("L/h")} · {t("Idle")} {n(r.idleRate)} {t("L/h")}
      </div>
      {r.explanation ? (
        <p>
          {r.explanation} · {t(r.confirmed ? "Confirmed" : "Explained")}
        </p>
      ) : (
        r.mayExplain && (
          <label>
            {t("Reason")}
            <input name="explanation" required maxLength={200} />
          </label>
        )
      )}
      {!r.confirmed && (r.explanation ? r.mayConfirm : r.mayExplain) && (
        <button className="primary" disabled={busy}>
          {t(r.explanation ? "Confirm" : "Explain")}
        </button>
      )}
      {error && <span role="alert">{error}</span>}
    </form>
  );
}
export function FuelPanels({
  name,
  actor,
  go,
  route,
  scope,
  t,
  attempt,
  range,
  change,
}) {
  const report = name === "fuel-reports",
    review = name === "fuel-anomalies";
  const [version, reload] = useState(0);

  const project = scope;
  const main = useServerData(
    actor.userId,
    "plant/fuel/" +
      (report ? "consumption" : review ? "over-limit" : "reconciliation"),
    project,
    range,
    attempt + "." + version,
    true,
  );
  const slips = useServerData(
    report && actor.userId,
    "plant/fuel/matching",
    project,
    range,
    String(attempt),
  );
  const rows = main.data?.rows ?? [];
  const [focus, set] = useState(route.id);
  if (main.error || slips.error)
    return <ApiState error={main.error || slips.error} t={t} />;
  if (!main.data) return <p>{t("Loading")}</p>;
  const chosen =
    rows.find((r) => r.observation === focus || r.machineId === focus) ??
    rows[0];
  const display = report
    ? rows
        .filter((r) => r.due || r.issuedMilli || r.idleRate != null)
        .sort((a, b) => Number(b.overLimit) - Number(a.overLimit))
    : rows;
  return (
    <section className="panel padBox stack">
      <div className="heading">
        <h2>
          {t(
            report
              ? "Diesel check"
              : review
                ? "Diesel over limit"
                : "Tank book against dip",
          )}
        </h2>
        <small>
          {rows[0]?.from} – {rows[0]?.to}
        </small>
      </div>
      {!review && (
        <details>
          <summary>{t("Date range")}</summary>
          <form
            className="plantFields fields"
            onSubmit={(e) => {
              e.preventDefault();
              change(Object.fromEntries(new FormData(e.currentTarget)));
            }}
          >
            {["from", "to"].map((k) => (
              <label key={k}>
                {t(k)}
                <input
                  type="date"
                  required
                  defaultValue={rows[0]?.[k]}
                  name={k}
                />
              </label>
            ))}
            <button>{t("Apply")}</button>
          </form>
        </details>
      )}
      {!display.length && <p>{t("No matching records")}</p>}
      {review && chosen ? (
        <>
          <label>
            {t("Machine")}
            <select
              value={chosen.machineId}
              onChange={(e) => set(e.target.value)}
            >
              {rows.map((r) => (
                <option key={r.machineId} value={r.machineId}>
                  {r.title}
                </option>
              ))}
            </select>
          </label>
          <Review
            key={chosen.machineId}
            r={chosen}
            t={t}
            refresh={() => reload((x) => x + 1)}
          />
        </>
      ) : report ? (
        <div className="plantCards">
          {display.map((r) => (
            <article key={r.machineId} className="plantMetric">
              <div className="heading">
                <strong>{r.title}</strong>
                {r.overLimit ? (
                  <button
                    className="plantWarning"
                    onClick={() =>
                      go(
                        "/plant/fuel-anomalies",
                        "All",
                        r.observation || r.machineId,
                        r.projectId,
                        range,
                      )
                    }
                  >
                    {t("Over limit")}
                  </button>
                ) : (
                  <small>{t(!r.limit ? "No limit" : "Within limit")}</small>
                )}
              </div>
              <div>
                {t("Running")} · {n(r.runningRate)} {t("L/h")} · {t("Limit")}{" "}
                {n(r.limit)}
              </div>
              <div>
                {t("Idle")} ·{" "}
                {r.idleRate == null ? t("No reading") : n(r.idleRate) + " L/h"}{" "}
                · {t("Limit")} {n(r.idleLimit)}
              </div>
              {r.runningMilli || r.idleMilli ? (
                <small>
                  {n(r.runningMilli)} {t("h")} {t("Running")} · {n(r.idleMilli)} {t("h")}{" "}
                  {t("Idle")} · {n(r.litresMilli)} {t("L")}
                </small>
              ) : (
                <small>
                  {t("Recorded reading")} · {r.due}
                </small>
              )}
            </article>
          ))}
        </div>
      ) : (
        !review &&
        rows.map((r) => (
          <article className="plantMetric" key={r.tankId}>
            <strong>
              {r.name} · {r.openingDay} – {r.to}
            </strong>
            <Facts
              t={t}
              labels={[
                ["Opening", n(r.openingMilli)],
                ["Received", n(r.receivedMilli)],
                ["Issued", n(r.issuedMilli)],
                ["Book closing", n(r.bookMilli)],
                ["Dip closing", n(r.dipMilli)],
                [
                  "Difference",
                  r.differenceMilli == null
                    ? t("No dip")
                    : n(r.differenceMilli) +
                      " L " +
                      (r.differencePercent == null
                        ? ""
                        : "(" + r.differencePercent + "%)"),
                ],
              ]}
            />
          </article>
        ))
      )}
      {report && slips.data && (
        <>
          <h3>{t("Store issue against PMV receipt")}</h3>
          {slips.data.rows.map((r) => (
            <article key={r.id} className="plantMetric">
              <strong>
                {r.tag} · {r.slip} / {r.line}
              </strong>
              <div>
                {t("Machine")} · {n(r.machineMilli)} {t("L")} ·{" "}
                {r.machineCertifiedBy || t("Pending")}
              </div>
              <div>
                {t("Store")} ·{" "}
                {r.reason
                  ? t(r.reason)
                  : n(r.storeMilli) + " L · " + r.storeCertifiedBy}
              </div>
              {r.differenceMilli != null && (
                <strong>
                  {t("Difference")} · {n(r.differenceMilli)} {t("L")}
                </strong>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
