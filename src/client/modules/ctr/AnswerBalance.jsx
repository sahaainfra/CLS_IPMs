import { useEffect, useRef, useState } from "react";
import {
  Check,
  CircleCheck,
  FileText,
  MessageSquare,
  Wallet,
} from "lucide-react";
import { cash } from "../../../shared/rupees";
import { fullDate } from "../../../shared/longDate";
import { languageNames, say } from "../../../shared/words/say";
import { api } from "../../platform/api/client";
import { ProductName } from "../../platform/ProductName";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { Failed } from "./closingParts";
import { Row, Word } from "./labourParts";
import { StatementTable } from "./StatementTable";
import "./statements.css";
const path = "ctr/balance-answers/";
// The page behind the link of a letter. The subcontractor has no login: the
// link opens the letter, and a code on their phone signs the answer.
export default function AnswerBalance({ link }) {
  const [language, choose] = useState("te"),
    t = (key, values = {}) => say(language, key, values),
    phone = usePhone(),
    ref = useRef(null),
    [d, show] = useState(null),
    [agreed, pick] = useState(null),
    [sent, code] = useState(null),
    [busy, lock] = useState(false),
    [failed, fail] = useState("");
  async function call(part, body, done) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      done(
        await api(path + part, {
          method: "POST",
          body: { ...body, token: link },
        }),
      );
    } catch (e) {
      fail(e.apiMessage || e.message);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    call("open", {}, show);
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  // The answer is checked by the form before a code goes out.
  const read = () => {
    const f = new FormData(ref.current);
    return {
      agreed,
      paise: agreed ? null : Math.round(Number(f.get("figure")) * 100),
      words: String(f.get("words") ?? "").trim(),
      code: String(f.get("code") ?? "").trim(),
    };
  };
  function press(e) {
    e.preventDefault();
    if (sent) return call("answer", read(), show);
    return call("code", {}, code);
  }
  return (
    <div className="frame answerFrame">
      <main className="content jmsPage jmsStack notePage answerPage">
        <header>
          <ProductName />
          <DeskTabs label={t("Language")}>
            {Object.entries(languageNames).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={language === key}
                onClick={() => choose(key)}
              >
                {label}
              </button>
            ))}
          </DeskTabs>
        </header>
        <PageHeader
          title={t("Balance confirmation")}
          t={t}
          glyph={<MessageSquare />}
        />
        {!d && !failed && <p role="status">{t("Loading…")}</p>}
        {!d && <Failed t={t} words={failed} />}
        {d && (
          <>
            <section className="noteCard">
              <div className="noteWho">
                <b>{d.subcontractor}</b>
                <small>
                  {d.company} · {d.project} · {d.reference}
                </small>
              </div>
              <div className="noteBand">
                <div>
                  <small>
                    {t("By our books we owe you on {day}", {
                      day: fullDate(d.asOf),
                    })}
                  </small>
                  <strong>{cash(d.balance)}</strong>
                </div>
                <span aria-hidden="true">
                  <Wallet size={28} />
                </span>
              </div>
              <DeskSection title={t("Money held")} icon={Wallet}>
                <Row label={t("Retention")}>{cash(d.retention)}</Row>
                {d.security > 0 && (
                  <Row label={t("Security deposit")}>{cash(d.security)}</Row>
                )}
                <Row label={t("Advance left")}>{cash(d.advance)}</Row>
              </DeskSection>
            </section>
            {d.state === "SENT" ? (
              <section className="noteCard">
                <DeskSection title={t("Your answer")} icon={MessageSquare}>
                  <form
                    ref={ref}
                    className="noteForm answerForm"
                    onSubmit={press}
                  >
                    <div className="answerPick">
                      {[true, false].map((yes) => (
                        <button
                          key={String(yes)}
                          type="button"
                          aria-pressed={agreed === yes}
                          onClick={() => {
                            fail("");
                            pick(yes);
                          }}
                        >
                          {t(yes ? "Agreed" : "Not agreed")}
                        </button>
                      ))}
                    </div>
                    {agreed === false && (
                      <label>
                        {t("Your figure")} ₹
                        <input
                          name="figure"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          required
                        />
                      </label>
                    )}
                    {agreed !== null && (
                      <label>
                        {t(agreed ? "Remarks" : "What is different")}
                        <textarea
                          name="words"
                          rows={3}
                          minLength={agreed ? undefined : 5}
                          maxLength={1000}
                          required={!agreed}
                        />
                      </label>
                    )}
                    {sent && (
                      <label>
                        {t("Code sent to {to}", { to: sent.to })}
                        <input
                          name="code"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          pattern="\d{6}"
                          maxLength={6}
                          required
                          autoFocus
                        />
                      </label>
                    )}
                    <Failed t={t} words={failed} />
                    {agreed !== null && (
                      <div className="noteActs">
                        {sent && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => call("code", {}, code)}
                          >
                            {t("New code")}
                          </button>
                        )}
                        <button className="primary" disabled={busy}>
                          <Check size={16} aria-hidden="true" />
                          {t(sent ? "Send the answer" : "Get the code")}
                        </button>
                      </div>
                    )}
                  </form>
                </DeskSection>
              </section>
            ) : (
              <section className="noteCard">
                <DeskSection title={t("Your answer")} icon={CircleCheck}>
                  <Row label={fullDate(d.answeredAt)}>
                    <Word
                      t={t}
                      text={d.state === "AGREED" ? "Agreed" : "Not agreed"}
                      good={d.state === "AGREED"}
                      bad={d.state !== "AGREED"}
                    />
                  </Row>
                  {d.state !== "AGREED" && (
                    <Row label={t("Your figure")}>{cash(d.answer)}</Row>
                  )}
                  {d.words && <p className="noteWords">{d.words}</p>}
                  <p role="status" className="noteWords muted">
                    {t("Thank you. We have your answer.")}
                  </p>
                </DeskSection>
              </section>
            )}
            <section className="noteCard">
              <DeskSection title={t("Account")} icon={FileText}>
                <StatementTable d={d.account} t={t} phone={phone} />
              </DeskSection>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
