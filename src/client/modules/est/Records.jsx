import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { est } from "./api";
import { estText, money } from "./labels";
import "./est.css";

function Draft({ projects, t, go }) {
  const [busy, set] = useState(false),
    [error, show] = useState(""),
    [key, renew] = useState(() => crypto.randomUUID());
  async function save(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    set(true);
    try {
      const { id } = await est.create(body, key);
      go("/est/estimate", "All", id, body.projectId);
    } catch (e) {
      show(e.status === 422 ? "Check title, region and due date" : "Try again");
      set(false);
    }
  }
  return (
    <form
      className="panel padBox stack"
      onSubmit={save}
      onChange={() => renew(crypto.randomUUID())}
    >
      <h1>{t("New estimate")}</h1>
      <label>
        {t("Project")}
        <select name="projectId" required>
          {projects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Title")}
        <input required maxLength={200} name="title" />
      </label>
      <label>
        {t("Region")}
        <input required name="region" maxLength={60} />
      </label>
      <label>
        {t("Due")}
        <input required type="date" name="due" />
      </label>
      {error && <p role="alert">{t(error)}</p>}
      <button className="primary" disabled={busy}>
        {t("Save draft")}
      </button>
    </form>
  );
}
const filters = {
  inProgress: "Estimates in progress",
  waiting: "Waiting for approval",
  analyses: "Rate analysis",
  unpriced: "Not priced",
  stale: "Out of date",
};
function ResourceBreakdown({ row, t }) {
  const [revision, retry] = useState(0);
  const { data, error } = useServerData(
    row.id,
    est.resources(row.id),
    row.project,
    undefined,
    String(revision),
  );
  if (error)
    return (
      <button onClick={() => retry(revision + 1)}>{t("Try again")}</button>
    );
  if (!data)
    return (
      <div className="setupLoading" role="status" aria-label={t("Loading")}>
        <div className="panel" />
      </div>
    );
  if (!data.rows.length) return null;
  return (
    <details className="panel padBox">
      <summary>{t("Resources")}</summary>
      {data.rows.map((r) => (
        <p key={r.category}>
          {t(r.category)} · {r.percent}% · {money(r.amountPaise)}
        </p>
      ))}
    </details>
  );
}
function Detail({ data, t, route, actor, go, scope }) {
  const r = data.record,
    row = data.rows.find((x) => x.id === r.id);
  const filter = ["unpriced", "stale"].includes(route.q) ? route.q : "";
  const items = r.sections
    .flatMap((s) => s.items)
    .filter((i) => !filter || i[filter]);
  return (
    <>
      <h1>
        {row.code} · {t(row.title)}
      </h1>
      <p>
        {row.project} · {t(row.label)} · {row.owner} · {t("Due")} {row.due}
      </p>
      {row.sellingPaise != null && (
        <b>
          {t("Selling value")} {money(row.sellingPaise)} · {t("Margin")}{" "}
          {row.margin}%
        </b>
      )}
      {r.kind === "ESTIMATE" && row.sellingPaise != null && (
        <ResourceBreakdown row={row} t={t} />
      )}
      {row.files && (
        <RecordFiles
          actor={actor}
          projectId={row.project}
          entityType="est_document"
          entityId={row.id}
          language={actor.language}
          canAttach={row.canPhoto}
        />
      )}
      {r.kind === "REVIEW" ? (
        <p>
          {r.month} · {t("Rate analyses")} {r.analyses}{" "}
          {r.current_paise != null &&
            money(r.prior_paise) + " → " + money(r.current_paise)}
        </p>
      ) : r.kind === "ANALYSIS" ? (
        <>
          <h2>{t("Resources")}</h2>
          {r.resources.map((i) => (
            <article key={i.id} className="panel padBox">
              {i.label} · {(i.quantity_milli / 1000).toLocaleString("en-IN")}{" "}
              {i.unit} {i.amount_paise != null && money(i.amount_paise)}
            </article>
          ))}
        </>
      ) : (
        <>
          {filter && data.rows.length > 1 && (
            <div className="chips">
              {data.rows.map((d) => (
                <button
                  key={d.id}
                  aria-pressed={r.id === d.id}
                  onClick={() =>
                    go(route.path, "All", d.id, scope, { q: filter })
                  }
                >
                  {d.project} · {d.code} ({d[filter]})
                </button>
              ))}
            </div>
          )}
          <h2>{t("Items")}</h2>
          <div className="chips">
            {["", "unpriced", "stale"].map((key) => (
              <button
                key={key}
                aria-pressed={key === filter}
                onClick={() =>
                  go("/est/estimate", "All", r.id, scope, { q: key })
                }
              >
                {t(filters[key] || "All")}
              </button>
            ))}
          </div>
          {!items.length && <p>{t("No matching records")}</p>}
          {items.map((i) => (
            <article key={i.id} className="panel padBox">
              <b>
                {i.code} · {i.title}
              </b>
              <p>
                {(i.quantity_milli / 1000).toLocaleString("en-IN")} {i.unit}{" "}
                {i.rate_paise != null && money(i.rate_paise)}{" "}
                {i.unpriced && t("Not priced")} {i.stale && t("Out of date")}
              </p>
            </article>
          ))}
        </>
      )}
    </>
  );
}
export default function Records(props) {
  const { actor, route, scope, go, follow } = props,
    t = estText(actor.language);
  const [rev, retry] = useState(0);
  const filter = route.path === "/admin/rate-analyses" ? "analyses" : route.q;
  const { data, error } = useServerData(
    actor.userId,
    "est/estimates",
    scope,
    { filter, id: route.id },
    String(rev),
  );
  return (
    <section className="estRecords stack">
      <div>
        <button onClick={() => go("/est/home", "All", "", scope)}>
          ← {t("Estimates")}
        </button>
      </div>
      {error ? (
        <>
          <ApiState error={error} t={t} />
          <button onClick={() => retry(rev + 1)}>{t("Try again")}</button>
        </>
      ) : !data ? (
        <div className="setupLoading" role="status" aria-label={t("Loading")}>
          <div className="panel" />
        </div>
      ) : route.path === "/est/estimate/new" ? (
        <Draft projects={data.projects} {...{ go, t }} />
      ) : data.record ? (
        <Detail {...props} {...{ data, t }} />
      ) : (
        <>
          <h1>{t(filters[filter] || "Estimates")}</h1>
          {!data.rows.length && <p>{t("No matching records")}</p>}
          {data.rows.map((row) => (
            <button
              key={row.id}
              className="workRow"
              onClick={() => follow(row.link)}
            >
              <span>
                <b>
                  {row.code} · {t(row.title)}
                </b>
                <span>
                  {row.project} · {row.owner}
                </span>
              </span>
              <span>{t(row.label)}</span>
            </button>
          ))}
        </>
      )}
    </section>
  );
}
