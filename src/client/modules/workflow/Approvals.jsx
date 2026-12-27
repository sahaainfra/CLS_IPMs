import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import { lazy, Suspense } from "react";
const Turnaround = lazy(() =>
  import("../updates/Dashboard").then((m) => ({ default: m.Turnaround })),
);
import { useEffect, useState } from "react";
import { billPath, billType } from "../../../shared/serviceBills";
import { visitPath } from "../../../shared/serviceVisits";
import { ApprovalProtocol } from "../../platform/workdesk";
import { useWorkflow } from "../../platform/workdesk/ApprovalProtocol";
import { workflowPage } from "./index";
import { ApprovalCard, cardLine } from "../proc/ApprovalCard";
import { translate, displayTime } from "./labels";
export function Approvals({ route, language, go, items = null }) {
  const t = translate(language);
  // A service visit or bill is decided on its own page, beside the photos.
  const visit = route.id && route.q?.startsWith("PLANT_SERVICE_");
  useEffect(() => {
    if (visit)
      go(
        route.q === billType ? billPath : visitPath,
        "All",
        route.id,
        route.project,
        {},
        true,
      );
  }, [visit, route.id]);
  if (visit) return <span role="status">{t("loading")}</span>;
  if (route.id && route.q)
    return (
      <>
        <button onClick={() => go(workflowPage.path)}>{t("back")}</button>
        <ApprovalProtocol standalone
          key={route.q + ":" + route.id}
          docType={route.q}
          docId={route.id}
          language={language}
          summary={(card) => cardLine(card, language)}
          card={(p) => (
            <ApprovalCard
              card={p.card}
              docNo={p.docNo}
              project={route.project}
              language={language}
            />
          )}
        />
      </>
    );
  return (
    <Inbox
      done={route.chip === "Done"}
      items={items}
      key={route.project}
      project={route.project}
      go={go}
      language={language}
    />
  );
}
function Inbox({ project, go, language, items, done }) {
  const t = translate(language);
  const [status, choose] = useState(
      done
        ? "done"
        : items?.some((d) => d.status === "RETURNED") &&
            !items.some((d) => !d.done && d.status !== "RETURNED")
          ? "sent-back"
          : "waiting",
    ),
    [page, setPage] = useState(1);
  const {
    data: remote,
    error,
    retry,
  } = useWorkflow(
    items && status !== "done"
      ? null
      : "protocol/mine?" +
          new URLSearchParams({
            status,
            projectId: project,
            page: String(page),
          }),
  );
  // Finished documents are many, so they always come page by page.
  const matching =
    status === "done"
      ? null
      : items?.filter(
          (d) =>
            !d.done &&
            status === (d.status === "RETURNED" ? "sent-back" : "waiting"),
        );
  const data = matching ? matching.slice((page - 1) * 25, page * 25) : remote;
  return (
    <section className="wfInbox panel padBox">
      {items ? (
        <h2>{t("title")}</h2>
      ) : (
        <PageHeader title={t("title")} back={() => go("/work")} />
      )}
      <DeskTabs navigation label={t("title")}>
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
      </DeskTabs>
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
            <span className="wfReference">{d.docNo} · {d.project}</span>
            <span className="wfAmount">
              {(d.amount / 100).toLocaleString("en-IN", {
                style: "currency",
                currency: "INR",
              })}
            </span>
            <small className="wfMetadata">
              <span>{d.module} · {t(d.status)}</span>
              <time>{displayTime(d.since, language)}</time>
            </small>
            {d.card && <small className="wfRecord">{cardLine(d.card, language)}</small>}
          </button>
        ))
      )}
      {page > 1 && (
        <button onClick={() => setPage(page - 1)}>{t("previous")}</button>
      )}
      {(matching ? matching.length > page * 25 : data?.length === 25) && (
        <button onClick={() => setPage(page + 1)}>{t("next")}</button>
      )}
      <Suspense fallback={null}>
        <Turnaround lang={language} project={project} />
      </Suspense>
    </section>
  );
}
