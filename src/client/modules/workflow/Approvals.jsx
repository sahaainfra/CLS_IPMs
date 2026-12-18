import { useState } from "react";
import { ApprovalProtocol } from "../../platform/workdesk";
import { useWorkflow } from "../../platform/workdesk/ApprovalProtocol";
import { workflowPage } from "./index";
import { translate, displayTime } from "./labels";
export function Approvals({ route, language, go }) {
  const t = translate(language);
  if (route.id && route.q)
    return (
      <>
        <button onClick={() => go(workflowPage.path)}>{t("back")}</button>
        <ApprovalProtocol
          key={route.q + ":" + route.id}
          docType={route.q}
          docId={route.id}
          language={language}
        />
      </>
    );
  return (
    <Inbox
      key={route.project}
      project={route.project}
      go={go}
      language={language}
    />
  );
}
function Inbox({ project, go, language }) {
  const t = translate(language);
  const [status, choose] = useState("waiting"),
    [page, setPage] = useState(1);
  const { data, error, retry } = useWorkflow(
    "protocol/mine?" +
      new URLSearchParams({ status, projectId: project, page: String(page) }),
  );
  return (
    <section className="wfInbox panel padBox">
      <h2>{t("title")}</h2>
      <nav>
        {["waiting", "sent-back", "done"].map((key) => (
          <button
            key={key}
            aria-pressed={status === key}
            onClick={() => {
              choose(key);
              setPage(1);
            }}
          >
            {t(key)}
          </button>
        ))}
      </nav>
      {error ? (
        <button onClick={retry}>{t("retry")}</button>
      ) : !data ? (
        <span role="status">{t("loading")}</span>
      ) : !data.length ? (
        <span>{t("empty")}</span>
      ) : (
        data.map((d) => (
          <button
            key={d.id}
            className="wfItem"
            onClick={() =>
              go(workflowPage.path, "All", d.docId, d.project, { q: d.docType })
            }
          >
            <span>
              {d.docNo} · {d.project}
              <br />
              <small>
                {d.module} · {t(d.status)} · {displayTime(d.since, language)}
              </small>
            </span>
            <span>
              {(d.amount / 100).toLocaleString("en-IN", {
                style: "currency",
                currency: "INR",
              })}
            </span>
          </button>
        ))
      )}
      {page > 1 && (
        <button onClick={() => setPage(page - 1)}>{t("previous")}</button>
      )}
      {data?.length === 25 && (
        <button onClick={() => setPage(page + 1)}>{t("next")}</button>
      )}
    </section>
  );
}
