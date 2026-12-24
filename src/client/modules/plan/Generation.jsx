import { useState } from "react";
import { StepBar } from "../../platform/workdesk/StepBar";
import { Sheet, RecordFiles } from "../../platform/workdesk/RecordFiles";
import { day } from "./home/homeConfig";
import { cash } from "../../../shared/rupees";
import { useServerData } from "../../platform/shell/useNavigation";

const quantity = (v, u) =>
  v == null ? "—" : (v / 1000).toLocaleString("en-IN") + " " + u;
export function Generation({ g, run, busy, go, t }) {
  const initial = g.rows.find((n) => n.locations.length) || g.rows[0];
  const [chosen, set] = useState(initial ? [initial.code] : []),
    [locations, choose] = useState({}),
    [sheet, open] = useState(false),
    [preview, show] = useState(null),
    [mode, switchMode] = useState("TEMPLATE"),
    [prefix, change] = useState(""),
    [draft, created] = useState(null);
  const selected = g.rows.filter((n) => chosen.includes(n.code));
  const toggle = (items, id) =>
    items.includes(id) ? items.filter((v) => v !== id) : [...items, id];
  const clear = () => {
    show(null);
    created(null);
  };
  const tree = (
    <div className="nodeTree stack">
      {g.rows.map((n) => (
        <button
          key={n.code}
          type="button"
          className={n.parent_id ? "subNode" : ""}
          aria-pressed={chosen.includes(n.code)}
          onClick={() => {
            clear();
            set(toggle(chosen, n.code));
          }}
        >
          <strong>
            {chosen.includes(n.code) ? "✓ " : ""}
            {n.code}
          </strong>
          <span>{n.name}</span>
          <small>
            {n.count ? n.count + " activities" : "No activities yet"}
          </small>
        </button>
      ))}
    </div>
  );
  async function submit(e) {
    e.preventDefault();
    const body = {
      ...Object.fromEntries(new FormData(e.currentTarget)),
      nodes: chosen,
      mode,
      prefix,
      locations,
    };
    const result = await run("generate/preview", body);
    if (result) show({ ...result, body });
  }
  return (
    <>
      <StepBar
        steps={[t("Choose"), t("Preview"), t("Create")]}
        current={draft ? 2 : preview ? 1 : 0}
      />
      <div className="generateGrid">
        <div className="wideTree panel padBox">
          <h3>Work breakdown structure</h3>
          {tree}
        </div>
        <div className="stack">
          <form
            className="panel padBox stack"
            onChange={clear}
            onSubmit={submit}
          >
            <button
              className="phonePage"
              type="button"
              onClick={() => open(true)}
            >
              Choose WBS nodes · {chosen.length}
            </button>
            <div className="fields">
              <label>
                Schedule
                <select
                  name="scheduleId"
                  defaultValue={g.scheduleId}
                  onChange={(e) =>
                    go("/plan/generate", "All", e.target.value, g.project)
                  }
                >
                  {g.schedules.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.reference}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Schedule name
                <input
                  name="title"
                  maxLength={150}
                  required
                  defaultValue={g.name + " programme"}
                />
              </label>
              <label>
                Mode
                <select
                  aria-label="Mode"
                  value={mode}
                  onChange={(e) => switchMode(e.target.value)}
                >
                  <option value="TEMPLATE">WBS template</option>
                  <option value="BOQ">One per BOQ node</option>
                </select>
              </label>
              {mode === "TEMPLATE" && (
                <label>
                  Template
                  <select name="template">
                    {g.templates.map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.name}
                      </option>
                    ))}
                    <option value="">Single task</option>
                  </select>
                </label>
              )}
              <label className="short">
                Start date
                <input
                  type="date"
                  name="start"
                  required
                  defaultValue={g.start}
                />
              </label>
              <label className="short">
                Template prefix
                <input
                  name="prefix"
                  value={prefix}
                  maxLength={80}
                  onChange={(e) => change(e.target.value)}
                />
              </label>
            </div>
            <div>Code mask · {g.mask}</div>
            {selected.map((n) => {
              const ids = locations[n.code] || n.locations.map((l) => l.id);
              return (
                <section key={n.code} className="stack">
                  <b>
                    {n.code} · {n.name}
                  </b>
                  <div className="chips">
                    {n.locations.map((l) => (
                      <button
                        type="button"
                        key={l.id}
                        aria-pressed={ids.includes(l.id)}
                        onClick={() => {
                          clear();
                          choose({ ...locations, [n.code]: toggle(ids, l.id) });
                        }}
                      >
                        {l.name}
                      </button>
                    ))}
                  </div>
                  {locations[n.code]?.length === 0 && (
                    <span role="alert">Choose at least one location</span>
                  )}
                  {prefix && (
                    <span role="alert" className="latePlan">
                      {prefix}
                      {n.code} · Code does not start with its WBS code
                    </span>
                  )}
                </section>
              );
            })}
            <label className="tick">
              <input name="chain" type="checkbox" defaultChecked />
              Link locations in sequence
            </label>
            <button
              className="primary"
              disabled={
                !chosen.length ||
                busy ||
                !!prefix ||
                chosen.some((c) => locations[c]?.length === 0)
              }
            >
              {t("Preview")}
            </button>
          </form>
          {sheet && (
            <Sheet label="Choose WBS nodes" close={() => open(false)}>
              {tree}
              <button className="primary" onClick={() => open(false)}>
                Use {chosen.length} nodes
              </button>
            </Sheet>
          )}
          {preview && (
            <>
              <h3>
                Preview · {preview.rows.length} activities · {preview.links}{" "}
                links
              </h3>
              {preview.warnings.map((w) => (
                <p key={w} className="latePlan">
                  {w}
                </p>
              ))}
              <div className="programmeTable" data-no-cards="">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Code",
                        "Name",
                        "Duration",
                        "Type",
                        "WBS",
                        "Location",
                        "Quantity",
                        "Predecessor",
                        "Status",
                      ].map((k) => (
                        <th key={k}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr key={r.code}>
                        <th>{r.code}</th>
                        <td>{r.title}</td>
                        <td>
                          {r.duration} {r.duration === 1 ? "day" : "days"}
                        </td>
                        <td>{r.activity_type}</td>
                        <td>{r.wbs_code}</td>
                        <td>{r.location || "—"}</td>
                        <td>{quantity(r.quantity_milli, r.unit)}</td>
                        <td>{r.predecessor || "—"}</td>
                        <td>
                          <span className={r.existing ? "status" : "goodPlan"}>
                            {r.label}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {draft ? (
            <button
              onClick={() => go("/plan/activities", "All", draft.id, g.project)}
            >
              Open activities · {draft.created} created
            </button>
          ) : (
            <button
              disabled={
                busy ||
                !preview ||
                !!prefix ||
                preview.rows.every((r) => r.existing)
              }
              onClick={async () => created(await run("generate", preview.body))}
            >
              {t("Create")}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
function Detail({ g, n, a, actor, run, close, go }) {
  const { data } = useServerData(
    !!n.budget,
    "bud/budgets/" + n.budget?.id,
    g.project,
  );
  const linked = JSON.parse(a.boq_ids || "null");
  return (
    <Sheet label={a.code} close={close}>
      <div className="stack">
        <h3>{a.title}</h3>
        <span>
          {n.code} · {n.name} · {a.crew}
        </span>
        <span>
          Baseline {day(a.planned)} · Current {day(a.starts)} – {day(a.finish)}{" "}
          · Float {a.float} days
        </span>
        <span>Predecessors · {a.predecessors.join(", ") || "—"}</span>
        <span>Successors · {a.successors.join(", ") || "—"}</span>
        <b>BOQ · {quantity(a.quantity_milli, a.unit)}</b>
        {n.lines
          .filter((l) => !linked || linked.includes(l.id))
          .map((l) => (
            <span key={l.id}>
              {l.item_code || n.name} · {quantity(l.quantity_milli, l.unit)}
            </span>
          ))}
        {g.editable && g.state === "DRAFT" && !!n.lines.length && (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                await run("activities/" + a.id + "/boq", {
                  version: a.version,
                  lineIds: f.getAll("line"),
                  quantityMilli: Math.round(Number(f.get("qty")) * 1000),
                })
              )
                close();
            }}
          >
            {n.lines.map((l) => (
              <label key={l.id} className="tick">
                <input
                  type="checkbox"
                  name="line"
                  value={l.id}
                  defaultChecked={!linked || linked.includes(l.id)}
                />
                {l.item_title || n.name}
              </label>
            ))}
            <label>
              Activity quantity
              <input
                required
                name="qty"
                type="number"
                min="0.001"
                step="0.001"
                defaultValue={a.quantity_milli / 1000}
              />
            </label>
            <button>Link BOQ</button>
          </form>
        )}
        <strong>Resources · {data?.reference || "—"}</strong>
        {n.resources.map((l, i) => (
          <span key={i}>
            {l.name} · {quantity(l.qty, l.unit)}
          </span>
        ))}
        <b>Task photos</b>
        {actor.permissions.includes("core.file.view") && (
          <RecordFiles
            actor={actor}
            projectId={g.project}
            entityType="plan_activities"
            entityId={a.id}
            language={actor.language}
          />
        )}
        {!a.milestone && actor.permissions.includes("plan.resource.view") && (
          <button
            onClick={() => go("/plan/material-plan", "All", a.id, g.project)}
          >
            Activity resources
          </button>
        )}
        {actor.permissions.includes("core.file.view") &&
          a.commitments?.map((id) => (
            <RecordFiles
              key={id}
              actor={actor}
              projectId={g.project}
              entityType="plan_commitments"
              entityId={id}
              canAttach={false}
            />
          ))}
        <button onClick={close}>Close</button>
      </div>
    </Sheet>
  );
}
export function WbsActivities({ g, actor, run, go }) {
  const [selected, show] = useState(null),
    [search, find] = useState("");
  const filter = (v) => v.toLowerCase().includes(search.toLowerCase());
  return (
    <>
      <div className="planTools">
        <input
          type="search"
          value={search}
          aria-label="Filter by WBS or activity"
          placeholder="Filter by WBS or activity"
          onChange={(e) => find(e.target.value)}
        />
        <span className="planCount">{g.rows.length} activities</span>
      </div>
      <div className="panel planRecords">
        {g.sections.map((n) => {
          const list = n.activities.filter((a) =>
            filter([n.code, n.name, a.title, a.code].join(" ")),
          );
          if (!list.length && !filter(n.code + " " + n.name)) return null;
          return (
            <details key={n.code || "root"}>
              <summary className="planRegisterRow">
                <span>
                  <b>
                    {n.code} · {n.name}
                  </b>
                  <small>{n.count} activities</small>
                </span>
                <small>
                  {Number.isInteger(n.percent)
                    ? n.percent
                    : n.percent.toFixed(2)}
                  % complete
                </small>
              </summary>
              <p>
                BOQ{" "}
                {n.lines
                  .map((l) => quantity(l.quantity_milli, l.unit))
                  .join(", ") || "—"}{" "}
                · Budget{" "}
                {n.budget
                  ? cash(n.budget.amountPaise) + " · Rev " + n.budget.revision
                  : "—"}
              </p>
              <progress value={n.percent} max="100" />
              <div>
                {list.map((a) => (
                  <button
                    className="planTask"
                    key={a.id}
                    onClick={() => show({ a, n })}
                  >
                    <span>
                      <strong>{a.title}</strong>
                      <small>{a.code}</small>
                    </span>
                    <b className="status">{a.state}</b>
                  </button>
                ))}
              </div>
            </details>
          );
        })}
      </div>
      {selected && (
        <Detail
          {...{ g, actor, run, go, ...selected }}
          close={() => show(null)}
        />
      )}
    </>
  );
}
