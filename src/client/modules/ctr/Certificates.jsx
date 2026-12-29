import { useState } from "react";
import {
  Award,
  Check,
  FileText,
  ListChecks,
  Plus,
  Printer,
  Send,
} from "lucide-react";
import { certificatePath as path, closurePath } from "../../../shared/closure";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { money } from "./OrderList";
import { Row, Step } from "./labourParts";
import {
  ChooseOrder,
  ClosingPage,
  Failed,
  Papers,
  Projects,
  Tabs,
  Top,
  useClosing,
} from "./closingParts";
const root = "ctr/completion-certificates",
  newTitle = "New certificate";
const quantity = (milli) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
function Record({ x, actor, go, hasPath }) {
  const { d, t, dates, refresh, post, busy, failed } = x,
    [tab, pick] = useState("Details"),
    [remarks, write] = useState(""),
    [printing, print] = useState(false);
  const mine = d.protocol?.canAct?.includes("approve"),
    manager = mine && d.protocol.waitingWith?.role === "PM";
  return (
    <ClosingPage
      title={t("Certificate")}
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
            <DeskSection title={t("Certificate")} icon={Award}>
              <p className="noteWords">
                {t(
                  "This is to certify that {firm} completed the work under {order}, from {from} to {to}.",
                  {
                    firm: d.firm,
                    order: d.order,
                    from: dates(d.from),
                    to: dates(d.to),
                  },
                )}
              </p>
              <Row label={t("Project")}>{d.project}</Row>
              <Row label={t("Value of the work")}>{money(d.valuePaise)}</Row>
            </DeskSection>
          </section>
          <section className="noteCard">
            <DeskSection title={t("Follow-up")} icon={ListChecks}>
              <blockquote className="noteQuote">
                <small>{t("Remarks of the Project Manager")}</small>
                {d.remarks || t("Not written yet")}
              </blockquote>
              {manager && (
                <div className="noteAnswer jmsStack">
                  <label>
                    {t("Remarks")}
                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={remarks}
                      onChange={(e) => write(e.target.value)}
                    />
                  </label>
                  <div className="noteActs">
                    <button
                      type="button"
                      className="primary"
                      disabled={busy}
                      onClick={() =>
                        post("workflow/tasks/" + d.protocol.taskId + "/act", {
                          action: "approve",
                          comment: remarks.trim(),
                        })
                      }
                    >
                      <Check size={16} aria-hidden="true" />
                      {t("Approve")}
                    </button>
                  </div>
                </div>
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
            </DeskSection>
          </section>
        </div>
      )}
      {tab === "Evidence" && (
        <div className="noteColumns">
          <section className="noteCard">
            <DeskSection
              title={t("Work done")}
              count={d.items.length}
              icon={FileText}
            >
              {d.items.map((i) => (
                <Row key={i.description} label={i.description}>
                  {quantity(i.quantityMilli)} {i.unit}
                </Row>
              ))}
            </DeskSection>
          </section>
          <section className="noteCard">
            <DeskSection title={t("Quality and safety")} icon={ListChecks}>
              <Row label={t("NCRs raised")}>{d.ncrRaised}</Row>
              <Row label={t("NCRs closed")}>{d.ncrClosed}</Row>
              <Row label={t("Safety observations")}>{d.observations}</Row>
            </DeskSection>
          </section>
        </div>
      )}
      {tab === "Approvals" &&
        (d.protocol ? (
          <ApprovalProtocol
            docType="CTR_SUB_CERT"
            docId={d.id}
            language={actor.language}
            onChange={refresh}
            summary={d.reference + " · " + d.firm}
          />
        ) : (
          <p role="status">{t("The certificate is not sent yet")}</p>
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
            {t("Submit for approval")}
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
export default function Certificates({ actor, scope, route, go, hasPath }) {
  const x = useClosing({
      actor,
      route,
      scope,
      record: (id) => root + "/" + id,
      list: root,
    }),
    { d, t, dates, error } = x,
    [making, make] = useState(false),
    phone = usePhone();
  if (route.id && d)
    return <Record key={d.id} {...{ x, actor, go, hasPath }} />;
  const project = d?.project ?? scope,
    add = d?.orders?.length > 0 && (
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
    );
  return (
    <ClosingPage
      title={t("Completion certificates")}
      {...{ t, d, error }}
      back={() =>
        route.id
          ? go(path, "All", "", scope)
          : go("/ctr/sub", "All", "", project)
      }
      primary={phone ? null : add || null}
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
      {d && (
        <Papers
          {...{ t }}
          empty="No certificates here"
          open={(id) => go(path, "All", id, project)}
          heads={[
            "Number",
            "Subcontractor",
            "Work order",
            "Date",
            "Value of the work",
            "State",
          ]}
          rows={(d.rows ?? []).map((r) => ({
            id: r.id,
            word: r.word,
            cells: [
              r.reference,
              r.firm,
              r.order,
              dates(r.madeAt),
              money(r.valuePaise),
            ],
          }))}
        />
      )}
      {phone && add && <PhoneActionBar t={t}>{add}</PhoneActionBar>}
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
