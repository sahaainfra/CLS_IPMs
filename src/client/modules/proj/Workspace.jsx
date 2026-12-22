import { useState } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { StepBar } from "../../platform/workdesk/StepBar";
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
      <div className="projGrid">
        {rows.map((p) => (
          <button
            className="panel padBox stack projCard"
            key={p.code}
            onClick={() => go("/proj/project", "All", "", p.code)}
          >
            <small>
              {p.code} · {p.place}
            </small>
            <b>{p.name}</b>
            <span>{p.client}</span>
            <strong>
              {filter === "contract"
                ? money(p.valuePaise)
                : value("contract", p.valuePaise)}{" "}
              · {p.done}%
            </strong>
            <progress aria-label={t("Work done")} value={p.done} max={100} />
            <span>{p.work}</span>
          </button>
        ))}
      </div>
    </>
  );
}
function Overview({ row, t, go, hasPath }) {
  const r = row.report;
  return (
    <article className="panel padBox stack">
      <small>
        {row.number} · {row.projectId} · {row.place}
      </small>
      <h2>{row.name}</h2>
      <p>
        {row.client} · {row.work}
      </p>
      <strong>{money(r.contract)}</strong>
      <progress aria-label={t("Work done")} max={100} value={r.done} />
      <Facts
        t={t}
        entries={[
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
      <div className="chips">
        {[
          "wizard",
          "from-award",
          "baseline-packs",
          "baseline-compare",
          "wbs",
          "locations",
          "work-packages",
          "versions",
          "milestones",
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
      </div>
    </article>
  );
}
function Comparison({ row, t }) {
  return (
    <article className="panel padBox stack">
      <small>
        {row.projectId} · {row.reference} / {row.current} ·{" "}
        {t(stateLabel(row.state))}
      </small>
      <h2>{row.title}</h2>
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
        <small>
          {r.projectId} · {r.reference}
        </small>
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
      <h2>{r.title}</h2>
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
          ["Due", r.due],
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
        <div className="compareLine" key={l.wbsId}>
          <b>{l.title}</b>
          <p>
            {(l.quantityMilli / 1000).toLocaleString("en-IN")} {l.unit} ×{" "}
            {money(l.ratePaise)} · <strong>{money(l.amountPaise)}</strong>
          </p>
        </div>
      ))}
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
        {r.editable && <button onClick={() => edit(r)}>{t("Edit")}</button>}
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
                q: "new",
                tab: r.id,
              })
            }
          >
            {t("Set up project")}
          </button>
        )}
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
    [editing, edit] = useState(
      /** @type {{id?:string,createProject?:boolean}|null} */ (
        route.q === "new" ? {} : null
      ),
    );
  const filter = (p.key === "projects"
    ? ["done", "contract"]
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
  const single = pairs[p.key] || route.id;
  return (
    <section className="projPage stack">
      <nav className="chips">
        <button onClick={() => go("/proj/home", "All", "", scope)}>
          ← {t("Projects")}
        </button>
        {single && <button onClick={back}>{t("Register")}</button>}
        {p.key !== "projects" && (
          <button onClick={() => go("/proj/projects", "All", "", scope)}>
            {t("Portfolio")}
          </button>
        )}
      </nav>
      <div className="heading">
        <h1>{t(p.label)}</h1>
        {!editing && writable.length > 0 && !route.id && (
          <button className="primary" onClick={() => edit({})}>
            {t(p.kind === "MILESTONE" ? "New milestone" : "New")}
          </button>
        )}
        {!editing && p.key === "wizard" && data?.canCreateProject && (
          <button onClick={() => edit({ createProject: true })}>
            {t("New project")}
          </button>
        )}
      </div>
      {error ? (
        <>
          <ApiState error={error} t={t} />
          <button onClick={() => load((n) => n + 1)}>{t("Try again")}</button>
        </>
      ) : !data ? (
        <div className="setupLoading" role="status" aria-label={t("Loading")}>
          <div className="panel" />
        </div>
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
      ) : p.key === "projects" ? (
        <Portfolio rows={data} t={t} go={go} filter={route.q} />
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
            <div className="chips">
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
            </div>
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
    </section>
  );
}
export default function Workspace(props) {
  return <Screen key={props.route.id + props.route.tab} {...props} />;
}
