import { groupByDesignation } from "./people";
import { useState } from "react";
import { Status } from "../../platform/workdesk/WorkList";
import { PunchPage } from "./PunchPage";
import { number } from "./StaffPages";

function Entry({ page, data, save, busy, refresh, t, site, go, route }) {
  const group = page === 20;
  const [crew, choose] = useState(site.crews?.[0]?.crew || "");
  const capacity = site.crews?.find((c) => c.crew === crew)?.capacity;
  function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields = group
      ? { crew, headcount: Number(form.get("headcount")) }
      : { person: String(form.get("person")).trim().toUpperCase() };
    save(
      group ? "crew-punch" : "kiosk",
      "POST",
      {
        ...fields,
        projectId: site.code,
        day: form.get("day"),
        time: form.get("time"),
        direction: form.get("direction"),
      },
      refresh,
    );
  }
  return (
    <form className="panel padBox fields punchEntry" onSubmit={submit}>
      <label>
        {t("Project")}
        <select
          value={site.code}
          onChange={(e) => go(route.path, "All", "", e.target.value)}
        >
          {data.choices.map((p) => (
            <option key={p.code}>{p.code}</option>
          ))}
        </select>
      </label>
      <strong>{site.name}</strong>
      {group ? (
        <>
          <label>
            {t("Crew")}
            <select
              required
              value={crew}
              onChange={(e) => choose(e.target.value)}
            >
              {site.crews.map((c) => (
                <option key={c.crew} value={c.crew}>
                  {t(c.crew)}
                </option>
              ))}
            </select>
          </label>
          {capacity ? (
            <label>
              {t("Headcount")} · {t("Maximum")} {number(capacity)}
              <input
                type="number"
                name="headcount"
                min="1"
                max={capacity}
                required
              />
            </label>
          ) : (
            <p>{t("No matching records")}</p>
          )}
        </>
      ) : (
        <label>
          {t("Staff code")}
          <input name="person" autoComplete="off" maxLength={40} required />
        </label>
      )}
      <label>
        {t("Punch date")}
        <input
          type="date"
          name="day"
          defaultValue={data.day}
          max={data.day}
          required
        />
      </label>
      <label>
        {t("Time")} · IST
        <input type="time" name="time" defaultValue={data.time} required />
      </label>
      <label>
        {t("Action")}
        <select name="direction">
          <option value="in">{t("Punch In")}</option>
          <option value="out">{t("Punch Out")}</option>
        </select>
      </label>
      <button
        className="primary"
        disabled={busy || !site.editable || (group && !capacity)}
      >
        {t("Save punch")}
      </button>
    </form>
  );
}
function Results({ rows, t, page }) {
  return (
    <div className="peopleGrid recruitList punchResults">
      {rows.map((r) => {
        const label =
          r.label || (r.direction === "in" ? "Punched in" : "Punched out");
        const status =
          label === "Late arrival"
            ? "Late"
            : ["Missing out punch", "Absent", "Unmarked"].includes(label)
              ? "Waiting"
              : "Done";
        return (
          <article
            className="panel padBox"
            key={[r.project, r.id || r.person, label].join(":")}
          >
            <div className="chips">
              <b>{t(r.name)}</b>
              {r.inside === 0 && (
                <span className="status Late">{t("Outside site")}</span>
              )}
              <Status row={{ status, label: t(label) }} />
            </div>
            <div className="muted">
              {r.project} ·{" "}
              {r.person || number(r.headcountMilli / 1000) + " " + t("workers")}
              {r.designation && " · " + t(r.designation)}
            </div>
            <div>{r.period || r.day + " · " + r.time + " IST"}</div>
            {page === 25 && (
              <>
                {(r.arrival || r.departure) && (
                  <div>
                    {t(r.corrected ? "Corrected" : "Punches")} ·{" "}
                    {r.arrival || t("Missing")} – {r.departure || t("Missing")}
                  </div>
                )}
                {r.hoursMilli > 0 && (
                  <div>
                    {t("Overtime")} · {number(r.hoursMilli / 1000)} {t("hours")}
                  </div>
                )}
              </>
            )}
            {page === 24 && (
              <div>
                {t("Days present")} · {number(r.present)} / {number(r.recorded)}{" "}
                {t("recorded days")}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
export function PunchPages(props) {
  const { page, route, go, data, query, change, save, t } = props;
  const site = data.projects[0];
  if (page <= 21) {
    const rows = data.rows.filter((r) => r.project === site.code);
    return (
      <div className="hrGrid punchDesk">
        {page === 19 ? (
          <PunchPage
            {...{ go, route, save, t }}
            sites={data.projects}
            live={props}
          />
        ) : (
          <Entry {...props} site={site} />
        )}
        <section>
          <h2>{t("Recent punches")}</h2>
          {rows.length ? (
            <Results {...{ rows, t, page }} />
          ) : (
            <p>{t("No punches yet")}</p>
          )}
        </section>
      </div>
    );
  }
  const groups = query.group
    ? groupByDesignation(data.rows.map((r) => ({ ...r, job: r.designation })))
    : new Map([["", data.rows]]);
  return (
    <>
      <div className="chips">
        {page === 25 && (
          <label>
            {t("Attendance date")}{" "}
            <input
              type="date"
              value={data.day}
              onChange={(e) => change({ day: e.target.value })}
            />
          </label>
        )}
        {page === 24 && (
          <label>
            {t("Month")}{" "}
            <input
              type="month"
              value={data.month}
              onChange={(e) => change({ month: e.target.value })}
            />
          </label>
        )}
        {page >= 23 && (
          <button
            aria-pressed={!!query.group}
            onClick={() => change({ group: query.group ? "" : "job" })}
          >
            {t("Group by designation")}
          </button>
        )}
        <strong>
          {number(data.total)} {t("records")}
        </strong>
      </div>
      {page === 23 && (
        <p className="muted">{t("Latest recorded day per project")}</p>
      )}
      {!data.total && <p>{t("No matching records")}</p>}
      {[...groups].map(([job, rows]) => (
        <section key={job}>
          {job && <h2>{t(job)}</h2>}
          <Results {...{ rows, t, page }} />
        </section>
      ))}
    </>
  );
}
