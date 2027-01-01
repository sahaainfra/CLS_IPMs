import { BellRing, ChevronRight, CircleAlert, MessagesSquare, Settings2 } from "lucide-react";
import { useState } from "react";
import {
  acts,
  alertsPath,
  approvalTo,
  classes,
  closedGroups,
  departmentCodes,
  departments,
  logReport,
  modes,
  postStates,
  unroutedReport,
} from "../../../shared/approvalAlerts";
import { longDateTime } from "../../../shared/longDate";
import { say } from "../../../shared/words/say";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useSend } from "../proc/parts";
import "../fin/accountSettings.css";
import "./approval.css";
// Which papers are told to which groups when they are approved, the groups with a
// list of their own, and what was posted.
const tabs = [
  ["", "Papers"],
  ["groups", "Groups"],
  ["log", "Posted alerts"],
];
const Word = ({ tone = undefined, children }) => (
  <span className="accState" data-tone={tone}>
    {children}
  </span>
);
const classTones = { PERSONAL: "bad", CONFIDENTIAL: "bad" };
const file = (key, format, q = {}) =>
  "/api/v1/ntf/approval-reports/" + key + "/file?" + new URLSearchParams({ format, ...q });
const Files = ({ report, q = {}, t }) => (
  <>
    <a className="alFile" href={file(report, "xlsx", q)} download>
      {t("Excel")}
    </a>
    <a className="alFile" href={file(report, "pdf", q)} download>
      {t("PDF")}
    </a>
  </>
);
const groupName = (r, t) =>
  r.kind === "PROJECT" ? t("Group of the project") : r.kind === "DEPARTMENT" ? t(r.title) : (r.title ?? t("Closed group"));
export default function AlertSettings({ actor, route, go, scope, hasPath }) {
  const t = (key, values = {}) => say(actor.language, key, values),
    tab = tabs.some(([q]) => q === route.q) ? route.q : "",
    Body = { "": Papers, groups: Groups, log: Log }[tab];
  return (
    <div className="accPage apPage alPage">
      <PageHeader
        title={t("Approval alerts")}
        parent={t("Administration")}
        glyph={<BellRing />}
        t={t}
        back={() => go(hasPath("/core/home") ? "/core/home" : "/home", "All", "", scope)}
      />
      <DeskTabs label={t("Approval alerts")}>
        {tabs.map(([q, label]) => (
          <button key={q} type="button" aria-pressed={tab === q} onClick={() => go(alertsPath, "All", "", scope, q ? { q } : {})}>
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      <Body key={tab} {...{ t, go, scope }} />
    </div>
  );
}
const Wait = ({ error, t }) => (error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>);
// ---------- the papers ----------
function Papers({ t }) {
  const [round, again] = useState(0),
    [sheet, open] = useState(null),
    { data: d, error } = useServerData(true, "ntf/approval-events", "", undefined, String(round), true),
    done = () => {
      open(null);
      again((n) => n + 1);
    };
  if (!d) return <Wait {...{ error, t }} />;
  const modules = departmentCodes
    .map((code) => ({ code, list: d.events.filter((e) => e.department === code) }))
    .filter((x) => x.list.length);
  return (
    <>
      {d.unrouted.length > 0 && (
        <section className="accCard" data-section="unrouted">
          <DeskSection title={t("Not routed")} icon={CircleAlert} count={d.unrouted.length} initial={false}>
            <p className="accNote">{t("No group is told when these papers are approved.")}</p>
            <div className="alBar">
              <Files report={unroutedReport} t={t} />
            </div>
            <ul className="accRows">
              {d.unrouted.map((x) => (
                <li key={x.docType} data-type={x.docType}>
                  <button type="button" className="workRow accPick" onClick={() => open({ paper: x })}>
                    <span>
                      <b>{x.title ? t(x.title) : x.docType}</b>
                      <small>
                        {[x.title && x.docType, t("{n} approved so far", { n: x.approved })].filter(Boolean).join(" · ")}
                      </small>
                    </span>
                    <Word tone="bad">{t("Not routed")}</Word>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      )}
      {d.settings && (
        <section className="accCard">
          <DeskSection title={t("For the whole company")} icon={Settings2}>
            <ul className="accLevels">
              <li>
                <span>{t("Evening message at")}</span>
                <b>{d.settings.eveningAt}</b>
              </li>
              <li>
                <span>{t("Heads keep the confidential cards")}</span>
                <b>{t(d.settings.headsKeep ? "On" : "Off")}</b>
              </li>
              <li>
                <span>
                  {t("Messages to phones")}
                  <small>{t("No sender is connected. Messages only wait in a list.")}</small>
                </span>
                <b>{t(d.settings.phonePush ? "On" : "Off")}</b>
              </li>
            </ul>
            {d.mayChangeSettings && (
              <div className="alBar">
                <button type="button" className="alSmall" onClick={() => open({ settings: true })}>
                  {t("Change")}
                </button>
              </div>
            )}
          </DeskSection>
        </section>
      )}
      {modules.map(({ code, list }) => (
        <section key={code} className="accCard" data-section={code}>
          <DeskSection title={t(departments[code].label)} icon={BellRing} count={list.length} initial={code === "ACCOUNTS" || code === "PURCHASE"}>
            <ul className="accRows">
              {list.map((e) => (
                <li key={e.docType} data-type={e.docType}>
                  <Row e={e} t={t} open={() => open({ event: e })} />
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      ))}
      {(sheet?.event || sheet?.paper) && <RouteSheet {...{ sheet, d, t, done }} close={() => open(null)} />}
      {sheet?.settings && <SettingsSheet {...{ t, done }} s={d.settings} close={() => open(null)} />}
    </>
  );
}
function Row({ e, t, open }) {
  const everywhere = e.routes.filter((r) => !r.project),
    apart = e.routes.length - everywhere.length,
    how = [...new Set(everywhere.map((r) => r.mode))].map((m) => t(modes[m])).join(", "),
    body = (
      <>
        <span className="alRow">
          <b>
            {t(e.title)} <small>{e.docType}</small>
          </b>
          <small>
            {everywhere.map((r) => groupName(r, t) + (r.showAmount ? "" : " (" + t("No amount") + ")")).join(" · ") || t("No group")}
            {apart > 0 && " · " + t("{n} for one project", { n: apart })}
          </small>
          <small>
            {[
              e.finalAct === "RELEASED" && t("At the release"),
              how,
              e.postRejected && t("Rejections too"),
              e.lastPosted ? t("Last posted {time}", { time: longDateTime(e.lastPosted) }) : t("Not posted yet"),
            ]
              .filter(Boolean)
              .join(" · ")}
            {e.failed > 0 && <span className="alFailed"> · {t("{n} failed", { n: e.failed })}</span>}
          </small>
        </span>
        {e.sensitivity !== "NORMAL" && <Word tone={classTones[e.sensitivity]}>{t(classes[e.sensitivity])}</Word>}
      </>
    );
  return e.mayChange ? (
    <button type="button" className="workRow accPick" onClick={open}>
      {body}
      <ChevronRight size={16} aria-hidden="true" />
    </button>
  ) : (
    <div className="accPick apGroup">{body}</div>
  );
}
function RouteSheet({ sheet, d, t, close, done }) {
  const { event: e, paper } = sheet,
    type = e?.docType ?? paper.docType,
    closed = e ? e.sensitivity !== "NORMAL" : /^(HR|PAY|WAGE|pay)[_.]/.test(type),
    [project, pick] = useState(d.everyProject ? "" : (d.projects[0]?.code ?? "")),
    [department, place] = useState(e?.department ?? ""),
    [rejected, tellRejected] = useState(!!e?.postRejected),
    start = (code) =>
      new Map((e?.routes ?? []).filter((r) => (r.project ?? "") === code && !r.closed).map((r) => [r.kind + "|" + (r.group ?? ""), r])),
    [chosen, choose] = useState(() => start(project)),
    { busy, send, error } = useSend("ntf/approval-routes/", t),
    options = [
      ...(closed ? [] : [{ kind: "PROJECT", group: null, name: t("Group of the project") }]),
      ...departmentCodes
        .filter((code) => !closed || closedGroups.includes(code))
        .map((code) => ({ kind: "DEPARTMENT", group: code, name: t(departments[code].label) })),
      ...(closed ? [] : d.custom.map((c) => ({ kind: "CUSTOM", group: c.id, name: c.title }))),
    ],
    set = (key, value) => {
      const next = new Map(chosen);
      if (value) next.set(key, value);
      else next.delete(key);
      choose(next);
    };
  return (
    <Overlay title={t(e?.title ?? paper.title ?? type)} close={close} t={t}>
      <form
        className="accForm alForm"
        onSubmit={(x) => {
          x.preventDefault();
          send(
            type,
            "PUT",
            {
              projectId: project || null,
              groups: [...chosen.values()].map(({ kind, group, showAmount, mode }) => ({ kind, group, showAmount, mode })),
              postRejected: rejected,
              department: department || undefined,
              reason: new FormData(x.currentTarget).get("reason"),
            },
            done,
          );
        }}
      >
        {closed && <p className="accNote">{t("This paper goes to Accounts, HR and Payroll or Management only")}</p>}
        {!e && (
          <label>
            {t("Department")}
            <select required value={department} onChange={(x) => place(x.target.value)}>
              <option value="">{t("Choose")}</option>
              {departmentCodes.map((code) => (
                <option key={code} value={code}>
                  {t(departments[code].label)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("Project")}
          <select
            value={project}
            onChange={(x) => {
              pick(x.target.value);
              choose(start(x.target.value));
            }}
          >
            {d.everyProject && <option value="">{t("All projects")}</option>}
            {d.projects.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="alGroups">
          <legend>{t("Groups that are told")}</legend>
          {options.map((o) => {
            const key = o.kind + "|" + (o.group ?? ""),
              on = chosen.get(key);
            return (
              <div key={key} className="alGroup" data-on={on ? "" : undefined} data-group={o.group ?? o.kind}>
                <label className="alCheck">
                  <input
                    type="checkbox"
                    checked={!!on}
                    onChange={(x) =>
                      set(key, x.target.checked ? { kind: o.kind, group: o.group, showAmount: o.kind !== "PROJECT", mode: "INSTANT" } : null)
                    }
                  />
                  {o.name}
                </label>
                {on && (
                  <div className="alHow">
                    <label className="alCheck">
                      <input type="checkbox" checked={on.showAmount} onChange={(x) => set(key, { ...on, showAmount: x.target.checked })} />
                      {t("Show the amount")}
                    </label>
                    <select aria-label={t("When")} value={on.mode} onChange={(x) => set(key, { ...on, mode: x.target.value })}>
                      {Object.entries(modes).map(([m, label]) => (
                        <option key={m} value={m}>
                          {t(label)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
        <label className="alCheck">
          <input type="checkbox" checked={rejected} onChange={(x) => tellRejected(x.target.checked)} />
          {t("Tell a rejection at the last step too")}
        </label>
        <label>
          {t("Reason")}
          <textarea name="reason" rows={2} required maxLength={300} />
        </label>
        {error}
        <button type="submit" className="primary" disabled={busy}>
          {t("Save")}
        </button>
      </form>
    </Overlay>
  );
}
function SettingsSheet({ s, t, close, done }) {
  const { busy, send, error } = useSend("ntf/approval-settings", t);
  return (
    <Overlay title={t("For the whole company")} close={close} t={t}>
      <form
        className="accForm alForm"
        onSubmit={(x) => {
          x.preventDefault();
          const f = new FormData(x.currentTarget);
          send("", "PUT", { eveningAt: f.get("evening"), headsKeep: f.has("heads"), phonePush: f.has("push") }, done);
        }}
      >
        <label>
          {t("Evening message at")}
          <input type="time" name="evening" required defaultValue={s.eveningAt} />
        </label>
        <label className="alCheck">
          <input type="checkbox" name="heads" defaultChecked={s.headsKeep} />
          {t("Heads keep the confidential cards")}
        </label>
        <label className="alCheck">
          <input type="checkbox" name="push" defaultChecked={s.phonePush} />
          {t("Messages to phones")}
        </label>
        <p className="accNote">{t("No sender is connected. Messages only wait in a list.")}</p>
        {error}
        <button type="submit" className="primary" disabled={busy}>
          {t("Save")}
        </button>
      </form>
    </Overlay>
  );
}
// ---------- groups with a list of their own ----------
function Groups({ t }) {
  const [round, again] = useState(0),
    [sheet, open] = useState(null),
    { data: d, error } = useServerData(true, "ntf/approval-groups", "", undefined, String(round), true);
  if (!d) return <Wait {...{ error, t }} />;
  return (
    <section className="accCard">
      <DeskSection title={t("Groups with their own list")} icon={MessagesSquare} count={d.groups.length}>
        <p className="accNote">{t("Each project and each department has its group already. Its people follow from their roles.")}</p>
        <div className="alBar">
          <button type="button" className="alSmall" onClick={() => open({})}>
            {t("New group")}
          </button>
        </div>
        <ul className="accRows">
          {d.groups.map((g) => (
            <li key={g.id} data-group={g.title}>
              <button type="button" className="workRow accPick" onClick={() => open(g)}>
                <span>
                  <b>{g.title}</b>
                  <small>{g.members.map((m) => m.name).join(", ")}</small>
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </DeskSection>
      {sheet && (
        <GroupSheet
          {...{ t, sheet }}
          people={d.people}
          close={() => open(null)}
          done={() => {
            open(null);
            again((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}
function GroupSheet({ sheet, people, t, close, done }) {
  const { busy, send, error } = useSend("ntf/approval-groups", t),
    path = sheet.id ? "/" + sheet.id : "",
    method = sheet.id ? "PUT" : "POST",
    inside = new Set((sheet.members ?? []).map((m) => m.id));
  return (
    <Overlay title={sheet.title ?? t("New group")} close={close} t={t}>
      <form
        className="accForm alForm"
        onSubmit={(x) => {
          x.preventDefault();
          const f = new FormData(x.currentTarget);
          send(path, method, { title: f.get("title"), members: f.getAll("member") }, done);
        }}
      >
        <label>
          {t("Name of the group")}
          <input name="title" required maxLength={80} defaultValue={sheet.title ?? ""} />
        </label>
        <fieldset className="alGroups">
          <legend>{t("People")}</legend>
          <div className="alPeople">
            {people.map((p) => (
              <label key={p.id} className="alCheck">
                <input type="checkbox" name="member" value={p.id} defaultChecked={inside.has(p.id)} />
                <span>
                  {p.name} {p.designation && <small>{t(p.designation)}</small>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {error}
        <button type="submit" className="primary" disabled={busy}>
          {t("Save")}
        </button>
        {sheet.id && (
          <button type="button" disabled={busy} onClick={() => send(path, "PUT", { close: true }, done)}>
            {t("Close the group")}
          </button>
        )}
      </form>
    </Overlay>
  );
}
// ---------- what was posted ----------
const tone = { POSTED: "good", FAILED: "bad" };
function Log({ t, go, scope }) {
  const [q, filter] = useState({ status: "", from: "", to: "", page: 1 }),
    [round, again] = useState(0),
    query = Object.fromEntries(Object.entries(q).filter(([, v]) => v !== "")),
    { data: d, error } = useServerData(true, "ntf/approval-posts", "", query, String(round), true),
    { busy, send, error: failed } = useSend("ntf/approval-posts/", t),
    change = (part) => filter({ ...q, page: 1, ...part });
  const { page: _page, ...period } = query;
  return (
    <section className="accCard">
      <div className="alBar">
        <label>
          {t("From")}
          <input type="date" value={q.from} max={q.to || undefined} onChange={(e) => change({ from: e.target.value })} />
        </label>
        <label>
          {t("To")}
          <input type="date" value={q.to} min={q.from || undefined} onChange={(e) => change({ to: e.target.value })} />
        </label>
        <label>
          {t("Status")}
          <select value={q.status} onChange={(e) => change({ status: e.target.value })}>
            <option value="">{t("All")}</option>
            {Object.entries(postStates).map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <Files report={logReport} q={period} t={t} />
      </div>
      {failed}
      {!d ? (
        <Wait {...{ error, t }} />
      ) : (
        <>
          <p className="accNote" data-sums>
            {t("{posted} posted, {failed} failed, {queued} waiting, {muted} muted readers", d.sums)}
          </p>
          {d.rows.length ? (
            <div className="accTable">
              <table>
                <thead>
                  <tr>
                    <th>{t("Paper")}</th>
                    <th>{t("Group")}</th>
                    <th>{t("Posted at")}</th>
                    <th className="num">{t("Muted by")}</th>
                    <th>{t("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.rows.map((r) => (
                    <tr key={r.id} data-post={r.docNo ?? "closed"}>
                      <th scope="row">
                        {r.docId ? (
                          <button type="button" className="accLink" onClick={() => go(approvalTo(r.docType, r.docId), "All", "", scope)}>
                            {r.docNo}
                          </button>
                        ) : (
                          t("No access")
                        )}
                        <small>
                          {[t(acts[r.act]), t(r.title), r.cycle > 1 && t("Cycle {n}", { n: r.cycle })].filter(Boolean).join(" · ")}
                        </small>
                      </th>
                      <td data-name={t("Group")}>
                        {r.group.kind === "PROJECT" ? r.group.projectName : r.group.kind === "DEPARTMENT" ? t(r.group.title) : r.group.title}
                      </td>
                      <td data-name={t("Posted at")}>{r.postedAt ? longDateTime(r.postedAt) : "–"}</td>
                      <td data-name={t("Muted by")} className="num">
                        {r.muted}
                      </td>
                      <td data-name={t("Status")}>
                        <span className="alSummary">
                          <Word tone={tone[r.state]}>{t(postStates[r.state])}</Word>
                          {r.failure && <small>{t(r.failure)}</small>}
                          {r.state === "FAILED" && (
                            <button type="button" className="alSmall" disabled={busy} onClick={() => send(r.id + "/retry", "POST", {}, () => again((n) => n + 1))}>
                              {t("Try again")}
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="accNote">{t("Nothing was posted in this period")}</p>
          )}
          {d.page.total > d.page.size && (
            <div className="alPager">
              <button type="button" className="alSmall" disabled={q.page <= 1} onClick={() => filter({ ...q, page: q.page - 1 })}>
                {t("Previous")}
              </button>
              <span>
                {q.page} / {Math.ceil(d.page.total / d.page.size)}
              </span>
              <button type="button" className="alSmall" disabled={q.page * d.page.size >= d.page.total} onClick={() => filter({ ...q, page: q.page + 1 })}>
                {t("Next")}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
