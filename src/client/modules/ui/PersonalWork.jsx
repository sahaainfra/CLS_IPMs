import { texts } from "../../../shared/words/say.js";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useState, useEffect } from "react";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { usePhotoQueue } from "../../platform/workdesk/RecordFiles";
import { PunchPage } from "../hr/PunchPage";
import { WorkBoard } from "./WorkBoard";
import { personalText } from "./personalLabels";
import { Answers } from "../ctr/closingParts";
import { SiteQueue } from "../site/SiteQueue";
import "../hr/hr.css";
import "./personal.css";

function MyDay({ data, t, go, route, actor, scope, refresh }) {
  const queued = usePhotoQueue(actor, scope === "all" ? "" : scope);
  const [code, pick] = useState(scope);
  const sites = data.attendance;
  const hasWork = ([title, rows]) =>
    Boolean(rows?.length || (title === "Photos" && queued.length));
  const groups = [
    ["Due today", data.dueToday],
    ["Visits", data.visits],
    ["Photos", data.photos],
    ...data.sections.map((s) => [s.title, s.rows, s]),
  ].sort((a, b) => Number(hasWork(b)) - Number(hasWork(a)));
  return (
    <div className="hr personal adminView">
      <PageHeader
        title={t("My Day")}
        t={t}
        back={() => go("/home")}
        icon={
          <button className="dayBoard" onClick={() => go("/agentic")}>
            {t("Work board")}
          </button>
        }
      />
      <p>
        {t("Hello")}, {data.name} ·{" "}
        {new Date(data.day).toLocaleDateString(
          (actor.language || "en") + "-IN",
          {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "Asia/Kolkata",
          },
        )}
      </p>
      <SiteQueue actor={actor} project={scope} />
      <div className="dayGrid">
        {sites?.length > 0 && (
          <PunchPage
            key={code}
            sites={sites}
            route={{ ...route, project: code }}
            live={{
              actor,
              busy: false,
              data: { day: data.day, choices: sites },
            }}
            go={(_p, _c, _id, next) => pick(next)}
            t={(key) => t(key === "Waiting to sync" ? "Waiting to send" : key)}
            save={undefined}
          />
        )}
        <div className="dailyGroups">
          {groups.map(
            ([title, rows, more]) =>
              rows && (
                <section className="panel" key={title + (more?.link ?? "")}>
                  <div className="heading">
                    <h2>{t(title)}</h2>
                    {!rows.length && !(title === "Photos" && queued.length) && (
                      <span className="muted">{t("Nothing scheduled")}</span>
                    )}
                    {more?.link ? (
                      <a href={"#" + more.link}>{more.count} ›</a>
                    ) : (
                      <b>
                        {rows.length + (title === "Photos" ? queued.length : 0)}
                      </b>
                    )}
                  </div>
                  {title === "Photos" && queued.length > 0 && (
                    <p>
                      {t("Waiting to send")} · {queued.length}
                    </p>
                  )}
                  {rows.map((r) => {
                    // A row whose page is not there yet is only read.
                    const Row = r.link?.startsWith("/") ? "button" : "div";
                    return (<div key={r.id}>
                    <Row
                      className="workRow"
                      {...(Row === "button" && {
                        onClick: () => {
                          location.hash = r.link;
                        },
                      })}
                    >
                      <span>
                        <b>{r.title}</b>
                        <span className="muted">
                          {r.project} ·{" "}
                          {r.detail
                            ?.split(" · ")
                            .map((part, i) =>
                              i === 0 && texts.has(part) ? t(part) : part,
                            )
                            .join(" · ")}
                        </span>
                      </span>
                      {Row === "button" && <span>›</span>}
                    </Row>
                    {r.noDues?.department && (
                      <div className="dayAnswer">
                        {r.noDues.open.map((l) => <small key={l}>{l}</small>)}
                        <Answers
                          taskId={r.noDues.taskId}
                          reference={r.title}
                          open={r.noDues.open}
                          language={actor.language}
                          done={refresh}
                        />
                      </div>
                    )}
                  </div>);
                  })}
                </section>
              ),
          )}
        </div>
      </div>
    </div>
  );
}
export default function PersonalWork(props) {
  const { actor, scope, route } = props;
  const day = route.path === "/my-day";
  const [mode, choose] = useState("me"),
    [attempt, set] = useState(0);
  const refresh = () => set((n) => n + 1);
  useEffect(() => {
    window.addEventListener("cls-files-synced", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.removeEventListener("cls-files-synced", refresh);
      window.removeEventListener("online", refresh);
    };
  }, []);
  const result = useServerData(
    actor.userId,
    day ? "ui/my-day" : "ui/agentic",
    scope,
    day ? undefined : { scope: mode },
    String(attempt),
    true,
  );
  const t = personalText(actor.language);
  if (result.error)
    return (
      <div className="panel padBox">
        <ApiState error={result.error} t={t} />
        <button onClick={refresh}>{t("Try again")}</button>
      </div>
    );
  if (!result.data)
    return (
      <div className="panel padBox skeleton" role="status">
        {t("Loading")}
      </div>
    );
  const shared = { ...props, data: result.data, t, mode, choose, refresh };
  return day ? <MyDay {...shared} /> : <WorkBoard {...shared} />;
}
