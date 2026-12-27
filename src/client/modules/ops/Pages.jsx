import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { useEffect, useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Overview } from "../updates/Dashboard";
import { translate } from "./labels";
import "../updates/updates.css";
import "./ops.css";
import { operationsPages } from "./index";
import { ProjectPacks } from "./ProjectPacks";
import { todayIST } from "../../../shared/today.js";
const paths = Object.fromEntries(operationsPages.map((x) => [x.path, x.api]));
function review(r) {
  location.hash =
    "/work/approvals?" +
    new URLSearchParams({
      project: r.project_id,
      id: r.id,
      q: r.operation || (r.kind_detail && "IT_REQUISITION") || "OPS_POLICY",
    });
}
function Submit({ children }) {
  const button = (
    <button type="submit" className="opsPrimary">
      {children}
    </button>
  );
  return (
    <>
      <div className="webAct">{button}</div>
      <PhoneActionBar>{button}</PhoneActionBar>
    </>
  );
}
const values = (e) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
const phoneMetrics = {
  "Waiting management": "ops phone Waiting management",
  "Emergency overrides": "Overrides",
  "Leavers to remove": "Leavers",
  "High-risk roles": "High risk",
};
function Home({ data, t, route }) {
  const phone = usePhone();
  const [active, select] = useState("");
  const config = {
    titleKey: t("Super Admin"),
    tiles: data.tiles.map((r) => ({ key: r.key, labelKey: t(r.key) })),
  };
  return (
    <>
      <PageHeader
        t={t}
        title={t("Super Admin")}
        status={t("Company overview")}
        back={() => {
          location.hash = "/home";
        }}
      />
      <Overview {...{ data, config, route }} top />
      <div className="opsGrid">
        {data.groups.map((g) => {
          const selected = g.items.find((m) => m.key === active);
          return (
            <section key={g.name} className="panel stack">
              <div className="band">
                <b>{t(g.name)}</b>
                {g.link && (
                  <button
                    className="opsLink"
                    onClick={() => (location.hash = g.link)}
                  >
                    {t("Open")} →
                  </button>
                )}
              </div>
              <div className="opsMetrics">
                {g.items.map((m) => {
                  const tile = data.tiles.find((k) => k.key === m.key);
                  const text = [
                    "Storage used",
                    "Version",
                    "Last monthly",
                    "Last weekly",
                    "Period",
                    "Next due",
                    "Last audit check",
                  ].includes(m.key);
                  return (
                    <button
                      key={m.key}
                      title={t(m.key)}
                      aria-label={phone ? t(m.key) + " " + (text ? m.lines[0] || "—" : m.value) : undefined}
                      aria-pressed={active === m.key}
                      className={
                        m.value &&
                        [
                          "Overdue",
                          "Failed",
                          "Locked",
                          "Audit record check failed",
                        ].includes(m.key)
                          ? "warn"
                          : ""
                      }
                      onClick={() => select(active === m.key ? "" : m.key)}
                    >
                      <small>{t(phone ? phoneMetrics[m.key] ?? m.key : m.key)}</small>
                      <strong className={text ? "opsDetail" : ""}>
                        {text ? m.lines[0] || "—" : m.value}
                      </strong>
                      {tile?.compare && (
                        <small>
                          {t(tile.compare.word)} {tile.compare.change}
                        </small>
                      )}
                    </button>
                  );
                })}
              </div>
              {selected && (
                <div className="opsList">
                  {selected.lines.length
                    ? selected.lines.map((l, i) => (
                        <div key={i} className="entry">
                          {l}
                        </div>
                      ))
                    : t("No records")}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <Overview {...{ data, config, route }} />
    </>
  );
}
function Raise({ data, send, t }) {
  const [kind, choose] = useState("role"),
    [project, setProject] = useState(data.raise[0]);
  const pick = (name, label, options) => (
    <label>
      {t(label)}
      <select name={name} required={kind !== "removal"}>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name || o.designation || o.id}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <form
      className="panel"
      onSubmit={(e) => {
        const body = values(e);
        if (body.limitPaise)
          return send("iam/requisitions", {
            ...body,
            limitPaise: Number(body.limitPaise),
          });
        send("iam/requisitions", body);
      }}
    >
      <b>{t("Raise an IT requisition")}</b>
      <div className="fields">
        <label>
          {t("Project")}
          <select
            name="projectId"
            value={project}
            onChange={(e) => setProject(e.target.value)}
          >
            {data.raise.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          {t("Request type")}
          <select
            name="kind"
            value={kind}
            onChange={(e) => choose(e.target.value)}
          >
            {data.kinds.map((k) => (
              <option value={k} key={k}>
                {t(k)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {kind === "account" ? (
        <>
          {pick(
            "staffId",
            "HR joiner",
            data.joiners.filter((r) => r.project_id === project),
          )}
          <label>
            {t("Login")}
            <input name="login" required />
          </label>
          <label>
            {t("Email")}
            <input name="email" type="email" required />
          </label>
        </>
      ) : (
        pick("subjectId", "Person", data.people)
      )}
      {[
        "role",
        "module",
        "posting",
        "transfer",
        "temporary",
        "account",
        "limit",
        "removal",
      ].includes(kind) &&
        pick(
          "role",
          "Role",
          kind === "removal"
            ? [{ id: "", name: t("All project roles") }, ...data.roles]
            : data.roles,
        )}
      {kind === "posting" &&
        pick(
          "site",
          "Site",
          data.sites
            .filter((r) => r.project_id === project)
            .map((r) => ({ ...r, id: r.code })),
        )}
      {kind === "temporary" && (
        <label>
          {t("End date")}
          <input name="endDate" type="date" required />
        </label>
      )}
      {kind === "transfer" && (
        <>
          {pick(
            "destination",
            "Destination",
            data.raise.filter((x) => x !== project).map((id) => ({ id })),
          )}
          <label>
            {t("Last day")}
            <input type="date" name="lastDay" required />
          </label>
        </>
      )}
      {kind === "limit" && (
        <label>
          {t("Limit in paise")}
          <input name="limitPaise" type="number" min="0" required />
        </label>
      )}
      <label>
        {t("Reason")}
        <textarea name="reason" required maxLength={200} />
      </label>
      <Submit>{t("Submit")}</Submit>
    </form>
  );
}
function Requisitions(props) {
  const { data, send, t, actor, route } = props;
  const [chosen, set] = useState(route.id || data.rows[0]?.id);
  return (
    <>
      <PageHeader
        t={t}
        title={t("IT requisitions")}
        back={() => {
          location.hash = "/home";
        }}
      />
      <div className={data.raise.length ? "split" : "stack"}>
        {data.raise.length > 0 && <Raise {...props} />}
        <section className="panel stack">
          <b>
            {t("Requests")} · {data.rows.length}
          </b>
          {!data.rows.length && <small>{t("No records")}</small>}
          {data.rows.map((r) => (
            <article className="entry" key={r.id}>
              <button
                className="band"
                aria-pressed={chosen === r.id}
                onClick={() => set(chosen === r.id ? "" : r.id)}
              >
                <b>
                  {t(r.kind_detail)} · {r.details.name}
                </b>
                <span>
                  {t(r.state)} · {r.age} {t("days")}
                </span>
              </button>
              {chosen === r.id && (
                <>
                  <small>
                    {r.number} · {r.project_id} · {t("Due")} {r.due_on}
                  </small>
                  <p>{r.reference}</p>
                  {Object.entries(r.details)
                    .filter(([k]) => k !== "name")
                    .map(([k, v]) => (
                      <div key={k}>
                        {t(k)} · {String(v)}
                      </div>
                    ))}
                  {r.evidence && (
                    <p>{Object.values(JSON.parse(r.evidence)).join(" · ")}</p>
                  )}
                  <button onClick={() => review(r)}>
                    {t("Review approvals")}
                  </button>
                  {r.state === "IT" &&
                    actor.permissions.includes("iam.requisition.fulfil") && (
                      <form
                        onSubmit={(e) =>
                          send("iam/requisitions/" + r.id + "/fulfil", {
                            ...values(e),
                            checked: true,
                          })
                        }
                      >
                        <label className="opsCheck">
                          <input type="checkbox" required />
                          {t("Person, scope and approval checked")}
                        </label>
                        <label>
                          {t("What was done")}
                          <input name="done" required maxLength={200} />
                        </label>
                        <label>
                          {t("Evidence reference")}
                          <input name="evidence" required maxLength={200} />
                        </label>
                        <Submit>{t("Done with evidence")}</Submit>
                      </form>
                    )}
                </>
              )}
            </article>
          ))}
        </section>
      </div>
    </>
  );
}
function Backups({ data: d, send, t, actor, tabs }) {
  const [reason, note] = useState(""),
    [code, set] = useState("ops.backup.monthly_day");
  const it = actor.permissions.includes("ops.backup.run"),
    s = d.schedule;
  const names = [
    ...Object.keys(s.params).map((k) => "ops.backup." + k),
    "ops.opt.weekly",
    "ops.opt.daily",
  ];
  const val = code.startsWith("ops.opt.")
    ? s[code.slice(8)]
    : s.params[code.slice(11)];
  return (
    <>
      <PageHeader
        t={t}
        title={t("Backups")}
        back={() => {
          location.hash = "/home";
        }}
      />
      {tabs}
      <div className="split">
        <div className="stack">
          <section className="panel stack">
            <b>{t("Schedules")} · {t("IST")}</b>
            {["monthly", "weekly", "daily"].map((k) => (
              <div className="entry" key={k}>
                <b>
                  {t(k)} ·{" "}
                  {t(k === "monthly" ? "Compulsory" : s[k] ? "On" : "Off")}
                </b>
                <small>
                  {d.next[k] && d.next[k] + " " + s.params.time + " · "}
                  {t("Keep")} {s.params[k + "_keep"]}
                </small>
              </div>
            ))}
            {d.warning && (
              <div className="warn">
                {t("Monthly backup needs verification")} · {d.warning}
              </div>
            )}
            <small>
              {t("Before MIS close")} · {t("Keep")} {s.params.mis_keep}
            </small>
            <span className="tag">
              {d.quarter} ·{" "}
              {t(d.tested ? "Restore tested" : "Restore test due")}
            </span>
            {it && (
              <details>
                <summary>{t("Request change")}</summary>
                <form
                  onSubmit={(e) => {
                    const v = values(e).value;
                    send("ops/backups/schedule", {
                      code,
                      value:
                        typeof val === "boolean"
                          ? v === "true"
                          : typeof val === "string"
                            ? v
                            : Number(v),
                    });
                  }}
                >
                  <select
                    aria-label={t("Settings")}
                    value={code}
                    onChange={(e) => set(e.target.value)}
                  >
                    {names.map((n) => (
                      <option value={n} key={n}>
                        {t(n.split(".").pop())}
                      </option>
                    ))}
                  </select>
                  {typeof val === "boolean" ? (
                    <select key={code} name="value" defaultValue={String(val)}>
                      <option value="true">{t("On")}</option>
                      <option value="false">{t("Off")}</option>
                    </select>
                  ) : (
                    <input
                      key={code}
                      type={typeof val === "string" ? "time" : "number"}
                      name="value"
                      defaultValue={val}
                      required
                    />
                  )}
                  <button>{t("Send to Director")}</button>
                </form>
              </details>
            )}
          </section>
          <div className="panel stack">
            <b>{t("Second location")}</b>
            {s.target || t("Separate storage required")}
            {it && d.targets.length > 0 && (
              <form onSubmit={(e) => send("ops/backups/location", values(e))}>
                <select name="target" aria-label={t("Second location")}>
                  {d.targets.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                <button>{t("Save")}</button>
              </form>
            )}
          </div>
        </div>
        <div className="stack">
          {it && (
            <form
              className="panel"
              onSubmit={(e) =>
                send("ops/backups/run", {
                  ...values(e),
                  monthly: new FormData(e.currentTarget).has("monthly"),
                })
              }
            >
              <label>
                {t("Reason")}
                <input
                  name="reason"
                  value={reason}
                  onChange={(e) => note(e.target.value)}
                  maxLength={200}
                  required
                />
              </label>
              {d.warning && (
                <label className="opsCheck">
                  <input name="monthly" type="checkbox" defaultChecked />
                  {t("Recover missed monthly backup")}
                </label>
              )}
              <Submit>{t("Run backup now")}</Submit>
            </form>
          )}
          <section className="panel stack">
            <b>
              {t("History")} · {d.history.length}
            </b>
            {!d.history.length && t("No records")}
            {d.history.map((r) => (
              <details key={r.id}>
                <summary className={r.state === "Failed" ? "warn" : ""}>
                  {t(r.cadence)} · {todayIST(r.created_at)} ·{" "}
                  {t(r.purged_at ? "Expired" : r.state)}
                </summary>
                <div className="stack">
                  <small>
                    {r.id} · {r.reason}
                  </small>
                  {r.state === "Running" ? null : r.failure ? (
                    t(r.failure)
                  ) : (
                    <small>
                      {r.bytes} {t("B")} · {r.summary?.fileCount} {t("Files")} ·{" "}
                      {r.summary?.rows} {t("Rows")}
                    </small>
                  )}
                  {it &&
                    !r.purged_at &&
                    r.bytes > 0 &&
                    r.state !== "Running" && (
                      <div className="band">
                        <button
                          onClick={() =>
                            send("ops/backups/" + r.id + "/verify", {})
                          }
                        >
                          {t("Verify")}
                        </button>
                        {r.state === "Verified" && (
                          <>
                            <button
                              disabled={!reason.trim()}
                              onClick={() =>
                                send(
                                  "ops/backups/" + r.id + "/download-request",
                                  { reason },
                                )
                              }
                            >
                              {t("Request download")}
                            </button>
                            <button
                              disabled={!reason.trim()}
                              onClick={() =>
                                send("ops/restores", { backupId: r.id, reason })
                              }
                            >
                              {t("Request restore")}
                            </button>
                          </>
                        )}
                      </div>
                    )}
                </div>
              </details>
            ))}
          </section>
          <section className="panel stack">
            <b>
              {t("Requests")} · {d.requests.length + d.changes.length}
            </b>
            {[...d.changes, ...d.requests].map((r) => (
              <div className="entry" key={r.id}>
                {r.code || t(r.operation)} · {r.setting || r.reason} ·{" "}
                {t(r.state || "Management")}
                <button onClick={() => review(r)}>
                  {t("Review approvals")}
                </button>
                {r.created_by === actor.userId &&
                  r.state === "APPROVED" &&
                  !r.used_at &&
                  (r.operation === "OPS_DOWNLOAD" ? (
                    <button
                      onClick={() =>
                        send(
                          "ops/backups/" + r.backup_id + "/download",
                          { requestId: r.id },
                          r.backup_id,
                        )
                      }
                    >
                      {t("Download")}
                    </button>
                  ) : (
                    <button
                      onClick={() => send("ops/restores/" + r.id + "/test", {})}
                    >
                      {t("Test restore")}
                    </button>
                  ))}
              </div>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}
function BackupPages(props) {
  const { actor } = props,
    t = translate(actor.language),
    company = actor.permissions.includes("admin.super.view"),
    projects = useServerData(actor.userId, "ops/project-backups");
  const [tab, open] = useState(
    company && !/[?&]tab=project(&|$)/.test(location.hash)
      ? "company"
      : "project",
  );
  // With the flag off only the company page exists.
  const both = company && projects.error?.status !== 404;
  const tabs = both && (
    <div role="tablist" aria-label={t("Backups")} className="packTabs">
      {[
        ["company", "Company (all)"],
        ["project", "Project-wise"],
      ].map(([key, label]) => (
        <button
          type="button"
          role="tab"
          key={key}
          aria-selected={tab === key}
          onClick={() => open(key)}
        >
          {t(label)}
        </button>
      ))}
    </div>
  );
  if (tab === "company" || (company && !both))
    return <Register {...props} tabs={tabs} />;
  return <ProjectPacks {...{ actor, t, tabs }} />;
}
export default function Pages(props) {
  return props.route.path === "/admin/backups" ? (
    <BackupPages {...props} />
  ) : (
    <Register {...props} />
  );
}
function Register({ actor, route, scope, tabs }) {
  const [count, set] = useState(0),
    [busy, lock] = useState(false),
    [message, show] = useState(""),
    [watched, watch] = useState(null);
  const path = paths[route.path],
    t = translate(actor.language);
  const { data, error } = useServerData(
    actor.userId,
    path,
    scope,
    {},
    String(count),
    true,
  );
  const running =
    path === "ops/backups" && data?.history.some((r) => r.state === "Running");
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => set((n) => n + 1), 3000);
    return () => clearInterval(timer);
  }, [running]);
  // The notice says Running until the backup ends, then its result.
  const ended =
    path === "ops/backups" &&
    watched &&
    data !== watched.before &&
    data?.history.find((r) => r.id === watched.id && r.state !== "Running");
  useEffect(() => {
    if (!ended) return;
    show(t(ended.failure || ended.state));
    watch(null);
  }, [ended]);
  async function send(path, body, file = "") {
    if (busy) return;
    lock(true);
    show("");
    try {
      if (file) {
        const res = await fetch("/api/v1/" + path, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw Error((await res.json()).error.message);
        const link = document.createElement("a");
        link.href = URL.createObjectURL(await res.blob());
        link.download = file + ".cls";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        show(t("Downloaded"));
      } else {
        const r = await api(path, { method: "POST", body });
        show(t(r.error || r.state || "Submitted"));
        if (r.state === "Running") watch({ id: r.id, before: data });
      }
      set((n) => n + 1);
    } catch (e) {
      show(t(e.message));
    } finally {
      lock(false);
    }
  }
  const View =
    path === "admin/super/home"
      ? Home
      : path === "ops/backups"
        ? Backups
        : Requisitions;
  return (
    <div className="updates ops" aria-busy={busy}>
      {message && (
        <div className="panel resultNote" role="status">
          {message}
          <button onClick={() => show("")}>{t("Close")}</button>
        </div>
      )}
      {error ? (
        <div role="alert">
          {error.message}
          <button onClick={() => set((n) => n + 1)}>{t("Try again")}</button>
        </div>
      ) : !data ? (
        <p>{t("Loading")}</p>
      ) : (
        <View {...{ actor, data, t, send, route, tabs }} />
      )}
    </div>
  );
}
