// Incidents and near misses: the list with the safety figures, and one incident with its
// investigation, actions, papers for the state, cost and steps. ?id=rules opens what the
// Safety Manager keeps: the forms of each state and the man-hours before the ERP.
import { useEffect, useState } from "react";
import { BookOpen, Clock3, FileText, IndianRupee, ListChecks, Scale, Search, Siren, Workflow } from "lucide-react";
import { actionKinds, costParts, incidentLists, incidentsPath, reportPath } from "../../../shared/hseIncidents";
import { permitsPath } from "../../../shared/hsePermits";
import { deskPath } from "../../../shared/siteDesk";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, DeskTabs, RecordLink } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Facts, rupees, shortDay, SiteQueue } from "../site/deskParts";
import { IncidentForm } from "./incidentForms";
import { IncidentRules } from "./IncidentRules";
import { Pictures } from "./permitParts";
import { hour, indiaDay, Pages, useTop, Wait } from "./workerParts";
import { hseText } from "./words";
import "./hseRisk.css";
import "./hseIncidents.css";
const when = (at) => `${shortDay(indiaDay(at))}, ${hour(at)}`,
  hoursOf = (milli) => Math.round(milli / 1000).toLocaleString("en-IN"),
  rate = (n) => (n === null ? "—" : (n / 100).toFixed(2));
const Word = ({ x, t }) => (
  <span className="siteState" data-tone={x.stopped ? "bad" : x.state === "CLOSED" ? "good" : undefined} data-state={x.state}>
    {t(x.stopped ? "Work stands still" : x.stateWord)}
  </span>
);
export default function Incidents(props) {
  const { actor, go, route, scope } = props,
    t = hseText(actor.language),
    [version, bump] = useState(0),
    refresh = () => bump((n) => n + 1),
    rules = route.id === "rules",
    { data: d, error } = useServerData(!!route.id && !rules, "hse/incidents/" + route.id, "", undefined, String(version), true);
  useTop(route.id);
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    return () => window.removeEventListener("cls-files-synced", refresh);
  }, []);
  if (!route.id) return <List {...props} version={version} t={t} />;
  return (
    <div className="sitePage hseRisk hseIncidents">
      <PageHeader
        title={rules ? t("State forms and man-hours") : d ? `${d.reference} · ${t(d.kindWord)}` : t("Incident")}
        parent={t("Incidents")}
        glyph={<Siren />}
        t={t}
        back={() => go(incidentsPath, "All", "", scope)}
        phoneAction
      />
      {rules ? <IncidentRules scope={scope} t={t} /> : !d ? <Wait error={error} t={t} /> : <One key={d.id} {...{ actor, d, go, scope, refresh, t }} />}
    </div>
  );
}
// ---------- the list and the figures ----------
function List({ actor, go, scope, version, t }) {
  const phone = usePhone(),
    [list, pick] = useState("month"),
    [search, find] = useState(""),
    [page, turn] = useState(1),
    projectId = scope || "all",
    { data, error } = useServerData(true, incidentsPath.slice(1), "", { projectId, list, page, ...(search && { q: search }) }, String(version), true),
    stats = useServerData(true, "hse/incidents/stats", "", { projectId }, String(version), true).data,
    add = data?.canReport && (
      <button type="button" className={phone ? "primary incRed" : "siteView incRed"} onClick={() => go(reportPath, "All", "", scope)}>
        <Siren size={16} aria-hidden="true" />
        {t("Report an incident")}
      </button>
    );
  return (
    <div className="sitePage hseIncidents">
      <PageHeader title={t("Incidents")} parent={t("Safety")} glyph={<Siren />} t={t} back={() => go("/home", "All", "", scope)} primary={phone ? null : add || null} />
      <SiteQueue actor={actor} project={projectId} />
      <div className="siteScroll siteList">
        {stats && <Figures s={stats} t={t} />}
        <Toolbar
          t={t}
          filterSheet
          search={
            <input
              type="search"
              aria-label={t("Search")}
              placeholder={t("Search")}
              value={search}
              onChange={(e) => {
                turn(1);
                find(e.target.value);
              }}
            />
          }
          tabs={
            <DeskTabs label={t("Lists")}>
              {Object.entries(incidentLists).map(([k, words]) => (
                <button
                  key={k}
                  type="button"
                  data-list={k}
                  aria-pressed={list === k}
                  onClick={() => {
                    turn(1);
                    pick(k);
                  }}
                >
                  {t(words)} {data?.counts[k] ?? ""}
                </button>
              ))}
            </DeskTabs>
          }
        />
        {!data ? (
          <Wait error={error} t={t} />
        ) : (
          <section className="siteCard" data-total={data.total}>
            {!data.rows.length && (
              <p className="siteNote" role="status">
                {t("No incident here")}
              </p>
            )}
            <ul className="siteRows">
              {data.rows.map((x) => (
                <li key={x.id}>
                  <button type="button" className="workRow sitePick deskRow" data-incident={x.reference} onClick={() => go(incidentsPath, "All", x.id, x.projectId)}>
                    <span>
                      <small>{[data.projects.length > 1 && x.projectId, x.reference, when(x.happenedAt), t(x.kindWord)].filter(Boolean).join(" · ")}</small>
                      <b>{list === "lessons" ? x.lesson : x.words}</b>
                      <small>{[x.location, x.party].filter(Boolean).join(" · ")}</small>
                      {x.waitingWith.length > 0 && (
                        <small>
                          {t("With")} {x.waitingWith.join(", ")}
                        </small>
                      )}
                    </span>
                    <Word x={x} t={t} />
                  </button>
                </li>
              ))}
            </ul>
            <Pages {...{ data, page, turn, t }} />
          </section>
        )}
        <div className="siteButtons">
          <button type="button" onClick={() => go(incidentsPath, "All", "rules", scope)}>
            <Scale size={16} aria-hidden="true" />
            {t("State forms and man-hours")}
          </button>
        </div>
      </div>
      {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
    </div>
  );
}
function Figures({ s, t }) {
  const one = s.sites.length === 1 ? s.sites[0] : null,
    tiles = [
      ["LTIFR", rate(s.all.ltifr), t("for 10,00,000 man-hours")],
      ["TRIR", rate(s.all.trir), t("for 2,00,000 man-hours")],
      [t("Near misses to injuries"), `${s.all.near} : ${s.all.injuries}`, t("in 365 days")],
      [t("Safe man-hours"), hoursOf(s.all.safeHours), one?.since ? `${t("since")} ${shortDay(one.since)}` : t("since the last lost-time injury")],
    ];
  return (
    <section className="siteCard" data-figures={s.sites.length}>
      <dl className="incFigures">
        {tiles.map(([label, value, note], n) => (
          <div key={label} data-figure={["ltifr", "trir", "near", "safe"][n]}>
            <dt>{label}</dt>
            <dd>
              {value}
              <small>{note}</small>
            </dd>
          </div>
        ))}
      </dl>
      <ul className="siteRows">
        {s.sites.map((x) => (
          <li key={x.code} className="hseRow" data-site={x.code}>
            <span>
              <b>{x.name}</b>
              <small>
                {t("This month")}: {[`LTI ${x.month.lost}`, `${t("First aid")} ${x.month.firstAid}`, `${t("Near misses")} ${x.month.near}`].join(" · ")}
              </small>
            </span>
            <span className="incEnd">
              <b>{hoursOf(x.month.hours)}</b>
              <small>{t("man-hours this month")}</small>
            </span>
          </li>
        ))}
      </ul>
      {s.sites.some((x) => x.partly || x.month.partly) && <p className="siteNote">{t("A muster that is only partly in these days is left out")}</p>}
    </section>
  );
}
// ---------- one incident ----------
/** @type {[string, string][]} */
const steps = [
  ["decide", "Decide on the closure"],
  ["lift", "Lift the stop"],
  ["decideBack", "Decide on the back-charge"],
  ["classify", "Take it up"],
  ["investigate", "Write the investigation"],
  ["close", "Send for closure"],
];
function One({ actor, d, go, scope, refresh, t }) {
  const phone = usePhone(),
    [doing, act] = useState(null),
    first = d.state === "REPORTED",
    can = { ...d.can, close: d.can.investigate && !!d.cause && d.actions.every((a) => a.doneAt) },
    buttons = steps
      .filter(([k]) => can[k])
      // Once it is taken up, another word for it is the last thing that a person wants.
      .sort(([a], [b]) => (first ? 0 : Number(a === "classify") - Number(b === "classify")))
      .map(([k, label], n) => (
        <button key={k} type="button" className={n ? undefined : "primary"} aria-label={phone && k === "investigate" ? t(label) : undefined} onClick={() => act({ what: k })}>
          {/* Two buttons share the bar of a phone: the long one is one word there. */}
          {t(k === "classify" && !first ? "Classify again" : phone && k === "investigate" ? "Investigation" : label)}
        </button>
      )),
    open = (what, more = {}) => () => act({ what, ...more }),
    edit = (what, label, on = can.investigate) =>
      on && (
        <div className="siteButtons">
          <button type="button" onClick={open(what)}>
            {t(label)}
          </button>
        </div>
      );
  return (
    <>
      <div className="siteScroll siteList" data-detail={d.reference} data-state={d.state}>
        {d.stopped && (
          <p className="siteWarn incStop" role="note" data-stop>
            <b>{t("The work at this place stands still")}</b>
            {d.permitsStopped.length > 0 && ` · ${d.permitsStopped.map((p) => p.reference).join(", ")}`}
            <br />
            {t("The Safety Manager lifts it after the first investigation")}
          </p>
        )}
        {d.sentBack && (
          <p className="siteWarn">
            {t("Sent back")}: {d.sentBack}
          </p>
        )}
        {!phone && buttons.length > 0 && <div className="siteButtons">{buttons}</div>}
        <div className="incTwo">
          <div className="siteList">
            <section className="siteCard">
              <DeskSection title={t("What happened")} icon={Siren} summary={d.projectId}>
                <div className="siteHead">
                  <h3>{d.words}</h3>
                  <Word x={d} t={t} />
                </div>
                <Pictures list={d.photos} label="" t={t} />
                {d.voice && <audio controls src={d.voice.url} aria-label={t("Voice note")} />}
                <Facts
                  rows={[
                    [t("When"), when(d.happenedAt)],
                    [t("Place"), d.location],
                    [t("From the site"), d.metres === null ? null : `${d.metres} m`],
                    [t("Who was hurt or near"), [...d.workers.map((w) => [w.name, w.code].filter(Boolean).join(" · ")), d.people].filter(Boolean).join(", ") || null],
                    [t("First aid given"), d.firstAid],
                    [t("Party"), d.party ? d.party + (d.workOrder ? ` (${d.workOrder})` : "") : null],
                    [
                      t("Permit"),
                      d.permitId && (
                        <RecordLink icon={FileText} onOpen={() => go(permitsPath, "All", d.permitId, scope)}>
                          {d.permit}
                        </RecordLink>
                      ),
                    ],
                    [
                      t("Work"),
                      d.workItemId && (
                        <RecordLink icon={FileText} onOpen={() => go(deskPath, "All", d.workItemId, d.projectId)}>
                          {d.workItem}
                        </RecordLink>
                      ),
                    ],
                    [t("Told"), d.told.join(", ") || null],
                    [t("Entered"), d.offline ? t("Without signal") : null],
                  ]}
                />
              </DeskSection>
            </section>
            <section className="siteCard" data-cause={d.cause ? 1 : 0}>
              <DeskSection title={t("Investigation")} icon={Search} summary={d.investigator}>
                {!d.cause && <p className="siteNote">{t("The cause is not written yet")}</p>}
                <Facts
                  rows={[
                    [t("Cause"), d.cause],
                    [t("Days lost"), d.lostDays],
                    [t("Lesson"), d.lesson],
                    [t("Why the work may go on"), d.liftNote],
                  ]}
                />
                {d.whys.length > 0 && (
                  <ol className="incWhys" data-whys={d.whys.length}>
                    {d.whys.map((x, n) => (
                      <li key={n}>
                        <b>{t("Why")}</b> {x}
                      </li>
                    ))}
                  </ol>
                )}
                {d.timeline.length > 0 && (
                  <ul className="siteRows" data-timeline={d.timeline.length}>
                    {d.timeline.map((x) => (
                      <li key={x.at + x.words} className="hseRow">
                        <span>{x.words}</span>
                        <span>{hour(x.at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {d.statements.map((x, n) => (
                  <p key={n} className="siteNote">
                    <b>{x.who}</b>: {x.words}
                  </p>
                ))}
              </DeskSection>
            </section>
            <section className="siteCard" data-actions={d.actions.length}>
              <DeskSection title={t("Actions")} icon={ListChecks} count={d.actions.length}>
                {!d.actions.length && <p className="siteNote">{t("No action yet")}</p>}
                <ul className="siteRows">
                  {d.actions.map((a) => (
                    <li key={a.id} className="hseRow incAction" data-action={a.doneAt ? "done" : a.late ? "late" : "open"}>
                      <span>
                        <b>{a.words}</b>
                        <small>{[t(actionKinds[a.kind]), a.owner, `${t("Due")} ${shortDay(a.dueOn)}`].join(" · ")}</small>
                        {a.doneNote && <small>{a.doneNote}</small>}
                      </span>
                      {a.canFinish ? (
                        <button type="button" onClick={open("finish", { action: a })}>
                          {t("Done")}
                        </button>
                      ) : (
                        <span className="siteState" data-tone={a.doneAt ? "good" : a.late ? "bad" : undefined}>
                          {t(a.doneAt ? "Done" : a.late ? "Overdue" : "Open")}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                {edit("action", "Add an action")}
              </DeskSection>
            </section>
          </div>
          <div className="siteList">
            <section className="siteCard" data-papers={d.statutory.length}>
              <DeskSection title={t("State forms and insurance")} icon={Scale} count={d.statutory.length}>
                {!d.statutory.length && <p className="siteNote">{t("No form is entered for this state and kind")}</p>}
                <ul className="siteRows">
                  {d.statutory.map((p, n) => (
                    <li key={n} className="hseRow" data-paper={p.form}>
                      <span>
                        <b>{p.form}</b>
                        <small>{[p.dueOn && `${t("Due")} ${shortDay(p.dueOn)}`, p.ackNo].filter(Boolean).join(" · ")}</small>
                        {p.file && (
                          <a href={p.file.url} target="_blank" rel="noreferrer">
                            {t("Acknowledgement")}
                          </a>
                        )}
                      </span>
                      <span className="siteState" data-tone={p.sentOn ? "good" : p.late ? "bad" : undefined}>
                        {p.sentOn ? `${t("Sent")} ${shortDay(p.sentOn)}` : t(p.late ? "Overdue" : "Not sent")}
                      </span>
                    </li>
                  ))}
                </ul>
                <Facts
                  rows={[
                    [t("Insurer"), d.insurer],
                    [t("Claim number"), d.insuranceClaim],
                    [t("To come from the insurer (memo)"), d.insurancePaise ? rupees(d.insurancePaise) : null],
                  ]}
                />
                {edit("papers", "Change the forms and the claim")}
              </DeskSection>
            </section>
            <section className="siteCard" data-cost={d.costPaise ?? ""}>
              <DeskSection title={t("Cost")} icon={IndianRupee} summary={d.costPaise !== undefined && d.costPaise !== null ? rupees(d.costPaise) : d.hasCost ? t("Entered") : null}>
                {!d.hasCost && <p className="siteNote">{t("No cost is entered")}</p>}
                <Facts
                  rows={[
                    ...Object.entries(d.costs ?? {}).map(([k, v]) => [t(costParts[k]), rupees(v)]),
                    [t("WBS code"), d.hasCost ? d.wbsCode : null],
                    [t("Posted to Accounts"), d.postedPaise ? rupees(d.postedPaise) : null],
                  ]}
                />
                {d.back && (
                  <Facts
                    rows={[
                      [t("Charged back"), d.backPaise ? rupees(d.backPaise) : null],
                      [t("Clause"), d.back.clause],
                      [t("Decision"), t(d.back.word)],
                      [t("Reason"), d.back.note],
                      [t("Debit note"), d.back.debitNote ?? (d.back.state === "APPROVED" ? t("Subcontracts makes it") : null)],
                    ]}
                  />
                )}
                {edit("cost", "Enter the cost")}
                {edit("askBack", "Ask it back from the party", d.can.askBack)}
              </DeskSection>
            </section>
            <section className="siteCard">
              <DeskSection title={t("Protocol")} icon={Workflow}>
                <ol className="siteRows incSteps">
                  {d.steps.map((s) => (
                    <li key={s.label} className="hseRow" data-step={s.label}>
                      <span>
                        <b>{t(s.label)}</b>
                        <small>{[s.by, s.remark].filter(Boolean).join(" · ") || "—"}</small>
                      </span>
                      <span>{s.at ? when(s.at) : "—"}</span>
                    </li>
                  ))}
                </ol>
                {d.waitingWith.length > 0 && (
                  <p className="siteNote">
                    <Clock3 size={15} aria-hidden="true" /> {t("With")} {d.waitingWith.join(", ")}
                  </p>
                )}
              </DeskSection>
            </section>
            {d.lesson && d.state === "CLOSED" && (
              <p className="siteCard siteNote">
                <BookOpen size={15} aria-hidden="true" /> {t("The lesson stands in the list of lessons for every site")}
              </p>
            )}
          </div>
        </div>
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {doing && (
        <IncidentForm
          {...{ actor, d, t }}
          {...doing}
          close={() => act(null)}
          done={() => {
            act(null);
            refresh();
          }}
        />
      )}
    </>
  );
}
