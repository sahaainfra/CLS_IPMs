import { usePlanText } from "./text";
import { useState } from "react";
import { day } from "./home/homeConfig";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { LD } from "./Milestones";
const values = (e) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
function DelayForm({ row = null, run }) {
  const t = usePlanText();
  return (
    <details>
      <summary>{t(row ? "Edit delay" : "Add delay")}</summary>
      <form
        className="panel padBox"
        onSubmit={(e) => {
          const b = values(e);
          run("delays", {
            ...b,
            id: row?.id,
            version: row?.version,
            impactDays: Number(b.impactDays),
          });
        }}
      >
        <div className="fields">
          {Object.entries({
            title: "Event",
            cause: "Cause",
            from: "From",
            to: "To",
            impactDays: "Impact days",
          }).map(([key, name]) => (
            <label
              key={key}
              className={["from", "to"].includes(key) ? "short" : ""}
            >
              {t(name)}
              <input
                name={key}
                required
                type={
                  key === "impactDays"
                    ? "number"
                    : ["from", "to"].includes(key)
                      ? "date"
                      : "text"
                }
                min={key === "impactDays" ? "0" : undefined}
                defaultValue={key === "title" ? row?.title : row?.payload[key]}
              />
            </label>
          ))}
          <label>
            {t("Responsibility")}
            <select
              name="responsibility"
              defaultValue={row?.payload.responsibility}
            >
              {["Client", "Ours", "Neutral"].map((v) => (
                <option key={v} value={v}>
                  {t(v)}
                </option>
              ))}
            </select>
          </label>
          <button className="primary">{t("Save delay")}</button>
        </div>
      </form>
    </details>
  );
}
function Tia({ g, run }) {
  const t = usePlanText();
  const [preview, show] = useState(null),
    [steps, set] = useState(1);
  return (
    <form
      className="panel padBox stack"
      onChange={() => show(null)}
      onSubmit={async (e) => {
        const b = values(e);
        show(
          await run("tia/preview", {
            id: b.delay,
            activityId: b.activity,
            fragnet: Array.from({ length: steps }, (_, i) => ({
              title: b["name" + i],
              days: Number(b["days" + i]),
            })),
          }),
        );
      }}
    >
      <div className="fields">
        <label>
          {t("Delay")}
          <select name="delay" required>
            {g.rows.map((d) => (
              <option key={d.id} value={d.id}>
                {d.reference} · {d.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Affected activity")}
          <select name="activity" required>
            {g.activities?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} · {a.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <h3>{t("Fragnet · linked steps")}</h3>
      {Array.from({ length: steps }, (_, i) => (
        <div className="planPair" key={i}>
          <label>
            {t("Step")} {i + 1}
            <input name={"name" + i} required />
          </label>
          <label>
            {t("Duration in days")}
            <input
              type="number"
              min="1"
              max="3650"
              name={"days" + i}
              required
            />
          </label>
        </div>
      ))}
      <div className="chips">
        <button
          type="button"
          disabled={steps >= 50}
          onClick={() => {
            show(null);
            set(steps + 1);
          }}
        >
          {t("Add step")}
        </button>
        {steps > 1 && (
          <button
            type="button"
            onClick={() => {
              show(null);
              set(steps - 1);
            }}
          >
            {t("Remove last")}
          </button>
        )}
        <button className="primary">{t("Preview impact")}</button>
      </div>
      {preview && (
        <dl className="planFacts">
          <div>
            <dt>{t("Before")}</dt>
            <dd>{day(preview.before)}</dd>
          </div>
          <div>
            <dt>{t("After")}</dt>
            <dd>{day(preview.after)}</dd>
          </div>
          <div>
            <dt>
              {preview.impact} {t("days")}
            </dt>
            <dd>
              {preview.affected} {t("activities affected")}
            </dd>
          </div>
        </dl>
      )}
    </form>
  );
}
function Calendar({ g, run, r = null }) {
  const t = usePlanText();
  const [month, pick] = useState(g.today.slice(0, 7)),
    [dates, change] = useState(r?.dates || []),
    [off, set] = useState(r?.off_day ?? 0);
  const date = new Date(month + "-01"),
    week = [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ];
  const count = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return (
    <form
      className="panel padBox stack"
      onSubmit={(e) =>
        run("calendars", {
          ...values(e),
          dates,
          off,
          id: r?.id,
          version: r?.version,
        })
      }
    >
      <div className="fields">
        <label>
          {t("Calendar name")}
          <input
            name="name"
            required
            readOnly={!g.manage}
            defaultValue={r?.name}
          />
        </label>
        <label className="short">
          {t("Rest day")}
          <select
            disabled={!g.manage}
            value={off}
            onChange={(e) => set(Number(e.target.value))}
          >
            {week.map((w, i) => (
              <option value={i} key={w}>
                {t(w)}
              </option>
            ))}
          </select>
        </label>
        <label className="short">
          {t("Month")}
          <input
            type="month"
            value={month}
            onChange={(e) => {
              if (e.target.value) pick(e.target.value);
            }}
          />
        </label>
      </div>
      <div className="monthView">
        <div className="monthDays">
          {week.map((w) => (
            <b key={w}>{t(w.slice(0, 2))}</b>
          ))}
          {Array.from({ length: count }, (_, i) => {
            const value = month + "-" + String(i + 1).padStart(2, "0"),
              holiday = dates.includes(value),
              rest = (date.getUTCDay() + i) % 7 === off;
            return (
              <button
                type="button"
                key={value}
                style={i ? {} : { gridColumnStart: date.getUTCDay() + 1 }}
                aria-label={
                  day(value) +
                  (rest ? " " + t("rest day") : "") +
                  (holiday ? " " + t("holiday") : "")
                }
                aria-pressed={holiday}
                disabled={!g.manage}
                onClick={() =>
                  change(
                    holiday
                      ? dates.filter((d) => d !== value)
                      : [...dates, value],
                  )
                }
              >
                {i + 1}
                {rest ? " ·" : holiday ? " ✓" : ""}
              </button>
            );
          })}
        </div>
      </div>
      <p>
        {t("· Rest day")}　{t("✓ Holiday · Holidays ·")}{" "}
        {dates
          .filter((d) => d.startsWith(month))
          .sort()
          .map((d) => day(d))
          .join(", ") || t("None")}
      </p>
      {g.manage && <button className="primary">{t("Save calendar")}</button>}
    </form>
  );
}
import { Finance } from "./Baselines";
export function Registers({ go, path, g, actor, run, retry, Protocol, t }) {
  const [open, pick] = useState("");
  if (path === "calendars")
    return (
      <>
        {g.rows.map((r) => (
          <Calendar key={r.id + r.version} {...{ g, r, run }} />
        ))}
        {g.manage && (
          <details>
            <summary>{t("New calendar")}</summary>
            <Calendar {...{ g, run }} />
          </details>
        )}
      </>
    );
  if (path === "tia") return <Tia {...{ g, run }} />;
  if (path === "delay-summary")
    return (
      <>
        <dl className="planFacts panel">
          {[
            ["Total days", g.days],
            ["Impact days", g.impact],
            ["Claim value", "—"],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          <p>
            <LD ld={g.ld} />
          </p>
        </dl>
        <div className="planSplit">
          {["byParty", "byCause"].map((key) => (
            <div key={key} className="programmeTable" data-no-cards="">
              <table>
                <thead>
                  <tr>
                    <th>{t(key === "byParty" ? "Responsibility" : "Cause")}</th>
                    <th>{t("Days")}</th>
                    <th>{t("Impact days")}</th>
                  </tr>
                </thead>
                <tbody>
                  {g[key].map((r) => (
                    <tr key={r.name}>
                      <th>{t(r.name)}</th>
                      <td>{r.days}</td>
                      <td>{r.impact}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </>
    );
  return (
    <>
      {g.manage && <DelayForm run={run} />}
      <div className="panel planRecords">
        {g.rows.map((row) => {
          const p = row.payload;
          return (
            <article key={row.id}>
              <button
                className="planTask"
                aria-expanded={open === row.id}
                onClick={() => pick(open === row.id ? "" : row.id)}
              >
                <span>
                  <strong>
                    {row.reference} · {row.title}
                  </strong>
                  <small>
                    {t(p.cause)} · {t(p.responsibility)} · {p.days}{" "}
                    {t("days · Impact")} {p.impactDays} {t("days ·")}{" "}
                    {row.evidence} {t("evidence items")}
                  </small>
                </span>
                <b className="status">{t(row.label)}</b>
              </button>
              {open === row.id && (
                <div className="stack padBox">
                  <p>
                    {day(p.from)} – {day(p.to)}
                  </p>
                  {row.maker &&
                    g.manage &&
                    ["DRAFT", "RETURNED"].includes(row.state) && (
                      <>
                        <DelayForm {...{ row, run }} />
                        <button
                          onClick={() =>
                            run("delays/submit", {
                              id: row.id,
                              version: row.version,
                            })
                          }
                        >
                          {t("Send for approval")}
                        </button>
                      </>
                    )}
                  <Finance
                    p={row.finance}
                    {...{ go, t }}
                    project={g.project}
                    reference={row.reference}
                  />
                  <Protocol {...{ row, actor, retry }} />
                  {actor.permissions.includes("core.file.view") && (
                    <RecordFiles
                      actor={actor}
                      language={actor.language}
                      projectId={g.project}
                      entityType="plan_documents"
                      entityId={row.id}
                    />
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
