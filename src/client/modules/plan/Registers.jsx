import { useState } from "react";
import { day } from "./home/homeConfig";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { LD } from "./Milestones";
const values = (e) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
function DelayForm({ row = null, run }) {
  return (
    <details>
      <summary>{row ? "Edit delay" : "Add delay"}</summary>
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
              {name}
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
            Responsibility
            <select
              name="responsibility"
              defaultValue={row?.payload.responsibility}
            >
              {["Client", "Ours", "Neutral"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <button className="primary">Save delay</button>
        </div>
      </form>
    </details>
  );
}
function Tia({ g, run }) {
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
          Delay
          <select name="delay" required>
            {g.rows.map((d) => (
              <option key={d.id} value={d.id}>
                {d.reference} · {d.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Affected activity
          <select name="activity" required>
            {g.activities?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} · {a.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <h3>Fragnet · linked steps</h3>
      {Array.from({ length: steps }, (_, i) => (
        <div className="planPair" key={i}>
          <label>
            Step {i + 1}
            <input name={"name" + i} required />
          </label>
          <label>
            Duration in days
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
          Add step
        </button>
        {steps > 1 && (
          <button
            type="button"
            onClick={() => {
              show(null);
              set(steps - 1);
            }}
          >
            Remove last
          </button>
        )}
        <button className="primary">Preview impact</button>
      </div>
      {preview && (
        <dl className="planFacts">
          <div>
            <dt>Before</dt>
            <dd>{day(preview.before)}</dd>
          </div>
          <div>
            <dt>After</dt>
            <dd>{day(preview.after)}</dd>
          </div>
          <div>
            <dt>{preview.impact} days</dt>
            <dd>{preview.affected} activities affected</dd>
          </div>
        </dl>
      )}
    </form>
  );
}
function Calendar({ g, run, r = null }) {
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
          Calendar name
          <input
            name="name"
            required
            readOnly={!g.manage}
            defaultValue={r?.name}
          />
        </label>
        <label className="short">
          Rest day
          <select
            disabled={!g.manage}
            value={off}
            onChange={(e) => set(Number(e.target.value))}
          >
            {week.map((w, i) => (
              <option value={i} key={w}>
                {w}
              </option>
            ))}
          </select>
        </label>
        <label className="short">
          Month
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
            <b key={w}>{w.slice(0, 2)}</b>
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
                  (rest ? " rest day" : "") +
                  (holiday ? " holiday" : "")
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
        · Rest day　✓ Holiday · Holidays ·{" "}
        {dates
          .filter((d) => d.startsWith(month))
          .sort()
          .map((d) => day(d))
          .join(", ") || "None"}
      </p>
      {g.manage && <button className="primary">Save calendar</button>}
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
            <summary>New calendar</summary>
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
              <dt>{label}</dt>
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
                    <th>{key === "byParty" ? "Responsibility" : "Cause"}</th>
                    <th>Days</th>
                    <th>Impact days</th>
                  </tr>
                </thead>
                <tbody>
                  {g[key].map((r) => (
                    <tr key={r.name}>
                      <th>{r.name}</th>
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
                    {p.cause} · {p.responsibility} · {p.days} days · Impact{" "}
                    {p.impactDays} days · {row.evidence} evidence items
                  </small>
                </span>
                <b className="status">{row.label}</b>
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
