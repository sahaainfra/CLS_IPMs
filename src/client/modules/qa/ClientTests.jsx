// On the page of the client's consultant: the samples and the tests that this person was
// told of, with the signature, and the method statements that wait for an answer.
import { useState } from "react";
import { BookOpenCheck, FlaskConical } from "lucide-react";
import { useServerData } from "../../platform/shell/useNavigation";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { DecisionForm } from "./contractParts";
import { MethodBody } from "./MethodStatements";
import { MethodSafety } from "./methodSafety";
import { moment } from "./rfiParts";
import { EntryForm } from "./testParts";
export function ClientTests({ t }) {
  const [version, bump] = useState(0),
    [doing, act] = useState(null),
    tests = useServerData(true, "portal/qa/tests", "", undefined, String(version), true).data,
    methods = useServerData(true, "portal/qa/method-statements", "", undefined, String(version), true).data,
    shared = {
      t,
      close: () => act(null),
      done: () => {
        act(null);
        bump((n) => n + 1);
      },
    };
  return (
    <>
      {methods?.rows.length > 0 && (
        <section className="siteCard" data-list="methods">
          <DeskSection title={t("Method statements")} icon={BookOpenCheck} count={methods.rows.filter((m) => m.canDecide).length}>
            {methods.rows.map((m) => (
              <details key={m.id} className="qaLine" data-method={m.reference + "-" + m.revision}>
                <summary>
                  {`${m.reference} Rev ${m.revision} · ${m.title} `}
                  <small>{t(m.canDecide ? "Waiting for your answer" : m.stateWord)}</small>
                </summary>
                <div className="qaLineBody">
                  <MethodBody body={m.body} t={t} />
                  {m.safety && <MethodSafety safety={m.safety} t={t} />}
                  {m.canDecide && (
                    <div className="siteButtons">
                      <button type="button" className="primary" onClick={() => act({ m, ok: true })}>
                        {t("Approve")}
                      </button>
                      <button type="button" onClick={() => act({ m, ok: false })}>
                        {t("Send back")}
                      </button>
                    </div>
                  )}
                </div>
              </details>
            ))}
          </DeskSection>
        </section>
      )}
      {tests?.rows.length > 0 && (
        <section className="siteCard" data-list="tests">
          <DeskSection title={t("Samples and tests to witness")} icon={FlaskConical} count={tests.rows.length}>
            <ul className="contractRules">
              {tests.rows.map((n) => (
                <li key={n.id} data-notice={n.title}>
                  <div className="contractRule">
                    <span>
                      <small>
                        {moment(n.plannedAt)} · {n.place}
                      </small>
                      <b>{n.title}</b>
                      <small>{t(n.whatWord)}</small>
                    </span>
                    {!n.rows.length && <span className="siteState">{t("Planned")}</span>}
                  </div>
                  {n.rows.length > 0 && (
                    <ul className="siteLevels">
                      {n.rows.map((e) => (
                        <li key={e.id}>
                          <span>{e.title}</span>
                          {e.canSign ? (
                            <button type="button" onClick={() => act({ n, e })}>
                              {t("I was there")}
                            </button>
                          ) : (
                            <span className="siteState" data-tone={e.signedAt ? "good" : undefined}>
                              {e.signedAt ? t("Signed") + " " + moment(e.signedAt) : t("Not signed")}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </DeskSection>
        </section>
      )}
      {doing?.m && (
        <DecisionForm
          {...shared}
          ok={doing.ok}
          title={doing.m.reference + " · " + doing.m.title}
          save={(b, send) => send(`portal/qa/method-statements/${doing.m.id}/decide`, { version: doing.m.version, ok: b.ok, note: b.note })}
        />
      )}
      {doing?.e && (
        <EntryForm
          {...shared}
          title={t("I was there")}
          press="Sign"
          save={(v, send) => send(`portal/qa/tests/${doing.n.id}/witness`, { id: doing.e.id, organisation: v.organisation || undefined, note: v.note || undefined })}
        >
          <p>
            <b>{doing.e.title}</b>
          </p>
          <label>
            {t("Organisation")}
            <input name="organisation" maxLength={150} />
          </label>
          <label>
            {t("Remark")}
            <textarea name="note" rows={2} maxLength={500} />
          </label>
        </EntryForm>
      )}
    </>
  );
}
