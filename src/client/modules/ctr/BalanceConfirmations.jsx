import { useState } from "react";
import {
  Check,
  FileText,
  MessageSquare,
  Printer,
  ScrollText,
  Send,
  Wallet,
} from "lucide-react";
import { cash } from "../../../shared/rupees";
import { fullDate } from "../../../shared/longDate";
import {
  confirmationsPath,
  statementsPath,
} from "../../../shared/subStatements";
import { PrintSheet } from "../../platform/print/PrintSheet";
import { Overlay } from "../../platform/shell/ShellParts";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import { PhoneActionBar } from "../../platform/workdesk/PhoneActionBar";
import {
  ClosingPage,
  Failed,
  Papers,
  Projects,
  Top,
  useClosing,
} from "./closingParts";
import { Row, Word } from "./labourParts";
import { SubHistory } from "./SubProtocol";
import { StatementTable } from "./StatementTable";
import "./statements.css";
const root = "ctr/balance-confirmations",
  title = "Balance confirmations",
  closeTitle = "Close the note",
  states = {
    MADE: "Not sent yet",
    SENT: "Sent, no answer yet",
    AGREED: "Agreed",
    NOT_AGREED: "Not agreed",
  };
function Letter({ x, actor, go, hasPath }) {
  const { d, t, busy, post } = x,
    phone = usePhone(),
    [printing, print] = useState(false),
    [closing, close] = useState(false);
  const send = d.canSend && (
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() => post(root + "/" + d.id + "/send", {})}
      >
        <Send size={16} aria-hidden="true" />
        {t(d.state === "SENT" ? "Send again" : "Send to the subcontractor")}
      </button>
    ),
    pdf = (
      <button type="button" className="deskAction" onClick={() => print(true)}>
        <Printer size={16} aria-hidden="true" />
        {t("PDF")}
      </button>
    );
  return (
    <ClosingPage
      title={t("Balance confirmation")}
      {...{ t, d }}
      error={x.error}
      back={() => go(confirmationsPath, "All", "", d.project)}
      primary={pdf}
    >
      <section className="noteCard">
        <Top
          {...{ t, go, hasPath }}
          d={{ projectId: d.project }}
          firm={d.subcontractor}
          firmId={d.subcontractorId}
          reference={d.reference}
          small={
            d.project + " · " + fullDate(d.from) + " – " + fullDate(d.asOf)
          }
          word={states[d.state]}
        />
        <Failed t={t} words={x.failed} />
        {!phone && send && <div className="noteActs">{send}</div>}
        {d.canClose && (
          <div className="noteActs">
            <button
              type="button"
              className="primary"
              onClick={() => {
                x.fail("");
                close(true);
              }}
            >
              <Check size={16} aria-hidden="true" />
              {t(closeTitle)}
            </button>
          </div>
        )}
      </section>
      <div className="noteColumns">
        <section className="noteCard">
          <DeskSection title={t("Account")} icon={FileText}>
            <StatementTable d={d.account} t={t} phone={phone} />
          </DeskSection>
        </section>
        <section className="noteCard">
          <DeskSection title={t("Money held")} icon={Wallet}>
            <Row label={t("Balance")}>{cash(d.balance)}</Row>
            <Row label={t("Retention")}>{cash(d.retention)}</Row>
            {d.security > 0 && (
              <Row label={t("Security deposit")}>{cash(d.security)}</Row>
            )}
            <Row label={t("Advance left")}>{cash(d.advance)}</Row>
          </DeskSection>
          <DeskSection title={t("Answer")} icon={MessageSquare}>
            {d.sentAt ? (
              <Row label={t("Sent to {name}", { name: d.contact })}>
                {fullDate(d.sentAt)}
                <small>{d.to}</small>
              </Row>
            ) : (
              <p className="noteEmpty">{t("Not sent yet")}</p>
            )}
            {d.answeredAt && (
              <>
                <Row label={d.answeredBy}>
                  <Word
                    t={t}
                    text={states[d.state]}
                    good={d.state === "AGREED"}
                    bad={d.state === "NOT_AGREED"}
                  />
                  <small>{fullDate(d.answeredAt)}</small>
                </Row>
                {d.state === "NOT_AGREED" && (
                  <>
                    <Row label={t("Their figure")}>{cash(d.answer)}</Row>
                    <Row label={t("Difference")}>{cash(d.difference)}</Row>
                  </>
                )}
                {d.words && <p className="noteWords">{d.words}</p>}
              </>
            )}
            {d.note && (
              <Row label={t("Reconciliation note")}>
                <Word
                  t={t}
                  text={d.note.state === "OPEN" ? "Open|state" : "Closed"}
                  bad={d.note.state === "OPEN"}
                  good={d.note.state !== "OPEN"}
                />
              </Row>
            )}
            {d.note?.words && (
              <p className="noteWords">
                {d.note.words}
                <small>
                  {" "}
                  {d.note.by} · {fullDate(d.note.at)}
                </small>
              </p>
            )}
          </DeskSection>
          <SubHistory
            key={d.version}
            entityType="ctr_balance_confirmations"
            entityId={d.id}
            language={actor.language}
          />
        </section>
      </div>
      {phone && send && <PhoneActionBar t={t}>{send}</PhoneActionBar>}
      {closing && (
        <Overlay title={closeTitle} close={() => close(false)} t={t}>
          <form
            className="jmsPage jmsStack noteForm"
            onSubmit={(e) => {
              e.preventDefault();
              post(
                root + "/" + d.id + "/close",
                {
                  words: String(
                    new FormData(e.currentTarget).get("words"),
                  ).trim(),
                },
                (r) => {
                  close(false);
                  x.refresh(r);
                },
              );
            }}
          >
            <label>
              {t("What you found")}
              <textarea
                name="words"
                rows={3}
                minLength={5}
                maxLength={1000}
                required
              />
            </label>
            <Failed t={t} words={x.failed} />
            <div className="noteActs">
              <button type="button" onClick={() => close(false)}>
                {t("Close")}
              </button>
              <button className="primary" disabled={busy}>
                {t(closeTitle)}
              </button>
            </div>
          </form>
        </Overlay>
      )}
      {printing && (
        <PrintSheet
          path={root + "/" + d.id + "/print"}
          fileName={d.reference + ".pdf"}
          language={actor.language}
          close={() => print(false)}
          t={t}
          plain
        />
      )}
    </ClosingPage>
  );
}
// The letters that ask a subcontractor whether our balance is right.
export default function BalanceConfirmations(props) {
  const { actor, scope, route, go } = props,
    x = useClosing({
      actor,
      route,
      scope,
      record: (id) => root + "/" + id,
      list: root,
    }),
    { d, t, error } = x;
  if (route.id && d) return <Letter key={d.id} x={x} {...props} />;
  return (
    <ClosingPage
      title={t(title)}
      {...{ t, d, error }}
      back={() =>
        route.id
          ? go(confirmationsPath, "All", "", scope)
          : go(statementsPath, "All", "", scope)
      }
      primary={
        d?.canMake ? (
          <button
            type="button"
            className="deskAction"
            onClick={() => go(statementsPath, "All", "", scope)}
          >
            <ScrollText size={16} aria-hidden="true" />
            {t("Statements")}
          </button>
        ) : null
      }
    >
      {d?.projects.length > 1 && (!scope || scope === "all") && (
        <Projects
          d={{
            project: d.project,
            projects: [{ code: "all", name: t("All projects") }, ...d.projects],
          }}
          t={t}
          change={(p) => go(confirmationsPath, "All", "", p)}
        />
      )}
      {d && (
        <>
          <section className="noteCard">
            <DeskSection title={t("Next letters")} icon={Send}>
              {d.runs.map((r) => (
                <Row key={r.project} label={r.project + " · " + t(r.every)}>
                  {r.due ? fullDate(r.due) : "—"}
                </Row>
              ))}
            </DeskSection>
          </section>
          <Papers
            t={t}
            empty="No balance confirmation yet"
            open={(id) =>
              go(
                confirmationsPath,
                "All",
                id,
                d.rows.find((r) => r.id === id).project,
              )
            }
            heads={[
              "Number",
              "Subcontractor",
              "On the day",
              "Sent|state",
              "Balance",
              "Answer",
            ]}
            rows={d.rows.map((r) => ({
              id: r.id,
              word: states[r.state],
              cells: [
                r.reference,
                <>
                  {r.subcontractor}
                  {r.note && (
                    <small>
                      {t("Reconciliation note")}:{" "}
                      {t(r.note.state === "OPEN" ? "Open|state" : "Closed")}
                    </small>
                  )}
                </>,
                fullDate(r.asOf),
                r.sentAt ? fullDate(r.sentAt) : "—",
                <>
                  {cash(r.balance)}
                  {r.state === "NOT_AGREED" && (
                    <small>
                      {t("Their figure")} {cash(r.answer)}
                    </small>
                  )}
                </>,
              ],
            }))}
          />
        </>
      )}
    </ClosingPage>
  );
}
