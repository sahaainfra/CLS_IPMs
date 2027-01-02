// Quality approvals: what waits for this person, everything that waits in the project,
// what was decided, and the Quality group. A decision is taken on the page of its record,
// online; this page shows who has it, since when and until when.
import { useEffect, useState } from "react";
import { FileText, MessageSquare, ShieldCheck } from "lucide-react";
import { approvalLists, approvalsPath, qaPapers, slaWords } from "../../../shared/qaApprovals";
import { approvalText } from "../../../shared/i18n/locales/te/approvals";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { QaProtocol, QualityGroup } from "./QaProtocol";
import { moment, shortDay } from "./rfiParts";
import { qaText } from "./words";
import "../site/siteOptions.css";
import "../site/workDesk.css";
import "../site/approvals.css";
import "./approvals.css";
const asks = { me: { waitingWith: "me" }, open: {}, done: { status: "done" } },
  decided = { APPROVED: "Approved", REJECTED: "Rejected", RETURNED: "Sent back" };
// The word of the time beside the paper, never a colour alone.
function Stand({ r, t }) {
  return (
    <span
      className="siteState"
      data-sla={r.sla ?? r.status}
      data-tone={
        r.status === "APPROVED"
          ? "good"
          : r.sla === "LATE" || ["REJECTED", "RETURNED"].includes(r.status)
            ? "bad"
            : undefined
      }
    >
      {t(decided[r.status] ?? slaWords[r.sla])}
    </span>
  );
}
const waits = (r, t) =>
    r.decidedAt
      ? moment(r.decidedAt)
      : [r.names.join(", "), r.since && t("since") + " " + moment(r.since)].filter(Boolean).join(" · "),
  // "TRQ-0031 · Core test, pier P6 shaft · 22 Dec", or one sentence.
  note = (r, t) =>
    r.note && r.note.map((x) => (/^\d{4}-\d\d-\d\d$/.test(x) ? t("Due") + " " + shortDay(x) : t(x))).join(" · ");
export default function Approvals({ actor, go, route, scope, hasPath }) {
  const t = qaText(actor.language),
    wide = !usePhone(1023),
    project = scope || "all",
    group = route.q === "group",
    [list, choose] = useState("me"),
    [offset, move] = useState(0),
    { data, error } = useServerData(
      !route.id,
      "qa/approvals",
      "",
      { projectId: project, ...asks[list], ...(offset && { offset }) },
      "",
      true,
    ),
    home = () => go(approvalsPath, "All", "", project);
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id, route.q]);
  if (route.id && Object.hasOwn(qaPapers, route.q ?? ""))
    return <One {...{ actor, t, home, project }} docId={route.id} docType={route.q} />;
  const shared = {
    t,
    say: approvalText(actor.language),
    one: project !== "all",
    open: (r) => {
      location.hash = "#" + r.link;
    },
  };
  return (
    <div className="sitePage qaApprovals">
      <PageHeader
        title={t("Quality approvals")}
        parent={t("Quality")}
        glyph={<ShieldCheck />}
        t={t}
        back={() => go(hasPath("/qa/portal") ? "/qa/portal" : "/home", "All", "", project)}
      />
      <DeskTabs label={t("Lists")}>
        {Object.entries(approvalLists).map(([k, label]) => (
          <button
            key={k}
            type="button"
            data-list={k}
            aria-pressed={!group && list === k}
            onClick={() => {
              move(0);
              choose(k);
              if (group) home();
            }}
          >
            {t(label)} {data?.counts[k] ?? ""}
          </button>
        ))}
        <button type="button" data-list="group" aria-pressed={group} onClick={() => go(approvalsPath, "All", "", project, { q: "group" })}>
          {t("Quality group")}
        </button>
      </DeskTabs>
      {group ? (
        <QualityGroup {...{ actor, t, project }} projects={data?.projects ?? []} choose={(code) => go(approvalsPath, "All", "", code, { q: "group" })} />
      ) : !data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <section className="siteCard" data-approvals={list}>
          {!data.rows.length ? (
            <p className="siteNote" role="status">
              {t(list === "me" ? "Nothing waits for you" : "Nothing here")}
            </p>
          ) : wide ? (
            <Table rows={data.rows} {...shared} />
          ) : (
            <List rows={data.rows} {...shared} />
          )}
          {data.total > data.limit && (
            <div className="siteActs">
              <button type="button" disabled={!offset} onClick={() => move(Math.max(0, offset - data.limit))}>
                {t("Previous")}
              </button>
              <button type="button" disabled={offset + data.limit >= data.total} onClick={() => move(offset + data.limit)}>
                {t("Next")}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
// On a phone and a tablet: the record, its person and the word of its time. A tap opens
// the record, with its approval at the top.
const List = ({ rows, t, open, one }) => (
  <ul className="siteRows">
    {rows.map((r) => (
      <li key={r.id}>
        <button type="button" className="workRow sitePick deskRow" data-ref={r.reference} onClick={() => open(r)}>
          <span>
            <small>{[r.reference, t(r.title), one ? null : r.project].filter(Boolean).join(" · ")}</small>
            <b>{r.fact}</b>
            <small>{waits(r, t)}</small>
            {(r.note || r.due) && <small>{note(r, t) ?? t("Due") + " " + moment(r.due)}</small>}
          </span>
          <span className="apprEnd">
            <Stand r={r} t={t} />
            {r.cycle > 1 && (
              <small>
                {t("Cycle")} {r.cycle}
              </small>
            )}
            {r.said > 0 && (
              <small>
                <MessageSquare size={13} aria-hidden="true" /> {r.said}
              </small>
            )}
          </span>
        </button>
      </li>
    ))}
  </ul>
);
const Table = ({ rows, t, say, open }) => (
  <table className="siteSums apprTable">
    <thead>
      <tr>
        <th>{t("Paper")}</th>
        <th>{t("What it is about")}</th>
        <th>{t("With")}</th>
        <th>{t("Time")}</th>
        <th>{t("View")}</th>
      </tr>
    </thead>
    <tbody>
      {rows.map((r) => (
        <tr key={r.id} data-ref={r.reference}>
          <td>
            <b>{r.reference}</b>
            <small>
              {t(r.title)} · {r.project}
            </small>
            {r.cycle > 1 && (
              <small>
                {t("Cycle")} {r.cycle}
              </small>
            )}
          </td>
          <th scope="row">
            {r.fact}
            {r.remark && <small>“{r.remark}”</small>}
            {r.blocked && <small>{say(r.blocked)}</small>}
            {r.note && <small>{note(r, t)}</small>}
          </th>
          <td>
            {r.decidedAt ? r.by : r.names.join(", ")}
            <small>{r.step && say(r.step)}</small>
            {r.cover && <small>{r.cover}</small>}
            {r.said > 0 && (
              <small>
                <MessageSquare size={13} aria-hidden="true" /> {t("Thread")} {r.said}
              </small>
            )}
          </td>
          <td>
            <Stand r={r} t={t} />
            <small>{r.decidedAt ? moment(r.decidedAt) : t("since") + " " + moment(r.since)}</small>
            {r.due && (
              <small>
                {t("Due")} {moment(r.due)}
              </small>
            )}
          </td>
          <td>
            <button type="button" data-open={r.reference} onClick={() => open(r)}>
              {t("View")}
            </button>
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);
// A paper that has no page of its own, as an inspection and test plan: what it says, its
// approval with the buttons, its thread and its history.
function One({ actor, t, home, project, docId, docType }) {
  const { data } = useServerData(true, "workflow/protocol", "", { docType, docId }, "", true),
    link = data?.card?.link;
  return (
    <div className="sitePage apprOne">
      <PageHeader
        title={data?.docNo ?? t(qaPapers[docType].title)}
        parent={t("Quality approvals")}
        glyph={<ShieldCheck />}
        t={t}
        back={home}
        primary={
          link && !link.startsWith(approvalsPath) ? (
            <button
              type="button"
              onClick={() => {
                location.hash = "#" + link;
              }}
            >
              <FileText size={16} aria-hidden="true" />
              {t("Open the record")}
            </button>
          ) : null
        }
      />
      <QaProtocol {...{ actor, t, docType, docId }} projectId={project} quiet={false} />
    </div>
  );
}
