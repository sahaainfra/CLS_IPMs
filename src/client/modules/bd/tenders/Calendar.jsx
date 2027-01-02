import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { eventWords, tenderCalendarPath } from "../../../../shared/tenders";
import { useServerData } from "../../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { None, Word } from "../tenderParts";
import { useDesk, Wait } from "./desk";
// The dates of the tenders: a month on a computer, a list by day on a phone. The month
// stands in the address as from and to.
const day = (d) => d.toISOString().slice(0, 10),
  first = (text) => new Date(text.slice(0, 7) + "-01T00:00:00Z"),
  moved = (d, n) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)),
  end = (d) => day(new Date(moved(d, 1).getTime() - 86400000));
const tones = { SUBMISSION: "bad", GUARANTEE: "quiet" };
export default function TenderCalendar({ actor, route, go, scope }) {
  const { t, date, moment, openTender } = useDesk({ actor, go, scope }),
    phone = usePhone(),
    asked = /^\d{4}-\d\d-\d\d$/.test(route.listParams.from ?? "") ? route.listParams.from : null,
    today = day(new Date(Date.now() + 19800000)),
    month = first(asked ?? today),
    { data: d, error } = useServerData(true, "bd/tender-calendar", "", { from: day(month), to: end(month) }, "", true),
    turn = (n) => {
      const to = moved(month, n);
      go(tenderCalendarPath, "All", "", scope, { from: day(to), to: end(to) });
    },
    title = month.toLocaleDateString({ te: "te-IN", hi: "hi-IN" }[actor.language] ?? "en-IN", { month: "long", year: "numeric", timeZone: "UTC" }),
    /** @type {Map<string, any[]>} */
    days = new Map();
  for (const e of d?.rows ?? []) days.set(e.day, [...(days.get(e.day) ?? []), e]);
  const clock = (e) => (e.at ? moment(e.at).split(", ").at(-1) : ""),
    Event = ({ e }) => (
      <button type="button" className="tdrEvent" data-kind={e.kind} onClick={() => openTender(e.tenderId, e.kind === "TASK" ? "tasks" : e.kind === "GUARANTEE" ? "related" : "")}>
        <b>{e.reference}</b>
        <span>{t(eventWords[e.kind])}</span>
        {clock(e) && <small>{clock(e)}</small>}
      </button>
    );
  // Monday is the first day of a week.
  const start = new Date(month.getTime() - ((month.getUTCDay() + 6) % 7) * 86400000),
    weeks = Math.ceil(((month.getUTCDay() + 6) % 7 + new Date(end(month)).getUTCDate()) / 7),
    cells = Array.from({ length: weeks * 7 }, (_, i) => day(new Date(start.getTime() + i * 86400000)));
  return (
    <div className="ratePage tdrPage">
      <PageHeader t={t} title={t("Tender calendar")} glyph={<CalendarDays />} parent={t("Tenders")} back={() => go("/tenders", "All", "", scope)} />
      <div className="tdrMonth">
        <button type="button" onClick={() => turn(-1)} aria-label={t("Previous month")}>
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <h2>{title}</h2>
        <button type="button" onClick={() => turn(1)} aria-label={t("Next month")}>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      {!d ? (
        <Wait error={error} t={t} />
      ) : phone ? (
        <section className="rateCard">
          {!d.rows.length && <None>{t("No dates in this month")}</None>}
          {[...days].map(([on, list]) => (
            <div key={on} className="tdrDay" data-day={on}>
              <h3>
                {date(on)} {on === d.today && <Word tone="good">{t("Today")}</Word>}
              </h3>
              <ul className="rateRows">
                {list.map((e) => (
                  <li key={e.kind + e.id}>
                    <button type="button" className="workRow tdrOpen" onClick={() => openTender(e.tenderId, e.kind === "TASK" ? "tasks" : "")}>
                      <span>
                        <b>
                          {e.reference}
                          {clock(e) && " · " + clock(e)}
                        </b>
                        <small>{e.about ?? e.name}</small>
                      </span>
                      <span>
                        <Word tone={tones[e.kind]}>{t(eventWords[e.kind])}</Word>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : (
        <section className="rateCard tdrMonthBox">
          <table data-no-cards className="tdrMonthTable">
            <thead>
              <tr>
                {cells.slice(0, 7).map((c) => (
                  <th key={c}>{new Date(c).toLocaleDateString({ te: "te-IN", hi: "hi-IN" }[actor.language] ?? "en-IN", { weekday: "short", timeZone: "UTC" })}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: weeks }, (_, w) => (
                <tr key={w}>
                  {cells.slice(w * 7, w * 7 + 7).map((c) => (
                    <td key={c} data-day={c} data-other={c.slice(0, 7) === day(month).slice(0, 7) ? undefined : ""} data-today={c === d.today ? "" : undefined}>
                      <span>{Number(c.slice(8))}</span>
                      {(days.get(c) ?? []).map((e) => (
                        <Event key={e.kind + e.id} e={e} />
                      ))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
