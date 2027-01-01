// Site work approvals: what waits for this person, everything that is on its way,
// what was decided, and the group of the people of a project.
import { useEffect, useState } from "react";
import {
  Check,
  CornerDownLeft,
  FileText,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import {
  approvalLists,
  approvalsPath,
  groupEntity,
  leastRemark,
  paperOf,
} from "../../../shared/siteApprovals";
import { say as word } from "../../../shared/words/say";
import { approvalText } from "../../../shared/i18n/locales/te/approvals";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { RecordThread } from "../../platform/workdesk/RecordThread";
import { workflowRequest } from "../workflow/api";
import { ItemWait } from "./DeskItem";
import { clock, shortDay } from "./deskParts";
import { factOf, SiteProtocol } from "./SiteProtocol";
import "./workDesk.css";
import "./approvals.css";
const asks = {
  me: { waitingWith: "me" },
  open: {},
  done: { status: "done" },
};
const moment = (at) => shortDay(at) + ", " + clock(at);
const stateWords = {
  APPROVED: "Approved",
  REJECTED: "Rejected",
  RETURNED: "Sent back",
};
// Where the paper stands, in words.
function Stand({ r, t }) {
  const word =
    stateWords[r.status] ?? (r.overdue ? "Overdue" : r.kind === "CHECK" ? "To check" : "To approve");
  return (
    <span
      className="siteState"
      data-tone={
        r.status === "APPROVED"
          ? "good"
          : r.overdue || ["REJECTED", "RETURNED"].includes(r.status)
            ? "bad"
            : undefined
      }
    >
      {t(word)}
    </span>
  );
}
// Made, then each step of the chain: a mark and a word, never a colour alone.
const marks = {
  APPROVED: ["✓", "Approved"],
  WAITING: ["●", "Waiting"],
  PENDING: ["○", "Not yet"],
  SKIPPED: ["–", "Not needed"],
  RETURNED: ["↩", "Sent back"],
  REJECTED: ["✕", "Rejected"],
};
function StepBar({ r, t, say }) {
  return (
    <ol className="apprSteps" aria-label={t("Steps")}>
      <li data-state="APPROVED">
        <span className="apprMark" aria-hidden="true">✓</span>
        <span>{r.by}</span>
      </li>
      {r.steps
        .filter((x) => x.state !== "SKIPPED")
        .map((x) => (
          <li key={x.label} data-state={x.state} aria-label={say(x.label) + ": " + t(marks[x.state][1])}>
            <span className="apprMark" aria-hidden="true">{marks[x.state][0]}</span>
            <span>{x.by ?? say(x.label)}</span>
          </li>
        ))}
    </ol>
  );
}
const waits = (r, t) =>
  r.decidedAt
    ? moment(r.decidedAt)
    : [r.names.join(", "), r.since && t("since") + " " + moment(r.since)]
        .filter(Boolean)
        .join(" · ");
const limit = (r, t) =>
  r.due && t("Due") + " " + moment(r.due) + " · " + r.slaHours + " " + t("h");
export default function Approvals({ actor, go, route, scope, hasPath }) {
  const t = (key, values = {}) => word(actor.language, key, values),
    say = approvalText(actor.language),
    wide = !usePhone(1023),
    project = scope || "all",
    group = route.q === "group",
    [list, choose] = useState("me"),
    [offset, move] = useState(0),
    [version, bump] = useState(0),
    [busy, lock] = useState(""),
    [failed, fail] = useState({ id: "", words: "" }),
    [back, sendBack] = useState(null),
    refresh = () => bump((n) => n + 1),
    { data, error } = useServerData(
      !route.id,
      "site/approvals",
      "",
      { projectId: project, ...asks[list], ...(offset && { offset }) },
      String(version),
      true,
    ),
    home = () => go(approvalsPath, "All", "", project);
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.id, route.q]);
  async function act(r, action, comment = "") {
    if (busy) return;
    lock(r.id);
    fail({ id: "", words: "" });
    try {
      await workflowRequest("tasks/" + r.taskId + "/act", { action, comment });
      move(0);
      refresh();
      sendBack(null);
    } catch (e) {
      fail({ id: r.id, words: e.message });
      sendBack(null);
    } finally {
      lock("");
    }
  }
  if (route.id)
    return (
      <One
        {...{ actor, t, home, project }}
        docId={route.id}
        docType={route.q}
      />
    );
  const open = (r) =>
      go(approvalsPath, "All", r.docId, r.project, { q: r.docType }),
    record = (r) => {
      location.hash = "#" + r.link;
    },
    shared = { one: project !== "all", t, say, open, record, act, sendBack, busy, failed };
  return (
    <div className="sitePage">
      <PageHeader
        title={t("Site work approvals")}
        parent={t("Site work")}
        glyph={<ShieldCheck />}
        t={t}
        back={() =>
          hasPath("/site/desk")
            ? go("/site/desk", "All", "", project)
            : go("/home", "All", "", project)
        }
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
        <button
          type="button"
          data-list="group"
          aria-pressed={group}
          onClick={() => go(approvalsPath, "All", "", project, { q: "group" })}
        >
          {t("Site work group")}
        </button>
      </DeskTabs>
      {group ? (
        <Group {...{ actor, t, project, go }} projects={data?.projects ?? []} />
      ) : !data ? (
        <ItemWait error={error} t={t} />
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
              <button
                type="button"
                disabled={!offset}
                onClick={() => move(Math.max(0, offset - data.limit))}
              >
                {t("Previous")}
              </button>
              <button
                type="button"
                disabled={offset + data.limit >= data.total}
                onClick={() => move(offset + data.limit)}
              >
                {t("Next")}
              </button>
            </div>
          )}
        </section>
      )}
      {back && (
        <Overlay
          title={t("Send back") + " · " + back.reference}
          close={() => sendBack(null)}
          t={t}
        >
          <form
            className="siteForm apprBack"
            onSubmit={(e) => {
              e.preventDefault();
              act(
                back,
                "return",
                String(new FormData(e.currentTarget).get("remark")).trim(),
              );
            }}
          >
            <label>
              {t("Reason for sending back")}
              <textarea
                name="remark"
                required
                minLength={leastRemark}
                maxLength={2000}
                rows={3}
                autoFocus
              />
              <small>{t("At least {n} characters", { n: leastRemark })}</small>
            </label>
            <div className="siteActs">
              <button type="button" onClick={() => sendBack(null)}>
                {t("Cancel")}
              </button>
              <button className="primary" disabled={!!busy}>
                {t("Send back")}
              </button>
            </div>
          </form>
        </Overlay>
      )}
    </div>
  );
}
// On a phone and a tablet: two lines and the state. A tap opens the approval with
// its buttons at the bottom.
function List({ rows, t, open, one }) {
  return (
    <ul className="siteRows">
      {rows.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            className="workRow sitePick deskRow"
            data-ref={r.reference}
            onClick={() => open(r)}
          >
            <span>
              <small>
                {[r.reference, t(r.title), one ? null : r.project]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              <b>{factOf(r.fact, t)}</b>
              <small>{waits(r, t)}</small>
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
}
function Table({ rows, t, say, open, act, sendBack, busy, failed }) {
  return (
    <table className="siteSums apprTable">
      <thead>
        <tr>
          <th>{t("Paper")}</th>
          <th>{t("What it is about")}</th>
          <th>{t("Steps")}</th>
          <th>{t("With")}</th>
          <th>{t("Status")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-ref={r.reference}>
            <td>
              <button type="button" className="apprOpen" onClick={() => open(r)}>
                {r.reference}
              </button>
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
              {factOf(r.fact, t)}
              <small>
                {[
                  ...r.carried.drawings.map(
                    (d) =>
                      d.drawingNo +
                      " Rev " +
                      d.revision +
                      (d.replacedBy
                        ? " (" + t("Replaced by {revision}", { revision: "Rev " + d.replacedBy }) + ")"
                        : ""),
                  ),
                  ...r.carried.inspections.map((x) => x.reference),
                ].join(" · ")}
              </small>
              {r.remark && <small>“{r.remark}”</small>}
              {failed.id === r.id && (
                <small role="alert" data-tone="bad">
                  {t(failed.words)}
                </small>
              )}
            </th>
            <td>
              <StepBar {...{ r, t, say }} />
            </td>
            <td>
              {r.decidedAt ? "—" : r.names.join(", ")}
              <small>
                {moment(r.decidedAt ?? r.since)}
                {r.cover && " · " + r.cover.cover}
              </small>
              {r.due && <small>{limit(r, t)}</small>}
            </td>
            <td>
              <Stand r={r} t={t} />
              {r.said > 0 && (
                <small>
                  <MessageSquare size={13} aria-hidden="true" />{" "}
                  {t("Thread")} {r.said}
                </small>
              )}
              {r.canAct.includes("approve") && !r.onPaper && (
                <span className="apprActs">
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => sendBack(r)}
                  >
                    <CornerDownLeft size={15} aria-hidden="true" />
                    {t("Send back")}
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={!!busy}
                    onClick={() => act(r, "approve")}
                  >
                    <Check size={15} aria-hidden="true" />
                    {t(r.kind === "CHECK" ? "Confirm" : "Approve")}
                  </button>
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
// One approval on its own: the steps, the thread and the history, and the record
// one tap away.
function One({ actor, t, home, project, docId, docType }) {
  const { title } = paperOf(docType),
    { data } = useServerData(
      true,
      "workflow/protocol",
      "",
      { docType, docId },
      "",
      true,
    ),
    link = data?.card?.link;
  return (
    <div className="sitePage apprOne">
      <PageHeader
        title={data?.docNo ?? t(title)}
        parent={t("Site work approvals")}
        glyph={<ShieldCheck />}
        t={t}
        back={home}
        primary={
          link ? (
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
      <SiteProtocol {...{ actor, docType, docId }} projectId={project} />
    </div>
  );
}
// The people of a project and what they say to each other. Nothing is decided here.
function Group({ actor, t, project, projects, go }) {
  const code =
    project !== "all" ? project : projects.length === 1 ? projects[0].code : "";
  if (!code)
    return (
      <section className="siteCard">
        <p className="siteNote">{t("Choose the project of the group")}</p>
        <div className="siteButtons">
          {projects.map((p) => (
            <button
              key={p.code}
              type="button"
              onClick={() =>
                go(approvalsPath, "All", "", p.code, { q: "group" })
              }
            >
              {p.name}
            </button>
          ))}
        </div>
      </section>
    );
  return <GroupThread {...{ actor, t, code }} />;
}
function GroupThread({ actor, t, code }) {
  const { data } = useServerData(true, "ui/comments/people", "", {
    entityType: groupEntity,
    entityId: code,
  });
  return (
    <section className="siteCard" data-group={code}>
      <div className="siteHead">
        <h3>
          {t("Site work group")} · {code}
        </h3>
      </div>
      <p className="siteNote">
        {t("Write the number of a record, like DMS-0062, to link it.")}{" "}
        {t("Nothing is approved here. A decision is taken in the approval.")}
      </p>
      {data?.length > 0 && (
        <details className="apprPeople">
          <summary>{t("{n} people", { n: data.length + 1 })}</summary>
          <p>
            {[actor, ...data]
              .map((p) => p.name + " · " + p.designation)
              .join(", ")}
          </p>
        </details>
      )}
      <RecordThread
        actor={actor}
        projectId={code}
        entityType={groupEntity}
        entityId={code}
      />
    </section>
  );
}
