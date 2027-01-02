import { BookOpenText, CalendarClock, ChartNoAxesColumn, IndianRupee, LayoutDashboard, ListChecks, Plus } from "lucide-react";
import { eventWords, newTenderPath, stageWords, tenderCalendarPath, tenderDashPath, tendersPath } from "../../../../shared/tenders";
import { depositsPath } from "../../../../shared/tenderMoney";
import { useServerData } from "../../../platform/shell/useNavigation";
import { PageHeader, usePhone } from "../../../platform/workdesk/PageHeader";
import { Card, Line, None, Word } from "../tenderParts";
import { crore, timeLeft, useDesk, Wait } from "./desk";
// The tenders at a glance. Every figure is counted by the server over the tenders that
// this person may see, and opens the list behind it.
const workWords = { TENDER: "Tender", DEPOSIT: "EMD", QUERY: "Query", AWARD: "Award", HANDOVER: "Hand-over to Projects" };
export default function TenderDashboard({ actor, route, go, scope, hasPath }) {
  const { t, date, moment, money, openTender } = useDesk({ actor, go, scope }),
    phone = usePhone(),
    { data: d, error } = useServerData(true, "bd/tender-reports/dashboard", "", undefined, "", true),
    work = useServerData(true, "bd/work", "", { size: "8" }, "", true).data,
    list = (status) => go(tendersPath, "All", "", scope, status ? { status } : {}),
    add = d?.canCreate && (
      <button type="button" className="primary" onClick={() => go(newTenderPath, "All", "", scope)} aria-label={t("New tender")}>
        <Plus size={16} aria-hidden="true" />
        {!phone && t("New tender")}
      </button>
    ),
    tiles = d && [
      ["open", "Open tenders", d.open.count, d.open.references.join(", "), () => list("")],
      ["due", "Bids due in 7 days", d.due.count, d.due.first ? d.due.first.reference + " · " + moment(d.due.first.at) : "—", () => list("due")],
      ["emd", "EMD paid and not back", d.deposits ? money(d.deposits.paise) : "—", d.deposits ? t("Tenders: {n}", { n: d.deposits.tenders }) : t("No access"), d.deposits && hasPath(depositsPath) ? () => go(depositsPath, "All", "", scope) : null],
      [
        "wins",
        t("Win rate {year}", { year: d.year }),
        d.wins.submitted ? ((d.wins.won / d.wins.submitted) * 100).toFixed(0) + " %" : "—",
        t("{won} won of {all} submitted, {wait} open", { won: d.wins.won, all: d.wins.submitted, wait: d.wins.waiting }),
        () => list("won"),
      ],
    ];
  return (
    <div className="ratePage tdrPage">
      <PageHeader t={t} title={t("Tender dashboard")} glyph={<LayoutDashboard />} parent={t("Tenders")} back={() => go(route.path === tenderDashPath ? "/tenders" : "/home", "All", "", scope)} icon={phone ? add : null} primary={phone ? null : add} />
      {!d ? (
        <Wait error={error} t={t} />
      ) : (
        <>
          <div className="tdrTiles">
            {tiles.map(([key, label, value, small, open]) => (
              <button key={key} type="button" className="workRow" data-tile={key} disabled={!open} onClick={open ?? undefined}>
                <small>{t(label)}</small>
                <strong>{value}</strong>
                <span>{small}</span>
              </button>
            ))}
          </div>
          <div className="rateGrid">
            <div className="rateSide">
              <Card name="work" title={t("To do now")} icon={ListChecks} count={work?.page.total ?? null}>
                {work && !work.rows.length && <None>{t("Nothing is waiting")}</None>}
                <ul className="rateRows">
                  {work?.rows.map((r) => (
                    <Line
                      key={r.kind + r.reference + r.tender}
                      title={r.tender + (r.kind === "TENDER" ? "" : " · " + r.reference)}
                      small={[r.name, [r.due && date(r.due), r.person].filter(Boolean).join(" · ")]}
                      open={() => openTender(r.tenderId)}
                    >
                      <Word>{t(r.kind === "TENDER" ? stageWords[r.word] : workWords[r.kind])}</Word>
                    </Line>
                  ))}
                </ul>
              </Card>
              <Card name="pipeline" title={t("Tenders by stage")} icon={ChartNoAxesColumn}>
                <ul className="tdrStages">
                  {d.pipeline.map((x) => (
                    <li key={x.stage} data-stage={x.stage}>
                      <span>{t(stageWords[x.stage])}</span>
                      <small>{x.count}</small>
                      <b className="num">{crore(x.paise)}</b>
                    </li>
                  ))}
                </ul>
                <None>{t("Awarded and lost: the bids of {year}", { year: d.year })}</None>
              </Card>
            </div>
            <div className="rateSide">
              <Card name="deadlines" title={t("Dates of the next two weeks")} icon={CalendarClock} count={d.deadlines.length}>
                {!d.deadlines.length && <None>{t("No dates in the next two weeks")}</None>}
                <ul className="rateRows">
                  {d.deadlines.map((e) => (
                    <Line key={e.kind + e.id} title={e.at ? moment(e.at) : date(e.day)} small={[e.reference + " · " + t(eventWords[e.kind]), e.about]} open={() => openTender(e.tenderId, e.kind === "TASK" ? "tasks" : "")}>
                      {e.kind === "SUBMISSION" && timeLeft(e.at, d.now, t) && <Word tone="bad">{timeLeft(e.at, d.now, t).words}</Word>}
                    </Line>
                  ))}
                </ul>
                <div className="rateFoot">
                  <button type="button" className="rateAdd" onClick={() => go(tenderCalendarPath, "All", "", scope)}>
                    {t("Open the calendar")}
                  </button>
                </div>
              </Card>
              <Card name="budgets" title={t("Bid cost budget by tender")} icon={IndianRupee} count={d.budgets.length}>
                {!d.budgets.length && <None>{t("No go has approved a budget yet")}</None>}
                <ul className="rateRows">
                  {d.budgets.map((b) => (
                    <Line key={b.id} title={b.reference} small={[b.name]} open={() => openTender(b.id, "decision")}>
                      <b className="num">{money(b.paise)}</b>
                    </Line>
                  ))}
                </ul>
                <None>{t("What was spent on a bid comes with the costs of Accounts")}</None>
              </Card>
              {d.library && (
                <Card name="library" title={t("Schedules of rates in force")} icon={BookOpenText}>
                  <ul className="rateRows">
                    {d.library.map((x) => (
                      <Line key={x.code} title={t(x.name)} small={[x.inForce.join(" · ") || t("No edition in force")]} open={hasPath("/admin/schedule-of-rates") ? () => go("/admin/schedule-of-rates", "All", "", scope) : null}>
                        <Word tone={x.waiting.length || !x.inForce.length ? "" : "good"}>{x.waiting.length ? t("{name} waiting", { name: x.waiting.join(", ") }) : t(x.inForce.length ? "Current" : "Missing")}</Word>
                      </Line>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
