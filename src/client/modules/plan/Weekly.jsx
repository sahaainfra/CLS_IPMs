import { QueryLine } from "./QueryLine";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { usePlanText } from "./text";
import { Report } from "../updates/Dashboard";
import { lazy, Suspense, useState, useEffect } from "react";
import { Sheet, RecordFiles } from "../../platform/workdesk/RecordFiles";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { day } from "./home/homeConfig";
import { useServerData } from "../../platform/shell/useNavigation";
import {
  enqueue,
  discard,
  ownerKey,
  pendingFiles,
  syncItem,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";

// The part of Safety comes with the activity that is opened.
const WorkSafety = lazy(() => import("../hse/WorkSafety").then((m) => ({ default: m.WorkSafety })));
export function Board({ g, t, run, go, Constraints, actor, hasPath }) {
  const [week, choose] = useState(g.weeks[0]),
    [only, filter] = useState(false),
    [id, view] = useState("");
  const selected = g.rows.find((a) => a.id === id);
  const phone = usePhone();
  if (!g.weeks.length) return <p>{t("No approved schedule")}</p>;
  const actions = g.make && [
    <button key="save" onClick={() => run("lookahead/save", {})}>
      {t("Save look-ahead")}
    </button>,
    <button
      key="make"
      className="primary"
      onClick={async () => {
        if (await run("weekly/create", {}))
          go("/plan/weekly", "All", "", g.project);
      }}
    >
      {t("Make weekly plan")}
    </button>,
  ];
  return (
    <>
      <div className="planTools">
        <select
          className="phoneOnly"
          aria-label={t("Week of")}
          value={week}
          onChange={(e) => choose(e.target.value)}
        >
          {g.weeks.map((w) => (
            <option key={w} value={w}>
              {day(w)}
            </option>
          ))}
        </select>
        <button aria-pressed={only} onClick={() => filter(!only)}>
          {t("Only not ready")}
        </button>
        <span className="planCount">
          {g.rows.length} {t("activities ·")}{" "}
          {g.rows.filter((a) => a.ready).length} {t("Ready")}
        </span>
        {!phone && actions}
      </div>
      <div data-no-cards="" className="weekBoard">
        {g.weeks.map((w) => {
          const items = g.rows.filter(
            (a) => a.week === w && (!only || !a.ready),
          );
          return (
            <section
              className={"panel" + (w === week ? "" : " otherWeek")}
              key={w}
            >
              <h3 className="groupTitle">
                {day(w)} · {items.length}
              </h3>
              {items.map((r) => (
                <WorkRow
                  key={r.id}
                  className="planTask"
                  onClick={() => view(r.id)}
                  row={{
                    title: r.title,
                    meta: [r.code, r.crew].join(" · "),
                    status: r.ready ? "goodPlan" : "gateWord",
                    label: t(r.label),
                    offset: null,
                  }}
                />
              ))}
            </section>
          );
        })}
      </div>
      {g.queries?.length > 0 && (
        <section className="panel padBox planQueries">
          <h3 className="groupTitle">{t("Technical queries that hold work")}</h3>
          {g.queries.map((c) => (
            <article key={c.id}>
              <p>
                {[c.query.location ?? c.query.wbsCode, c.query.question]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <QueryLine query={c.query} t={t} />
            </article>
          ))}
        </section>
      )}
      {g.saved.length > 0 && (
        <details>
          <summary>
            {t("Saved look-aheads ·")} {g.saved.length}
          </summary>
          {g.saved.map((r) => (
            <details key={r.id}>
              <summary>
                {day(r.created)} {t("· Week of")} {day(r.week)} ·{" "}
                {r.snapshot.length} {t("activities")}
              </summary>
              {r.snapshot.map((a) => (
                <p key={a.id}>
                  {day(a.week)} · {a.code} · {a.title} · {t(a.label)}
                </p>
              ))}
            </details>
          ))}
        </details>
      )}
      {phone && actions && <PhoneActionBar t={t}>{actions}</PhoneActionBar>}
      {selected && (
        <Sheet label={selected.title} close={() => view("")}>
          <div className="stack">
            <span>
              {selected.code} · {t(selected.label)}
            </span>
            <Constraints
              g={{ ...g, rows: selected.constraints, options: [selected] }}
              actor={actor}
              expanded
              {...{ t, run }}
            />
            {hasPath("/hse/hira") && (
              <Suspense fallback={<p>{t("Loading")}</p>}>
                <WorkSafety {...{ actor, go }} projectId={g.project} activityId={selected.id} />
              </Suspense>
            )}
            <button onClick={() => view("")}>{t("Close")}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
function Trends({ g, actor }) {
  const t = usePlanText();
  const { data } = useServerData(true, "plan/ppc", g.project, { weeks: "8" });
  const weeks = data?.rows || g.stats;
  if (!weeks.length) return <p>{t("No closed weeks")}</p>;
  return (
    <div className="stack">
      <Report
        title={t("Weekly PPC")}
        reportKey="plan-ppc"
        project={g.project}
        at={day(weeks[0].week)}
        lang={actor.language}
        filters="Completion by crew and reasons for misses"
        rows={weeks.map((w) => [
          day(w.week) + " · " + w.ppc + "%",
          w.done +
            "/" +
            w.total +
            " · " +
            w.crew.map((c) => c.crew + " " + c.ppc + "%").join(", ") +
            " · " +
            Object.entries(w.misses)
              .map(([reason, n]) => reason + " " + n)
              .join(", "),
        ])}
      />
      {weeks.map((w) => (
        <article className="panel padBox" key={w.week}>
          <b>
            {t("Week of")} {day(w.week)} {t("· PPC")} {w.ppc}% · {w.done}{" "}
            {t("of")} {w.total}
          </b>
          <progress value={w.ppc} max={100} />
          <div className="fieldGrid">
            <div className="stack">
              <h3>{t("Reasons for misses")}</h3>
              {Object.entries(w.misses).map(([k, n]) => (
                <span key={k} className="planBarRow">
                  <span>{t(k)}</span>
                  <b>{String(n)}</b>
                  <progress value={Number(n)} max={w.total - w.done} />
                </span>
              ))}
            </div>
            <div className="stack">
              <h3>{t("By crew")}</h3>
              {w.crew.map((r) => (
                <span key={r.crew} className="planBarRow">
                  <span>{r.crew}</span>
                  <b>
                    {r.ppc}% · {r.done}/{r.total}
                  </b>
                  <progress value={r.ppc} max="100" />
                </span>
              ))}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
function Record({ g, actor, row, retry, t, history, children }) {
  const { week, closed } = row.payload;
  const end = new Date(Date.parse(week) + 6 * 86400000)
    .toISOString()
    .slice(0, 10);
  const [changes, update] = useState({}),
    [photo, show] = useState(""),
    [busy, set] = useState(false),
    [message, say] = useState(""),
    [queue, pending] = useState([]),
    [date, pick] = useState(
      g.today < week ? week : g.today > end ? end : g.today,
    ),
    [daily, only] = useState(false);
  const editable = g.record && row.state === "APPROVED" && !closed;
  useEffect(() => {
    let active = true;
    const read = () =>
      pendingFiles(actor).then((items) => {
        if (active) pending(items.filter((item) => item.weekly?.id === row.id));
      });
    read();
    window.addEventListener("cls-file-queue", read);
    window.addEventListener("cls-files-synced", retry);
    return () => {
      active = false;
      window.removeEventListener("cls-file-queue", read);
      window.removeEventListener("cls-files-synced", retry);
    };
  }, [row.id, actor, retry]);
  function change(l, values) {
    say("");
    update((old) => ({
      ...old,
      [l.id]: { id: l.id, version: l.version, ...old[l.id], ...values },
    }));
  }
  async function save() {
    const tasks = Object.values(changes);
    if (
      tasks.some(
        (c) =>
          c.percent !== 100 &&
          (!c.reason ||
            c.percent < 0 ||
            c.percent >= 100 ||
            !Number.isInteger(c.percent)),
      )
    )
      return say("Enter a percentage and a reason for every unfinished task");
    const item = {
      owner: ownerKey(actor),
      key: crypto.randomUUID(),
      weekly: { projectId: g.project, id: row.id, day: date, tasks },
    };
    set(true);
    try {
      await enqueue(item);
      const result = await syncItem(item, sendFile);
      update({});
      say(result.queued ? "Waiting to send" : "Saved");
    } catch (err) {
      say(err.message);
    } finally {
      set(false);
    }
  }
  const count = Object.keys(changes).length;
  const tasks = row.lines.filter((l) => !daily || l.planned_on === date);
  const crews = [...new Set(tasks.map((l) => l.crew))];
  const render = (l) => {
    const v = changes[l.id],
      pct = v?.percent ?? l.percent,
      reason = v?.reason ?? l.miss;
    const waiting = queue.some((i) =>
      i.weekly.tasks.some((c) => c.id === l.id),
    );
    return (
      <article key={l.id} className="promise">
        <span>
          <strong>{l.title}</strong>
          <small>
            {l.code} · {day(l.planned_on)}
          </small>
        </span>
        {editable && !waiting ? (
          <>
            <div className="outcomes">
              {["Done", "Part done", "Not done"].map((k, i) => (
                <button
                  key={k}
                  aria-pressed={
                    i === 0
                      ? pct === 100
                      : i === 1
                        ? pct > 0 && pct < 100
                        : pct === 0
                  }
                  onClick={() =>
                    change(l, {
                      percent: [100, pct > 0 && pct < 100 ? pct : 50, 0][i],
                      reason: i ? reason : null,
                    })
                  }
                >
                  {t(k)}
                </button>
              ))}
            </div>
            {pct != null && pct !== 100 && (
              <>
                {(pct > 0 || Number.isNaN(pct)) && (
                  <label>
                    {t("Part done %")}
                    <input
                      type="number"
                      min="1"
                      max="99"
                      value={Number.isNaN(pct) ? "" : pct}
                      onChange={(e) =>
                        change(l, {
                          percent: e.target.value
                            ? Number(e.target.value)
                            : NaN,
                        })
                      }
                    />
                  </label>
                )}
                <DeskTabs>
                  {g.reasons.map((r) => (
                    <button
                      aria-pressed={reason === r}
                      key={r}
                      onClick={() => change(l, { reason: r, percent: pct })}
                    >
                      {t(r)}
                    </button>
                  ))}
                </DeskTabs>
              </>
            )}
          </>
        ) : (
          <span>
            {t(waiting ? "Waiting to send" : l.label)}
            {pct != null ? " · " + pct + "%" : ""} {t(reason)}
          </span>
        )}
        {actor.permissions.includes("core.file.view") && (
          <button onClick={() => show(l.id)}>{t("Photo")}</button>
        )}
      </article>
    );
  };
  return (
    <>
      <div className="planTools weekTools">
        {history}
        <input
          type="date"
          aria-label={t("Record date")}
          value={date}
          min={week}
          max={end}
          onChange={(e) => pick(e.target.value)}
        />
        <button aria-pressed={daily} onClick={() => only(!daily)}>
          {t("Daily plan")}
        </button>
        <span className="status">{t(row.label)}</span>
        <span className="planCount">
          {row.payload.owner} · {tasks.length} {t("tasks")}
        </span>
        {children}
      </div>
      {queue.map((item) => (
        <div className="chips" key={item.key}>
          {t(
            item.blocked
              ? "Record changed. Review before retrying."
              : "Waiting to send",
          )}
          <button
            onClick={() =>
              syncItem(item, sendFile).catch((e) => say(e.message))
            }
          >
            {t("Retry")}
          </button>
          <button onClick={() => discard(item)}>{t("Discard")}</button>
        </div>
      ))}
      {crews.map((crew) => (
        <section key={crew} className="panel">
          <h3 className="groupTitle">{crew}</h3>
          <div className="taskGrid">
            {tasks.filter((l) => l.crew === crew).map(render)}
          </div>
        </section>
      ))}
      {photo && (
        <Sheet label={t("Task photos")} close={() => show("")}>
          <RecordFiles
            {...{
              actor,
              projectId: g.project,
              entityType: "plan_commitments",
              entityId: photo,
              canAttach:
                editable ||
                (!!row.lines.find((l) => l.id === photo && l.done) && g.record),
              kind: "PROGRESS",
              addLabel: t("Photo"),
              language: actor.language,
            }}
          />
          <button onClick={() => show("")}>{t("Close")}</button>
        </Sheet>
      )}
      {editable && (count > 0 || message) && (
        <div className="savePlan chips">
          {message && <span role="status">{t(message)}</span>}
          <button
            className="primary"
            disabled={busy || !date || !count}
            onClick={save}
          >
            {t("Save")}
            {count ? " · " + count : ""}
          </button>
        </div>
      )}
    </>
  );
}
export function Weekly({ g, run, t, actor, retry, Protocol, trend }) {
  const [id, pick] = useState("");
  const row = g.rows.find((r) => r.id === id) || g.rows[0];
  if (!row)
    return (
      <p>{t("Make a weekly plan from ready activities in the look-ahead.")}</p>
    );
  const ref = { id: row.id, version: row.version };
  return (
    <>
      {trend ? (
        <Trends g={g} actor={actor} />
      ) : (
        <>
          <Record
            key={row.id}
            {...{ row, actor, retry, t, g }}
            history={
              <select
                aria-label={t("Plan history")}
                value={row.id}
                onChange={(e) => pick(e.target.value)}
              >
                {g.rows.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.reference} · {day(r.payload.week)}
                  </option>
                ))}
              </select>
            }
          >
            {row.maker &&
              g.manage &&
              ["DRAFT", "RETURNED"].includes(row.state) && (
                <button onClick={() => run("weekly/submit", ref)}>
                  {t("Send for approval")}
                </button>
              )}
            {g.manage &&
              !row.payload.closed &&
              row.state === "APPROVED" &&
              row.lines.every((l) => l.done || l.miss) && (
                <button onClick={() => run("weekly/close", ref)}>
                  {t("Close week")}
                </button>
              )}
          </Record>
          <details className="panel padBox">
            <summary>
              {t("Approvals")} {t("· Files ·")} {t("Print")}
            </summary>
            <Report
              title={"Weekly work · " + row.reference}
              reportKey="plan-weekly"
              source={{
                query: { weeklyId: row.id, version: row.version },
                ...(row.state === "APPROVED"
                  ? { docType: "PLAN_WEEKLY", docId: row.id }
                  : {}),
              }}
              project={g.project}
              at={day(row.payload.week)}
              lang={actor.language}
              filters="Task and outcome"
              rows={row.lines.map((l) => [
                l.code + " · " + l.title,
                l.crew +
                  " · " +
                  day(l.planned_on) +
                  " · " +
                  l.label +
                  (l.percent != null ? " " + l.percent + "%" : "") +
                  (l.miss ? " · " + l.miss : ""),
              ])}
            />

            <Protocol {...{ row, actor, retry }} />
            {actor.permissions.includes("core.file.view") && (
              <RecordFiles
                actor={actor}
                projectId={g.project}
                entityType="plan_documents"
                entityId={row.id}
                language={actor.language}
              />
            )}
          </details>
        </>
      )}
    </>
  );
}
