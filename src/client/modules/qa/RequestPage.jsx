// One Request for Inspection: where it stands, the work, the drawings, the checklist
// with what was found, the photos, the requests before and after it, the history of
// the approval and what people wrote. A decision is never made in the messages.
import { useState } from "react";
import { ClipboardCheck, FileText, HardHat, History, Image, MessageSquare, RotateCcw } from "lucide-react";
import { ncrsPath, rejectReasons, requestType } from "../../../shared/qa";
import { deskPath } from "../../../shared/siteDesk";
import { fullDate } from "../../../shared/longDate";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { StepBar } from "../../platform/workdesk/StepBar";
import { useEntry } from "../site/deskParts";
import { ClientWitness, Decisions, HandOver, inspectPath, kilometres } from "./lookParts";
import {
  Checklist,
  Facts,
  formPath,
  LinkButton,
  moment,
  Photos,
  purposeWords,
  Quantities,
  registerPath,
  RequestState,
  StateWord,
  timeLeft,
  useLargePhoto,
  whose,
} from "./rfiParts";
const lineWords = { OPEN: "Waiting", CLEARED: "Cleared", REJECTED: "Rejected", RETAKEN: "Asked again" };
export function RequestPage({ actor, d, phone, go, hasPath, refresh, t }) {
  const { look, large } = useLargePhoto(t),
    [told, tell] = useState(""),
    { busy, save, error } = useEntry(actor, t),
    [words, write] = useState(""),
    draft = d.state === "DRAFT",
    decided = !!d.finalizedAt,
    at = draft ? 0 : decided ? 4 : ["WITNESS"].includes(d.state) ? 3 : d.inspection ? 2 : 1,
    comment = (e) => {
      e.preventDefault();
      save(
        {
          path: registerPath.slice(1) + "/" + d.id + "/comments",
          method: "POST",
          record: "rfi/" + d.id + "/comment/" + crypto.randomUUID(),
          name: d.reference + " · " + t("Message"),
          projectId: d.projectId,
          body: { words },
        },
        (answer) => {
          write("");
          tell(answer.queued ? "Saved on this phone. It goes when there is signal." : "");
          refresh();
        },
      );
    },
    form = (q) => go(formPath, "All", "", d.projectId, { q }),
    // One decision stands in the facts, several ones each on a card of its own.
    single = d.decisions.length === 1 ? d.decisions[0] : null,
    buttons = [
      d.can.inspect && hasPath(inspectPath) && (
        <button key="look" type="button" className="primary" onClick={() => go(inspectPath, "All", d.id, d.projectId)}>
          <ClipboardCheck size={15} aria-hidden="true" />
          {t("Inspect")}
        </button>
      ),
      d.can.send && (
        <button key="send" type="button" className="primary" onClick={() => form("draft." + d.id)}>
          {t("Open the form")}
        </button>
      ),
      d.can.send && (
        <button
          key="drop"
          type="button"
          disabled={busy}
          onClick={() =>
            save(
              {
                path: registerPath.slice(1) + "/" + d.id + "/discard",
                method: "POST",
                record: "rfi/" + d.id + "/discard",
                name: t("Draft") + " · " + d.title,
                projectId: d.projectId,
                body: {},
              },
              () => go(registerPath, "All", "", d.projectId),
            )
          }
        >
          {t("Delete draft")}
        </button>
      ),
      d.can.reinspect && hasPath(formPath) && (
        <button key="again" type="button" className="primary" onClick={() => form("again." + d.id)}>
          <RotateCcw size={15} aria-hidden="true" />
          {t("Ask for a re-inspection")}
        </button>
      ),
    ].filter(Boolean);
  return (
    <>
      <div className="siteScroll rfiGrid" data-request={d.reference ?? "draft"}>
        <div className="siteList">
          <section className="siteCard">
            <DeskSection
              title={d.reference ?? t("Draft")}
              icon={ClipboardCheck}
              summary={d.issuedOn ? fullDate(d.issuedOn) : null}
            >
              <div className="siteHead">
                <h3>
                  {d.title}
                  <small>{purposeWords(d, t)}</small>
                </h3>
                <RequestState row={d} t={t} />
              </div>
              <StepBar
                steps={[t("RFI raised"), t("Waiting with QC"), t("Inspected"), t(d.result === "REJECTED" ? "Rejected" : "Approved")]}
                current={at}
              />
              {d.minutesPast !== null && !draft && (
                <p className={d.late ? "siteWarn" : "siteNote"} role="note">
                  {timeLeft(d.minutesPast, t)}
                  {d.waitingWith.length > 0 && " · " + t("With") + " " + d.waitingWith.join(", ")}
                </p>
              )}
              {d.partial && (
                <p className="siteNote" role="note" data-partial={d.partial.cleared}>
                  {t("Cleared elements")}: {d.partial.cleared} / {d.partial.of}
                </p>
              )}
              {d.escalatedAt && !decided && (
                <p className="siteWarn" role="note">
                  {t("Not decided in time. The Quality Manager was told")}: {moment(d.escalatedAt)}
                </p>
              )}
              {d.urgentReason && (
                <p className="siteWarn" role="note">
                  {t("Urgent")}: {d.urgentReason}
                </p>
              )}
              <Facts
                rows={[
                  [t("Asked for"), moment(d.requestedFor)],
                  [t("Raised by"), d.raisedBy],
                  [t("Issued"), d.issuedAt && moment(d.issuedAt) + " IST"],
                  [t("Made on the phone"), d.raisedOffline ? moment(d.madeAt) + " IST" : null],
                  [t("Decided"), d.decidedAt && moment(d.decidedAt) + (d.decidedBy ? " · " + d.decidedBy : "")],
                  [t("Finalized"), d.finalizedAt && moment(d.finalizedAt) + " IST"],
                  [t("Reason"), d.reasonCode && t(rejectReasons[d.reasonCode])],
                  [t("Remark of the inspection"), d.remark],
                  [t("Corrected at once"), d.correction],
                  [t("Distance from the site"), single && single.distanceM !== null ? kilometres(single.distanceM) : null],
                  [t("Decided late"), single?.late ? timeLeft(single.minutesPast, t) : null],
                  ["NCR", single?.ncr?.reference],
                  [t("Attempt"), d.attempt > 1 ? d.attempt : null],
                ]}
              />
              {told && (
                <p className="siteNote" role="status">
                  {t(told)}
                </p>
              )}
              <div className="siteButtons">
                {hasPath(ncrsPath) &&
                  d.decisions
                    .filter((x) => x.ncr)
                    .map((x) => (
                      <LinkButton key={x.id} onClick={() => go(ncrsPath, "All", x.ncr.id, d.projectId)}>
                        {x.ncr.reference}
                      </LinkButton>
                    ))}
                {hasPath(ncrsPath) && d.can.raiseNcr && (
                  <LinkButton onClick={() => go(ncrsPath, "All", "", d.projectId, { q: "from.INSPECTION." + d.id })}>{t("Raise NCR")}</LinkButton>
                )}
                {d.before && (
                  <LinkButton onClick={() => go(registerPath, "All", d.before.id, d.projectId)}>
                    {t("Re-inspection of")} {d.before.reference}
                  </LinkButton>
                )}
                {d.after && (
                  <LinkButton onClick={() => go(registerPath, "All", d.after.id, d.projectId)}>
                    {t("Asked again as")} {d.after.reference}
                  </LinkButton>
                )}
                {!phone && buttons}
              </div>
            </DeskSection>
          </section>
          <section className="siteCard">
            <DeskSection title={t("Work")} icon={HardHat} summary={d.workItem?.reference}>
              <Facts
                rows={[
                  [t("WBS code"), [d.wbsCode, d.wbsName].filter(Boolean).join(" · ")],
                  [t("Activity"), d.activity?.title],
                  [t("Place"), d.location],
                  [t("Whose work"), whose(d.whose, t)],
                  [t("Step"), d.itp + " · " + d.stepNo],
                  [t("Remark"), d.description],
                ]}
              />
              {d.lines.some((l) => l.element) && (
                <ul className="siteChanges">
                  {d.lines.map((l) => (
                    <li key={l.element} data-line={l.element}>
                      <span>
                        <b>{l.element}</b>
                        {l.decidedAt && <small>{moment(l.decidedAt)}</small>}
                      </span>
                      <StateWord state={l.state} word={lineWords[l.state]} t={t} />
                    </li>
                  ))}
                </ul>
              )}
              {d.workItem && hasPath(deskPath) && (
                <div className="siteButtons">
                  <LinkButton onClick={() => go(deskPath, "All", d.workItem.id, d.projectId)}>
                    {d.workItem.reference}
                  </LinkButton>
                </div>
              )}
            </DeskSection>
          </section>
          <section className="siteCard">
            <DeskSection title={t("Drawings")} icon={FileText} count={d.drawings.length}>
              {d.drawings.length ? (
                <DrawingRefChips refs={d.drawings} actor={actor} />
              ) : (
                <p className="siteNote">
                  {t(draft ? "The drawings are attached when the request is sent" : "No drawing")}
                </p>
              )}
            </DeskSection>
          </section>
          <section className="siteCard">
            <DeskSection
              title={t("Photos")}
              icon={Image}
              count={d.photoIds.length + d.decisionPhotoIds.length}
            >
              <Photos ids={d.photoIds} photos={d.photos} look={look} t={t} />
              {d.decisionPhotoIds.length > 0 && (
                <>
                  <p className="siteNote">{t("Photos of the inspection")}</p>
                  <Photos ids={d.decisionPhotoIds} photos={d.photos} look={look} t={t} />
                </>
              )}
              {!d.photoIds.length && <p className="siteNote">{t("No photo")}</p>}
            </DeskSection>
          </section>
        </div>
        <div className="siteList">
          {d.decisions.length > 1 || (single && !decided) ? <Decisions {...{ d, look, t }} /> : null}
          {(d.decisions.length < 2 || !decided) && <Checklist
            lines={d.inspection?.lines.length ? d.inspection.lines : d.checklist}
            title={d.checklistTitle}
            number={d.checklistNo}
            photos={d.photos}
            look={look}
            t={t}
          />}
          <HandOver {...{ d, refresh, t }} />
          <ClientWitness {...{ d, refresh, t }} />
          <Quantities rows={d.quantities} t={t} />
          {!draft && (
            <section className="siteCard">
              <DeskSection title={t("History")} icon={History}>
                <ApprovalProtocol quiet docType={requestType} docId={d.id} language={actor.language} />
              </DeskSection>
            </section>
          )}
          {d.can.comment && (
            <section className="siteCard" data-messages={d.comments.length}>
              <DeskSection title={t("Messages")} icon={MessageSquare} count={d.comments.length}>
                {d.comments.length > 0 && (
                  <ol className="siteSteps">
                    {d.comments.map((c) => (
                      <li key={c.id}>
                        <p>{c.words}</p>
                        <small>
                          {c.by} · {moment(c.at)}
                        </small>
                      </li>
                    ))}
                  </ol>
                )}
                <form className="siteForm" onSubmit={comment}>
                  <label>
                    {t("Write a message")}
                    <textarea
                      rows={2}
                      required
                      maxLength={1000}
                      value={words}
                      onChange={(e) => write(e.target.value)}
                    />
                    <small>{t("Nothing is decided here")}</small>
                  </label>
                  {error}
                  <div className="siteActs">
                    <button disabled={busy}>{t("Send message")}</button>
                  </div>
                </form>
              </DeskSection>
            </section>
          )}
        </div>
      </div>
      {phone && buttons.length > 0 && <PhoneActionBar t={t}>{buttons}</PhoneActionBar>}
      {large}
    </>
  );
}
