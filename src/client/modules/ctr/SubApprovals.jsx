import { useState } from "react";
import {
  Check,
  CornerDownLeft,
  FileText,
  Gavel,
  ListChecks,
  PauseCircle,
  ScrollText,
  ShieldCheck,
  CalendarDays,
} from "lucide-react";
import { say as word } from "../../../shared/words/say";
import { cash } from "../../../shared/rupees";
import { fullDate, longDateTime } from "../../../shared/longDate";
import { approvalText } from "../../../shared/i18n/locales/te/approvals";
import { subDayPath, subRulesPath } from "../../../shared/subApprovals";
import { subHomePath } from "../../../shared/subcontracts";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection, RecordLink } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { workflowRequest } from "../workflow/api";
import { spoken } from "./closingParts";
import { percent, Row, Step, Word } from "./labourParts";
import "./measurements.css";
import "./debitNotes.css";
import "./subLabour.css";
import "./closing.css";
import "./approvals.css";
const units = (milli) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
// One fact of a card: an amount, a quantity against its order, a day or words.
function Fact({ x, t }) {
  if (x.paise !== undefined)
    return (
      <>
        {cash(x.paise)}
        {x.bp !== undefined && " · " + percent(x.bp)}
      </>
    );
  if (x.milli !== undefined)
    return (
      <>
        {x.from !== undefined && units(x.from) + " → "}
        {units(x.milli)} {x.unit}
        {x.limit !== undefined && (
          <small>
            {t("{total} of {limit} {unit}", {
              total: units(x.total),
              limit: units(x.limit),
              unit: x.unit,
            })}
          </small>
        )}
      </>
    );
  return x.day ? fullDate(x.day) : spoken(t, x.text);
}
function Card({ r, group, t, say, open, act, sendBack, busy, failed }) {
  const decide = group === "decide";
  return (
    <article className="subAsk" data-reference={r.reference}>
      <div className="noteWho">
        <RecordLink icon={FileText} onOpen={r.link ? () => open(r) : null}>
          {r.reference}
        </RecordLink>
        <small>
          {t(r.title)} · {r.project}
        </small>
      </div>
      {r.firm && (
        <p className="noteWords">
          <strong>{[r.firm, r.order].filter(Boolean).join(" · ")}</strong>
        </p>
      )}
      {r.words && <p className="noteWords">{say(r.words)}</p>}
      {r.answer && (
        <blockquote className="noteQuote">
          <small>{r.answer.by}</small>
          <br />
          {r.answer.words}
        </blockquote>
      )}
      {r.gate && (
        <Row label={t("Budget")}>
          <Word
            t={(x) => spoken(t, x)}
            text={r.gate}
            good={/^Within/.test(r.gate)}
            bad={!/^Within/.test(r.gate)}
          />
        </Row>
      )}
      {r.parts.map((x, i) => (
        <Row key={i} label={spoken(t, x.label)}>
          <Fact {...{ x, t }} />
        </Row>
      ))}
      {r.more > 0 && (
        <p className="noteWords muted">{t("{n} more lines", { n: r.more })}</p>
      )}
      {r.hold && (
        <p className="noteWords subHold" role="note">
          <PauseCircle size={15} aria-hidden="true" /> {t("Payment on hold")}:{" "}
          {r.hold}
        </p>
      )}
      <p className="noteWords muted">
        <small>
          {t("Made by")} {r.by} · {longDateTime(r.since)}
          {r.cycle > 1 && " · " + t("Cycle") + " " + r.cycle}
        </small>
      </p>
      {failed && (
        <p role="alert" className="noteError">
          {spoken(t, failed)}
        </p>
      )}
      <div className="noteActs closingAnswers">
        {r.onPaper ? (
          <button
            type="button"
            className="primary"
            disabled={!r.link}
            onClick={() => open(r)}
          >
            {decide ? (
              <Gavel size={16} aria-hidden="true" />
            ) : (
              <FileText size={16} aria-hidden="true" />
            )}
            {t(decide ? "Decide" : "Open")}
          </button>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => sendBack(r)}>
              <CornerDownLeft size={16} aria-hidden="true" />
              {t("Send back")}
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => act(r, "approve")}
            >
              <Check size={16} aria-hidden="true" />
              {t(group === "check" ? "Confirm" : "Approve")}
            </button>
          </>
        )}
      </div>
    </article>
  );
}
/** @type {[string, string, import("lucide-react").LucideIcon][]} */
const groups = [
  ["check", "Check", ListChecks],
  ["approve", "Approve", ShieldCheck],
  ["decide", "Decide", Gavel],
];
// Everything of Subcontracts that waits for this person, each with the facts
// that decide.
export default function SubApprovals({ actor, go, scope, hasPath }) {
  const t = (key, values = {}) => word(actor.language, key, values),
    say = approvalText(actor.language),
    phone = usePhone(),
    [version, refresh] = useState(0),
    [busy, lock] = useState(""),
    [failed, fail] = useState({ id: "", words: "" }),
    [back, sendBack] = useState(null),
    { data, error } = useServerData(
      true,
      "ctr/sub-approvals",
      "",
      { projectId: scope || "all" },
      String(version),
      true,
    );
  const open = (r) => {
    location.hash = r.link;
  };
  async function act(r, action, comment = "") {
    if (busy) return;
    lock(r.id);
    fail({ id: "", words: "" });
    try {
      await workflowRequest("tasks/" + r.taskId + "/act", { action, comment });
      refresh((n) => n + 1);
    } catch (e) {
      fail({ id: r.id, words: e.message });
    } finally {
      sendBack(null);
      lock("");
    }
  }
  const filled = groups.filter(([key]) => data?.[key].length);
  const title = t("Subcontract approvals"),
    home = hasPath(subHomePath);
  return (
    <div className="jmsPage jmsStack notePage closingPage">
      <PageHeader
        title={title}
        t={t}
        glyph={<ShieldCheck />}
        back={() => (home ? go(subHomePath, "All", "", scope) : go("/home"))}
        primary={
          !phone &&
          hasPath(subRulesPath) && (
            <button
              type="button"
              className="deskAction"
              onClick={() => go(subRulesPath, "All", "", scope)}
            >
              <ScrollText size={16} aria-hidden="true" />
              {t("Approval rules")}
            </button>
          )
        }
      />
      {!data ? (
        <p role={error ? "alert" : "status"}>
          {t(error?.message || "Loading…")}
        </p>
      ) : (
        <div className="noteColumns">
          <div className="jmsStack">
            {!filled.length && (
              <section className="noteCard">
                <p className="noteEmpty" role="status">
                  {t("Nothing waits for you")}
                </p>
              </section>
            )}
            {filled.map(([key, label, icon]) => (
              <section className="noteCard" key={key} data-group={key}>
                <DeskSection
                  title={say(label)}
                  icon={icon}
                  count={data[key].length}
                >
                  {data[key].map((r) => (
                    <Card
                      key={r.id}
                      group={key}
                      failed={failed.id === r.id ? failed.words : ""}
                      busy={!!busy}
                      {...{ r, t, say, open, act, sendBack }}
                    />
                  ))}
                </DeskSection>
              </section>
            ))}
          </div>
          <section className="noteCard">
            {data.held.length > 0 && (
              <DeskSection
                title={t("Approved, on hold")}
                icon={PauseCircle}
                count={data.held.length}
              >
                <div className="subHeld">
                  {data.held.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className="workRow closingItem"
                      onClick={() => open(b)}
                    >
                      <span>
                        <b>
                          {b.reference} · {b.firm}
                        </b>
                        <small>{b.hold}</small>
                      </span>
                      <span className="closingState">
                        <b>{cash(b.paise)}</b>
                        <small>{b.due && fullDate(b.due)}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </DeskSection>
            )}
            <DeskSection title={t("Follow-up")} icon={ListChecks}>
              <Step
                icon={ScrollText}
                title={t("Approval rules")}
                detail={t("Who approves what, and from which amount")}
                open={() => go(subRulesPath, "All", "", scope)}
              />
              {hasPath(subDayPath) && (
                <Step
                  icon={CalendarDays}
                  title={t("Subcontracts day")}
                  detail={t("What to measure, bill and answer")}
                  open={() => go(subDayPath, "All", "", scope)}
                />
              )}
            </DeskSection>
          </section>
        </div>
      )}
      {back && (
        <Overlay
          title={t("Send back") + " · " + back.reference}
          close={() => sendBack(null)}
          t={t}
        >
          <form
            className="jmsPage jmsStack noteForm"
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
                minLength={5}
                maxLength={2000}
                autoFocus
              />
            </label>
            <div className="noteActs">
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
