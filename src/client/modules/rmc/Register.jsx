import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useState } from "react";
import { metrics, pathFor, steps } from "../../../shared/rmc";
import { useServerData } from "../../platform/shell/useNavigation";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import { ApiState } from "../../platform/workdesk/ApiState";
import { StepBar } from "../../platform/workdesk/StepBar";
import { Actions } from "./Actions";
import { rowToItem, value } from "./home/homeConfig";
import { rmcText } from "./labels";
import "./rmc.css";

export default function Register(props) {
  const { actor, route, scope, go, follow } = props;
  const t = rmcText(actor.language);
  const key = Object.keys(metrics).find((k) => pathFor(k) === route.path);
  const [attempt, retry] = useState(0);
  const id = route.id;
  const { data, error } = useServerData(
    actor.userId,
    id ? "rmc/record" : "rmc/list",
    scope,
    id ? { id } : { filter: key },
    String(attempt),
  );
  const title = t(metrics[key].label);
  return (
    <section className="rmcRegister stack">
      <PageHeader
        t={t}
        title={data && id ? data.title : title}
        parent={t("Plant home")}
        back={() => go("/rmc/home", "All", "", route.project)}
      />
      {error ? (
        <>
          <ApiState error={error} t={t} />
          <button onClick={() => retry(attempt + 1)}>{t("Try again")}</button>
        </>
      ) : !data ? (
        <div className="setupLoading" role="status">
          <div className="panel" />
        </div>
      ) : id ? (
        <article className="panel padBox stack">
          <b>
            {data.project} · {data.number} · {data.code}
          </b>
          <p>
            {data.reference}
            {!data.reference.includes("m³") &&
              " · " + value("concrete", data.quantityMilli / 1000)}
            {data.grade &&
              !data.reference.includes(data.grade) &&
              " · " + data.grade}
          </p>
          <span>
            {t("Status")} · {t(data.state)}{" "}
            {data.approval && " · " + t(data.approval)}
          </span>
          <span>
            {t("Owner")} · {data.owner} · {t("Due")} · {rowToItem(data, t).date}
          </span>
          <StepBar steps={steps.map(t)} current={data.stepBar.at} />
          <div className="chips">
            <Actions {...props} t={t} row={data} />
          </div>
          {data.files && (
            <RecordFiles
              actor={actor}
              entityType="rmc_record"
              entityId={data.id}
              projectId={data.project}
              language={actor.language}
              canAttach={false}
            />
          )}
        </article>
      ) : (
        <>
          <strong>
            {title} · {value(key, data.value)}
          </strong>
          {!data.total ? (
            <p>{t("No matching records")}</p>
          ) : (
            <div className="panel">
              {data.rows.map((r) => (
                <WorkRow
                  key={r.id}
                  row={{
                    ...rowToItem(r, t),
                    title: r.project + " · " + r.title,
                    meta:
                      r.reference +
                      " · " +
                      (r.step === "Batched"
                        ? value("concrete", r.quantityMilli / 1000) + " · "
                        : "") +
                      t(r.state),
                  }}
                  onClick={() => follow(r.link)}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
