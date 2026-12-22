import { Cost } from "./Cost";
import { Grid } from "./Grid";
import { useState } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { est } from "./api";
import { estText, money } from "./labels";
import "./est.css";

import { EstimateForm } from "./EstimateForm";
import { EstimateList } from "./EstimateList";
import { Actions, Facts, fmtDate, useWrite } from "./common";
import { StepBar } from "../../platform/workdesk/StepBar";
import { Status } from "../../platform/workdesk/WorkList";
import "./pages.css";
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
function Detail({ data, t, route, actor, go, scope, hasPath, reload }) {
  const r = data.record,
    row = data.rows.find((x) => x.id === r.id);
  const filter = ["unpriced", "stale"].includes(route.q) ? route.q : "";
  const items = r.sections
    .flatMap((s) => s.items)
    .filter((i) => !filter || i[filter]);
  const { busy, error, save } = useWrite(t);
  const tabs = [
    "Items",
    "Summary",
    "Sections",
    "Indirects",
    "Risks",
    "Versions",
    "Approvals",
  ];
  const tab =
    tabs.find((label) => label.toLowerCase() === route.tab) || tabs[0];
  const estimate = r.kind === "ESTIMATE";
  const move = (path, options = {}) =>
    go("/est/" + path, "All", r.id, row.project, options);
  if (estimate && row.canEdit && route.tab === "edit")
    return <EstimateForm t={t} projects={data.projects} record={r} go={go} />;
  return (
    <>
      <div className="heading">
        <h1>
          {row.code} · {r.revision && "v" + r.revision + " · "}
          {t(row.title)}
        </h1>
        <Status row={{ ...row, label: t(row.label) }} />
      </div>
      {estimate && (
        <>
          <StepBar steps={row.stepBar.steps.map(t)} current={row.stepBar.at} />
          <details className="estimateMeta">
            <summary>
              {t("Items")} · {row.itemCount} · {t("Not priced")} ·{" "}
              {row.unpriced}
            </summary>
            <Facts
              pairs={[
                [t("Project"), row.project],
                [t("Basis date"), fmtDate(r.basis_day)],
                [t("Region"), r.region],
                [t("Items"), row.itemCount],
                [t("Priced"), row.itemCount - row.unpriced],
                [t("Out of date"), row.stale],
              ]}
            />
            <div className="chips">
              {[
                "compare",
                "resources",
                "review",
                "bid-price",
                ...(row.canEdit ? ["import"] : []),
              ].map(
                (path, i) =>
                  hasPath("/est/" + path) && (
                    <button key={path} onClick={() => move(path)}>
                      {t(
                        [
                          "Compare",
                          "Resources",
                          "Review",
                          "Bid price",
                          "Import Client BOQ",
                        ][i],
                      )}
                    </button>
                  ),
              )}
            </div>
          </details>
          <div className="chips estTabs">
            {tabs.map((label) => (
              <button
                key={label}
                aria-pressed={tab === label}
                onClick={() => move("estimate", { tab: label.toLowerCase() })}
              >
                {t(label)}
              </button>
            ))}
          </div>
        </>
      )}
      {row.sellingPaise != null && (
        <b>
          {t("Selling value")} {money(row.sellingPaise)} · {t("Margin")}{" "}
          {row.margin}%
        </b>
      )}
      {estimate && tab === "Sections" && row.sellingPaise != null && (
        <ResourceBreakdown row={row} t={t} />
      )}
      {(!estimate || tab === "Items") && row.files && (
        <details open={!estimate}>
          <summary>{t("Site photos")}</summary>
          <RecordFiles
            actor={actor}
            projectId={row.project}
            entityType="est_document"
            entityId={row.id}
            language={actor.language}
            canAttach={row.canPhoto}
          />
        </details>
      )}
      {estimate && tab !== "Items" ? (
        <section className="panel padBox stack">
          <h2>{t(tab)}</h2>
          {tab === "Sections" &&
            (r.sections.length
              ? r.sections.map((s) => (
                  <p key={s.id}>
                    {s.code} · {s.title} · {s.items.length} {t("Items")}
                  </p>
                ))
              : t("No matching records"))}
          {["Summary", "Indirects", "Risks", "Approvals"].includes(tab) && (
            <Cost key={tab} {...{ r, row, go, t, tab, reload }} />
          )}
          {tab === "Versions" &&
            data.versions.map((v) => (
              <p key={v.revision}>
                v{v.revision} · {v.count} {t("Items")}{" "}
                {v.selling != null && money(v.selling)}
              </p>
            ))}
          {tab === "Approvals" && (
            <>
              {data.history.length ? (
                data.history.map((v, i) => (
                  <p key={i}>
                    {fmtDate(v.created_at)} · {v.name} · {t(v.action)}
                  </p>
                ))
              ) : (
                <p>{t("Draft")}</p>
              )}
              {row.approval && (
                <button
                  onClick={() =>
                    go("/work/approvals", "All", r.id, row.project, {
                      q: "EST_ESTIMATE",
                    })
                  }
                >
                  {t("Open approval")}
                </button>
              )}
            </>
          )}
        </section>
      ) : estimate && (route.id || !filter) ? (
        <Grid key={r.id + route.q} {...{ row, t, go, route, reload }} />
      ) : r.kind === "REVIEW" ? (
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
      {error}
      {estimate &&
        actor.permissions.includes("est.estimate.create") &&
        actor.permissions.includes("est.estimate.edit") &&
        !row.canEdit && (
          <button
            disabled={busy}
            onClick={() =>
              save(
                "estimates/" + r.id + "/version",
                { projectId: row.project },
                (x) => go("/est/estimate", "All", x.id, row.project),
              )
            }
          >
            {t("New version")}
          </button>
        )}
      {estimate &&
        row.canEdit &&
        !["Indirects", "Risks", "Approvals"].includes(tab) && (
          <Actions>
            <button onClick={() => move("estimate", { tab: "edit" })}>
              {t("Edit")}
            </button>
            {row.canReprice && (
              <button
                disabled={busy}
                onClick={() =>
                  save(
                    "estimates/" + r.id + "/reprice",
                    { projectId: row.project, version: r.version },
                    reload,
                  )
                }
              >
                {t("Re-price")}
              </button>
            )}
            <button
              className="primary"
              onClick={() => move("estimate", { tab: "approvals" })}
            >
              {t("Approvals")}
            </button>
          </Actions>
        )}
    </>
  );
}
export default function Records(props) {
  const { actor, route, scope, go, follow } = props,
    t = estText(actor.language);
  const [rev, retry] = useState(0);
  const filter =
    route.path === "/admin/rate-analyses"
      ? "analyses"
      : Object.hasOwn(filters, route.q)
        ? route.q
        : "";
  const { data, error } = useServerData(
    actor.userId,
    "est/estimates",
    scope,
    { filter, id: route.id },
    String(rev),
  );
  return (
    <section className="estRecords estPages stack">
      <div>
        <button
          onClick={() =>
            go(
              route.id || route.path === "/est/estimate/new"
                ? "/est/estimates"
                : "/est/home",
              "All",
              "",
              scope,
            )
          }
        >
          ←{" "}
          {t(
            route.id || route.path === "/est/estimate/new"
              ? "Estimates"
              : "Estimates home",
          )}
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
        <EstimateForm projects={data.projects} {...{ go, t }} />
      ) : data.record ? (
        <Detail
          key={data.record.id}
          {...props}
          {...{ data, t }}
          reload={() => retry(rev + 1)}
        />
      ) : (
        <EstimateList
          {...props}
          data={data}
          title={t(filters[filter] || "Estimates")}
          t={t}
        />
      )}
    </section>
  );
}
