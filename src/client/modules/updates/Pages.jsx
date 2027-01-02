import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { api } from "../../platform/api/client";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { useServerData } from "../../platform/shell/useNavigation";
import { MySignature } from "../core/MySignature";
import { Metrics } from "./Dashboard";
import { words } from "./labels";
import "./updates.css";

const groupBy = (items, key) =>
  items.reduce((out, item) => {
    (out[key(item)] ??= []).push(item);
    return out;
  }, Object.create(null));
const names = {
  modules: "My modules",
  agentic: "My work",
  approvals: "My approvals",
  week: "My week",
  hr: "My records",
  numbers: "My numbers",
  budget: "My budget",
  qs: "QS dashboard",
  cover: "Who covers me",
};
const values = (e) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
const jump = (path, project, id = "", q = "") => {
  location.hash = path + "?" + new URLSearchParams({ project, id, q });
};
function Records({ rows, t }) {
  return rows.map((r, i) => (
    <div key={i} className="records">
      {typeof r === "string"
        ? r
        : Object.entries(r).map(([k, v]) =>
            v == null || k === "record_link" ? null : k === "link" ? (
              <button key={k} onClick={() => (location.hash = v)}>
                {t("Open")}
              </button>
            ) : Array.isArray(v) ? (
              v.length > 0 && (
                <details key={k}>
                  <summary>
                    {t(k)} · {v.length}
                  </summary>
                  <Records rows={v} t={t} />
                </details>
              )
            ) : typeof v === "object" ? null : (
              <span key={k}>
                {t(k.replaceAll("_", " "))} ·{" "}
                {k.endsWith("_paise")
                  ? "₹" + (v / 100).toFixed(2)
                  : String(v)}{" "}
              </span>
            ),
          )}
      {r.record_link?.startsWith("/") && (
        <button onClick={() => (location.hash = r.record_link)}>
          {t("Open")}
        </button>
      )}
    </div>
  ));
}
function ProfileSection({ k, v, t, send, go, self }) {
  if (k === "modules")
    return Object.entries(groupBy(v, (r) => r.group)).map(([g, pages]) => (
      <details key={g}>
        <summary>
          {g} · {pages.length}
        </summary>
        <div className="stack">
          {pages.map((r) => (
            <button
              key={r.project + r.path}
              onClick={() => jump(r.path, r.project)}
            >
              {r.name} · {r.project} ({r.open}) {r.fresh && t("New for you")}
            </button>
          ))}
        </div>
      </details>
    ));
  if (k === "agentic")
    return (
      <>
        {self && (
          <button onClick={() => go("/agentic")}>{t("Open full board")}</button>
        )}
        {v.work.length === 0 && <p>{t("No records")}</p>}
        {v.work.map((r, i) => (
          <article key={i} className="entry">
            <strong>
              {r.title} · {t(r.stage)}
            </strong>
            <small>
              {r.project} · {r.due} · {r.actual ?? 0}/{r.planned ?? 0} {r.unit}{" "}
              · {t("Proofs")} {r.proofs.length}
            </small>
            {r.waitingOn && (
              <span>
                {t("Waiting on")} · {r.waitingOn}
              </span>
            )}
            {r.newItem && !r.done && (
              <span className="tag">
                {t("New")} · {r.assignedBy} · {r.why}
              </span>
            )}
            {r.covering && (
              <span>
                {t("Covering for")} {r.covering} · {t("Covered by")}{" "}
                {r.coveredBy} · {r.note}
              </span>
            )}
            {r.link && (
              <button onClick={() => (location.hash = r.link)}>
                {t("Open")}
              </button>
            )}
          </article>
        ))}
        {!!v.suggestions.length && <h3>{t("Next steps")}</h3>}
        {v.suggestions.map((s) => (
          <article key={s.id} className="entry">
            {s.title} · {s.reason}
            <button
              onClick={() =>
                send("ui/agentic/suggestions/" + s.id + "/draft", {
                  projectId: s.project,
                  scope: "me",
                })
              }
            >
              {t("Make draft")}
            </button>
          </article>
        ))}
      </>
    );
  if (k === "budget") return t(v);
  if (k === "qs")
    return v.map((r) => (
      <button key={r.project} type="button" onClick={() => (location.hash = r.link)}>
        {t("Open")} · {r.project}
      </button>
    ));
  if (k === "numbers")
    return (
      <Metrics
        t={t}
        data={{
          "On time": v.onTime,
          "Proof %": v.proof,
          Returns: v.returns,
          "Average minutes": v.minutes,
        }}
      />
    );
  if (k === "cover")
    return (
      <>
        {v.map((r, i) => (
          <p key={i}>
            {r.name} · {t("Covered by")} {r.coverName} · {r.start_on} –{" "}
            {r.end_on} · {t(r.state)}
          </p>
        ))}
        <button onClick={() => go("/hr/cover")}>{t("Leave cover")}</button>
      </>
    );
  if (k === "approvals")
    return Object.entries(v).map(([key, rows]) => (
      <details key={key}>
        <summary>
          {t(
            {
              sent: "Sent by me",
              waiting: "Waiting on me",
              actions: "Questions and conditions",
            }[key],
          )}{" "}
          · {rows.length}
        </summary>
        {rows.map((r, i) => (
          <article className="entry" key={i}>
            <strong>{r.number || r.title}</strong>
            {r.age != null && (
              <span>
                {r.age} {t("days")}
              </span>
            )}
            {r.status} {r.step} {r.remark}{" "}
            {r.link && (
              <button onClick={() => (location.hash = r.link)}>
                {t("Open")}
              </button>
            )}
          </article>
        ))}
      </details>
    ));
  if (k === "week")
    return (
      <>
        {self && <button onClick={() => go("/my-day")}>{t("My Day")}</button>}
        <Records t={t} rows={v.days} />
        <Records
          t={t}
          rows={v.next.map((r) => ({ title: r.title, due: r.due }))}
        />
      </>
    );
  return v.length ? <Records rows={v} t={t} /> : t("No records");
}
import { LanguagePicker } from "../../platform/LanguagePicker";
function Profile(props) {
  const { data: d, t, send, scope } = props,
    { who, sections: s, self } = d;
  const [showIdentity, setShowIdentity] = useState(false);
  const [editingLayout, setEditingLayout] = useState(false);
  const [order, sort] = useState(d.layout.order),
    [hidden, hide] = useState(d.layout.hidden);
  const shown = [...new Set([...order, ...Object.keys(s)])].filter(
      (k) => s[k] != null,
    ),
    visible = shown.filter((k) => !hidden.includes(k));
  const photo = who?.posts.find((p) => p.staff?.photo)?.staff.photo;
  return (
    <>
      <div className="panel stack">
        <PageHeader
          title={who?.name || t("My profile")}
          t={t}
          back={() => jump("/home", scope)}
          icon={
            photo?.startsWith("data:image/") ? (
              <img alt="" className="badgeName" src={photo} />
            ) : (
              <strong className="badgeName">
                {who?.name
                  .split(" ")
                  .map((x) => x[0])
                  .join("")
                  .slice(0, 2)}
              </strong>
            )
          }
        />
        <div>
          {who?.designation} · {who?.department.join(" · ")}
        </div>
        {self && props.layoutPicker}
        {self && <LanguagePicker />}
        {!self && (
          <button onClick={() => jump("/me", scope)}>
            {t("Viewing as manager")} · {t("My profile")}
          </button>
        )}
        {who && (
          <details onToggle={(e) => setShowIdentity(e.currentTarget.open)}>
            <summary>
              {t("Who I am")} · {who.posts.map((p) => p.project).join(", ")}
            </summary>
            {showIdentity && (
              <>
                {who.contact}
                {who.access?.map((v) => (
                  <div key={v}>{v}</div>
                ))}
                {who.posts.map((p) => (
                  <div className="entry" key={p.project}>
                    {p.project} · {p.staff?.code} · {p.staff?.joined_on} ·{" "}
                    {p.manager} · {p.sites.join(", ")}
                  </div>
                ))}
              </>
            )}
          </details>
        )}
        {s.agentic && (
          <Metrics
            t={t}
            data={{
              Today: s.agentic.today,
              Open: s.agentic.open,
              Waiting: s.agentic.waiting,
            }}
          />
        )}
        <div className="band">
          {visible.map((k) => (
            <button
              key={k}
              onClick={() =>
                document.getElementById("section-" + k)?.scrollIntoView()
              }
            >
              {t(names[k] || k)}
            </button>
          ))}
        </div>
        {!!d.team?.length && (
          <label>
            {t("Team member")}
            <select
              defaultValue=""
              onChange={(e) => {
                const r = d.team[e.target.value];
                if (r) jump("/me", r.project, r.id);
              }}
            >
              <option value="">—</option>
              {d.team.map((r, i) => (
                <option value={i} key={i}>
                  {r.name} · {r.project}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="profileGrid">
        {visible.map((k) => (
          <section
            key={k}
            id={"section-" + k}
            className="panel stack"
            data-section={k}
            data-left={["modules", "numbers"].includes(k)}
          >
            <h2>{t(names[k] || k)}</h2>
            <ProfileSection {...props} k={k} v={s[k]} self={self} />
          </section>
        ))}
        {self && <MySignature language={props.actor.language} />}
      </div>
      {self && (
        <details className="panel" onToggle={(e) => setEditingLayout(e.currentTarget.open)}>
          <summary>{t("Save layout")}</summary>
          {editingLayout && (
            <>
              {shown.map((k, i) => (
                <div key={k} className="band">
                  <span>{t(names[k] || k)}</span>
                  <button
                    disabled={!i}
                    onClick={() => {
                      const next = shown.slice();
                      next.splice(i, 1);
                      next.splice(i - 1, 0, k);
                      sort(next);
                    }}
                  >
                    {t("Up")}
                  </button>
                  <button
                    aria-pressed={hidden.includes(k)}
                    onClick={() =>
                      hide(
                        hidden.includes(k)
                          ? hidden.filter((r) => r !== k)
                          : [...hidden, k],
                      )
                    }
                  >
                    {t(hidden.includes(k) ? "Show" : "Hide")}
                  </button>
                </div>
              ))}
              <button
                className="primary"
                onClick={() =>
                  send(
                    "ui/me/profile/layout",
                    { order, hidden, version: d.layout.version },
                    "PUT",
                  )
                }
              >
                {t("Save layout")}
              </button>
            </>
          )}
        </details>
      )}
    </>
  );
}
function Cover({ data: d, t, send, actor, scope }) {
  return (
    <>
      <PageHeader
        title={t("Leave cover") + " · " + d.day}
        t={t}
        back={() => jump("/hr/home", scope)}
      />
      {d.absent.map((r) => (
        <form
          className="panel"
          key={r.project + r.id}
          onSubmit={(e) =>
            send("hr/cover", {
              ...values(e),
              action: "absence",
              person: r.id,
              projectId: r.project,
            })
          }
        >
          <b className="warn">
            {t("Absent today")} · {r.name} · {r.project}
          </b>
          <select name="cover" required aria-label={t("Leave cover")}>
            {r.choices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.designation}
              </option>
            ))}
          </select>
          <button>{t("Assign cover")}</button>
        </form>
      ))}
      {!d.rows.length && !d.absent.length && (
        <div className="panel">{t("No records")}</div>
      )}
      {d.rows.map((r) => {
        const mine = r.substitute === d.me,
          act = (action, itemId) =>
            send("hr/cover", {
              id: r.id,
              projectId: r.project_id,
              action,
              itemId,
            });
        return (
          <section key={r.id} className="panel stack">
            <h2>
              {r.name} · {r.project_id}
            </h2>
            <strong className={r.state === "Requested" ? "warn" : "tag"}>
              {t(r.state)} · {r.coverName}
            </strong>
            <small>
              {r.start_on} – {r.end_on}
            </small>
            {r.items.map((item) => (
              <div className="entry" key={item.id}>
                {item.title} {r.notes[item.id]}
                {mine &&
                  r.state === "Approved" &&
                  r.start_on <= d.day &&
                  d.day <= r.end_on && (
                    <button
                      disabled={!!item.keep}
                      onClick={() => act("keep", item.id)}
                    >
                      {t("I’ll finish it")}
                    </button>
                  )}
              </div>
            ))}
            {!r.items.length &&
              Object.values(r.notes).map((note, i) => (
                <div key={i}>
                  {t("Handover note")} · {note}
                </div>
              ))}
            {d.handover &&
              actor.permissions.includes("core.file.view") &&
              [r.person, r.substitute, r.created_by].includes(d.me) && (
                <details>
                  <summary>
                    {t("Attachments")} · {t("Voice note")}
                  </summary>
                  <RecordFiles
                    actor={actor}
                    projectId={r.project_id}
                    entityId={r.id}
                    entityType="hr_cover"
                    language={actor.language}
                    canAttach={!mine && r.state !== "Returned"}
                  />
                </details>
              )}
            {mine && r.state === "Requested" && (
              <button className="primary" onClick={() => act("accept")}>
                {t("Accept cover")}
              </button>
            )}
            {r.summary && (
              <div>
                <h3>{t("Return summary")}</h3>
                <Records t={t} rows={[r.summary]} />
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
function Close({ data: d, t, send, route, scope }) {
  const [selected, pick] = useState(route.id),
    { month: m, rows } = d;
  const current = rows.find((r) => r.id === selected) || rows[0],
    closed = m.state === "CLOSED";
  const group = rows.filter(
    (r) =>
      r.project_id === current?.project_id &&
      r.department === current.department,
  );
  const days = (date) =>
    Math.ceil((Date.parse(date) - Date.parse(d.day)) / 86400000);
  const submit = (e) => {
    const body = values(e);
    send(
      "core/mis-close/items/" + current.id + (closed ? "/adjust" : "/finalise"),
      closed ? body : { reasons: body },
    );
  };
  const action = (
    <button className="primary">
      {t(closed ? "Submit adjustment" : "Finalise")}
    </button>
  );
  return (
    <>
      <PageHeader
        title={t("MIS close")}
        t={t}
        back={() => jump("/home", scope)}
        icon={
          <input
            type="month"
            aria-label={t("Month close")}
            max={d.lastPeriod}
            value={m.period}
            onChange={(e) =>
              e.target.value && jump("/mis-close", scope, "", e.target.value)
            }
          />
        }
      />
      <div className="closeSummary">
        <b>
          {t(m.state)} · {t("Department")} {m.dept_due} · {t("MIS")} {m.final_due}
        </b>
        {!closed && (
          <span>
            {t("Days left")} · {Math.max(0, days(m.dept_due))} /{" "}
            {Math.max(0, days(m.final_due))}
          </span>
        )}
        <Metrics
          t={t}
          data={Object.fromEntries(
            [
              "Final",
              "Ready",
              "Pending",
              "Late",
              ...(closed ? ["Closed not final"] : []),
            ].map((k) => [k, rows.filter((r) => r.state === k).length]),
          )}
        />
      </div>
      <div className="split closeList">
        <section className="panel stack">
          {Object.entries(groupBy(rows, (r) => r.project_id)).map(
            ([p, items]) => (
              <div key={p}>
                <h2>{p}</h2>
                <div className="tiles">
                  {items.map((r) => (
                    <button
                      className="workRow"
                      key={r.id}
                      aria-pressed={r.id === current?.id}
                      onClick={() => {
                        pick(r.id);
                        if (innerWidth < 901)
                          requestAnimationFrame(() =>
                            document
                              .querySelector(".updates .split form")
                              ?.scrollIntoView({ block: "center" }),
                          );
                      }}
                    >
                      <strong>{t(r.department)}</strong>
                      <span className="closeSubject">{t(r.title)}</span>
                      <b className={r.daysLate ? "warn" : "tag"}>
                        {t(r.state)}{" "}
                        {r.daysLate > 0 &&
                          " · " +
                            r.daysLate +
                            " " +
                            t(r.daysLate === 1 ? "day" : "days")}
                      </b>
                      <small>
                        {t("Owner")} · {r.ownerName} · {t("Superior")} ·{" "}
                        {r.superiorName}
                      </small>
                    </button>
                  ))}
                </div>
              </div>
            ),
          )}
        </section>
        {current && (
          <form className="panel" onSubmit={submit} key={current.id}>
            <h2>
              {t(current.department)} · {current.project_id}
            </h2>
            {group.map((r) => (
              <section className="entry" key={r.id}>
                <b>
                  {t(r.title)} · {t(r.state)}
                </b>
                {r.state === "Closed not final" && (
                  <strong className="warn">
                    {t("Provisional, not final")}
                  </strong>
                )}
                {r.changed && (
                  <strong className="warn">{t("Changed after close")}</strong>
                )}
                {r.checks.lines.map((l, i) => (
                  <label key={i}>
                    {t(l)}
                    {!closed && r.state !== "Final" && (
                      <textarea
                        required
                        name={r.id + ":" + i}
                        placeholder={t("Reason")}
                      />
                    )}
                  </label>
                ))}
                <details>
                  <summary>
                    {t("History")} · {r.alerts.length}
                  </summary>
                  <Records
                    t={t}
                    rows={[
                      Object.fromEntries(
                        Object.entries(r.checks).filter(([k]) => k !== "lines"),
                      ),
                    ]}
                  />
                  <small>{r.hash}</small>
                  {r.alerts.map((a) => (
                    <div className="entry" key={a.id}>
                      {a.name} · {a.stage} · {a.created_at}{" "}
                      {a.read_at
                        ? t("Read") + " · " + a.read_at
                        : a.recipient === d.me && (
                            <button
                              type="button"
                              onClick={() =>
                                send(
                                  "core/mis-close/alerts/" + a.id + "/read",
                                  {},
                                )
                              }
                            >
                              {t("Read")}
                            </button>
                          )}
                    </div>
                  ))}
                </details>
              </section>
            ))}
            {closed && (
              <>
                <h3>
                  {t("Changes after close")} · {t(current.title)}
                </h3>
                {["record", "old", "new", "reason"].map((k) => (
                  <label key={k}>
                    {t(k)}
                    <input required name={k} />
                  </label>
                ))}
              </>
            )}
            {(closed || current.state !== "Final") && (
              <>
                <div className="webAct">{action}</div>
                <PhoneActionBar>{action}</PhoneActionBar>
              </>
            )}
          </form>
        )}
      </div>
      <details className="panel">
        <summary>
          {t("On-time record")} · 12 {t("months")}
        </summary>
        {d.past.map((r, i) => (
          <div className="entry" key={i}>
            {r.period} · {t(r.department)} · {r.project_id} · {t(r.state)}{" "}
            {r.onTime && t("On time")}
          </div>
        ))}
      </details>
      {!!d.adjustments.length && (
        <section className="panel">
          <h2>{t("Changes after close")}</h2>
          {d.adjustments.map((r) => (
            <p key={r.id}>
              {r.record} · {r.old_figures} → {r.new_figures} · {r.reason}
            </p>
          ))}
        </section>
      )}
    </>
  );
}
function Options({ actor, data: d, scope, send, t }) {
  const projectId =
    scope && scope !== "all"
      ? scope
      : d.who?.posts[0]?.project || d.rows?.[0]?.project_id;
  const [open, set] = useState(false),
    options = useServerData(
      open && actor.userId,
      "workflow/options",
      projectId,
    );
  const list = d.settings
    ? Object.entries(d.settings).map(([k, v]) => ["mis.close." + k, v])
    : Object.entries(options.data || {});
  return (
    projectId && (
      <details className="panel" onToggle={(e) => set(e.currentTarget.open)}>
        <summary>{t("Settings")}</summary>
        {options.error && <p role="alert">{options.error.message}</p>}
        {list.map(([code, value]) => (
          <form
            className="entry"
            key={code}
            onSubmit={(e) => {
              const input = values(e);
              send("workflow/options", {
                projectId,
                code,
                value: typeof value === "boolean" ? !value : input.value,
              });
            }}
          >
            <label>
              {code}
              {typeof value === "boolean" ? (
                <b>{t(value ? "On" : "Off")}</b>
              ) : (
                <input required name="value" defaultValue={value} />
              )}
            </label>
            <button>
              {t("Request change")} ·{" "}
              {typeof value === "boolean"
                ? t(value ? "Off" : "On")
                : t("Submit")}
            </button>
          </form>
        ))}
      </details>
    )
  );
}
export default function Pages(props) {
  const { actor, route, scope } = props,
    t = words(actor.language);
  const [count, set] = useState(0),
    [busy, lock] = useState(false),
    [message, show] = useState("");
  const [View, path, q] = {
    "/me": [Profile, "ui/me/profile", route.id ? { userId: route.id } : {}],
    "/hr/cover": [Cover, "hr/cover", {}],
    "/mis-close": [Close, "core/mis-close", route.q ? { period: route.q } : {}],
  }[route.path];
  const { data, error } = useServerData(
    actor.userId,
    path,
    scope,
    q,
    String(count),
    true,
  );
  async function send(url, body, method = "POST") {
    if (busy) return;
    lock(true);
    show("");
    try {
      const r = await api(url, { method, body });
      if (r?.link) location.hash = r.link;
      show(t(r?.instanceId ? "Submitted" : "Saved"));
      set((n) => n + 1);
    } catch (e) {
      show(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="updates" aria-busy={busy}>
      {message && (
        <div role="status" className="panel resultNote">
          {message}
          <button onClick={() => show("")}>{t("Close")}</button>
        </div>
      )}
      {error ? (
        <div role="alert">
          {error.message}
          {route.path === "/mis-close" && route.q && (
            <button onClick={() => jump("/mis-close", scope)}>
              {t("Month close")}
            </button>
          )}
          <button onClick={() => set((n) => n + 1)}>{t("Try again")}</button>
        </div>
      ) : !data ? (
        <p>{t("Loading")}</p>
      ) : (
        <>
          <View {...props} {...{ data, send, t }} />
          {actor.permissions.includes("ui.agentic.team") &&
            (data.self || data.settings) && (
              <Options {...{ data, actor, scope, send, t }} />
            )}
        </>
      )}
    </div>
  );
}
