import { Report } from "../updates/Dashboard";
import { useState, useEffect } from "react";
import { Sheet, RecordFiles } from "../../platform/workdesk/RecordFiles";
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

export function Board({ g, t, run, go, Constraints, actor }) {
  const [week, choose] = useState(g.weeks[0]),
    [only, filter] = useState(false),
    [id, view] = useState("");
  const selected = g.rows.find((a) => a.id === id);
  if (!g.weeks.length) return <p>No approved schedule</p>;
  return (
    <>
      <div className="chips">
        <strong>
          {g.rows.length} activities · {g.rows.filter((a) => a.ready).length}{" "}
          Ready
        </strong>
        <button aria-pressed={only} onClick={() => filter(!only)}>
          {t("Only not ready")}
        </button>
        {g.make && (
          <>
            <button onClick={() => run("lookahead/save", {})}>
              Save look-ahead
            </button>
            <button
              className="primary"
              onClick={async () => {
                if (await run("weekly/create", {}))
                  go("/plan/weekly", "All", "", g.project);
              }}
            >
              {t("Make weekly plan")}
            </button>
          </>
        )}
      </div>
      {g.saved.length > 0 && (
        <details>
          <summary>Saved look-aheads · {g.saved.length}</summary>
          {g.saved.map((r) => (
            <details key={r.id}>
              <summary>
                {day(r.created)} · Week of {day(r.week)} · {r.snapshot.length}{" "}
                activities
              </summary>
              {r.snapshot.map((a) => (
                <p key={a.id}>
                  {day(a.week)} · {a.code} · {a.title} · {a.label}
                </p>
              ))}
            </details>
          ))}
        </details>
      )}
      <label className="phonePage">
        Week of
        <select value={week} onChange={(e) => choose(e.target.value)}>
          {g.weeks.map((w) => (
            <option key={w} value={w}>
              {day(w)}
            </option>
          ))}
        </select>
      </label>
      <div data-no-cards="" className="weekBoard">
        {g.weeks.map((w) => {
          const items = g.rows.filter(
            (a) => a.week === w && (!only || !a.ready),
          );
          return (
            <section
              className={"stack" + (w === week ? "" : " otherWeek")}
              key={w}
            >
              <h3>
                {day(w)} · {items.length}
              </h3>
              {items.map((r) => (
                <button
                  key={r.id}
                  className="planTask"
                  onClick={() => view(r.id)}
                >
                  <span>
                    <small>{r.code} · {r.crew}</small>
                    <strong>{r.title}</strong>
                  </span>
                  <b className={r.ready ? "goodPlan" : "gateWord"}>{r.label}</b>
                </button>
              ))}
            </section>
          );
        })}
      </div>
      {selected && (
        <Sheet label={selected.title} close={() => view("")}>
          <div className="stack">
            <span>
              {selected.code} · {selected.label}
            </span>
            <Constraints
              g={{ ...g, rows: selected.constraints, options: [selected] }}
              actor={actor}
              {...{ t, run }}
            />
            <button onClick={() => view("")}>Close</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
function Trends({ g, actor }) {
  const { data } = useServerData(true, "plan/ppc", g.project, { weeks: "8" });
  const weeks = data?.rows || g.stats;
  if (!weeks.length) return <p>No closed weeks</p>;
  return (
    <div className="stack">
      <Report
        title="Weekly PPC"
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
        <article className="stack panel padBox" key={w.week}>
          <b>
            Week of {day(w.week)} · PPC {w.ppc}% · {w.done} of {w.total}
          </b>
          <progress value={w.ppc} max={100} />
          <div className="fieldGrid">
            <div className="stack">
              <h3>Reasons for misses</h3>
              {Object.entries(w.misses).map(([k, n]) => (
                <span key={k}>
                  {k} · {n}
                  <progress value={Number(n)} max={w.total - w.done} />
                </span>
              ))}
            </div>
            <div className="stack">
              <h3>By crew</h3>
              {w.crew.map((r) => (
                <span key={r.crew}>
                  {r.crew} · {r.ppc}% · {r.done}/{r.total}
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
function Record({ g, actor, row, retry, t }) {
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
      <article key={l.id} className="panel padBox stack promise">
        <small>
          {l.code} · {day(l.planned_on)}
        </small>
        <strong>{l.title}</strong>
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
                    Part done %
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
                <div className="chips">
                  {g.reasons.map((r) => (
                    <button
                      aria-pressed={reason === r}
                      key={r}
                      onClick={() => change(l, { reason: r, percent: pct })}
                    >
                      {t(r)}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <span>
            {waiting ? "Waiting to send" : l.label}
            {pct != null ? " · " + pct + "%" : ""} {reason}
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
      <div className="chips">
        <label>
          Record date
          <input
            type="date"
            value={date}
            min={week}
            max={end}
            onChange={(e) => pick(e.target.value)}
          />
        </label>
        <button aria-pressed={daily} onClick={() => only(!daily)}>
          Daily plan
        </button>
        <span>{tasks.length} tasks</span>
      </div>
      {queue.map((item) => (
        <div className="chips" key={item.key}>
          {item.blocked
            ? "Record changed. Review before retrying."
            : "Waiting to send"}
          <button
            onClick={() =>
              syncItem(item, sendFile).catch((e) => say(e.message))
            }
          >
            Retry
          </button>
          <button onClick={() => discard(item)}>Discard</button>
        </div>
      ))}
      {crews.map((crew) => (
        <section key={crew} className="stack">
          <h3>{crew}</h3>
          <div className="taskGrid">
            {tasks.filter((l) => l.crew === crew).map(render)}
          </div>
        </section>
      ))}
      {photo && (
        <Sheet label="Task photos" close={() => show("")}>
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
          <button onClick={() => show("")}>Close</button>
        </Sheet>
      )}
      {editable && (count > 0 || message) && (
        <div className="savePlan chips">
          {message && <span role="status">{message}</span>}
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
export function Weekly({ g, run, t, actor, retry, Protocol }) {
  const [id, pick] = useState(""),
    [trend, view] = useState(false);
  const row = g.rows.find((r) => r.id === id) || g.rows[0];
  if (!row)
    return <p>Make a weekly plan from ready activities in the look-ahead.</p>;
  const ref = { id: row.id, version: row.version };
  return (
    <>
      <div className="chips">
        <button aria-pressed={!trend} onClick={() => view(false)}>
          Weekly tasks
        </button>
        <button aria-pressed={trend} onClick={() => view(true)}>
          PPC · {g.stats.length ? g.stats[0].ppc + "%" : "Last 8 weeks"}
        </button>
      </div>
      {trend ? (
        <Trends g={g} actor={actor} />
      ) : (
        <>
          <div className="panel padBox stack">
            <label>
              Plan history
              <select value={row.id} onChange={(e) => pick(e.target.value)}>
                {g.rows.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.reference} · {day(r.payload.week)}
                  </option>
                ))}
              </select>
            </label>
            <div className="chips">
              <strong>{row.reference}</strong>
              <span className="status">{row.label}</span>
              {row.payload.owner}
            </div>
            <details>
              <summary>
                {t("Approvals")} · Files · {t("Print")}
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
                  Close week
                </button>
              )}
          </div>
          <Record key={row.id} {...{ row, actor, retry, t, g }} />
        </>
      )}
    </>
  );
}
