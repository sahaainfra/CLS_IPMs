import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { WbsTree } from "./Wbs";
import Wizard from "./Wizard";
import Summary from "./Summary";
import { Field } from "./Field";
import { Boq } from "./Boq";
import { Coordination } from "./Coordination";
import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { StepBar } from "../../platform/workdesk/StepBar";
import {
  HeaderActions,
  PageHeader,
  usePhone,
} from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import {
  projectPage,
  projectPages,
  steps,
  documentPage,
} from "../../../shared/projectPages";
import { money, projectText, stateLabel } from "./labels";
import { value } from "./home/homeConfig";
import { Editor } from "./Editor";
import "./projects.css";

const pairs = {
  "baseline-pack": "baseline-packs",
  "work-package": "work-packages",
  project: "projects",
  version: "versions",
  meeting: "meetings",
  risk: "risks",
  issue: "issues",
};
function Facts({ entries, t }) {
  return (
    <dl className="facts">
      {entries
        .filter(([, v]) => v != null && v !== "")
        .map(([k, v]) => (
          <div key={k}>
            <dt>{t(k)}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}
function Portfolio({ rows, t, go, filter }) {
  const focus =
    filter === "contract"
      ? "Contract value"
      : filter === "done"
        ? "Work done"
        : null;
  return (
    <>
      {focus && <h2>{t(focus)}</h2>}
      <section className="panel worklist">
        {rows.map((p) => (
          <button
            className="workRow projCard"
            key={p.code}
            onClick={() => go("/proj/project", "All", "", p.code)}
          >
            <span>
              <b>{p.name}</b>
              <span className="muted">
                {[p.code, p.place, p.client, p.work]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <span>
              <strong>
                {filter === "contract"
                  ? money(p.valuePaise)
                  : value("contract", p.valuePaise)}{" "}
                · {p.done}%
              </strong>
              <progress aria-label={t("Work done")} value={p.done} max={100} />
            </span>
          </button>
        ))}
      </section>
    </>
  );
}
function Overview({ row, t, go, hasPath }) {
  const r = row.report,
    phone = usePhone();
  return (
    <article className="panel padBox stack">
      <div className="heading">
        <h2>{row.name}</h2>
        <small className="muted">
          {row.number} · {row.projectId} · {row.place}
        </small>
      </div>
      <p>
        {row.client} · {row.work}
      </p>
      {row.gaps?.map((m) => (
        <p key={m}>{t(m)}</p>
      ))}
      <progress aria-label={t("Work done")} max={100} value={r.done} />
      <Facts
        t={t}
        entries={[
          ["Contract value", money(r.contract)],
          ["Planned", r.planned == null ? null : r.planned + "%"],
          ["Work done", r.done + "%"],
          ["Billed", r.billed == null ? null : r.billed + "%"],
          ["Reporting date", r.asOf],
          ["Start", row.start],
          ["End", row.end],
          ["Site", row.sites.map((s) => s.title).join(", ")],
          ["Stores", row.stores.join(", ")],
        ]}
      />
      <div className="projActions">
        <HeaderActions limit={phone ? 2 : 5} t={t}>
          {row.hasContract && (
            <button
              className="primary"
              onClick={() => go("/proj/project", "All", "", row.projectId)}
            >
              {t("Contract")}
            </button>
          )}
          {[
            "milestones",
            "risks",
            "wbs",
            "team",
            "wizard",
            "from-award",
            "baseline-packs",
            "baseline-compare",
            "locations",
            "work-packages",
            "versions",
            "boq-import",
            "boq-mapping",
            "boq-reports",
            "stakeholders",
            "meetings",
            "action-tracker",
            "changes",
            "risk-dashboard",
          ]
            .map(projectPage)
            .filter((p) => hasPath(p.path))
            .map((p) => (
              <button
                key={p.key}
                onClick={() => go(p.path, "All", "", row.projectId)}
              >
                {t(p.label)}
              </button>
            ))}
        </HeaderActions>
      </div>
    </article>
  );
}
function Comparison({ row, t }) {
  return (
    <article className="panel padBox stack">
      <div className="heading">
        <h2>{row.title}</h2>
        <small className="muted">
          {row.projectId} · {row.reference} / {row.current} ·{" "}
          {t(stateLabel(row.state))}
        </small>
      </div>
      {[
        { ...row, lines: undefined, title: t("Contract value") },
        ...row.lines,
      ].map((l, i) => (
        <div className="compareLine" key={i}>
          <b>{l.title}</b>
          <Facts
            t={t}
            entries={[
              ["Baseline", money(l.original)],
              ["Current", money(l.now)],
              ["Variance", money(l.variance)],
            ]}
          />
        </div>
      ))}
    </article>
  );
}
function Document({ row: r, t, go, hasPath, edit, refresh }) {
  const [busy, set] = useState(false),
    [error, show] = useState(""),
    [note, comment] = useState("");
  const master = r.kind == null;
  async function decide(action) {
    set(true);
    show("");
    try {
      await api(documentPage(r.kind).path.slice(1), {
        method: "POST",
        body: {
          action,
          id: r.id,
          projectId: r.projectId,
          version: r.version,
          comment: note,
        },
        key: r.id + "-" + r.version + "-" + action,
      });
      refresh();
    } catch (e) {
      show(
        e.status === 409
          ? "Check latest version"
          : "Check the fields and try again",
      );
      set(false);
    }
  }
  return (
    <article className="panel padBox stack">
      <div className="heading">
        <h2>{r.title}</h2>
        {r.state && (
          <b
            className={
              "status " +
              (r.state === "APPROVED"
                ? "Done"
                : r.state === "RETURNED"
                  ? "Late"
                  : "Progress")
            }
          >
            {t(stateLabel(r.state))}
          </b>
        )}
      </div>
      <small className="muted">
        {r.projectId} · {r.reference}
      </small>
      {r.description && <p>{t(r.description)}</p>}
      {r.amountPaise != null && <strong>{money(r.amountPaise)}</strong>}
      {["MILESTONE", "PACKAGE", "CHANGE", "RISK"].includes(r.kind) && (
        <StepBar steps={steps.map(t)} current={r.stage} />
      )}
      <Facts
        t={t}
        entries={[
          ["Status", r.status && t(r.status)],
          ["Owner", r.owner],
          [
            r.kind === "MEETING"
              ? "Meeting date"
              : r.kind === "TEAM"
                ? "Assigned until"
                : "Due",
            r.due,
          ],
          [
            "Role",
            ["TEAM", "STAKEHOLDER"].includes(r.kind) ? t(r.category) : null,
          ],
          ["Organisation", r.organisation],
          ["Contact", r.contact],
          ["Venue", r.venue],
          ["Attendees", r.attendees],
          ["Minutes", r.minutes],
          ["Type", r.type && t(r.type)],
          ["Category", ["RISK", "ISSUE"].includes(r.kind) ? r.category : null],
          [
            "Chainage",
            r.kind === "LAYER" ? r.fromM + " – " + r.toM + " m" : null,
          ],
          ["Work done", r.kind === "LAYER" ? r.percent + "%" : null],
          [
            "Map",
            r.kind === "LAYER" ? t(r.visible ? "Visible" : "Hidden") : null,
          ],
          ["Likelihood (1–5)", r.likelihood],
          ["Impact (1–5)", r.impact],
          ["Score", r.score],
          ["Response", r.response],
          ["Outcome", r.outcome],
          ["Source", r.source],
          ["WBS item", r.wbs],
          ["Drawing", r.drawing],
          ["Parent", r.parent],
          ["Location", r.site],
          [
            "Quantity",
            r.quantityMilli &&
              (r.quantityMilli / 1000).toLocaleString("en-IN") + " " + r.unit,
          ],
          ["Reporting date", r.asOf],
          ["Planned", r.planned],
          ["Actual", r.done],
          ["Billed", r.billed],
          ["Work units", r.weightMilli && r.weightMilli / 1000],
          ["Waiting with", r.waiting],
        ]}
      />
      {r.lines?.map((l) => (
        <div className="lineRow" key={l.id}>
          <b>{[l.itemCode, l.wbsCode, l.title].filter(Boolean).join(" · ")}</b>
          <strong>{money(l.amountPaise)}</strong>
          <small className="muted">
            {l.site || t("Unmapped")}
            {l.drawing && " · " + l.drawing}
          </small>
          <small className="muted">
            {(l.quantityMilli / 1000).toLocaleString("en-IN")} {l.unit} ×{" "}
            {money(l.ratePaise)}
          </small>
        </div>
      ))}
      {r.kind === "VERSION" && (
        <div className="chips">
          {["boq-mapping", "boq-reports"]
            .map(projectPage)
            .filter((p) => hasPath(p.path))
            .map((p) => (
              <button
                key={p.key}
                onClick={() => go(p.path, "All", r.id, r.projectId)}
              >
                {t(p.label)}
              </button>
            ))}
        </div>
      )}
      {r.kind === "MEETING" && (
        <section className="stack">
          <h3>{t("Action Item Tracker")}</h3>
          {r.items.map((item) => (
            <button
              className="workRow"
              key={item.id}
              onClick={() =>
                go("/proj/action-tracker", "All", item.id, r.projectId)
              }
            >
              <span>
                <b>{item.title}</b>
                <span className="muted">{item.reference}</span>
              </span>
              <span><time dateTime={item.due}>{item.due}</time></span>
            </button>
          ))}
          {!r.items.length && <p>{t("No matching records")}</p>}
          {r.state === "APPROVED" && r.canAssign && (
            <button
              onClick={() =>
                go("/proj/action-tracker", "All", "", r.projectId, {
                  q: "new",
                  tab: r.id,
                })
              }
            >
              {t("Assign action")}
            </button>
          )}
        </section>
      )}
      {r.kind === "ACTION" && (
        <button
          onClick={() => go("/proj/meeting", "All", r.sourceId, r.projectId)}
        >
          {t("Meeting")} · {r.source}
        </button>
      )}
      {r.canComplete && (
        <label>
          {t("Outcome")}
          <input
            value={note}
            maxLength={200}
            onChange={(e) => comment(e.target.value)}
          />
        </label>
      )}
      {r.actions?.length > 0 && (
        <label>
          {t("Review note")}
          <input
            maxLength={200}
            value={note}
            onChange={(e) => comment(e.target.value)}
          />
        </label>
      )}
      <div className="chips">
        {r.canComplete && (
          <button
            className="primary"
            disabled={busy || !note.trim()}
            onClick={() => decide("complete")}
          >
            {t("Mark complete")}
          </button>
        )}
        {r.editable && !r.lines?.some((l) => l.itemCode) && (
          <button onClick={() => edit(r)}>{t("Edit")}</button>
        )}
        {r.editable && !master && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => decide("submit")}
          >
            {t("Submit")}
          </button>
        )}
        {r.actions?.map((action) => (
          <button
            key={action}
            className={action === "approve" ? "primary" : ""}
            disabled={busy || (action !== "approve" && !note.trim())}
            onClick={() => decide(action)}
          >
            {t(stateLabel(action))}
          </button>
        ))}
        {r.kind === "AWARD" && r.state === "APPROVED" && r.canSetup && (
          <button
            className="primary"
            onClick={() =>
              go("/proj/wizard", "All", "", r.projectId, {
                q: r.category === "Tender" ? "award" : "new",
                tab: r.id,
              })
            }
          >
            {t("Set up project")}
          </button>
        )}
        {r.clauses?.map((c) => (
          <details key={c.id}>
            <summary>{t(c.title)}</summary>
            <p className="termText">{c.summary}</p>
          </details>
        ))}
        {r.kind === "PACK" && (
          <button
            onClick={() => go("/proj/baseline-compare", "All", "", r.projectId)}
          >
            {t("Baseline vs Current")}
          </button>
        )}
        {r.workflowId && hasPath("/work/approvals") && (
          <button
            onClick={() =>
              go("/work/approvals", "All", r.id, r.projectId, {
                q: "PROJ_" + r.kind,
              })
            }
          >
            {t("Approval history")}
          </button>
        )}
      </div>
      {error && (
        <p role="alert">
          {t(error)} <button onClick={refresh}>{t("Refresh")}</button>
        </p>
      )}
    </article>
  );
}
function Screen(props) {
  const { actor, scope, route, go, hasPath } = props,
    p = projectPages.find((p) => p.path === route.path),
    t = projectText(actor.language);
  const [rev, load] = useState(0),
    [pickedProject, chooseProject] = useState(""),
    [editing, edit] = useState(
      /** @type {{id?:string,createProject?:boolean}|null} */ (
        route.q === "new" ? {} : null
      ),
    );
  const filter = (p.key === "projects"
    ? ["done", "contract"]
    : p.key === "project"
      ? ["setup"]
      : ["month", "late"]
  ).includes(route.q)
    ? route.q
    : "";
  const { data, error } = useServerData(
    actor.userId,
    p.path.slice(1),
    scope,
    { id: route.id, filter },
    String(rev),
  );
  const back = () =>
    go(
      pairs[p.key] ? projectPage(pairs[p.key]).path : p.path,
      "All",
      "",
      scope,
      filter ? { q: filter } : {},
    );
  const writable = data?.projects?.filter((r) => r.write) ?? [];
  const rows = data?.rows || [];
  function saved(id, code) {
    edit(null);
    load((n) => n + 1);
    if (editing?.createProject) go("/proj/project", "All", "", code);
    else go(documentPage(p.kind).path, "All", id, code);
  }
  const boq = p.key.startsWith("boq-");
  const boqProject = pickedProject || data?.projects?.[0]?.projectId;
  const coordination = [
    "team",
    "stakeholders",
    "meetings",
    "action-tracker",
    "risk-dashboard",
    "risks",
  ].includes(p.key);
  const single = pairs[p.key] || route.id;
  const related =
    p.kind === "VERSION"
      ? ["versions", "boq-import", "boq-mapping", "boq-reports"]
      : p.kind === "RISK"
        ? ["risk-dashboard", "risks"]
        : p.kind === "ACTION" || p.kind === "MEETING"
          ? ["meetings", "action-tracker"]
          : [];
  const create = !editing && (
    <>
      {!boq && writable.length > 0 && !route.id && (
        <button className="primary" onClick={() => edit({})}>
          {t(p.kind === "MILESTONE" ? "New milestone" : "New")}
        </button>
      )}
      {p.key === "wizard" && data?.canCreateProject && (
        <button onClick={() => edit({ createProject: true })}>
          {t("New project")}
        </button>
      )}
    </>
  );
  return (
    <section className="projPage stack">
      <PageHeader
        t={t}
        title={t(p.label)}
        parent={t("Projects")}
        back={() =>
          editing && route.q !== "new"
            ? edit(null)
            : single || route.q === "new"
              ? back()
              : go("/proj/home", "All", "", scope)
        }
        switcher={
          !editing &&
          related.length > 1 && (
            <select
              aria-label={t("Projects")}
              value={p.key}
              onChange={(e) =>
                go(projectPage(e.target.value).path, "All", "", scope)
              }
            >
              {[...new Set([p.key, ...related])]
                .map(projectPage)
                .filter((l) => l.key === p.key || hasPath(l.path))
                .map((l) => (
                  <option key={l.key} value={l.key}>
                    {t(l.label)}
                  </option>
                ))}
            </select>
          )
        }
        project={
          boq &&
          data?.projects.length > 1 && (
            <select
              className="singleProject"
              aria-label={t("Project")}
              value={boqProject}
              onChange={(e) => chooseProject(e.target.value)}
            >
              {data.projects.map((o) => (
                <option key={o.projectId} value={o.projectId}>
                  {o.projectId}
                </option>
              ))}
            </select>
          )
        }
        primary={create}
        phoneAction
        secondary={
          p.key !== "projects" && (
            <button onClick={() => go("/proj/projects", "All", "", scope)}>
              {t("Portfolio")}
            </button>
          )
        }
      />
      {error ? (
        <>
          <ApiState error={error} t={t} />
          <button onClick={() => load((n) => n + 1)}>{t("Try again")}</button>
        </>
      ) : !data ? (
        <div className="setupLoading" role="status" aria-label={t("Loading")}>
          <div className="panel" />
        </div>
      ) : boq ? (
        <Boq
          key={boqProject}
          page={p.key}
          {...{ data, t, go }}
          project={boqProject}
          lang={actor.language}
        />
      ) : editing ? (
        writable.length ? (
          <Editor
            kind={editing.createProject ? "PROJECT" : p.kind}
            projects={writable}
            initial={editing.id ? editing : null}
            sourceId={route.tab}
            t={t}
            saved={saved}
            cancel={() => (route.q === "new" ? back() : edit(null))}
          />
        ) : (
          <p role="alert">{t("No access")}</p>
        )
      ) : ["map", "portfolio", "project-360", "strip-chart"].includes(p.key) ? (
        <Field {...{ rows, t, go, hasPath }} page={p.key} />
      ) : p.key === "projects" ? (
        <Portfolio rows={data} t={t} go={go} filter={route.q} />
      ) : coordination && !single ? (
        <Coordination {...{ p, data, t, go, route, scope }} />
      ) : p.key === "wbs" && !route.id ? (
        data.projects.map((project) => (
          <WbsTree
            key={project.projectId}
            {...{ project, t, route, go }}
            refresh={() => load(rev + 1)}
          />
        ))
      ) : !rows.length ? (
        <p>{t("No matching records")}</p>
      ) : p.key === "project" ? (
        rows.map((row) => (
          <Overview key={row.id} {...{ row, t, go, hasPath }} />
        ))
      ) : p.key === "baseline-compare" ? (
        rows.map((row) => <Comparison key={row.id} {...{ row, t }} />)
      ) : single ? (
        <>
          {rows.length > 1 && (
            <div className="chips">
              {rows.map((r) => (
                <button
                  key={r.id}
                  onClick={() => go(p.path, "All", r.id, r.projectId)}
                >
                  {r.projectId} · {r.reference}
                </button>
              ))}
            </div>
          )}
          <Document
            key={rows[0].id + rev}
            row={rows[0]}
            {...{ t, go, hasPath, edit }}
            refresh={() => load((n) => n + 1)}
          />
        </>
      ) : (
        <>
          {filter && (
            <DeskTabs>
              {["", "month", "late"].map((f) => (
                <button
                  key={f}
                  aria-pressed={filter === f}
                  onClick={() => go(p.path, "All", "", scope, { q: f })}
                >
                  {t(
                    f === "month"
                      ? "Milestones this month"
                      : f
                        ? "Milestones late"
                        : "All",
                  )}
                </button>
              ))}
            </DeskTabs>
          )}
          {data.projects.map((project) => {
            const local = rows.filter(
              (row) => row.projectId === project.projectId,
            );
            return local.length ? (
              <section className="panel worklist" key={project.projectId}>
                <div className="groupTitle">{project.name}</div>
                {local.map((r) => (
                  <button
                    key={r.id}
                    className="workRow"
                    onClick={() =>
                      go(
                        documentPage(p.kind).path,
                        "All",
                        r.id,
                        r.projectId,
                        filter ? { q: filter } : {},
                      )
                    }
                  >
                    <span>
                      <b>{r.title}</b>
                      <span className="muted">
                        {r.reference} ·{" "}
                        {r.parent ||
                          r.site ||
                          r.drawing ||
                          r.owner ||
                          r.projectId}
                      </span>
                    </span>
                    <span>
                      {r.state && (
                        <span
                          className={
                            "status " +
                            (r.state === "APPROVED"
                              ? "Done"
                              : r.status === "Late"
                                ? "Late"
                                : "Progress")
                          }
                        >
                          {t(r.status || stateLabel(r.state))}
                        </span>
                      )}
                      <span className="muted">
                        {r.amountPaise != null
                          ? money(r.amountPaise)
                          : r.due || t("Open")}
                      </span>
                    </span>
                  </button>
                ))}
              </section>
            ) : null;
          })}
        </>
      )}
      <PhoneActionBar t={t}>{create}</PhoneActionBar>
    </section>
  );
}
export default function Workspace(props) {
  if (
    props.route.path === "/proj/wizard" &&
    (!props.route.tab || props.route.q === "award") &&
    !props.route.id &&
    props.route.q !== "progress"
  )
    return <Wizard {...props} />;
  if (
    props.route.path === "/proj/project" &&
    props.scope === "all" &&
    ["held", "attention", "termChecks", "claimable", "stageMonth"].includes(
      props.route.q,
    )
  )
    return <MilestoneProjects {...props} />;
  if (props.route.path === "/proj/project" && props.scope !== "all")
    return <Summary key={props.scope + props.route.q} {...props} />;
  return <Screen key={props.route.id + props.route.tab} {...props} />;
}

function MilestoneProjects({ actor, route, go }) {
  const t = projectText(actor.language),
    [attempt, retry] = useState(0);
  const { data, error } = useServerData(
    true,
    "proj/home",
    "all",
    undefined,
    String(attempt),
  );
  const tile = data?.tiles.find((k) => k.key === route.q);
  return (
    <section className="projPage stack">
      <PageHeader
        t={t}
        parent={t("Projects")}
        back={() => go("/proj/home", "All", "", "all")}
        title={t(
          {
            held: "Money withheld",
            termChecks: "Terms to check",
            claimable: "Claimable now",
            stageMonth: "Stages achieved this month",
          }[route.q] || "Milestones late or at risk",
        )}
      />
      {error ? (
        <button onClick={() => retry(attempt + 1)}>{t("Try again")}</button>
      ) : !data ? (
        <div role="status">{t("Loading")}</div>
      ) : tile ? (
        <section className="panel worklist">
          {data.projects.map((p, i) => (
            <button
              className="workRow"
              key={p.code}
              onClick={() =>
                go("/proj/project", "All", "", p.code, { q: route.q })
              }
            >
              <b>{p.name}</b>
              <strong>{value(route.q, tile.values[i])}</strong>
            </button>
          ))}
        </section>
      ) : (
        t("No access")
      )}
    </section>
  );
}
