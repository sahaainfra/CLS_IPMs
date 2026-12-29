import { useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ClipboardCheck,
  Ellipsis,
  History,
  ListChecks,
  MessageSquareText,
  Pencil,
  Printer,
  Send,
} from "lucide-react";
import { registerPath } from "../../../shared/registration";
import { api } from "../../platform/api/client";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import {
  DeskSection,
  DeskTabs,
  RecordLink,
} from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import { Overlay } from "../../platform/shell/ShellParts";
import { money } from "./OrderList";
import { lineWorking, statusLine } from "./debitWords";
const root = "ctr/debit-notes/",
  moreTitle = "More";
const Row = ({ label, children }) => (
  <div className="noteRow">
    <span>{label}</span>
    <b>{children}</b>
  </div>
);
// The reason and the amount of a decision. It says what the note was before.
function Decide({ d, act, t, busy, error, send, close }) {
  const reduce = act === "reduce",
    back = act === "return";
  const [amount, set] = useState(""),
    paise = Math.round(Number(amount) * 100);
  return (
    <Overlay
      title={
        reduce
          ? "Reduce the debit note"
          : back
            ? "Send back"
            : act === "approve"
              ? "Uphold the debit note"
              : "Cancel the debit note"
      }
      close={close}
      t={t}
    >
      <form
        className="jmsPage jmsStack noteForm"
        onSubmit={(e) => {
          e.preventDefault();
          const comment = String(
            new FormData(e.currentTarget).get("comment"),
          ).trim();
          send({
            action: reduce ? "approve" : act,
            comment,
            ...(reduce && { amountPaise: paise }),
          });
        }}
      >
        <Row label={d.reference}>{money(d.amount)}</Row>
        {reduce && (
          <label>
            {t("New amount")} ₹
            <input
              required
              autoFocus
              inputMode="decimal"
              type="number"
              min="0.01"
              step="0.01"
              max={(d.amount - 1) / 100}
              value={amount}
              onChange={(e) => set(e.target.value)}
            />
          </label>
        )}
        {reduce && paise > 0 && paise < d.amount && (
          <Row label={t("Given up")}>{money(d.amount - paise)}</Row>
        )}
        <label>
          {t(act === "approve" ? "Remarks" : "Reason")}
          <textarea
            name="comment"
            rows={3}
            maxLength={1000}
            minLength={back ? 5 : undefined}
            required={act !== "approve"}
          />
        </label>
        {error && <p role="alert">{t(error)}</p>}
        <div className="noteActs">
          <button type="button" onClick={close}>
            {t("Close")}
          </button>
          <button className="primary" disabled={busy}>
            {t(
              reduce
                ? "Reduce"
                : back
                  ? "Send back"
                  : act === "approve"
                    ? "Uphold"
                    : "Cancel the note",
            )}
          </button>
        </div>
      </form>
    </Overlay>
  );
}
function Decision({ choose, phone, t, first, decided, print }) {
  const [more, open] = useState(false);
  return (
    <div className={"noteActs three" + (phone ? " phoneAction" : "")}>
      <button ref={first} type="button" onClick={() => choose("approve")}>
        <Check size={16} aria-hidden="true" />
        {t(decided ? "Approve" : "Uphold")}
      </button>
      <button type="button" onClick={() => choose("reduce")}>
        <Pencil size={16} aria-hidden="true" />
        {t("Reduce")}
      </button>
      <button type="button" aria-haspopup="dialog" onClick={() => open(true)}>
        <Ellipsis size={16} aria-hidden="true" />
        {t("More")}
      </button>
      {more && (
        <Overlay title={moreTitle} close={() => open(false)} t={t}>
          <div className="jmsStack noteForm">
            {[
              ["reject", "Cancel the note"],
              ["return", "Send back"],
              phone && !decided && ["print", "Print"],
            ]
              .filter(Boolean)
              .map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    open(false);
                    if (k === "print") print(true);
                    else choose(k);
                  }}
                >
                  {t(label)}
                </button>
              ))}
          </div>
        </Overlay>
      )}
    </div>
  );
}
// The representative answers on the phone of the Site Engineer.
function Answer({ d, t, dates, busy, send }) {
  const [code, type] = useState(""),
    [remark, write] = useState("");
  return (
    <div className="noteAnswer jmsStack">
      <p>
        {t("Code sent to {name}", { name: d.sent.to })} · {d.sent.mobile}
        <small>{t("Answer by {date}", { date: dates(d.sent.due) })}</small>
      </p>
      <label>
        {t("Code from the SMS")}
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => type(e.target.value.replace(/\D/g, ""))}
        />
      </label>
      <label>
        {t("What the subcontractor says")}
        <textarea
          rows={2}
          maxLength={1000}
          value={remark}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <div className="noteActs">
        <button
          type="button"
          disabled={busy || !remark.trim()}
          onClick={() => send("dispute", { remark })}
        >
          {t("Dispute")}
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || code.length !== 6}
          onClick={() => send("acknowledge", { code, remark })}
        >
          {t("Acknowledge")}
        </button>
      </div>
      <div className="noteActs">
        <button type="button" disabled={busy} onClick={() => send("send", {})}>
          {t("Send a new code")}
        </button>
        {d.canSubmit && (
          <button
            type="button"
            disabled={busy}
            onClick={() => send("submit", {})}
          >
            {t("Pass to the Project Manager")}
          </button>
        )}
      </div>
    </div>
  );
}
function Evidence({ d, t, dates }) {
  const photos = d.photos.filter((f) => f.photo),
    papers = d.photos.filter((f) => !f.photo);
  return (
    <div className="noteColumns">
      <section className="noteCard">
        <DeskSection
          title={t("Photos")}
          count={photos.length}
          icon={ClipboardCheck}
        >
          {!d.photos.length && <p className="noteEmpty">{t("No photos")}</p>}
          <div className="notePhotos">
            {photos.map((f, i) => (
              <a key={f.id} href={f.url} target="_blank" rel="noreferrer">
                <img src={f.url} alt={t("Photo") + " " + (i + 1)} />
                <small>
                  {[
                    f.takenAt &&
                      dates(f.takenAt) +
                        " " +
                        new Date(f.takenAt).toLocaleTimeString("en-IN", {
                          timeZone: "Asia/Kolkata",
                          hour: "2-digit",
                          minute: "2-digit",
                        }),
                    f.lat != null && f.lat.toFixed(5) + ", " + f.lng.toFixed(5),
                  ]
                    .filter(Boolean)
                    .join(" · ") || t("No time and GPS")}
                </small>
              </a>
            ))}
          </div>
          {papers.map((f) => (
            <a
              key={f.id}
              className="jmsDownload"
              href={f.url}
              target="_blank"
              rel="noreferrer"
            >
              {f.name}
            </a>
          ))}
        </DeskSection>
      </section>
      <section className="noteCard">
        <DeskSection title={t("Records")} icon={ListChecks}>
          {!d.log.length && !d.source && !d.pour && (
            <p className="noteEmpty">{t("No records")}</p>
          )}
          {d.source && (
            <>
              <Row label={t(d.source.type === "NCR" ? "NCR" : "Safety record")}>
                {d.source.reference}
              </Row>
              <p className="noteWords">
                {[d.source.words, d.source.location]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </>
          )}
          {d.pour && (
            <>
              <Row label={t("Concrete ticket")}>
                {d.pour.number} · {dates(d.pour.day)}
              </Row>
              <Row label={t("Slump")}>
                {d.pour.slump == null ? "—" : d.pour.slump + " mm"}
              </Row>
            </>
          )}
          {d.log.length > 0 && (
            <table className="noteLog">
              <thead>
                <tr>
                  <th>{t("Date")}</th>
                  <th>{t("Machine log")}</th>
                  <th className="num">{t("Hours")}</th>
                </tr>
              </thead>
              <tbody>
                {d.log.map((l) => (
                  <tr key={l.day}>
                    <td>{dates(l.day)}</td>
                    <td>{l.reference}</td>
                    <td className="num">{(l.hoursMilli / 1000).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </DeskSection>
      </section>
    </div>
  );
}
export function DebitNote({
  d,
  t,
  dates,
  actor,
  go,
  hasPath,
  refresh,
  edit,
  back,
}) {
  const [tab, pick] = useState("Details"),
    [act, choose] = useState(""),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [printing, print] = useState(false),
    first = useRef(null),
    phone = usePhone();
  const p = d.protocol,
    deciding = p?.canAct?.includes("approve"),
    disputed = d.status === "Disputed";
  async function run(call) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      await call();
      choose("");
      refresh();
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const send = (what, body) =>
      run(() => api(root + d.id + "/" + what, { method: "POST", body })),
    decide = (body) =>
      run(() =>
        api("workflow/tasks/" + p.taskId + "/act", { method: "POST", body }),
      );
  const last = d.history.filter((h) => h.what === "Sent back").at(-1);
  const bar = deciding && tab === "Details" && (
    <Decision {...{ choose, phone, t, first, print }} decided={!disputed} />
  );
  const holder = d.decision
    ? d.decision.by
    : (p?.waitingWith?.names?.join(", ") ??
      (d.state === "SENT" ? d.sent.to : d.maker));
  return (
    <div className="jmsPage jmsStack notePage">
      <PageHeader
        title={t("Debit notes")}
        glyph={<ClipboardCheck />}
        t={t}
        back={back}
        primary={
          deciding && disputed ? (
            <button
              type="button"
              className="deskAction"
              onClick={() => {
                pick("Details");
                requestAnimationFrame(() => {
                  first.current?.scrollIntoView({ block: "center" });
                  first.current?.focus();
                });
              }}
            >
              <ArrowUpRight size={16} aria-hidden="true" />
              {t("Review dispute")}
            </button>
          ) : null
        }
        secondary={
          // On a phone the paper is under More, beside the decision.
          phone && deciding && disputed && tab === "Details" ? null : (
            <button
              type="button"
              className="deskAction"
              onClick={() => print(true)}
            >
              <Printer size={16} aria-hidden="true" />
              {t("Print")}
            </button>
          )
        }
      />
      <DeskTabs label={d.reference}>
        {["Details", "Evidence", "Approvals"].map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === tab}
            onClick={() => pick(k)}
          >
            {t(k)}
          </button>
        ))}
      </DeskTabs>
      {error && !act && (
        <p role="alert" className="noteError">
          {t(error)}
        </p>
      )}
      {tab === "Evidence" && <Evidence {...{ d, t, dates }} />}
      {tab === "Approvals" && (
        <div className="noteColumns">
          {p ? (
            <ApprovalProtocol
              docType="CTR_DEBIT_NOTE"
              docId={d.id}
              language={actor.language}
              onChange={refresh}
              approveLabel={t(disputed ? "Uphold" : "Approve")}
              summary={d.reference + " · " + money(d.amount)}
            />
          ) : (
            <p role="status">{t("The note is not with the managers yet")}</p>
          )}
          <section className="noteCard">
            <DeskSection
              title={t("History")}
              count={d.history.length}
              icon={History}
            >
              {d.history.map((h, i) => (
                <div key={i} className="noteEvent">
                  <b>
                    {t(h.what)}
                    {h.from != null &&
                      " " + money(h.from) + " → " + money(h.to)}
                  </b>
                  <small>
                    {h.by} · {dates(h.at)}
                    {h.with && " · " + t("Taken by {name}", { name: h.with })}
                  </small>
                  {h.words && <span>{h.words}</span>}
                </div>
              ))}
            </DeskSection>
          </section>
        </div>
      )}
      {tab === "Details" && (
        <div className="noteColumns">
          <section className="noteCard">
            <div className="noteWho">
              <RecordLink
                onOpen={
                  hasPath(registerPath)
                    ? () => go(registerPath, "All", d.firmId, d.projectId)
                    : null
                }
              >
                {d.firm}
              </RecordLink>
              <small>{d.order}</small>
            </div>
            <div className="noteBand">
              <div>
                <small>{d.reference}</small>
                <strong data-state={d.status}>{statusLine(d, t)}</strong>
              </div>
              <span aria-hidden="true">
                <ClipboardCheck size={28} />
              </span>
            </div>
            <DeskSection
              title={t("Review details")}
              icon={ClipboardCheck}
              summary={money(d.amount)}
            >
              {d.lines.map((l, i) => (
                <Row key={i} label={lineWorking(l, t)}>
                  {money(l.amountPaise)}
                </Row>
              ))}
              {d.amount !== d.asked && (
                <Row label={t("After the decision")}>{money(d.amount)}</Row>
              )}
              {d.tax > 0 && (
                <>
                  <Row label={t("GST on the recovery")}>{money(d.tax)}</Row>
                  <Row label={t("Total")}>{money(d.amount + d.tax)}</Row>
                </>
              )}
              <Row label={t("Decision")}>{holder}</Row>
            </DeskSection>
            <DeskSection
              title={t("Kind and working")}
              icon={ListChecks}
              initial={!phone}
            >
              <p className="noteWords">{d.words}</p>
              <Row label={t("Kind")}>{t(d.kindLabel)}</Row>
              <Row label={t("Event date")}>{dates(d.day)}</Row>
              <Row label={t("Made by")}>
                {d.maker} · {dates(d.madeAt)}
              </Row>
            </DeskSection>
          </section>
          <section className="noteCard">
            <DeskSection title={t("Follow-up")} icon={ListChecks}>
              {d.answer ? (
                <blockquote className="noteQuote">
                  <small>
                    {d.answer.by} · {dates(d.answer.at)} · {t(d.answer.word)}
                  </small>
                  {d.answer.words && "“" + d.answer.words + "”"}
                </blockquote>
              ) : (
                <p className="noteQuote">
                  <MessageSquareText size={16} aria-hidden="true" />
                  {t(
                    d.status === "Draft"
                      ? "Not sent to the subcontractor yet"
                      : "No answer from the subcontractor yet",
                  )}
                </p>
              )}
              {last && d.state === "DRAFT" && (
                <blockquote className="noteQuote">
                  <small>
                    {last.by} · {dates(last.at)} · {t("Sent back")}
                  </small>
                  {last.words}
                </blockquote>
              )}
              {d.decision && (
                <blockquote className="noteQuote">
                  <small>
                    {d.decision.by} · {dates(d.decision.at)} ·{" "}
                    {t(d.decision.word)}
                    {d.decision.word === "Reduced" &&
                      " " + money(d.asked) + " → " + money(d.amount)}
                  </small>
                  {d.decision.words}
                </blockquote>
              )}
              <Row label={t("Recovery")}>
                {d.costCode ? d.costCode.code : t("Choose the cost code")}
              </Row>
              <Row label={t("Bill deduction")}>
                {d.bill
                  ? d.bill.reference
                  : t(
                      d.state === "APPROVED"
                        ? "The next bill"
                        : d.state === "CANCELLED"
                          ? "None"
                          : "After approval",
                    )}
              </Row>
              {d.canAnswer && <Answer {...{ d, t, dates, busy, send }} />}
              {!phone && bar}
            </DeskSection>
          </section>
        </div>
      )}
      {phone && bar}
      {d.canEdit && tab === "Details" && (
        <PhoneActionBar t={t}>
          <button type="button" onClick={edit}>
            <Pencil size={16} aria-hidden="true" />
            {t("Edit")}
          </button>
          {d.canSend && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => send("send", {})}
            >
              <Send size={16} aria-hidden="true" />
              {t("Send to the subcontractor")}
            </button>
          )}
        </PhoneActionBar>
      )}
      {act && (
        <Decide
          {...{ d, act, t, busy, error }}
          send={decide}
          close={() => {
            choose("");
            fail("");
          }}
        />
      )}
      {printing && (
        <PrintSheet
          path={root + d.id + "/print"}
          fileName={d.reference + ".pdf"}
          language={actor.language}
          close={() => print(false)}
          t={t}
        />
      )}
    </div>
  );
}
