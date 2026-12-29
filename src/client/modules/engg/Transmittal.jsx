import { useState } from "react";
import {
  ClipboardCheck,
  Copy,
  FileText,
  History,
  Info,
  MessageSquareText,
  Pencil,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import { passes, priorities, transmittalType } from "../../../shared/engg";
import { copyPath, directions, parties, purposes } from "../../../shared/enggMovement";
import { drawingPath } from "../../../shared/enggRegister";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { RecordThread, RecordTimeline } from "../../platform/workdesk/RecordThread";
import { useSend } from "../proc/parts";
import { OpenFile, rev, State } from "./drawingParts";
import { Fact, LetterState } from "./movementParts";
import { AnswerForm, CopiesForm, LetterForm, ReasonForm } from "./TransmittalForms";
// One transmittal: its drawings with the answers, who got a copy, the comments
// and everything that happened to it.
export function Transmittal({ id, first, actor, go, scope, t, dates, back }) {
  const phone = usePhone(),
    [version, refresh] = useState(0),
    [tab, pick] = useState(first === "Approvals" ? "Approvals" : "Transmittal"),
    [sheet, open] = useState(""),
    { busy, send, error: refused } = useSend("engg/", t),
    { data: d, error } = useServerData(
      true,
      "engg/transmittals/" + id,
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
          title={t("Transmittal")}
          parent={t("Transmittals and copies")}
          glyph={<Send />}
          t={t}
          back={back}
        />
        {error ? <ApiState error={error} t={t} /> : <p role="status">{t("Loading")}</p>}
      </div>
    );
  const post = (step, body = {}) =>
      send("transmittals/" + d.id + "/" + step, "POST", body, again),
    button = (key, label, Icon, run, main = false) => (
      <button
        key={key}
        type="button"
        className={main ? "primary" : "deskAction"}
        disabled={busy}
        onClick={run}
      >
        <Icon size={16} aria-hidden="true" />
        {label}
      </button>
    );
  const waits = d.can.waits && !d.onRelease,
    step =
      (d.can.respond && button("answer", t("Record answer"), ClipboardCheck, () => open("answer"), true)) ||
      (waits && button("wait", t("Send on release"), Send, () => post("send", { onRelease: true }), true)) ||
      (d.can.send &&
        !d.can.waits &&
        button(
          "send",
          t(d.purpose === "APPROVAL" ? "Send for approval" : "Send"),
          Send,
          () => post("send"),
          true,
        )) ||
      null,
    others = [
      d.can.change && button("change", t("Change"), Pencil, () => open("change")),
      d.can.copies && button("copies", t("Add copies"), Users, () => open("copies")),
      d.can.change && button("drop", t("Withdraw"), Trash2, () => open("drop")),
    ].filter(Boolean),
    toCopies = d.purpose !== "APPROVAL" || d.copies.length > 0;
  return (
    <div className="enggPage dspPage regPage movePage">
      <PageHeader
        title={d.reference}
        parent={t("Transmittals and copies")}
        glyph={<Send />}
        t={t}
        back={back}
        primary={phone ? null : step ?? others[0] ?? null}
        more={phone ? null : step ? others : others.slice(1)}
      />
      {d.approval && (
        <DeskTabs label={d.reference}>
          {["Transmittal", "Approvals"].map((k) => (
            <button key={k} type="button" aria-pressed={k === tab} onClick={() => pick(k)}>
              {t(k)}
            </button>
          ))}
        </DeskTabs>
      )}
      {refused}
      {tab === "Approvals" && d.approval ? (
        <ApprovalProtocol
          key={d.state}
          docType={transmittalType}
          docId={d.id}
          language={actor.language}
          onChange={again}
          summary={d.reference + " · " + d.party}
        />
      ) : (
        <div className="dspColumns">
          <div className="dspSide">
            <section className="enggCard dspMain">
              <div className="dspBand">
                <span>
                  <strong>{d.subject}</strong>
                  {t(purposes[d.purpose])} · {d.party}
                </span>
                <LetterState x={d} t={t} />
              </div>
              {d.sentBack && d.state === "DRAFT" && (
                <p className="moveBack" role="note">
                  {t("Sent back")}: {d.sentBack}
                </p>
              )}
              {d.withdrawnReason && (
                <p className="moveBack" role="note">
                  {t("Withdrawn")}: {d.withdrawnReason}
                </p>
              )}
              {d.onRelease && (
                <p className="dspEmpty" role="note">
                  {t("This letter goes out by itself when its drawings are released.")}
                </p>
              )}
              <DeskSection title={t("Drawings")} icon={FileText} count={d.items.length}>
                <ul className="enggRows" data-card="items">
                  {d.items.map((x) => (
                    <Item key={x.id} {...{ x, d, t, dates, go }} />
                  ))}
                </ul>
              </DeskSection>
              {toCopies && (
                <DeskSection
                  title={t("Controlled copies")}
                  icon={Copy}
                  summary={
                    d.copies.length
                      ? t("{n} of {total}", {
                          n: d.copies.filter((c) => c.word === "Acknowledged").length,
                          total: d.copies.length,
                        })
                      : null
                  }
                >
                  <Holders {...{ d, t, dates, go }} />
                </DeskSection>
              )}
            </section>
            <section className="enggCard" data-card="thread">
              <DeskSection title={t("Comments")} icon={MessageSquareText}>
                <RecordThread
                  actor={actor}
                  entityType="engg_transmittals"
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
                  <Fact name={t("Direction")}>{t(directions[d.direction])}</Fact>
                  <Fact name={t(d.direction === "IN" ? "From" : "To")}>
                    {d.party}
                    <small>{t(parties[d.partyKind])}</small>
                  </Fact>
                  {d.contact && <Fact name={t("Contact")}>{d.contact}</Fact>}
                  <Fact name={t(d.direction === "IN" ? "Received on" : "Date sent")}>
                    {dates(d.sentOn)}
                  </Fact>
                  {d.purpose === "APPROVAL" && d.direction === "OUT" && (
                    <Fact name={t("Answer due")}>{dates(d.dueOn)}</Fact>
                  )}
                  {d.priority && <Fact name={t("Priority")}>{t(priorities[d.priority])}</Fact>}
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
      {phone && tab !== "Approvals" && (step || others.length > 0) && (
        <PhoneActionBar t={t}>
          {step}
          {others}
        </PhoneActionBar>
      )}
      {sheet === "answer" && (
        <AnswerForm {...{ d, actor, t, dates }} close={() => open("")} done={again} />
      )}
      {sheet === "copies" && (
        <CopiesForm {...{ d, t }} close={() => open("")} done={again} />
      )}
      {sheet === "drop" && (
        <ReasonForm
          heading="Withdraw the transmittal"
          path={"transmittals/" + d.id + "/withdraw"}
          t={t}
          close={() => open("")}
          done={again}
        />
      )}
      {sheet === "change" && (
        <LetterForm
          {...{ actor, t, dates }}
          projects={[]}
          project={d.projectId}
          letter={d}
          close={() => open("")}
          done={again}
        />
      )}
    </div>
  );
}
function Item({ x, d, t, dates, go }) {
  return (
    <li data-drawing={x.number}>
      <div>
        <button
          type="button"
          className="moveLink"
          onClick={() => go(drawingPath, "All", x.drawingId, d.projectId)}
        >
          {x.number} {rev(x.revision)}
        </button>
        <small>{x.title}</small>
        {x.answers.map((a) => (
          <span key={a.id} className="moveAnswer">
            <span className="enggState" data-tone={passes(a.code) ? "good" : "bad"}>
              {a.code} {t(a.word)}
            </span>
            {a.note && <span>{a.note}</span>}
            <small>
              {[dates(a.on), a.by].filter(Boolean).join(" · ")}
              {a.file && (
                <a href={a.file.url} target="_blank" rel="noreferrer">
                  {a.file.name}
                </a>
              )}
            </small>
          </span>
        ))}
        {!x.answers.length && d.stands === "WAITING" && (
          <small>{t("Waiting for answer")}</small>
        )}
      </div>
      <span className="enggSide">
        <State word={x.word} t={t} />
        {x.fileUrl ? (
          <OpenFile url={x.fileUrl} label={t("Open|button")} />
        ) : (
          <small>{t("No file yet")}</small>
        )}
      </span>
    </li>
  );
}
// Who got a copy. Before the letter goes out: who will get one.
function Holders({ d, t, dates, go }) {
  if (!d.copies.length)
    return d.named.length ? (
      <ul className="enggRows">
        {d.named.map((h) => (
          <li key={h.personId ?? h.partnerId ?? h.name}>
            <div>
              <b>{h.name}</b>
              {h.place && <small>{h.place}</small>}
            </div>
          </li>
        ))}
      </ul>
    ) : (
      <p className="dspEmpty">{t("Nobody is named for a copy")}</p>
    );
  return (
    <ul className="enggRows" data-card="copies">
      {d.copies.map((c) => (
        <li key={c.id}>
          <div>
            <button
              type="button"
              className="moveLink"
              onClick={() => go(copyPath, "All", c.id, d.projectId)}
            >
              {c.name}
            </button>
            <small>
              {[
                c.role,
                c.place,
                d.items.length > 1 && c.drawing,
                c.at
                  ? t("Acknowledged {date}", { date: dates(c.at) })
                  : t("Sent {date}", { date: dates(c.sentAt) }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </div>
          <State word={c.word} t={t} />
        </li>
      ))}
    </ul>
  );
}
