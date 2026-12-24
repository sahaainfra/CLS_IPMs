import { StartVisit } from "./ServiceVisits";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { MachineBadge } from "../../platform/design/MachineBadge";
import { useServerData } from "../../platform/shell/useNavigation";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { StepBar } from "../../platform/workdesk/StepBar";
import { ApiState } from "../../platform/workdesk/ApiState";
import { useState } from "react";
import { metrics, steps } from "../../../shared/plant.js";
import { plantText } from "./labels";
import "./plant.css";
import "../../platform/workdesk/dashboard.css";

export default function Register({ actor, scope, route, go, follow, hasPath }) {
  const [attempt, retry] = useState(0);
  const t = plantText(actor.language),
    single = route.path === "/plant/record",
    maintenance = route.path === "/plant/maintenance";
  const choices = maintenance
    ? ["repairs", "documentsDue"]
    : ["machinesOnSite", "workingToday", "dieselOverLimit"];
  const filter = route.q || choices[0];
  const { data, error } = useServerData(
    actor.userId,
    single ? "plant/record" : "plant/list",
    scope,
    single ? { id: route.id } : { filter },
    String(attempt),
  );
  const label = (key) => t(key === "repairs" ? "Repairs" : metrics[key]);
  function row(r) {
    return (
      <WorkRow
        key={r.id}
        row={{
          title: (
            <>
              <MachineBadge machine={r} />
              {r.title}
            </>
          ),
          meta: r.reference || r.code,
          label: t(r.state),
          status:
            r.state === "Working"
              ? "Done"
              : r.kind === "fuel" || r.kind === "repair"
                ? "Late"
                : "Waiting",
          date: r.due || r.projectId,
          owner: r.owner,
        }}
        onClick={() => follow(r.link)}
      />
    );
  }
  return (
    <section className="plantRegister stack">
      <PageHeader
        t={t}
        title={t(
          single
            ? "Machinery record"
            : maintenance
              ? "Maintenance Dashboard"
              : "Plant Dashboard",
        )}
        parent={t("Machinery")}
        back={() =>
          hasPath("/plant/home") ? go("/plant/home") : history.back()
        }
        secondary={
          !single &&
          !maintenance &&
          hasPath("/plant/equipment") && (
            <button onClick={() => go("/plant/equipment")}>
              {t("Equipment Register")}
            </button>
          )
        }
      />
      {!single && (
        <nav className="chips">
          {maintenance &&
            [
              ["pm-schedule", "PM Schedule"],
              ["job-cards", "Job Cards"],
            ].map(
              ([key, name]) =>
                hasPath("/plant/" + key) && (
                  <button
                    key={key}
                    onClick={() => go("/plant/" + key, "All", "", scope)}
                  >
                    {t(name)}
                  </button>
                ),
            )}
          {choices.map((k) => (
            <button
              key={k}
              aria-pressed={k === filter}
              onClick={() => go(route.path, "All", "", scope, { q: k })}
            >
              {label(k)}
            </button>
          ))}
        </nav>
      )}
      {error ? (
        <>
          <ApiState error={error} t={t} />
          <button onClick={() => retry((n) => n + 1)}>{t("Try again")}</button>
        </>
      ) : !data ? (
        <div role="status" className="setupLoading" aria-label={t("Loading")}>
          <div className="panel" />
        </div>
      ) : single ? (
        <article className="panel padBox stack">
          <small>
            {data.projectName} · {data.code}
          </small>
          <h2>
            <MachineBadge machine={data} />
            {data.title}
          </h2>
          {data.reference && <p>{data.reference}</p>}
          <b>{t(data.state)}</b>
          {data.owner && (
            <p>
              {t("Owner")} · {data.owner} · {data.designation}
            </p>
          )}
          {data.due && (
            <p>
              {t("Due")} · {data.due}
            </p>
          )}
          {data.approval && (
            <p>
              {data.number} · {t("Approval")} · {data.approval}
            </p>
          )}
          {data.step && (
            <StepBar
              steps={steps.map(t)}
              current={
                ["APPROVED", "REJECTED", "WITHDRAWN"].includes(data.approval)
                  ? 3
                  : steps.indexOf(data.step)
              }
            />
          )}
          {hasPath("/plant/equipment") && (
            <button
              onClick={() =>
                go(
                  "/plant/equipment",
                  "All",
                  data.machineId || data.id,
                  data.projectId,
                  { tab: "details" },
                )
              }
            >
              {t("Equipment 360")}
            </button>
          )}
          {data.kind === "repair" &&
            StartVisit({
              actor,
              go,
              project: data.projectId,
              machine: data.machineId,
              link: "repair:" + data.id,
              fault: data.reference,
            })}
          {data.related.map(row)}
        </article>
      ) : (
        <div className="panel worklist plantRows">
          <h2 className="groupTitle">
            {label(filter)} · {data.total.toLocaleString("en-IN")}
          </h2>
          {data.total ? (
            data.rows.map(row)
          ) : (
            <p className="padBox">{t("No matching records")}</p>
          )}
        </div>
      )}
    </section>
  );
}
