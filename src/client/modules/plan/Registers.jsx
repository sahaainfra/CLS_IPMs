import { WorkRow } from "../../platform/workdesk/WorkList";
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
    [asked, ask] = useState(null),
    [chosen, pick] = useState(g.rows[0]?.id),
    [steps, set] = useState(1);
  const delay = g.rows.find((d) => d.id === chosen) || g.rows[0],
    saved = delay?.payload.analysis;
  const canSave =
    ["DRAFT", "RETURNED"].includes(delay?.state) ||
    (delay?.state === "APPROVED" && !saved);
  return (
    <form
      className="panel padBox stack"
      onChange={() => show(null)}
      onSubmit={async (e) => {
        const b = values(e);
        const request = {
          id: b.delay,
          activityId: b.activity,
          fragnet: Array.from({ length: steps }, (_, i) => ({
            title: b["name" + i],
            days: Number(b["days" + i]),
          })),
        };
        ask(request);
        show(await run("tia/preview", request));
      }}
    >
      <div className="fields">
        <label>
          {t("Delay")}
          <select
            name="delay"
            required
            value={delay?.id}
            onChange={(e) => pick(e.target.value)}
          >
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
      {delay && (
        <p>
          {saved
            ? t("Saved analysis") +
              ": " +
              day(saved.before) +
              " → " +
              day(saved.after) +
              " · " +
              saved.impact +
              " " +
              t("days")
            : t("Not analysed")}
        </p>
      )}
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
        <button className={preview && canSave ? "" : "primary"}>
          {t("Preview impact")}
        </button>
        {preview && canSave && (
          <button
            type="button"
            className="primary"
            onClick={async () => {
              if (await run("tia/save", { ...asked, version: delay.version }))
                show(null);
            }}
          >
            {t("Save with the delay")}
          </button>
        )}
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
// What this calendar has more or less than the company calendar. Saved
// calendars and approved baselines keep their dates until someone copies.
function Difference({ g, dates, change, off, set, t }) {
  const { company } = g,
    inside = (d) => d >= company.from && d <= company.to;
  const missing = company.dates.filter((d) => !dates.includes(d)),
    extra = dates.filter((d) => inside(d) && !company.dates.includes(d)).sort(),
    rest = company.off !== null && company.off !== off;
  if (!missing.length && !extra.length && !rest)
    return <small>{t("Same as the company calendar")}</small>;
  return (
    <div className="stack">
      <small>
        {[
          missing.length &&
            t("Company holidays not in this calendar") +
              ": " +
              missing.map((d) => day(d)).join(", "),
          extra.length &&
            t("Only in this calendar") +
              ": " +
              extra.map((d) => day(d)).join(", "),
          rest && t("The company has another rest day"),
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {g.manage && (missing.length > 0 || rest) && (
        <button
          type="button"
          onClick={() => {
            change([...new Set([...dates, ...company.dates])].sort());
            if (rest) set(company.off);
          }}
        >
          {t("Copy company holidays")}
        </button>
      )}
    </div>
  );
}
function Calendar({ g, run, r = null }) {
  const t = usePlanText();
  const [month, pick] = useState(g.today.slice(0, 7)),
    [dates, change] = useState(r?.dates || g.company?.dates || []),
    [off, set] = useState(r?.off_day ?? g.company?.off ?? 0);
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
      {g.company && (r || dates.length > 0) && (
        <Difference {...{ g, dates, change, off, set, t }} />
      )}
      {g.manage && <button className="primary">{t("Save calendar")}</button>}
    </form>
  );
}
import { Finance } from "./Baselines";
export function Registers({ go, path, g, actor, run, retry, Protocol, t }) {
  const [open, pick] = useState(""),
    [all, include] = useState(false);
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
  if (path === "delay-summary") {
    const f = all ? g : g.approved;
    return (
      <>
        {!!g.leftOut && (
          <label className="tick">
            <input
              type="checkbox"
              checked={all}
              onChange={(e) => include(e.target.checked)}
            />
            {t("Include not approved")} ({g.leftOut})
          </label>
        )}
        <dl className="planFacts panel">
          {[
            ["Total days", f.days],
            ["Impact days", f.impact],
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
                    <th className="num">{t("Days")}</th>
                    <th className="num">{t("Impact days")}</th>
                  </tr>
                </thead>
                <tbody>
                  {f[key].map((r) => (
                    <tr key={r.name}>
                      <th>{t(r.name)}</th>
                      <td className="num">{r.days}</td>
                      <td className="num">{r.impact}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </>
    );
  }
  return (
    <>
      {g.manage && <DelayForm run={run} />}
      <div className="panel planRecords">
        {g.rows.map((row) => {
          const p = row.payload;
          return (
            <article key={row.id}>
              <WorkRow
                className="planTask"
                expanded={open === row.id}
                onClick={() => pick(open === row.id ? "" : row.id)}
                row={{
                  title: [row.reference, row.title].join(" · "),
                  meta: [
                    t(p.cause),
                    t(p.responsibility),
                    [
                      p.days,
                      t("days · Impact"),
                      p.impactDays,
                      t("days ·"),
                      row.evidence,
                      t("evidence items"),
                    ].join(" "),
                  ].join(" · "),
                  status: "",
                  label: t(row.label),
                }}
              />
              {open === row.id && (
                <div className="stack padBox">
                  <p>
                    {day(p.from)} – {day(p.to)}
                  </p>
                  {p.hindrance && (
                    <p data-hindrance={p.hindrance.reference}>
                      {t("From the hindrance register")} · {p.hindrance.reference}
                      {p.hindrance.photos > 0 &&
                        " · " + t("Photos") + " " + p.hindrance.photos}
                    </p>
                  )}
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
