import { useState } from "react";
import {
  FileText,
  ListChecks,
  Plus,
  Printer,
  Send,
  Users,
  Wallet,
} from "lucide-react";
import { closurePath, noDuesPath as path } from "../../../shared/closure";
import { debitPath } from "../../../shared/debitNotes";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { money } from "./OrderList";
import { Row, Step } from "./labourParts";
import {
  Answers,
  ChooseOrder,
  ClosingPage,
  Decide,
  Failed,
  Papers,
  Projects,
  State,
  Tabs,
  Top,
  openWords,
  spoken,
  useClosing,
} from "./closingParts";
const root = "ctr/no-dues",
  newTitle = "New no-dues";
// One row for each department: who answered, when, nil or the amount.
export const Departments = ({ rows, t, dates, open = null }) => (
  <div className="closingRows">
    {rows.map((r) => (
      <div className="noteRow closingRow" key={r.code}>
        <span>
          <b>{t(r.label)}</b>
          <small>
            {r.by
              ? r.by + " · " + dates(r.at)
              : r.names.join(", ") || t(r.covers)}
          </small>
          {r.words && <small>{r.words}</small>}
          {r.note && open && (
            <button
              type="button"
              className="deskRecord"
              onClick={() => open(r.note.id)}
            >
              {r.note.reference}
            </button>
          )}
        </span>
        {r.amountPaise ? (
          <b>{money(r.amountPaise)}</b>
        ) : (
          <State word={r.word} t={t} />
        )}
      </div>
    ))}
  </div>
);
function Record({ x, actor, go, hasPath }) {
  const { d, t, dates, refresh, post, busy, failed } = x,
    [tab, pick] = useState("Details"),
    [printing, print] = useState(false);
  const answered = d.rows.filter((r) => r.by).length,
    total = d.rows.reduce((n, r) => n + (r.amountPaise || 0), 0),
    act = d.acting;
  return (
    <ClosingPage
      title={t("No dues")}
      t={t}
      d={d}
      error={null}
      back={() => go(path, "All", "", d.projectId)}
      primary={
        <button
          type="button"
          className="deskAction"
          onClick={() => print(true)}
        >
          <Printer size={16} aria-hidden="true" />
          {t("Print")}
        </button>
      }
    >
      <Tabs {...{ t, tab, pick }} label={d.reference} />
      <Failed t={t} words={failed} />
      {tab === "Details" && (
        <div className="noteColumns">
          <section className="noteCard">
            <Top
              {...{ d, t, go, hasPath }}
              firm={d.firm}
              firmId={d.firmId}
              small={d.order}
              reference={d.reference}
              word={d.word}
            />
            {d.sentBack && (
              <blockquote className="noteQuote">
                <small>{t("Sent back")}</small>
                {d.sentBack}
              </blockquote>
            )}
            <DeskSection
              title={t("Departments")}
              count={answered + " / " + d.rows.length}
              icon={Users}
            >
              <Departments
                {...{ t, dates }}
                rows={d.rows}
                open={
                  hasPath(debitPath)
                    ? (id) => go(debitPath, "All", id, d.projectId)
                    : null
                }
              />
            </DeskSection>
          </section>
          <section className="noteCard">
            {act?.department && (
              <DeskSection title={t("Your answer")} icon={Wallet}>
                <p className="noteWords">
                  {t(d.rows.find((r) => r.code === act.code).covers)}
                </p>
                {act.open.map((l, i) => (
                  <div className="noteRow" key={i}>
                    <span>{openWords(l, t)}</span>
                    {l.amountPaise != null && <b>{money(l.amountPaise)}</b>}
                  </div>
                ))}
                {!act.open.length && (
                  <p className="noteEmpty">
                    {t("Nothing is open for this department")}
                  </p>
                )}
                <Answers
                  taskId={d.protocol.taskId}
                  reference={d.reference + " · " + d.firm}
                  open={act.open}
                  language={actor.language}
                  done={refresh}
                />
              </DeskSection>
            )}
            <DeskSection title={t("Follow-up")} icon={ListChecks}>
              {total > 0 && (
                <Row label={t("Amounts named")}>{money(total)}</Row>
              )}
              {d.release && (
                <>
                  <Row label={t("Retention") + " · " + d.release.reference}>
                    {money(d.release.amountPaise)}
                  </Row>
                  <Row label={t("Due date")}>{dates(d.release.dueOn)}</Row>
                </>
              )}
              <Row label={t("Made by")}>
                {d.maker} · {dates(d.madeAt)}
              </Row>
              <Step
                icon={ListChecks}
                title={t("Closing checklist")}
                detail={d.order + " · " + d.firm}
                open={() => go(closurePath, "All", d.workOrderId, d.projectId)}
              />
              <Step
                icon={FileText}
                title={t("Approval history")}
                detail={d.reference + " · " + t(d.word)}
                open={() => pick("Approvals")}
              />
              {act && !act.department && (
                <Decide {...{ post, pick, t, busy }} protocol={d.protocol} />
              )}
            </DeskSection>
          </section>
        </div>
      )}
      {tab === "Evidence" && <Evidence {...{ d, t, dates }} />}
      {tab === "Approvals" &&
        (d.protocol ? (
          <ApprovalProtocol
            docType="CTR_NO_DUES"
            docId={d.id}
            language={actor.language}
            onChange={refresh}
            approveLabel={act?.department ? t("Confirm nil") : undefined}
            summary={d.reference + " · " + d.firm}
          />
        ) : (
          <p role="status">{t("The no-dues is not sent yet")}</p>
        ))}
      {d.canSubmit && tab === "Details" && (
        <PhoneActionBar t={t}>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => post(root + "/" + d.id + "/submit", {})}
          >
            <Send size={16} aria-hidden="true" />
            {t("Send to the departments")}
          </button>
        </PhoneActionBar>
      )}
      {printing && (
        <PrintSheet
          path={root + "/" + d.id + "/print"}
          fileName={d.reference + ".pdf"}
          language={actor.language}
          close={() => print(false)}
          t={t}
        />
      )}
    </ClosingPage>
  );
}
// What every department answered for, and in which words.
function Evidence({ d, t, dates }) {
  const said = d.rows.filter((r) => r.by);
  return (
    <section className="noteCard">
      <DeskSection title={t("Answers")} count={said.length} icon={FileText}>
        {!said.length && (
          <p className="noteEmpty">{t("No department has answered yet")}</p>
        )}
        {said.map((r) => (
          <div className="noteEvent" key={r.code}>
            <b>
              {t(r.label)} · {r.amountPaise ? money(r.amountPaise) : t("Nil")}
            </b>
            <small>
              {t(r.covers)} · {r.by} · {dates(r.at)}
              {r.note && " · " + r.note.reference}
            </small>
            {r.words && <span>{spoken(t, r.words)}</span>}
          </div>
        ))}
      </DeskSection>
    </section>
  );
}
export default function NoDues({ actor, scope, route, go, hasPath }) {
  const x = useClosing({
      actor,
      route,
      scope,
      record: (id) => root + "/" + id,
      list: root,
    }),
    { d, t, dates, error } = x,
    [making, make] = useState(false);
  if (route.id && d)
    return <Record key={d.id} {...{ x, actor, go, hasPath }} />;
  const project = d?.project ?? scope;
  return (
    <ClosingPage
      title={t("No dues")}
      {...{ t, d, error }}
      back={() =>
        route.id
          ? go(path, "All", "", scope)
          : go("/ctr/sub", "All", "", project)
      }
      primary={
        d?.canCreate && d.orders.length > 0 ? (
          <button
            type="button"
            className="deskAction"
            onClick={() => {
              x.fail("");
              make(true);
            }}
          >
            <Plus size={16} aria-hidden="true" />
            {t(newTitle)}
          </button>
        ) : null
      }
    >
      {d && (!scope || scope === "all") && (
        <Projects {...{ d, t }} change={(p) => go(path, "All", "", p)} />
      )}
      {d && !d.enabled && (
        <p role="status">
          {t("The closing checklist and no-dues are switched off")}
        </p>
      )}
      {d && (
        <Papers
          {...{ t }}
          empty="No no-dues here"
          open={(id) => go(path, "All", id, project)}
          heads={[
            "Number",
            "Subcontractor",
            "Work order",
            "Date",
            "Answered",
            "State",
          ]}
          rows={(d.rows ?? []).map((r) => ({
            id: r.id,
            word: r.word,
            cells: [
              r.reference,
              r.firm,
              <>
                {r.order}
                {r.waitingWith && (
                  <small>
                    {t("Waiting with {name}", { name: r.waitingWith })}
                  </small>
                )}
              </>,
              dates(r.madeAt),
              r.answered +
                " / " +
                r.of +
                (r.amountPaise ? " · " + money(r.amountPaise) : ""),
            ],
          }))}
        />
      )}
      {making && d && (
        <ChooseOrder
          title={newTitle}
          orders={d.orders}
          {...{ t }}
          busy={x.busy}
          error={x.failed}
          close={() => make(false)}
          send={(workOrderId) =>
            x.post(root, { workOrderId }, (r) => {
              make(false);
              go(path, "All", r.id, r.projectId);
            })
          }
        />
      )}
    </ClosingPage>
  );
}
