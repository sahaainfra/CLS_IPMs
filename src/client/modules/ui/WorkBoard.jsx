import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, Toolbar } from "../../platform/workdesk/PageHeader";
import { useState, useEffect, useRef } from "react";
import { api } from "../../platform/api/client";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { KpiRow } from "../../platform/workdesk/HomeWidgets";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { DetailPanel } from "../../platform/workdesk/DetailPanel";
import {
  enqueue,
  ownerKey,
  pendingFiles,
  discard,
  syncItem,
} from "../../platform/device/syncQueue";
import { sendFile } from "../../platform/files/upload";
const stages = ["Plan", "Doing", "Waiting", "Done"];
const number = (n) => n?.toLocaleString("en-IN") ?? "—";
const money = (n) => (n == null ? "—" : "₹" + number(n / 100));
const date = (day) =>
  day
    ? new Date(day).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        timeZone: "Asia/Kolkata",
      })
    : "—";
const percent = (n, total) => (total ? Math.round((100 * n) / total) : 0);
function group(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const name = row[key] || "—";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(row);
  }
  return [...groups.entries()];
}
function shape(row, t) {
  return {
    ...row,
    date: date(row.due),
    meta: row.detail,
    label: t(row.stage),
    step: stages.indexOf(row.stage),
    status: row.done ? "Done" : row.blocked ? "Late" : row.stage,
  };
}
function ActionForm({ row: r, data, t, send, busy, phone }) {
  const choices =
    r.stage === "Waiting" && r.waitingOn === "Approval"
      ? r.canReview
        ? ["approve", "return"]
        : ["help"]
      : [
          ...(r.stage === "Doing"
            ? ["update", "submit", ...(!r.returned ? ["done"] : [])]
            : ["start"]),
          "hold",
          "delegate",
          "follow-up",
          ...(r.canAssign ? ["reassign"] : []),
          ...(data.options.dependencies ? ["help", "depend"] : []),
        ];
  const [act, pick] = useState(choices[0]);
  const labels = {
    start: "Start",
    update: "Update actual",
    submit: "Submit for review",
    return: "Return",
    approve: "Approve",
    hold: "Hold",
    help: "Help",
    delegate: "Delegate",
    reassign: "Reassign",
    "follow-up": "Add follow-up",
    done: "Done",
    depend: "Add dependency",
  };
  const button = (
    <button type="submit" className="primary" disabled={busy}>
      {t(labels[act])}
    </button>
  );
  return (
    <form
      className="workForm"
      onSubmit={(e) => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(e.currentTarget));
        send(r.id + "/act", {
          ...values,
          action: act,
          projectId: r.project,
          ...(act === "update" ? { actual: Number(values.actual) } : {}),
        });
      }}
    >
      <label>
        {t("Move")}
        <select value={act} onChange={(e) => pick(e.target.value)}>
          {choices.map((c) => (
            <option value={c} key={c}>
              {t(labels[c])}
            </option>
          ))}
        </select>
      </label>
      {act === "update" && (
        <>
          <label>
            {t("Actual")} · {r.unit}
            <input type="number" min="0" step="0.001" required name="actual" />
          </label>
          <label>
            {t("Proof note or file reference")}
            <input name="proof" maxLength={200} required />
          </label>
        </>
      )}
      {act === "hold" && (
        <label>
          {t("Waiting on")}
          <select name="waitingOn">
            {["Material", "Drawing", "RFI", "Crew", "Payment"].map((v) => (
              <option value={v} key={v}>
                {t(v)}
              </option>
            ))}
          </select>
        </label>
      )}
      {act === "depend" && (
        <label>
          {t("Depends on")}
          <select required name="cause">
            {data.rows
              .filter(
                (x) => !x.done && x.id !== r.id && x.project === r.project,
              )
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
          </select>
        </label>
      )}
      {["delegate", "reassign"].includes(act) && (
        <label>
          {t("Person")}
          <select name="userId" required>
            {data.members
              .filter((x) => x.project === r.project && x.id !== r.ownerId)
              .map((x) => (
                <option key={x.id + x.role_code} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
      )}
      {act === "delegate" && (
        <label>
          {t("Until")}
          <input name="until" type="date" min={data.today} required />
        </label>
      )}
      {act === "follow-up" && (
        <>
          <label>
            {t("What")}
            <input name="title" required maxLength={200} />
          </label>
          <label>
            {t("Due")}
            <input name="due" type="date" required />
          </label>
        </>
      )}
      <label>
        {t("Remark")}
        <input required name="remark" maxLength={200} />
      </label>
      {phone ? <PhoneActionBar>{button}</PhoneActionBar> : button}
    </form>
  );
}
function Detail({ row: r, close, phone, ...props }) {
  const { data, t, error } = props;
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (d) d.showModal();
    return () => d?.close();
  }, []);
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const hours = r.sla ? Math.ceil((Date.parse(r.sla) - now) / 3600000) : null;
  const crew =
    r.crew == null
      ? null
      : number(r.crew) +
        " / " +
        number(r.needed) +
        " · " +
        t(
          r.crew === r.needed
            ? "Balanced"
            : r.crew < r.needed
              ? "Short"
              : "Excess",
        );
  const inner = (
    <>
      <div className="heading">
        <strong>{r.project}</strong>
        <button onClick={close}>{t("Close")}</button>
      </div>
      <DetailPanel
        row={shape(r, t)}
        config={{ steps: stages.map(t) }}
        t={t}
        open={() => {
          location.hash = r.link;
          close();
        }}
        advance={undefined}
        scan={undefined}
      />
      {data.options.details && (
        <section className="panel padBox">
          <div className="facts">
            {[
              ["Site", r.site],
              ["WBS", r.wbs],
              ["Drawing", r.drawing],
              ["Reviewer", r.reviewer],
              ["Supervisor", r.supervisor],
              ["Foreman", r.foreman],
              ["Crew", crew],
              [
                "Actual",
                number(r.actual) + " / " + number(r.planned) + " " + r.unit,
              ],
              [
                "Cost per unit",
                r.plannedPaise != null
                  ? money(
                      r.actual ? Math.round(r.actualPaise / r.actual) : null,
                    ) +
                    " / " +
                    money(Math.round(r.plannedPaise / r.planned))
                  : null,
              ],
              [
                "SLA",
                hours == null || r.done
                  ? null
                  : Math.abs(hours) +
                    " " +
                    t(hours < 0 ? "hours overdue" : "hours left"),
              ],
              ["Waiting on", r.waitingOn],
              ["Help requested", r.helpAt],
            ].map(
              ([k, v]) =>
                v != null && (
                  <div key={k}>
                    <small>{t(k)}</small>
                    <div>{v}</div>
                  </div>
                ),
            )}
          </div>
          {r.chain.map((c, i) => (
            <button
              key={i}
              disabled={!c.link}
              onClick={() => (location.hash = c.link)}
            >
              {t("Blocked")} · {c.title}
            </button>
          ))}
          {r.waitingLink && (
            <button onClick={() => (location.hash = r.waitingLink)}>
              {t("Waiting on")} · {r.waitingOn}
            </button>
          )}
          <div className="chips">
            {r.proofs.map((p, i) => (
              <span className="status" key={i}>
                {typeof p === "string" ? p : p.kind}
              </span>
            ))}
          </div>
          {r.history?.map((h, i) => (
            <p key={i}>
              {h.actor} · {h.at} · {h.action} · {h.remark}
            </p>
          ))}
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      {data.options.actions &&
        r.native &&
        !r.done &&
        (r.editable || r.canReview) && (
          <ActionForm
            key={r.id + r.stage + r.history.length}
            data={data}
            t={t}
            busy={props.busy}
            send={props.send}
            row={r}
            phone={phone}
          />
        )}
    </>
  );
  return phone ? (
    <dialog className="personal workSheet" ref={ref} onCancel={close}>
      {inner}
    </dialog>
  ) : (
    <aside className="workAside">{inner}</aside>
  );
}
function Totals({ rows, t, today }) {
  const [period, set] = useState("Week"),
    [by, choose] = useState("owner");
  const begin =
    period === "Month"
      ? today.slice(0, 7) + "-01"
      : new Date(
          Date.parse(today) -
            ((new Date(today).getUTCDay() + 6) % 7) * 86400000,
        )
          .toISOString()
          .slice(0, 10);
  const end =
    period === "Month"
      ? today.slice(0, 7) + "-31"
      : new Date(Date.parse(begin) + 518400000).toISOString().slice(0, 10);
  return (
    <details className="panel padBox">
      <summary>{t("Work totals")}</summary>
      <DeskTabs>
        {["Week", "Month"].map((p) => (
          <button key={p} aria-pressed={period === p} onClick={() => set(p)}>
            {t(p)}
          </button>
        ))}
        <button onClick={() => choose(by === "owner" ? "project" : "owner")}>
          {t(by === "owner" ? "By team" : "By person")}
        </button>
      </DeskTabs>
      {group(
        rows.filter((r) => r.due >= begin && r.due <= end),
        by,
      ).map(([name, list]) => (
        <section key={name}>
          <b>{name}</b>
          {group(list, "unit").map(([unit, set]) => (
            <p key={unit}>
              {number(set.reduce((n, r) => n + r.actual, 0))} /{" "}
              {number(set.reduce((n, r) => n + r.planned, 0))} {unit}
            </p>
          ))}
          <p>
            {t("On time")}{" "}
            {percent(
              list.filter(
                (r) =>
                  r.done &&
                  r.completedAt &&
                  Date.parse(r.completedAt) <= Date.parse(r.sla),
              ).length,
              list.filter((r) => r.done).length,
            )}
            % · {t("Proof")}{" "}
            {percent(list.filter((r) => r.proofs.length).length, list.length)}%
            · {t("Returned")} {list.reduce((n, r) => n + (r.returned ?? 0), 0)}
          </p>
        </section>
      ))}
    </details>
  );
}
function CloseDay({ data, project, actor, t, notify }) {
  const [queued, set] = useState(null);
  const rows = data.rows.filter(
    (r) =>
      r.native &&
      r.ownerId === actor.userId &&
      r.project === project &&
      !r.draft &&
      r.due <= data.today,
  );
  useEffect(() => {
    const update = () =>
      pendingFiles(actor).then((list) =>
        set(list.find((i) => i.dayClose?.projectId === project)),
      );
    update();
    window.addEventListener("cls-file-queue", update);
    return () => window.removeEventListener("cls-file-queue", update);
  }, [actor, project]);
  const closed = data.closes.some(
    (c) => c.user_id === actor.userId && c.project_id === project,
  );
  return (
    <details className="panel padBox">
      <summary>
        {t("Day close")} · {project}
      </summary>
      {data.closes
        .filter((c) => c.project_id === project)
        .map((c) => (
          <p key={c.user_id}>
            {c.user_id} · {t("Submitted")} · {c.details.length}
          </p>
        ))}
      {data.canTeam &&
        data.rows
          .filter(
            (r) =>
              r.native &&
              r.project === project &&
              !r.done &&
              !r.draft &&
              r.due <= data.today &&
              !data.closes.some((c) => c.details.some((i) => i.id === r.id)),
          )
          .map((r) => (
            <p key={r.id}>
              {t("Not closed")} · {r.title}
            </p>
          ))}
      {queued ? (
        <p role="status">
          {queued.blocked ? (
            <button onClick={() => discard(queued)}>
              {t("Discard and retry")}
            </button>
          ) : (
            t("Waiting to send")
          )}
        </p>
      ) : closed ? null : !rows.length ? (
        <p>{t("No matching tasks")}</p>
      ) : (
        <form
          className="workForm"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const item = {
              owner: ownerKey(actor),
              key: crypto.randomUUID(),
              dayClose: {
                projectId: project,
                day: data.today,
                items: rows.map((r, i) => ({
                  id: r.id,
                  actual: Number(f.get("n" + i)),
                  proof: f.get("p" + i),
                })),
              },
            };
            try {
              await enqueue(item);
              await syncItem(item, sendFile);
            } catch {
              notify(t("Try again"));
            }
          }}
        >
          {rows.map((r, i) => (
            <div key={r.id}>
              <b>{r.title}</b>
              <label>
                {t("Actual")}
                <input
                  required
                  type="number"
                  min="0"
                  step="0.001"
                  name={"n" + i}
                  defaultValue={r.actual}
                />
              </label>
              <label>
                {t("Proof note or file reference")}
                <input required name={"p" + i} maxLength={200} />
              </label>
            </div>
          ))}
          <button className="primary">{t("Submit day close")}</button>
        </form>
      )}
    </details>
  );
}
function Settings({ data, send, t, project }) {
  return (
    <details className="panel padBox">
      <summary>{t("Settings")}</summary>
      {data.options.recurring && (
        <>
          <h2>{t("Recurring work")}</h2>
          {data.templates.map((r) => (
            <p key={r.id}>
              {r.title} · {r.frequency} · {r.designation}
            </p>
          ))}
          <form
            className="workForm"
            onSubmit={(e) => {
              e.preventDefault();
              send(
                "templates",
                Object.fromEntries(new FormData(e.currentTarget)),
              );
            }}
          >
            <label>
              {t("What")}
              <input required name="title" maxLength={200} />
            </label>
            <label>
              {t("Designation")}
              <select name="designation">
                {[
                  ...new Set(
                    data.members
                      .filter((m) => m.project === project)
                      .map((m) => m.designation),
                  ),
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              {t("Repeat")}
              <select name="frequency">
                {["daily", "weekly", "monthly"].map((v) => (
                  <option key={v} value={v}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Start")}
              <input
                type="date"
                required
                defaultValue={data.today}
                name="starts"
              />
            </label>
            <button>{t("Create template")}</button>
          </form>
        </>
      )}
      <h2>{t("Director approval")}</h2>
      {Object.entries(data.options).map(([k, v]) => (
        <button
          className="workRow"
          key={k}
          onClick={() => send("options", { code: k, enabled: !v })}
        >
          {t(k.replace("_", " "))} · {t(v ? "Request off" : "Request on")}
        </button>
      ))}
    </details>
  );
}
export function WorkBoard({
  data,
  actor,
  mode,
  choose,
  route,
  refresh,
  t,
  go,
}) {
  const { rows, summary, options: o, projects, suggestions } = data;
  const [phone, size] = useState(innerWidth < 768);
  useEffect(() => {
    const change = () => size(innerWidth < 768);
    window.addEventListener("resize", change);
    return () => window.removeEventListener("resize", change);
  }, []);
  const [view, show] = useState(
      (o.views &&
        (o.board || data.saved.view !== "Board") &&
        data.saved.view) ||
        "List",
    ),
    [filters, filter] = useState((o.views && data.saved.filters) || {}),
    [tile, focus] = useState(""),
    [stage, chip] = useState(""),
    [id, select] = useState(route.id),
    [busy, set] = useState(false),
    [error, notify] = useState("");
  const project = projects[0]?.code;
  const selected = rows.find((r) => r.id === id);
  const active = rows.filter(
    (r) =>
      (!stage || r.stage === stage) &&
      (!tile || summary.tiles[tile]?.includes(r.id)) &&
      Object.entries(filters).every(
        ([k, v]) =>
          !v ||
          (k === "search"
            ? [r.title, r.detail, r.id, r.owner, r.module]
                .join(" ")
                .toLowerCase()
                .includes(String(v).toLowerCase())
            : r[k] === v),
      ),
  );
  const send = async (path, body) => {
    if (busy) return;
    set(true);
    notify("");
    try {
      const result = await api("ui/agentic/" + path, {
        method: "POST",
        body: { scope: mode, projectId: project, ...body },
      });
      if (result?.link) location.hash = result.link;
      refresh();
    } catch (e) {
      notify(e.message);
    } finally {
      set(false);
    }
  };
  const render = (r) => (
    <WorkRow
      key={r.id}
      row={{
        ...shape(r, t),
        meta: (
          <>
            {r.native && r.newItem && !r.done && (
              <span>
                {t("New")} · {r.assignedBy} · {r.why}
              </span>
            )}
            {r.covering && (
              <span>
                {t("Covering for")} {r.covering} · {t("Covered by")}{" "}
                {r.coveredBy} · {r.note}
              </span>
            )}
            <span>
              {r.project} · {r.module} · {number(r.actual)}/{number(r.planned)}{" "}
              {r.unit}
            </span>
            <progress value={r.actual} max={r.planned || 1} />
            {(r.waitingOn || r.chain.length > 0) && (
              <span>
                {t("Waiting on")} · {r.waitingOn || r.chain[0].title}
              </span>
            )}
          </>
        ),
      }}
      onClick={() => {
        select(r.id);
        notify("");
      }}
      selected={id === r.id}
    />
  );
  const tiles = Object.entries(summary.tiles).map(([key, ids], i) => ({
    key,
    labelKey: [
      "Today",
      "Cost",
      "Waiting on me",
      "Overdue",
      "Blocked",
      "Proof missing",
    ][i],
    value: ids.length,
    link: key,
  }));
  const pick = (key) => {
    focus(key === tile ? "" : key);
    chip("");
    filter({});
    show("List");
  };
  const list = (name, items, key = name) => (
    <div className="panel" key={key}>
      <div className="panelHead">
        <b>{name}</b>
        <b>{items.length}</b>
      </div>
      {items.map(render)}
    </div>
  );
  const [range, setRange] = useState("Next 7 days");
  const weekDay = (new Date(data.today).getUTCDay() + 6) % 7;
  const calendarStart = new Date(
    Date.parse(data.today) - (range === "This week" ? weekDay : 0) * 86400000,
  )
    .toISOString()
    .slice(0, 10);

  const viewOptions = [
    "List",
    ...(o.board ? ["Board"] : []),
    "By person",
    "Calendar",
  ];
  return (
    <div className="adminView personal">
      <PageHeader
        title={t("Agentic Work Management")}
        back={() => go("/work")}
        t={t}
      />
      {o.today && <KpiRow tiles={tiles.slice(0, 4)} follow={pick} t={t} />}
      <Toolbar
        t={t}
        filterSheet
        active={Boolean(
          stage ||
          tile ||
          mode !== "me" ||
          Object.values(filters).some(Boolean),
        )}
        search={
          <input
            type="search"
            placeholder={t("Search work")}
            aria-label={t("Search work")}
            value={filters.search ?? ""}
            onChange={(e) => filter({ ...filters, search: e.target.value })}
          />
        }
        filters={
          <>
            <select
              value={mode}
              aria-label={t("Scope")}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="me">{t("My work")}</option>
              {data.canTeam && <option value="team">{t("Team")}</option>}
              {data.canProject && (
                <option value="project">{t("Project")}</option>
              )}
            </select>
            {o.today && (
              <div className="panelHead">
                <p>
                  {Object.entries(summary.units).map(([u, v]) => (
                    <span key={u}>
                      {number(v.actual)} / {number(v.planned)} {u} ·{" "}
                      {percent(v.actual, v.planned)}%{" "}
                    </span>
                  ))}{" "}
                  {money(summary.actualCost)} / {money(summary.plannedCost)}
                </p>
                <DeskTabs>
                  {tiles.slice(4).map((k) => (
                    <button
                      key={k.key}
                      aria-pressed={tile === k.key}
                      onClick={() => pick(k.key)}
                    >
                      {t(k.labelKey)} {k.value}
                    </button>
                  ))}
                </DeskTabs>
              </div>
            )}
            <div className="workForm">
              {[
                "project",
                "site",
                "wbs",
                "discipline",
                "module",
                "owner",
                "due",
              ].map((k) => (
                <label key={k}>
                  {t(k)}
                  <select
                    value={filters[k] ?? ""}
                    onChange={(e) =>
                      filter({ ...filters, [k]: e.target.value })
                    }
                  >
                    <option value="">{t("All")}</option>
                    {[...new Set(rows.map((r) => r[k]).filter(Boolean))].map(
                      (v) => (
                        <option key={v}>{v}</option>
                      ),
                    )}
                  </select>
                </label>
              ))}
              <button onClick={() => filter({})}>{t("Clear")}</button>
              {o.views && (
                <button onClick={() => send("views", { filters, view })}>
                  {t("Save view")}
                </button>
              )}
            </div>
          </>
        }
        tabs={
          <DeskTabs className="boardTabs">
            {o.views && (
              <>
                {viewOptions.map((v) => (
                  <button
                    key={v}
                    aria-pressed={view === v}
                    onClick={() => show(v)}
                  >
                    {t(v)}
                  </button>
                ))}
              </>
            )}
            {["", ...stages].map((s) => (
              <button
                key={s}
                aria-pressed={stage === s}
                onClick={() => {
                  chip(s);
                  focus("");
                }}
              >
                {t(s || "All")}
              </button>
            ))}
          </DeskTabs>
        }
      />
      {error && !selected && <p role="alert">{error}</p>}
      <div
        className={
          "workLayout" + (view === "Board" && !selected ? " wideBoard" : "")
        }
      >
        <div className="dailyGroups">
          {tile && (
            <button className="filterTag" onClick={() => focus("")}>
              {t(tiles.find((k) => k.key === tile).labelKey)} · {active.length}{" "}
              ×
            </button>
          )}
          {!active.length ? (
            <div className="panel padBox">{t("No matching tasks")}</div>
          ) : view === "Board" ? (
            <div className="workColumns">
              {stages.map((k) =>
                list(
                  t(k),
                  active.filter((r) => r.stage === k),
                ),
              )}
            </div>
          ) : view === "By person" ? (
            group(
              active.filter((r) => !r.done),
              "owner",
            ).map(([name, set]) => {
              const planned = set.reduce(
                  (n, r) => n + (r.plannedHours ?? 0),
                  0,
                ),
                available = set.find(
                  (r) => r.availableHours != null,
                )?.availableHours;
              return list(
                <span className={planned > available ? "overload" : ""}>
                  {name} · {number(planned)} / {number(available)} {t("h")}{" "}
                  {available ? percent(planned, available) + "%" : ""}
                </span>,
                set,
                name,
              );
            })
          ) : view === "Calendar" ? (
            <>
              <DeskTabs>
                {["Today", "This week", "Next 7 days"].map((label) => (
                  <button
                    key={label}
                    aria-pressed={range === label}
                    onClick={() => setRange(label)}
                  >
                    {t(label)}
                  </button>
                ))}
              </DeskTabs>
              {Array.from({ length: range === "Today" ? 1 : 7 }, (_, i) => {
                const day = new Date(Date.parse(calendarStart) + i * 86400000)
                  .toISOString()
                  .slice(0, 10);
                return list(
                  date(day),
                  active.filter((r) => r.due === day),
                  day,
                );
              })}
            </>
          ) : (
            <div className="panel worklist">{active.map(render)}</div>
          )}
          {o.totals && <Totals rows={rows} t={t} today={data.today} />}
          {o.day_close &&
            projects.map((p) => (
              <CloseDay
                data={data}
                actor={actor}
                project={p.code}
                key={p.code}
                notify={notify}
                t={t}
              />
            ))}
          {data.canTeam && <Settings {...{ data, send, t, project }} />}
        </div>
        {selected ? (
          <Detail
            key={id + String(phone)}
            row={selected}
            close={() => select("")}
            {...{ phone, send, data, t, busy, error }}
          />
        ) : (
          o.suggestions && (
            <section className="panel padBox nextSteps">
              <h2>{t("Next steps")}</h2>
              {!suggestions.length && <p>{t("No suggestions")}</p>}
              {suggestions.map((s) => (
                <div key={s.id}>
                  <b>{s.title}</b>
                  <p>{s.reason}</p>
                  <div className="chips">
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() =>
                        send("suggestions/" + s.id + "/draft", {
                          projectId: s.project,
                        })
                      }
                    >
                      {t("Make draft")}
                    </button>
                    <button
                      onClick={() => {
                        const remark = prompt(t("Reason"));
                        if (remark)
                          send("suggestions/" + s.id + "/dismiss", {
                            remark,
                            projectId: s.project,
                          });
                      }}
                    >
                      {t("Dismiss")}
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )
        )}
      </div>
    </div>
  );
}
