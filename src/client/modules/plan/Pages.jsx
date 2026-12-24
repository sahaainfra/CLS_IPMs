import { PageHeader } from "../../platform/workdesk/PageHeader";
import { openRevision, revLabel } from "../../platform/revision/labels";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { Fragment, useState, useCallback } from "react";
import { usePlanningPage, savePlanning } from "./api";
import { WorkList } from "../../platform/workdesk/WorkList";
import { DetailPanel } from "../../platform/workdesk/DetailPanel";
import { ApprovalProtocol } from "../../platform/workflow/ApprovalProtocol";
import { Report } from "../updates/Dashboard";
import { Pending } from "../bud/common";
import { planLabels } from "../../../shared/i18n/locales/te/plan";
import { day } from "./home/homeConfig";
import { Progress } from "./home/ModuleHome";
import { planningPages } from "../../../shared/planning";
const planPages = planningPages.map(([name, label]) => ({
  path: "/plan/" + name,
  label,
}));
import { ProgrammeForm } from "./ProgrammeForm";
import { WbsActivities, Generation } from "./Generation";
import { ScheduleSummary, Milestones } from "./Milestones";
import { Registers } from "./Registers";
import { Weekly, Board } from "./Weekly";
import { Baselines, PlanBanner, VarianceExport } from "./Baselines";
import "./home/plan.css";
import "./pages.css";

const range = (r) => day(r.starts) + " – " + day(r.finish);
const link = (go, name, g, id = "") =>
  go("/plan/" + name, "All", id, g.project);
const dateDiff = (n) =>
  n === 0 ? "On time" : Math.abs(n) + " days " + (n > 0 ? "late" : "early");
// The revision in force stays beside the schedule number; the full note follows
// the records.
function inForce({ live, open }) {
  const waiting = open?.state === "SUBMITTED" && revLabel(open) + " waiting";
  return (
    [live && revLabel(live) + " in force", waiting]
      .filter(Boolean)
      .join(" · ") || "No baseline"
  );
}
function Protocol({ row, actor, retry }) {
  return row.protocol ? (
    <ApprovalProtocol
      docType={"PLAN_" + row.kind}
      docId={row.id}
      language={actor.language}
      returnLabel="Send back"
      returnEvidence={
        row.project_id && actor.permissions.includes("core.file.attach") ? (
          <RecordFiles
            actor={actor}
            projectId={row.project_id}
            entityType="plan_documents"
            entityId={row.id}
            language={actor.language}
            addLabel="Add photo"
          />
        ) : null
      }
      onChange={retry}
    />
  ) : null;
}
function Schedules({ g, actor, go, hasPath, run, retry, t }) {
  const [selected, pick] = useState(""),
    [progress, show] = useState(false);
  const rows = g.rows.map((r) => ({
    ...r,
    project: g.project,
    permission: g.project,
    status: r.state === "APPROVED" ? "Done" : "Waiting",
    title: r.reference + " · v" + r.edition + " · " + r.title,
    meta:
      "Data date " +
      day(r.dataDate) +
      " · " +
      r.count +
      " activities · " +
      r.critical +
      " critical · Baseline Rev " +
      (r.baseline ?? "—") +
      (r.waiting ? " · Revision waiting" : ""),
    date: day(r.finish_date) + " · " + dateDiff(r.delta),
    step: r.state === "APPROVED" ? 2 : r.state === "SUBMITTED" ? 1 : 0,
  }));
  const row = rows.find((r) => r.id === selected);
  const changing = g.rows.some((r) =>
    ["DRAFT", "RETURNED", "SUBMITTED"].includes(r.state),
  );
  const action = async (name) => {
    const result = await run("schedules/" + name, {
      id: row.id,
      version: row.version,
    });
    if (result && name === "version") link(go, "gantt", g, result.id);
  };
  const detail = row && (
    <div className="stack">
      <ScheduleSummary row={row} />
      <DetailPanel
        advance={undefined}
        scan={undefined}
        row={row}
        t={t}
        open={() => link(go, "activities", g, row.id)}
        config={{
          steps: ["Draft", "Review", "Approved"],
          extraFacts: (r) => (
            <p>
              {r.negative} negative float · {r.openEnds} open ends · Data date{" "}
              {day(r.dataDate)}
            </p>
          ),
          actions: (r) => (
            <>
              {g.canEdit &&
                (r.state === "APPROVED" ||
                  (r.maker && ["DRAFT", "RETURNED"].includes(r.state))) && (
                  <button onClick={() => action("calculate")}>
                    {t("Calculate")}
                  </button>
                )}
              {g.canEdit && r.state === "APPROVED" && (
                <button onClick={() => show(!progress)}>
                  {t("Update progress")}
                </button>
              )}
              {hasPath("/plan/programme") && (
                <button onClick={() => link(go, "programme", g, r.id)}>
                  {t("Print")}
                </button>
              )}
              <button onClick={() => link(go, "milestones", g, r.id)}>
                Milestones
              </button>
              {hasPath("/plan/gantt") && (
                <button onClick={() => link(go, "gantt", g, r.id)}>
                  Gantt
                </button>
              )}
              {g.canEdit && r.state === "APPROVED" && !changing && (
                <button onClick={() => action("version")}>
                  {t("New version")}
                </button>
              )}
              {g.canEdit &&
                r.maker &&
                ["DRAFT", "RETURNED"].includes(r.state) && (
                  <button className="primary" onClick={() => action("submit")}>
                    {t("Send for approval")}
                  </button>
                )}
            </>
          ),
        }}
      />
      {progress && row.state === "APPROVED" && <Progress g={g} retry={retry} />}
      <Protocol {...{ row, actor, retry }} />
    </div>
  );
  return (
    <div className="columns">
      <WorkList
        rows={rows}
        chipOptions={["All"]}
        chip="All"
        filter={() => pick("")}
        selected={selected}
        select={(id) => {
          pick(id === selected ? "" : id);
          show(false);
        }}
        groupSummary={() => rows.length + " schedules"}
        detail={detail}
        t={t}
      />
      <aside className="sideDetail">{detail}</aside>
    </div>
  );
}
function Table({ rows, variance = false }) {
  return (
    <div className="programmeTable planRows" tabIndex={0}>
      <table data-no-cards="">
        <thead>
          <tr>
            {[
              "Activity code",
              "Activity",
              "Start",
              "Finish",
              ...(variance ? ["Baseline", "Variance"] : ["Duration", "Float"]),
              "Status",
            ].map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row">{r.code}</th>
              <td>{r.title}</td>
              <td data-label="Start">{day(r.starts)}</td>
              <td data-label="Finish">{day(r.finish)}</td>
              {variance ? (
                <>
                  <td data-label="Baseline">{day(r.planned)}</td>
                  <td>
                    {r.flags.added
                      ? "Added"
                      : r.flags.removed
                        ? "Removed"
                        : dateDiff(r.delta)}
                  </td>
                </>
              ) : (
                <>
                  <td>{r.duration} days</td>
                  <td data-label="Float">{r.float} days</td>
                </>
              )}
              <td>
                {r.critical ? "Critical · " : ""}
                {r.state}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Histogram({ rows }) {
  const units = [...new Set(rows.map((r) => r.unit))];
  const [unit, pick] = useState(
    units.find((u) => u !== "activities") || units[0],
  );
  const shown = rows.filter((r) => r.unit === unit),
    maximum = Math.max(1, ...shown.map((r) => r.quantity));
  return (
    <>
      <div className="chips">
        {units.map((u) => (
          <button key={u} aria-pressed={unit === u} onClick={() => pick(u)}>
            {u}
          </button>
        ))}
      </div>
      <section className="panel padBox">
        <h3>Requirements by start month · {unit}</h3>
        {shown.map((r, i) => (
          <div key={i} className="planBarRow">
            <span>
              {day(r.month + "-01")} · {r.resource}
            </span>
            <b>
              {r.quantity.toLocaleString("en-IN")} {unit}
            </b>
            <progress value={r.quantity} max={maximum} />
          </div>
        ))}
      </section>
      <div className="programmeTable">
        <table data-no-cards="">
          <thead>
            <tr>
              <th>Month</th>
              <th>Resource</th>
              <th>Quantity</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i}>
                <th>{r.month}</th>
                <td>{r.resource}</td>
                <td>
                  {r.quantity.toLocaleString("en-IN")} {unit}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
function Move({ row, g, run, close }) {
  const [mode, set] = useState("Move start"),
    [failed, warn] = useState(false);
  return (
    <dialog
      className="planHome panel padBox"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
    >
      <form
        className="fields"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const input =
            mode === "Link"
              ? { link: f.get("link") }
              : {
                  start: f.get("start") || row.starts,
                  duration: Number(f.get("duration") || row.duration),
                };
          if (
            await run("gantt/edit", {
              id: g.scheduleId,
              version: g.version,
              activityId: row.id,
              ...input,
            })
          )
            close();
          else warn(true);
        }}
      >
        <h2 className="wide">{row.title}</h2>
        <label>
          Move
          <select value={mode} onChange={(e) => set(e.target.value)}>
            {["Move start", "Change duration", "Link"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {mode === "Move start" ? (
          <label>
            Start
            <input
              type="date"
              name="start"
              defaultValue={row.starts}
              required
            />
          </label>
        ) : mode === "Link" ? (
          <label>
            Predecessor
            <select name="link" required>
              {g.rows
                .filter((a) => a.id !== row.id)
                .map((a) => (
                  <option key={a.id} value={a.code}>
                    {a.code} · {a.title}
                  </option>
                ))}
            </select>
          </label>
        ) : (
          <label>
            Duration in days
            <input
              name="duration"
              defaultValue={row.duration}
              type="number"
              required
              min={1}
              max={3650}
            />
          </label>
        )}
        {failed && (
          <p role="alert">Change not saved. Check dates and dependencies.</p>
        )}
        <button className="primary">Save change</button>
        <button type="button" onClick={close}>
          Close
        </button>
      </form>
    </dialog>
  );
}
function Activities({ g, go, path, run, actor, t }) {
  const [search, find] = useState(""),
    [page, set] = useState(0),
    [move, pick] = useState(null);
  const shown = g.rows
    .filter((a) =>
      [a.code, a.title, a.wbs_code]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
    )
    .sort((a, b) => (a.wbs_code || "").localeCompare(b.wbs_code || ""));
  const start = Math.min(...g.rows.map((r) => Date.parse(r.starts))),
    end =
      Math.max(
        ...g.rows.map((r) =>
          Date.parse(r.contract_date > r.finish ? r.contract_date : r.finish),
        ),
      ) + 86400000;
  const gantt = path === "gantt",
    print = path === "programme";
  const visible = shown.slice(page * 25, page * 25 + 25);
  return (
    <>
      {gantt && <ScheduleSummary row={g} />}
      <div className="planTools">
        <input
          type="search"
          value={search}
          aria-label="Filter by WBS or activity"
          placeholder={print ? "Filter" : "Filter by WBS or activity"}
          onChange={(e) => {
            find(e.target.value);
            set(0);
          }}
        />
        {gantt && g.editable && g.undo && (
          <button
            onClick={() =>
              run("gantt/undo", { id: g.scheduleId, version: g.version })
            }
          >
            Undo
          </button>
        )}
        {print && shown.length > 0 && (
          <>
            <Report
              source={{
                query: { scheduleId: g.scheduleId, version: g.version, search },
                ...(g.state === "APPROVED"
                  ? { docType: "PLAN_SCHEDULE", docId: g.scheduleId }
                  : {}),
              }}
              reportKey="plan-programme"
              title={"Programme · " + g.reference}
              project={g.project}
              at={day(g.dataDate)}
              filters={search || "All activities"}
              lang={actor.language}
              rows={shown.map((r) => [
                r.code + " · " + r.title,
                range(r) + " · " + r.state,
              ])}
            />
            <small>{shown.length} activities</small>
          </>
        )}
      </div>
      {!shown.length && <p>No matching activities</p>}
      {print ? (
        <Table rows={visible} />
      ) : (
        <div data-no-cards="" className="panel ganttChart">
          {visible.map((r, i) => (
            <Fragment key={r.id}>
              {(!i || visible[i - 1].wbs_code !== r.wbs_code) && (
                <h3 className="groupTitle">{r.wbs_code || "Milestones"}</h3>
              )}
              <article className="ganttRow">
                <div className="ganttText">
                  <strong>
                    {r.code} · {r.title}
                  </strong>
                  <small>
                    {r.milestone && r.contract_date
                      ? "◆ Forecast " +
                        day(r.finish) +
                        " · Contract " +
                        day(r.contract_date)
                      : range(r) +
                        " · " +
                        r.duration +
                        (r.duration === 1 ? " day" : " days")}
                  </small>
                  <small>
                    Float {r.float} days ·{" "}
                    {r.predecessors.length
                      ? "After " + r.predecessors.join(", ")
                      : "No predecessor"}
                  </small>
                </div>
                {gantt && r.milestone ? (
                  <div className="diamondTrack">
                    <b
                      style={{
                        left:
                          ((Date.parse(r.finish) - start) * 100) /
                            (end - start) +
                          "%",
                      }}
                    >
                      ◆
                    </b>
                    {r.contract_date && (
                      <i
                        style={{
                          left:
                            ((Date.parse(r.contract_date) - start) * 100) /
                              (end - start) +
                            "%",
                        }}
                      />
                    )}
                  </div>
                ) : (
                  gantt && (
                    <div className="planTrack">
                      <span
                        style={{
                          marginLeft:
                            ((Date.parse(r.starts) - start) * 100) /
                              (end - start) +
                            "%",
                          width:
                            (r.duration * 86400000 * 100) / (end - start) + "%",
                        }}
                      />
                    </div>
                  )
                )}
                <div className="ganttEnd">
                  <small className={r.critical ? "latePlan" : ""}>
                    {r.state}
                    {r.critical ? " · Critical" : ""}
                  </small>
                  {gantt && g.editable && (
                    <button onClick={() => pick(r)}>Move</button>
                  )}
                </div>
              </article>
            </Fragment>
          ))}
        </div>
      )}
      {gantt && !g.editable && g.canEdit && (
        <p className="muted">
          Approved schedules are locked. Choose New version in Schedules to
          edit.
        </p>
      )}
      {shown.length > 25 && (
        <div className="chips">
          <button disabled={!page} onClick={() => set(page - 1)}>
            Previous
          </button>
          {page + 1} / {Math.ceil(shown.length / 25)}
          <button
            disabled={(page + 1) * 25 >= shown.length}
            onClick={() => set(page + 1)}
          >
            Next
          </button>
        </div>
      )}
      {move && <Move {...{ g, run }} row={move} close={() => pick(null)} />}
    </>
  );
}
function Constraints({ g, run, t, actor, expanded = false }) {
  const [kind, pick] = useState(g.kinds[0]);
  return (
    <>
      {g.manage && (
        <details>
          <summary>{t("Add constraint")}</summary>
          <form
            className="panel padBox fields"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                "constraints",
                Object.fromEntries(new FormData(e.currentTarget)),
              );
            }}
          >
            <label>
              Activity
              <select name="activityId" required>
                {g.options.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} · {r.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Type
              <select name="kind" onChange={(e) => pick(e.target.value)}>
                {g.kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Reason
              <input required name="title" maxLength={200} />
            </label>
            <label>
              Need by
              <input required name="due" type="date" />
            </label>
            {kind === "Material" && (
              <>
                <label>
                  Budget resource
                  <input name="item" required />
                </label>
                <label>
                  Quantity
                  <input
                    name="quantity"
                    type="number"
                    min="0.001"
                    step="0.001"
                    required
                  />
                </label>
                <label>
                  Estimated cost ₹
                  <input
                    name="cost"
                    min="0"
                    type="number"
                    step="0.01"
                    required
                  />
                </label>
              </>
            )}
            <button className="primary">Save constraint</button>
          </form>
        </details>
      )}
      <div className="panel planRecords">
        {g.rows.map((c) => (
          <article key={c.id}>
            <details open={expanded}>
              <summary className="planRegisterRow">
                <span>
                  <b>{c.title}</b>
                  <small>
                    {c.kind} · {c.activity} · Need by {day(c.due)} · {c.person}
                  </small>
                </span>
                <span className="status">{c.label}</span>
              </summary>
              {c.gateWord && <b className="gateWord">{c.gateWord}</b>}
              {actor?.permissions.includes("core.file.view") && (
                <details>
                  <summary>Proof photos</summary>
                  <RecordFiles
                    actor={actor}
                    language={actor.language}
                    entityType="plan_constraints"
                    entityId={c.id}
                    projectId={g.project}
                  />
                </details>
              )}
              {g.manage && c.state === "OPEN" && (
                <div className="chips">
                  {["Clear", "Waive"].map((x) => (
                    <button
                      key={x}
                      onClick={() =>
                        run("constraints/" + x.toLowerCase(), {
                          id: c.id,
                          version: c.version,
                        })
                      }
                    >
                      {t(x)}
                    </button>
                  ))}
                </div>
              )}
            </details>
          </article>
        ))}
      </div>
    </>
  );
}
function Group(props) {
  const { g, path, only, pick, t } = props;
  if (path === "baselines") return <Baselines {...props} Protocol={Protocol} />;
  if (path === "constraints") return <Constraints {...props} />;
  if (path === "generate") return <Generation {...props} />;
  if (path === "activities" && g.sections) return <WbsActivities {...props} />;
  if (path === "milestones" && g.options) return <Milestones {...props} />;
  if (["delays", "tia", "delay-summary", "calendars"].includes(path))
    return <Registers {...props} Protocol={Protocol} />;
  if (path === "weekly") return <Weekly {...props} Protocol={Protocol} />;
  if (path === "lookahead")
    return <Board {...props} Constraints={Constraints} />;
  if (path === "import") return <ProgrammeForm {...props} />;
  if (path === "variance" && g.counts)
    return (
      <>
        <div className="chips">
          {Object.entries(g.counts).map(([k, n]) => (
            <button key={k} aria-pressed={only === k} onClick={() => pick(k)}>
              {t(k[0].toUpperCase() + k.slice(1))} {n}
            </button>
          ))}
        </div>
        {g.rows.length ? (
          <>
            <Table rows={g.rows} variance />
            <VarianceExport {...props} />
          </>
        ) : (
          <p>No matching activities</p>
        )}
        <p>
          {g.openEnds} open ends · {g.negative} negative float
        </p>
      </>
    );
  if (!g.rows.length) return <p>No matching records</p>;
  if (path === "schedules") return <Schedules {...props} />;
  if (path === "critical") return <Table rows={g.rows} />;
  if (path === "histogram") return <Histogram rows={g.rows} />;
  return <Activities {...props} />;
}
export default function Pages(props) {
  const { actor, route, scope, go, hasPath } = props;
  const path = route.path.slice(6),
    label = planPages.find((p) => p.path === route.path).label;
  const [only, pick] = useState("all"),
    [trend, view] = useState(false),
    [refresh, update] = useState(0),
    [busy, setBusy] = useState(false),
    [message, say] = useState("");
  const t = (k) => (actor.language === "te" ? planLabels[k] || k : k);
  const retry = useCallback(() => update((x) => x + 1), []);
  const query = {
    ...(path === "variance" ? { only } : {}),
    ...(route.id && scope !== "all" ? { scheduleId: route.id } : {}),
  };
  const { data, error } = usePlanningPage(path, scope, query, refresh);
  async function post(g, name, values) {
    if (busy) return;
    say("");
    setBusy(true);
    try {
      const result = await savePlanning(name, g.project, values);
      if (!name.endsWith("preview")) {
        say(
          name.endsWith("calculate")
            ? "Calculated · " +
                day(result.finish) +
                " · " +
                result.negative +
                " negative float · " +
                result.openEnds +
                " open ends"
            : "Saved",
        );
        retry();
      }
      return result;
    } catch (err) {
      say(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="planHome planPages stack">
      <PageHeader
        title={t(label)}
        parent={t("Planning home")}
        back={() => go("/plan/home", "All", "", scope)}
        t={t}
        switcher={
          <select
            aria-label="Planning page"
            value={route.path}
            onChange={(e) => go(e.target.value, "All", "", scope)}
          >
            {planPages
              .filter((r) => hasPath(r.path))
              .map((r) => (
                <option key={r.path} value={r.path}>
                  {t(r.label)}
                </option>
              ))}
          </select>
        }
        secondary={
          ["gantt", "programme", "activities"].includes(path) &&
          hasPath("/plan/schedules") && (
            <button onClick={() => go("/plan/schedules", "All", "", scope)}>
              {t("Schedules")}
            </button>
          )
        }
      />
      {message && (
        <p role="status" className="panel padBox">
          {message}
        </p>
      )}
      {!data ? (
        <Pending {...{ error, retry, t }} />
      ) : (
        data.groups.map((g) => (
          <section
            className="stack"
            key={path + g.project + (g.scheduleId || "")}
          >
            <div className="planHead">
              <h2>
                {g.name} {g.reference && " · " + g.reference}
                {g.edition && " · v" + g.edition}
              </h2>
              {path === "weekly" && g.rows.length > 0 && (
                <div className="chips">
                  <button aria-pressed={!trend} onClick={() => view(false)}>
                    Weekly tasks
                  </button>
                  <button aria-pressed={trend} onClick={() => view(true)}>
                    PPC ·{" "}
                    {g.stats.length ? g.stats[0].ppc + "%" : "Last 8 weeks"}
                  </button>
                </div>
              )}
              {g.banner && path !== "baselines" && (
                <span className="status">{inForce(g.banner)}</span>
              )}
            </div>
            <Group
              {...props}
              {...{ path, g, retry, t, only, pick, busy, message, trend }}
              run={(name, values) => post(g, name, values)}
            />
            {g.banner && path !== "baselines" && (
              <PlanBanner {...{ g, go, t }} />
            )}
          </section>
        ))
      )}
    </main>
  );
}
