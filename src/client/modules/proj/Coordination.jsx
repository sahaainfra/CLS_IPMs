import { useState } from "react";
import { documentPage } from "../../../shared/projectPages";
import { stateLabel } from "./labels";

export function Coordination({ p, data, t, go, route, scope }) {
  const [selected, select] = useState("");
  const risk = p.kind === "RISK",
    action = p.kind === "ACTION";
  const filter = route.tab || "All";
  const search = route.q?.startsWith("find-") ? route.q.slice(5) : "";
  const filters = risk
    ? ["All", "Risk", "Opportunity", "High risk", "Done"]
    : action
      ? ["All", "Open", "Late", "Done"]
      : ["All", "Approved", "Submitted", "Draft"];
  const matches = (r) =>
    filter === "All" ||
    filter === r.type ||
    filter === r.status ||
    filter === stateLabel(r.state) ||
    (filter === "High risk" &&
      r.type === "Risk" &&
      r.score >= 15 &&
      r.status !== "Done");
  const rows = data.rows.filter(
    (r) =>
      matches(r) &&
      [r.title, r.reference, r.owner, r.category, r.organisation, r.description]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const active = rows.find((r) => r.id === selected) ?? rows[0];
  const apply = (tab, term = search) =>
    go(p.path, "All", "", scope, { tab, q: term ? "find-" + term : "" });
  const open = (r) => go(documentPage(p.kind).path, "All", r.id, r.projectId);
  return (
    <>
      {data.metrics && (
        <div className="riskMetrics">
          {data.metrics.map(([label, n], i) => (
            <button
              className="panel padBox"
              key={label}
              onClick={() =>
                apply(["Risk", "Opportunity", "High risk", "Done"][i], "")
              }
            >
              <span>{t(label)}</span>
              <strong className={i === 2 && n ? "error" : ""}>
                {n.toLocaleString("en-IN")}
              </strong>
            </button>
          ))}
        </div>
      )}
      <form
        className="projSearch"
        onSubmit={(e) => {
          e.preventDefault();
          apply(
            filter,
            String(new FormData(e.currentTarget).get("term")).trim(),
          );
        }}
      >
        <input
          key={search}
          type="search"
          name="term"
          maxLength={100}
          aria-label={t("Search")}
          placeholder={t("Search")}
          defaultValue={search}
        />
        <button>{t("Search")}</button>
        {search && (
          <button type="button" onClick={() => apply(filter, "")}>
            {t("Clear")}
          </button>
        )}
      </form>
      <div className="chips">
        {filters.map((k) => (
          <button key={k} aria-pressed={k === filter} onClick={() => apply(k)}>
            {t(k)}
          </button>
        ))}
      </div>
      {!rows.length ? (
        <p>{t("No matching records")}</p>
      ) : (
        <div className="projSplit">
          <div className="stack">
            {data.projects.map((project) => {
              const local = rows.filter(
                (r) => r.projectId === project.projectId,
              );
              return local.length ? (
                <section className="panel worklist" key={project.projectId}>
                  <div className="groupTitle">{project.name}</div>
                  {local.map((r) => (
                    <button
                      className="workRow"
                      key={r.id}
                      aria-current={r.id === active?.id}
                      onClick={() =>
                        window.matchMedia("(min-width:1024px)").matches
                          ? select(r.id)
                          : open(r)
                      }
                    >
                      <span>
                        <b>{r.title}</b>
                        <span className="muted">
                          {r.reference} ·{" "}
                          {risk
                            ? t(r.type)
                            : r.kind === "TEAM"
                              ? t(r.category)
                              : r.organisation || r.owner}
                        </span>
                      </span>
                      <span>
                        <span
                          className={
                            "status " +
                            (r.status === "Late"
                              ? "Late"
                              : r.status === "Done" ||
                                  (!r.status && r.state === "APPROVED")
                                ? "Done"
                                : "Progress")
                          }
                        >
                          {t(
                            risk && !["ACTIVE", "APPROVED"].includes(r.state)
                              ? stateLabel(r.state)
                              : r.status || stateLabel(r.state),
                          )}
                        </span>
                        <span className="muted">
                          {risk && r.score
                            ? t("Score") + " " + r.score + " · "
                            : ""}
                          {r.due}
                        </span>
                      </span>
                    </button>
                  ))}
                </section>
              ) : null;
            })}
          </div>
          {active && (
            <article className="panel padBox stack projPreview">
              <small>
                {active.projectId} · {active.reference} ·{" "}
                {t(stateLabel(active.state))}
              </small>
              <h2>{active.title}</h2>
              <p>{active.description}</p>
              <dl className="facts">
                {[
                  [active.kind === "MEETING" ? "Chair" : "Owner", active.owner],
                  ["Due", active.due],
                  ["Minutes", active.minutes],
                  ["Venue", active.venue],
                  ["Response", active.response],
                  ["Score", active.score],
                  ["Organisation", active.organisation],
                  ["Contact", active.contact],
                  ["Source", active.source],
                  ["Outcome", active.outcome],
                ]
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k}>
                      <dt>{t(k)}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
              </dl>
              <button className="primary" onClick={() => open(active)}>
                {t("Open")}
              </button>
            </article>
          )}
        </div>
      )}
    </>
  );
}
