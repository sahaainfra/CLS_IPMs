import { useState } from "react";
import {
  CheckCheck,
  CircleQuestionMark,
  ClipboardCheck,
  History,
  Info,
  MessageSquareText,
  Pencil,
  Trash2,
} from "lucide-react";
import { priorities } from "../../../shared/engg";
import { raisePath } from "../../../shared/enggMovement";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { DrawingRefChips } from "../../platform/workdesk/DrawingRefPicker";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { FileLinks, RecordThread, RecordTimeline } from "../../platform/workdesk/RecordThread";
import { useSend } from "../proc/parts";
import { rev, State } from "./drawingParts";
import { Fact, QueryState } from "./movementParts";
import { Form, OneFile, ReasonForm, useUpload } from "./TransmittalForms";
// One technical query: the question with its drawings, the answer, what the
// answer changed, the comments and the history.
export function Query({ id, first, actor, go, t, dates, back }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [tab, pick] = useState(first === "Approvals" ? "Approvals" : "Question"),
    [sheet, open] = useState(""),
    { data: d, error } = useServerData(
      true,
      "engg/rfis/" + id,
      "",
      undefined,
      String(version),
      true,
    ),
    again = () => {
      open("");
      refresh((n) => n + 1);
    };
  if (!d)
    return (
      <div className="enggPage dspPage regPage movePage">
        <PageHeader
          title={t("Technical query (TQ)")}
          parent={t("Technical queries (TQ)")}
          glyph={<CircleQuestionMark />}
          t={t}
          back={back}
        />
        {error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>}
      </div>
    );
  const button = (key, label, Icon, run, main = false) => (
      <button
        key={key}
        type="button"
        className={main ? "primary" : "deskAction"}
        onClick={run}
      >
        <Icon size={16} aria-hidden="true" />
        {label}
      </button>
    ),
    step =
      (d.can.answer && button("answer", t("Record answer"), ClipboardCheck, () => open("answer"), true)) ||
      (d.can.close && button("close", t("Close query"), CheckCheck, () => open("close"), true)) ||
      (d.can.send &&
        button(
          "again",
          t("Correct and send"),
          Pencil,
          () => go(raisePath, "All", d.id, d.projectId),
          true,
        )) ||
      null,
    drop = d.can.send && button("drop", t("Withdraw"), Trash2, () => open("drop"));
  return (
    <div className="enggPage dspPage regPage movePage">
      <PageHeader
        title={d.reference}
        parent={t("Technical queries (TQ)")}
        glyph={<CircleQuestionMark />}
        t={t}
        back={back}
        primary={phone ? null : step}
        secondary={phone ? null : drop || null}
      />
      {d.approval && (
        <DeskTabs label={d.reference}>
          {["Question", "Approvals"].map((k) => (
            <button key={k} type="button" aria-pressed={k === tab} onClick={() => pick(k)}>
              {t(k)}
            </button>
          ))}
        </DeskTabs>
      )}
      {tab === "Approvals" && d.approval ? (
        <ApprovalProtocol
          key={d.approval + d.state}
          docType={d.approval}
          docId={d.id}
          language={actor.language}
          onChange={again}
          summary={d.reference}
        />
      ) : (
        <div className="dspColumns">
          <div className="dspSide">
            <section className="enggCard dspMain">
              <div className="dspBand moveQuestion">
                <p>{d.question}</p>
                <QueryState x={d} t={t} />
              </div>
              {d.sentBack && ["DRAFT", "ANSWERED"].includes(d.state) && (
                <p className="moveBack" role="note">
                  {t("Sent back")}: {d.sentBack}
                </p>
              )}
              {d.withdrawnReason && (
                <p className="moveBack" role="note">
                  {t("Withdrawn")}: {d.withdrawnReason}
                </p>
              )}
              <div className="moveBody">
                {d.proposal && (
                  <div>
                    <h3>{t("Proposed solution")}</h3>
                    <p>{d.proposal}</p>
                  </div>
                )}
                <div>
                  <h3>{t("Drawings")}</h3>
                  {d.refs.length ? (
                    <DrawingRefChips actor={actor} refs={d.refs} />
                  ) : (
                    <p>{t("No drawing yet")}</p>
                  )}
                </div>
                {d.photos.length > 0 && (
                  <div>
                    <h3>{t("Photos")}</h3>
                    <FileLinks files={d.photos} />
                  </div>
                )}
                {d.answer && (
                  <div className="moveReply">
                    <h3>{t("Answer")}</h3>
                    <p>{d.answer.text}</p>
                    <small>{[d.answer.by, dates(d.answer.on)].filter(Boolean).join(" · ")}</small>
                    <FileLinks files={d.answer.files} />
                  </div>
                )}
                {(d.change || d.noDrawingChange) && (
                  <div>
                    <h3>{t("What the answer changes")}</h3>
                    {d.change?.number ? (
                      <p className="moveChange">
                        <b>
                          {d.change.number} {rev(d.change.revision)}
                        </b>
                        <State word={d.change.word} t={t} />
                      </p>
                    ) : (
                      <p>
                        {t(
                          d.change
                            ? "A new revision that is not released yet"
                            : "No drawing change",
                        )}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </section>
            <section className="enggCard" data-card="thread">
              <DeskSection title={t("Comments")} icon={MessageSquareText}>
                <RecordThread
                  actor={actor}
                  entityType="engg_rfis"
                  entityId={d.id}
                  projectId={d.projectId}
                  changed={() => refresh((n) => n + 1)}
                />
              </DeskSection>
            </section>
          </div>
          <div className="dspSide">
            <section className="enggCard">
              <DeskSection icon={Info} title={t("Details")}>
                <dl className="dspFacts">
                  {d.overdue && <Fact name={t("Status")}>{t(d.stateWord)}</Fact>}
                  <Fact name={t("Designer")}>{d.designer ?? "—"}</Fact>
                  <Fact name={t("Answer due")}>{dates(d.dueOn)}</Fact>
                  <Fact name={t("Priority")}>{t(priorities[d.priority])}</Fact>
                  <Fact name={t("Holds work")}>{t(d.holds ? "Yes" : "No")}</Fact>
                  {d.location && <Fact name={t("Place")}>{d.location}</Fact>}
                  {d.wbsCode && <Fact name={t("WBS code")}>{d.wbsCode}</Fact>}
                  {d.activityCode && (
                    <Fact name={t("Activity")}>
                      {d.activity ?? d.activityCode}
                      {d.activity && <small>{d.activityCode}</small>}
                    </Fact>
                  )}
                  <Fact name={t("Raised by")}>
                    {d.raisedBy}
                    <small>{dates(d.raisedOn)}</small>
                  </Fact>
                  {d.closedAt && <Fact name={t("Closed on")}>{dates(d.closedAt)}</Fact>}
                </dl>
              </DeskSection>
            </section>
            <section className="enggCard" data-card="history">
              <DeskSection title={t("History")} icon={History} initial={!phone}>
                <RecordTimeline rows={d.history} language={actor.language} />
              </DeskSection>
            </section>
          </div>
        </div>
      )}
      {phone && tab !== "Approvals" && (step || drop) && (
        <PhoneActionBar t={t}>
          {drop}
          {step}
        </PhoneActionBar>
      )}
      {sheet === "answer" && (
        <Answer {...{ d, actor, t }} close={() => open("")} done={again} />
      )}
      {sheet === "close" && <Close {...{ d, t }} close={() => open("")} done={again} />}
      {sheet === "drop" && (
        <ReasonForm
          heading="Withdraw the query"
          path={"rfis/" + d.id + "/withdraw"}
          t={t}
          close={() => open("")}
          done={again}
        />
      )}
    </div>
  );
}
function Answer({ d, actor, t, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    { uploading, failed, upload } = useUpload(actor, t),
    [files, attach] = useState([]);
  return (
    <Form
      heading="Record answer"
      {...{ close, t }}
      busy={busy || uploading}
      error={failed || error}
      actions={[["save", "Save"]]}
      send={async (f) => {
        const ids = await upload(files);
        if (ids)
          await send(
            "rfis/" + d.id + "/answer",
            "POST",
            { answer: f.answer, on: f.on, by: f.by, fileId: ids[0] },
            done,
          );
      }}
    >
      <p>
        <b>{d.reference}</b> · {d.question}
      </p>
      <label>
        {t("Answer of the designer")}
        <textarea name="answer" rows={4} required maxLength={4000} />
      </label>
      <div className="enggPairs">
        <label>
          {t("Answered on")}
          <input
            type="date"
            name="on"
            required
            min={d.raisedOn}
            max={d.today}
            defaultValue={d.today}
          />
        </label>
        <label>
          {t("Answered by")}
          <input name="by" maxLength={200} defaultValue={d.designer ?? ""} />
        </label>
      </div>
      <OneFile label="Letter of the answer" {...{ files, attach, d, actor }} />
    </Form>
  );
}
// The Design Coordinator says what the answer changes. The Construction Manager
// then closes the query.
function Close({ d, t, close, done }) {
  const { busy, send, error } = useSend("engg/", t),
    [none, choose] = useState(false);
  return (
    <Form
      heading="Close query"
      {...{ close, t, busy, error }}
      actions={[["save", "Send for closing"]]}
      send={(f) =>
        send(
          "rfis/" + d.id + "/close",
          "POST",
          none ? { noDrawingChange: true } : { changeRevisionId: f.revision },
          done,
        )
      }
    >
      <fieldset className="dspCodes">
        <legend>{t("What the answer changes")}</legend>
        {["A revision carries the answer", "No drawing change"].map((word, n) => (
          <label key={word}>
            <input
              type="radio"
              name="kind"
              checked={none === (n === 1)}
              onChange={() => choose(n === 1)}
            />
            <span>{t(word)}</span>
          </label>
        ))}
      </fieldset>
      {!none && (
        <label>
          {t("Revision")}
          <select name="revision" required defaultValue="">
            <option value="">{t("Choose")}</option>
            {d.changes.map((x) => (
              <option key={x.id} value={x.id}>
                {x.number} {rev(x.revision)} · {x.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <p>
        <small>{t("The Construction Manager checks it and closes the query.")}</small>
      </p>
    </Form>
  );
}
