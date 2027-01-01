// The QC portal: the day of the Quality team in one place, in the order of the walk.
// Each row opens its own page; nothing is decided here.
import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  ClipboardCheck,
  FlaskConical,
  ListChecks,
  PackageCheck,
  Route,
  ScanLine,
  Signature,
  UserCheck,
  Wrench,
} from "lucide-react";
import { pointTypes } from "../../../shared/qa";
import { equipmentKinds, testAlerts } from "../../../shared/qaTests";
import { api } from "../../platform/api/client";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { SiteQueue } from "../site/deskParts";
import { clock, Facts, LinkButton, moment, quantity, registerPath, shortDay, StateWord, timeLeft } from "./rfiParts";
import { percent } from "./testParts";
import { qaText } from "./words";
import "./qaTests.css";
import "./portal.css";
export const portalPath = "/qa/portal";
const scanPath = "/field/scan";
const tiles = [
  ["inspect", "To inspect today", "INSPECT"],
  ["pours", "Pours waiting", "CHECK"],
  ["cubes", "Cubes to test", null],
  ["ncrs", "NCRs to verify", "NCR"],
];
const buttons = { Inspect: "Inspect", Check: "Check", Test: "Test", Cubes: "Cubes" };
const testWords = (r, t) =>
  [r.ageDays ? `${t("Cubes")} ${r.ageDays} ${t("days")}` : t(r.title ?? "Test"), r.grade].filter(Boolean).join(" · ");
const titleOf = (r, t) =>
  r.kind === "TEST" ? testWords(r, t) : r.kind === "CHECK" ? t("Check before the pour") : r.title;
// "After RFI-0144" for a check that waits for it, the day for a test.
const whenOf = (r, t) =>
  r.at ? clock(r.at) : r.after ? t("After") + " " + r.after : r.on ? shortDay(r.on) : null;
const factsOf = (r, t) =>
  [
    r.by && t("Raised by") + " " + r.by,
    r.minutesPast !== null && r.minutesPast !== undefined && timeLeft(r.minutesPast, t),
    r.sets && `${r.sets} ${t("sets")}`,
    r.cubeSets && r.cubeSets.planned > 0 && `${t("Cube sets")} ${r.cubeSets.taken} / ${r.cubeSets.planned}`,
    r.partial && `${t("Cleared elements")} ${r.partial.cleared} / ${r.partial.of}`,
    r.photos > 0 && `${t("Photos")} ${r.photos}`,
    r.witness && t("The client's consultant signs"),
    r.with?.length > 0 && t("With") + " " + r.with.join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
const wordOf = (r) =>
  r.alert ? testAlerts[r.alert] : r.partial ? "Partly cleared" : (r.stateWord ?? "");
const toneOf = (r) => (r.late ? "bad" : undefined);
function Row({ r, go, project, move, first, last, t }) {
  const open = r.link ?? r.record;
  return (
    <li className="portalRow" data-row={r.reference ?? r.key} data-kind={r.kind}>
      <span className="portalTime">
        {whenOf(r, t)}
        {r.samePlace && <small>{t("Same place")}</small>}
      </span>
      <button
        type="button"
        className="workRow sitePick deskRow"
        disabled={!r.record}
        onClick={() => go(r.record.path, "All", r.record.id, project)}
      >
        <span>
          <small>
            {[r.reference, r.place].filter(Boolean).join(" · ")}
          </small>
          <b>{titleOf(r, t)}</b>
          <small>{factsOf(r, t)}</small>
        </span>
      </button>
      <span className="portalEnd">
        {wordOf(r) && <StateWord state={r.state} late={toneOf(r) === "bad"} word={wordOf(r)} t={t} />}
        {move ? (
          <span className="portalMove">
            <button type="button" aria-label={t("Move up") + " " + (r.reference ?? titleOf(r, t))} disabled={first} onClick={() => move(-1)}>
              <ArrowUp size={16} aria-hidden="true" />
            </button>
            <button type="button" aria-label={t("Move down") + " " + (r.reference ?? titleOf(r, t))} disabled={last} onClick={() => move(1)}>
              <ArrowDown size={16} aria-hidden="true" />
            </button>
          </span>
        ) : (
          r.action &&
          open && (
            <button type="button" className="siteView" onClick={() => go(open.path, "All", open.id, project)}>
              {t(buttons[r.action])}
            </button>
          )
        )}
      </span>
    </li>
  );
}
function Today({ d, kind, show, go, order, setOrder, save, t }) {
  const rows = order
      ? order.map((k) => d.today.find((r) => r.key === k)).filter(Boolean)
      : d.today.filter((r) => !kind || r.kind === kind),
    move = (i) => (by) => {
      const next = rows.map((r) => r.key);
      [next[i], next[i + by]] = [next[i + by], next[i]];
      setOrder(next);
    };
  return (
    <section className="siteCard" data-today={d.today.length}>
      <DeskSection
        title={d.isToday ? t("Today") : shortDay(d.day)}
        icon={Route}
        count={d.today.length}
        summary={d.ownOrder ? t("My order") : t("By time and place")}
      >
        {!rows.length && (
          <p className="siteNote" role="status">
            {t(kind ? "Nothing of this kind today" : "Nothing waits for Quality today")}
          </p>
        )}
        {kind && !order && (
          <p className="siteNote">
            <LinkButton onClick={() => show(null)}>{t("Show the whole day")}</LinkButton>
          </p>
        )}
        <ul className="siteRows portalRows">
          {rows.map((r, i) => (
            <Row
              key={r.key}
              {...{ r, go, t }}
              project={d.projectId}
              move={order ? move(i) : null}
              first={!i}
              last={i === rows.length - 1}
            />
          ))}
        </ul>
        {order && (
          <div className="siteActs">
            <button type="button" onClick={() => setOrder(null)}>
              {t("Close")}
            </button>
            {d.ownOrder && (
              <button type="button" onClick={() => save([])}>
                {t("By time and place")}
              </button>
            )}
            <button type="button" className="primary" onClick={() => save(order)}>
              {t("Save the order")}
            </button>
          </div>
        )}
      </DeskSection>
    </section>
  );
}
// Small lists beside the day: a line above, the name, a line under it, and a word.
function Line({ top, name, under, word = null, late = false, link, go, project, id, t }) {
  return (
    <li data-line={id}>
      <button
        type="button"
        className="workRow sitePick deskRow"
        disabled={!link}
        onClick={() => go(link.path, "All", link.id, project)}
      >
        <span>
          <small>{top}</small>
          <b>{name}</b>
          {under && <small>{under}</small>}
        </span>
        {word && <StateWord word={word} late={late} t={t} />}
      </button>
    </li>
  );
}
function Coming({ d, go, t }) {
  const rows = [
    ...d.coming.points.map((p) => ({
      on: p.on,
      id: p.reference ?? p.title,
      top: [shortDay(p.on), p.reference, p.at && clock(p.at), p.place].filter(Boolean).join(" · "),
      name: p.title,
      under: [t(pointTypes[p.pointType]), p.witness && t("The client's consultant signs")].filter(Boolean).join(" · "),
      word: p.reference ? null : "Not asked yet",
      link: p.link,
    })),
    ...d.coming.pours.map((p) => ({
      on: p.on,
      id: p.reference,
      top: [shortDay(p.on), clock(p.plannedAt), p.reference].join(" · "),
      name: p.title,
      under: [t("Pour"), p.grade, quantity(p.volumeMilli, "m³"), ...p.holds.map((h) => [t(h.what), h.request].filter(Boolean).join(" "))].join(" · "),
      word: p.stateWord,
      link: p.record,
    })),
    ...d.coming.tests.map((x) => ({
      on: x.on,
      id: "test-" + x.reference,
      top: [shortDay(x.on), x.reference].filter(Boolean).join(" · "),
      name: testWords(x, t),
      under: [x.sets > 1 || x.ageDays ? `${x.sets} ${t("sets")}` : null, x.place, x.with.length && t("With") + " " + x.with.join(", ")]
        .filter(Boolean)
        .join(" · "),
      word: null,
      link: x.record,
    })),
  ].sort((a, b) => a.on.localeCompare(b.on));
  return (
    <section className="siteCard" data-coming={rows.length}>
      <DeskSection title={t("Coming")} icon={CalendarDays} count={rows.length}>
        {rows.length ? (
          <ul className="siteRows">
            {rows.map((r, i) => (
              <Line key={r.id + i} {...r} {...{ go, t }} project={d.projectId} />
            ))}
          </ul>
        ) : (
          <p className="siteNote">{t("Nothing planned in the next days")}</p>
        )}
      </DeskSection>
    </section>
  );
}
function Materials({ m, go, project, t }) {
  const rows = [...m.held.rows.map((r) => [r, true]), ...m.noReport.rows.map((r) => [r, false])];
  return (
    <section className="siteCard" data-held={m.held.total} data-no-report={m.noReport.total}>
      <DeskSection title={t("Materials on quality hold")} icon={PackageCheck} count={m.held.total}>
        {!m.held.total && <p className="siteNote">{t("No material waits for its release")}</p>}
        {rows.length > 0 && (
          <ul className="siteRows">
            {rows.map(([r, held]) => (
              <Line
                key={r.id}
                id={r.lot ?? r.grn}
                top={[r.lot, r.grn, shortDay(r.receivedOn)].filter(Boolean).join(" · ")}
                name={r.item}
                under={[
                  quantity(r.quantityMilli, r.unit),
                  r.testsAsked > 0 && `${t("Tests")} ${r.testsDone} / ${r.testsAsked}`,
                  r.dueOn && t("Test due") + " " + shortDay(r.dueOn),
                ]
                  .filter(Boolean)
                  .join(" · ")}
                word={held ? "On hold" : "No test report"}
                late={held}
                link={r.link}
                {...{ go, project, t }}
              />
            ))}
          </ul>
        )}
        {m.noReport.total > m.noReport.rows.length && (
          <p className="siteNote">
            {t("No test report")}: {m.noReport.total}
          </p>
        )}
      </DeskSection>
    </section>
  );
}
// How far the inspections of each activity are, element by element. Cleared is no
// finished work and no measurement.
function Activities({ d, go, t }) {
  if (!d.activities.length) return null;
  return (
    <section className="siteCard" data-activities={d.activities.length}>
      <DeskSection title={t("Open work of each activity")} icon={ListChecks} count={d.activities.length}>
        {d.activities.map((a) => (
          <div className="portalActivity" key={a.key} data-activity={a.location}>
            <b>{a.location}</b>
            <small>{[a.wbsCode, a.activity?.title ?? a.wbsName].filter(Boolean).join(" · ")}</small>
            <p className="rfiCounts">
              {[
                ["Cleared", a.cleared + " / " + a.required],
                ["Waiting", a.waiting + a.inspecting],
                ["Rejected", a.rejected],
                ["Overdue", a.overdue],
                ["Not asked yet", a.unasked],
              ]
                .filter(([, v]) => v)
                .map(([label, v]) => (
                  <span key={label} data-count={label}>
                    {t(label)} <b>{v}</b>
                  </span>
                ))}
            </p>
            <div className="siteButtons">
              {a.requests.map((r) => (
                <LinkButton key={r.id} onClick={() => go(registerPath, "All", r.id, d.projectId)}>
                  {r.reference}
                </LinkButton>
              ))}
            </div>
          </div>
        ))}
      </DeskSection>
    </section>
  );
}
function Month({ m, t }) {
  return (
    <section className="siteCard" data-month={m.month}>
      <DeskSection title={t(m.own ? "My month" : "The month of the project")} icon={ClipboardCheck}>
        <Facts
          rows={[
            [t("RFIs decided"), m.decided],
            [t("Passed the first time"), m.passBp === null ? "—" : percent(m.passBp)],
            [t("Average time of the decision"), m.averageMinutes === null ? "—" : timeLeft(m.averageMinutes, t)],
            [t("NCRs raised"), m.ncrsRaised],
            [t("NCRs closed"), m.ncrsClosed],
          ]}
        />
      </DeskSection>
    </section>
  );
}
function Handovers({ d, busy, end, t }) {
  if (!d.handovers.length) return null;
  return (
    <section className="siteCard" data-handovers={d.handovers.length}>
      <DeskSection title={t("Inspections handed over")} icon={UserCheck} count={d.handovers.length}>
        <ul className="siteChanges">
          {d.handovers.map((h) => (
            <li key={h.id}>
              <span>
                <b>
                  {h.from} → {h.to}
                </b>
                <small>
                  {shortDay(h.fromOn)} – {shortDay(h.toOn)} · {h.reason}
                </small>
              </span>
              {h.canEnd && (
                <button type="button" className="siteView" disabled={busy} onClick={() => end(h)}>
                  {t("Take back")}
                </button>
              )}
            </li>
          ))}
        </ul>
      </DeskSection>
    </section>
  );
}
function HandOverForm({ d, close, done, t }) {
  const [f, set] = useState({ toUserId: d.people.length === 1 ? d.people[0].id : "", from: d.day, to: d.day, reason: "" }),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    put = (k) => (e) => set({ ...f, [k]: e.target.value });
  async function send(e) {
    e.preventDefault();
    lock(true);
    fail("");
    try {
      await api("qa/portal/handover", { method: "POST", body: { projectId: d.projectId, ...f } });
      done();
    } catch (x) {
      fail(x.message);
      lock(false);
    }
  }
  return (
    <Overlay title={t("Hand over")} close={close} t={t}>
      <form className="siteForm" onSubmit={send}>
        <label>
          {t("Quality Engineer")}
          <select required value={f.toUserId} onChange={put("toUserId")}>
            <option value="" disabled>
              {t("Choose")}
            </option>
            {d.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {!d.people.length && <small>{t("No other Quality Engineer on this project")}</small>}
        </label>
        <div className="sitePair">
          <label>
            {t("From")}
            <input type="date" required min={d.day} value={f.from} onChange={put("from")} />
          </label>
          <label>
            {t("To")}
            <input type="date" required min={f.from || d.day} value={f.to} onChange={put("to")} />
          </label>
        </div>
        <label>
          {t("Reason")}
          <textarea rows={2} required maxLength={300} value={f.reason} onChange={put("reason")} />
        </label>
        <p className="siteNote">{t("Your inspections of these days are open to this person too. Who starts one answers the checklist alone.")}</p>
        {error && <p role="alert">{t(error)}</p>}
        <div className="siteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy || !d.people.length}>
            {t("Hand over")}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
export default function Portal({ actor, go, scope, hasPath }) {
  const t = qaText(actor.language),
    phone = usePhone(),
    [version, bump] = useState(0),
    [picked, pick] = useState(""),
    [kind, show] = useState(null),
    [order, setOrder] = useState(null),
    [giving, give] = useState(false),
    [failed, fail] = useState(""),
    [busy, lock] = useState(false),
    project = picked || (scope && scope !== "all" ? scope : "all"),
    refresh = () => bump((n) => n + 1),
    { data: d, error } = useServerData(true, portalPath.slice(1), "", { projectId: project }, String(version), true);
  // The day moves on while the page is open, and entries of the phone arrive.
  useEffect(() => {
    const timer = setInterval(refresh, 60000);
    window.addEventListener("cls-files-synced", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("cls-files-synced", refresh);
    };
  }, []);
  async function call(path, method, body) {
    lock(true);
    fail("");
    try {
      await api(path, { method, body });
      setOrder(null);
      refresh();
    } catch (e) {
      fail(e.message);
    }
    lock(false);
  }
  const next = d?.today.find((r) => r.kind === "INSPECT" && r.action && r.link),
    scan = hasPath(scanPath) && (
      <button key="scan" type="button" onClick={() => go(scanPath)}>
        <ScanLine size={16} aria-hidden="true" />
        {t("Scan")}
      </button>
    ),
    inspect = next && (
      <button key="next" type="button" className="primary" onClick={() => go(next.link.path, "All", next.link.id, d.projectId)}>
        <ClipboardCheck size={16} aria-hidden="true" />
        {t("Inspect next")}
      </button>
    ),
    more = d && [
      d.today.length > 1 && (
        <button key="order" type="button" onClick={() => setOrder(d.today.map((r) => r.key))}>
          <Route size={16} aria-hidden="true" />
          {t("Change the order")}
        </button>
      ),
      d.canHandOver && (
        <button key="give" type="button" onClick={() => give(true)}>
          <UserCheck size={16} aria-hidden="true" />
          {t("Hand over")}
        </button>
      ),
    ].filter(Boolean);
  return (
    <div className="sitePage qaTests portalPage">
      <PageHeader
        title={t("QC portal")}
        parent={t("Quality")}
        glyph={<ClipboardCheck />}
        t={t}
        back={() => go("/home", "All", "", scope)}
        detail={d && <p className="summary">{[d.person, d.project, shortDay(d.day)].join(" · ")}</p>}
        project={
          d?.projects.length > 1 &&
          (!scope || scope === "all") && (
            <select aria-label={t("Project")} className="portalProject" value={d.projectId} onChange={(e) => pick(e.target.value)}>
              {d.projects.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          )
        }
        primary={phone ? null : inspect || null}
        more={more}
      />
      <SiteQueue actor={actor} project={project} />
      {failed && <p role="alert">{t(failed)}</p>}
      {!d ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <div className="stats qaCounts" role="group" aria-label={t("Today")}>
            {tiles.map(([key, label, only]) => {
              const v = d.tiles[key];
              return (
                <button
                  key={key}
                  type="button"
                  data-tile={key}
                  disabled={v === null}
                  aria-pressed={only ? kind === only : undefined}
                  onClick={() => (only ? show(kind === only ? null : only) : go("/qa/test-tracker", "All", "", d.projectId))}
                >
                  <span>{t(label)}</span>
                  <strong>{v === null ? "—" : key === "cubes" ? v.sets : v}</strong>
                  {key === "cubes" && v?.on && <small>{shortDay(v.on)}</small>}
                </button>
              );
            })}
          </div>
          <div className="siteScroll rfiGrid">
            <div className="siteList">
              <Today
                {...{ d, kind, show, go, order, setOrder, t }}
                save={(rows) => call("qa/portal/order", "PUT", { projectId: d.projectId, date: d.day, rows })}
              />
              {d.witness.length > 0 && (
                <section className="siteCard" data-witness={d.witness.length}>
                  <DeskSection title={t("Waiting for the client's witness")} icon={Signature} count={d.witness.length}>
                    <ul className="siteRows">
                      {d.witness.map((r) => (
                        <Line
                          key={r.id}
                          id={r.reference}
                          top={r.reference + " · " + r.place}
                          name={r.title}
                          under={r.decidedAt && t("Decided") + " " + moment(r.decidedAt)}
                          link={r.record}
                          {...{ go, t }}
                          project={d.projectId}
                        />
                      ))}
                    </ul>
                  </DeskSection>
                </section>
              )}
              {d.done.length > 0 && (
                <section className="siteCard" data-done={d.done.length}>
                  <DeskSection title={t("Decided today")} icon={Check} count={d.done.length}>
                    <ul className="siteRows">
                      {d.done.map((r) => (
                        <Line
                          key={r.id}
                          id={r.reference}
                          top={r.reference + " · " + r.place}
                          name={r.title}
                          under={[
                            moment(r.decidedAt),
                            r.partial && `${t("Cleared elements")} ${r.partial.cleared} / ${r.partial.of}`,
                            r.finalizedAt && t("Finalized") + " " + moment(r.finalizedAt),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                          word={r.partial ? "Partly cleared" : r.stateWord}
                          late={r.state === "REJECTED"}
                          link={r.record}
                          {...{ go, t }}
                          project={d.projectId}
                        />
                      ))}
                    </ul>
                  </DeskSection>
                </section>
              )}
              <Activities {...{ d, go, t }} />
            </div>
            <div className="siteList">
              <Handovers {...{ d, busy, t }} end={(h) => call(`qa/portal/handover/${h.id}/end`, "POST", {})} />
              <Coming {...{ d, go, t }} />
              {d.materials && <Materials m={d.materials} project={d.projectId} {...{ go, t }} />}
              {d.equipment.length > 0 && (
                <section className="siteCard" data-equipment={d.equipment.length}>
                  <DeskSection title={t("Calibration due")} icon={Wrench} count={d.equipment.length}>
                    <ul className="siteRows">
                      {d.equipment.map((e) => (
                        <Line
                          key={e.id}
                          id={e.reference}
                          top={e.reference}
                          name={t(equipmentKinds[e.kind])}
                          under={t("Valid to") + " " + shortDay(e.validTo)}
                          word={e.word}
                          late={e.word === "Calibration ran out"}
                          link={null}
                          project={d.projectId}
                          {...{ go, t }}
                        />
                      ))}
                    </ul>
                  </DeskSection>
                </section>
              )}
              {d.month && <Month m={d.month} t={t} />}
              {d.coming.tests.length > 0 && !phone && hasPath("/qa/test-tracker") && (
                <div className="siteButtons">
                  <button type="button" className="siteView" onClick={() => go("/qa/test-tracker", "All", "", d.projectId)}>
                    <FlaskConical size={15} aria-hidden="true" />
                    {t("All tests")}
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
      {giving && d && (
        <HandOverForm
          {...{ d, t }}
          close={() => give(false)}
          done={() => {
            give(false);
            refresh();
          }}
        />
      )}
      {phone && (scan || inspect) && (
        <PhoneActionBar t={t}>
          {scan || null}
          {inspect || null}
        </PhoneActionBar>
      )}
    </div>
  );
}
