import { useState } from "react";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { calendarText } from "./labels";
import {
  dayNames,
  hashQuery,
  Loading,
  Message,
  nameOf,
  shortDay,
  useBoard,
} from "./shared";
import "./calendar.css";

const answers = [
  ["HOLIDAY", "Holiday"],
  ["WORKING", "Working"],
  [null, "Not said"],
];
const scopeNames = {
  COMPANY: "Whole company",
  STATE: "State",
  PROJECT: "Project",
  SITE: "Site",
};
function Festival({ row, scope, save, busy, warning, language, t }) {
  const { draft, own, decision } = row,
    waiting = draft?.state === "Submitted",
    said = draft ?? own;
  const [asking, ask] = useState(false);
  const names = row.names.map((n) => nameOf(n, language)).join(", ");
  const send = (choice, more = {}) =>
    save([
      {
        ...scope,
        date: row.date,
        name: row.names
          .map((n) => n.en)
          .join(", ")
          .slice(0, 200),
        nameTe:
          row.names
            .map((n) => n.te)
            .filter(Boolean)
            .join(", ")
            .slice(0, 200) || null,
        decision: choice,
        sitesWork: false,
        ...more,
      },
    ]);
  return (
    <li className="calFestival">
      <div className="calWho">
        <b>
          {shortDay(row.date, language)} · {names}
        </b>
        <small>
          {[
            t(row.national ? "National" : "General"),
            row.weeklyOff && t("Weekly off"),
            row.names.some((n) => n.moon) && t("Depends on the moon"),
            row.names.every((n) => n.verified) ? "" : t("Not checked"),
            waiting && t("Waiting for approval"),
            draft?.state === "Draft" && t("Draft"),
            draft?.note,
            !said &&
              decision &&
              t(scopeNames[decision.scope]) +
                ": " +
                t(decision.decision === "WORKING" ? "Working" : "Holiday"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </div>
      <div
        className="calAnswer"
        role="group"
        aria-label={names + " " + row.date}
      >
        {answers.map(([value, label]) => (
          <button
            type="button"
            key={label}
            disabled={busy || waiting || (value === null && own && !draft)}
            aria-pressed={(said?.decision ?? null) === value}
            onClick={() => {
              if (value === "WORKING" && row.national) ask(true);
              else if ((said?.decision ?? null) !== value) send(value);
            }}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {said?.decision === "HOLIDAY" && (
        <label className="calCheck">
          <input
            type="checkbox"
            checked={!!said.sitesWork}
            disabled={busy || waiting}
            onChange={(e) => send("HOLIDAY", { sitesWork: e.target.checked })}
          />
          {t("Sites still work")}
        </label>
      )}
      {asking && (
        <form
          className="stack calReason"
          onSubmit={async (e) => {
            e.preventDefault();
            const reason = new FormData(e.currentTarget).get("reason");
            if (await send("WORKING", { reason })) ask(false);
          }}
        >
          <p role="note">{t(warning)}</p>
          <label>
            {t("Reason")}
            <input name="reason" maxLength={500} required />
          </label>
          <div className="band">
            <button type="button" onClick={() => ask(false)}>
              {t("Close")}
            </button>
            <button className="primary" disabled={busy}>
              {t("Save")}
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
export default function CompanyHolidaysPage({ actor, go }) {
  const { language } = actor,
    t = calendarText(language);
  const [query, setQuery] = useState(() => {
    const { year, state } = hashQuery();
    return {
      ...(year ? { year } : {}),
      ...(state ? { scope: "STATE", scopeId: state } : {}),
    };
  });
  const { data, error, busy, send, message, tell, refresh } = useBoard(
    "core/company-holidays",
    query,
    t,
  );
  const [open, show] = useState("");
  const save = (rows) => send("core/company-holidays", { rows });
  const scope = data && {
    scope: data.scope,
    ...(data.scope === "COMPANY" ? {} : { scopeId: data.scopeId }),
  };
  const submit = (
    <button
      type="button"
      className="primary"
      disabled={busy || !data?.drafts}
      onClick={() =>
        send("core/company-holidays/submit", {}, "Sent for approval")
      }
    >
      {t("Submit for approval")}
      {data?.drafts ? " (" + data.drafts + ")" : ""}
    </button>
  );
  const choose = (value) => {
    const [kind, ...id] = value.split(":");
    setQuery({
      year: String(data.year),
      scope: kind,
      ...(kind === "COMPANY" ? {} : { scopeId: id.join(":") }),
    });
  };
  return (
    <section className="calendarPage stack">
      <PageHeader
        title={t("Company holidays")}
        parent={t("Administration")}
        back={() => go("/home")}
        primary={submit}
        phoneAction
        t={t}
      />
      <Message {...{ message, t }} close={() => tell(null)} />
      {!data ? (
        <Loading {...{ error, refresh, t }} />
      ) : (
        <>
          <div className="calBar">
            <select
              aria-label={t("State or project")}
              value={data.scope + ":" + data.scopeId}
              onChange={(e) => choose(e.target.value)}
            >
              {data.company && (
                <option value="COMPANY:">{t("Whole company")}</option>
              )}
              {data.states.map((s) => (
                <option key={s.code} value={"STATE:" + s.code}>
                  {t(s.name)}
                </option>
              ))}
              {data.projects.map((p) => (
                <option key={p.code} value={"PROJECT:" + p.code}>
                  {p.name}
                </option>
              ))}
              {data.sites.map((x) => (
                <option key={x.id} value={"SITE:" + x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <select
              aria-label={t("Year")}
              value={data.year}
              onChange={(e) => setQuery({ ...query, year: e.target.value })}
            >
              {[-1, 0, 1, 2].map((n) => {
                const y = Number(data.today.slice(0, 4)) + n;
                return <option key={y}>{y}</option>;
              })}
            </select>
          </div>
          <p className="calFacts" data-warn={data.notSaid > 0}>
            <b>{data.notSaid}</b> {t("days still not said in the next 60 days")}
            {data.waiting > 0 &&
              " · " + data.waiting + " " + t("waiting for approval")}
          </p>
          <div className="calSplit">
            <section className="panel calBlock">
              <h2>{t("General and national holidays")}</h2>
              {data.festivals.length ? (
                <ul className="calList">
                  {data.festivals.map((row) => (
                    <Festival
                      key={data.scope + data.scopeId + row.date}
                      warning={data.warning}
                      {...{ row, scope, save, busy, language, t }}
                    />
                  ))}
                </ul>
              ) : (
                <p className="padBox">
                  {t(
                    "No list for this year yet. The IT admin loads it on State holiday lists.",
                  )}
                </p>
              )}
            </section>
            <div className="stack">
              <section className="panel padBox stack">
                <h2>{t("Own holidays")}</h2>
                {data.other.length > 0 && (
                  <ul className="calList">
                    {data.other.map((r) => (
                      <li key={r.id} className="calPlain">
                        <span>
                          <b>
                            {shortDay(r.date, language)} ·{" "}
                            {(language === "te" && r.te) || t(r.name)}
                          </b>
                          <small>
                            {[
                              t(scopeNames[r.scope]),
                              t(
                                r.decision === "WORKING"
                                  ? "Working"
                                  : "Holiday",
                              ),
                              r.sitesWork ? t("Sites still work") : "",
                              r.note && t(r.note),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </span>
                        <span className="status">{t(r.state)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  aria-expanded={open === "own"}
                  onClick={() => show(open === "own" ? "" : "own")}
                >
                  {t("Add a holiday")}
                </button>
                {open === "own" && (
                  <form
                    className="fields"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const v = new FormData(e.currentTarget);
                      if (
                        await save([
                          {
                            ...scope,
                            date: v.get("date"),
                            name: v.get("name"),
                            nameTe: v.get("te") || null,
                            decision: "HOLIDAY",
                            sitesWork: v.get("sites") === "on",
                          },
                        ])
                      )
                        show("");
                    }}
                  >
                    <label>
                      {t("Date")}
                      <input type="date" name="date" required />
                    </label>
                    <label>
                      {t("Name")}
                      <input name="name" maxLength={200} required />
                    </label>
                    <label>
                      {t("Name in Telugu")}
                      <input name="te" maxLength={200} />
                    </label>
                    <label className="calCheck">
                      <input type="checkbox" name="sites" />
                      {t("Sites still work")}
                    </label>
                    <button className="primary" disabled={busy}>
                      {t("Save draft")}
                    </button>
                  </form>
                )}
              </section>
              <section className="panel padBox stack">
                <h2>{t("Weekly off")}</h2>
                <p>
                  {data.offDays.length
                    ? data.offDays.map((d) => dayNames(language)[d]).join(", ")
                    : t("None")}
                </p>
                {data.weeks.map((w) => (
                  <small key={w.from + w.state}>
                    {t("From")} {shortDay(w.from, language)}:{" "}
                    {w.off.map((d) => dayNames(language)[d]).join(", ") ||
                      t("None")}{" "}
                    · {t(w.state)}
                  </small>
                ))}
                <button
                  type="button"
                  aria-expanded={open === "week"}
                  onClick={() => show(open === "week" ? "" : "week")}
                >
                  {t("Change the weekly off")}
                </button>
                {open === "week" && (
                  <form
                    className="stack"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const v = new FormData(e.currentTarget);
                      if (
                        await send("core/company-holidays", {
                          weeks: [
                            {
                              ...scope,
                              from: v.get("from"),
                              offDays: v.getAll("day").map(Number),
                            },
                          ],
                        })
                      )
                        show("");
                    }}
                  >
                    <div className="calDaysOff">
                      {dayNames(language).map((name, d) => (
                        <label key={d} className="calCheck">
                          <input
                            type="checkbox"
                            name="day"
                            value={d}
                            defaultChecked={data.offDays.includes(d)}
                          />
                          {name}
                        </label>
                      ))}
                    </div>
                    <label>
                      {t("From")}
                      <input
                        type="date"
                        name="from"
                        min={data.today}
                        required
                      />
                    </label>
                    <button className="primary" disabled={busy}>
                      {t("Save draft")}
                    </button>
                  </form>
                )}
              </section>
            </div>
          </div>
          <PhoneActionBar t={t}>{submit}</PhoneActionBar>
        </>
      )}
    </section>
  );
}
