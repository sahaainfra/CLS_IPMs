import { Building2, ChevronRight } from "lucide-react";
import { useState } from "react";
import {
  bookWords,
  labourWords,
  payrollKinds,
} from "../../../../shared/finPayrollPlant";
import { cash } from "../../../../shared/rupees";
import { say } from "../../../../shared/words/say";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskSection } from "../../../platform/workdesk/DeskParts";
import { Loaded, monthWord, State } from "../centres/parts";
import { fullDate } from "../words";
// The month of Payroll by project: the approved papers, the books, and where the
// cost went by the days of each person.
export const bookTones = {
  EQUAL: "good",
  DIFFERENT: "bad",
  MISSING: "bad",
  WAITS: "wait",
};
const labourTones = { SETTLED: "good", OPEN: "wait", ABOVE: "bad" };
const hidden = (n, t) => (n == null ? t("Hidden") : cash(n));
export const Word = ({ of, words, tones, t }) => (
  <State tone={tones[of]}>{t(words[of])}</State>
);
export function PayrollChecks({ d, wide, lang, t }) {
  const [reading, read] = useState(null);
  return (
    <>
      {d.rows.map((r) => (
        <section className="accCard" key={r.id} data-project={r.id}>
          <DeskSection title={r.name} icon={Building2}>
            <dl className="centreFacts payFacts">
              <Fact label="Approved papers" t={t}>
                {hidden(r.approvedPaise, t)}
              </Fact>
              <Fact label="In the books" t={t}>
                {hidden(r.booksPaise, t)}{" "}
                <Word of={r.word} words={bookWords} tones={bookTones} t={t} />
              </Fact>
              <Fact label="Cost of this project by the days worked" t={t}>
                {hidden(r.costPaise, t)}
              </Fact>
              {(r.fromOthersPaise ?? 0) !== 0 && (
                <Fact label="Of this, paid by another project" t={t}>
                  {cash(r.fromOthersPaise)}
                </Fact>
              )}
              {r.labour && (
                <Fact label="Daily labour not in a wage run" t={t}>
                  {hidden(
                    r.labour.openPaise == null
                      ? null
                      : Math.abs(r.labour.openPaise),
                    t,
                  )}{" "}
                  <Word
                    of={r.labour.word}
                    words={labourWords}
                    tones={labourTones}
                    t={t}
                  />
                </Fact>
              )}
            </dl>
            <Kinds {...{ r, wide, read, lang, t }} />
          </DeskSection>
        </section>
      ))}
      {reading && (
        <Papers
          {...{ ...reading, month: d.month, lang, t }}
          close={() => read(null)}
        />
      )}
    </>
  );
}
export const Fact = ({ label, t, children }) => (
  <div data-fact={label}>
    <dt>{t(label)}</dt>
    <dd>{children}</dd>
  </div>
);
function Kinds({ r, wide, read, lang, t }) {
  const rows = r.kinds.filter((k) => k.papers || k.booksPaise || k.kind === "SALARY"),
    name = (k) => t(payrollKinds[k.kind]),
    opens = (k) => r.salary && k.papers > 0 && k.word !== "WAITS",
    open = (k) => read({ project: r.id, name: r.name, kind: k.kind });
  if (!wide)
    return (
      <ul className="accRows">
        {rows.map((k) => (
          <li key={k.kind} data-kind={k.kind}>
            <Row of={k} {...{ opens, open }}>
              <span>
                <b>{name(k)}</b>
                <small>{say(lang, "Papers: {n}", { n: k.papers })}</small>
                <small>
                  {t("In the books")} {hidden(k.booksPaise, t)}
                </small>
                <span className="centreLine">
                  <span className="postMoney">{hidden(k.approvedPaise, t)}</span>
                  <Word of={k.word} words={bookWords} tones={bookTones} t={t} />
                </span>
              </span>
            </Row>
          </li>
        ))}
      </ul>
    );
  return (
    <div className="accTable centreTable">
      <table>
        <thead>
          <tr>
            <th>{t("Kind of paper")}</th>
            <th className="num">{t("Papers")}</th>
            <th className="num">{t("Approved papers")}</th>
            <th className="num">{t("In the books")}</th>
            <th>{t("Status")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((k) => (
            <tr key={k.kind} data-kind={k.kind}>
              <th scope="row">
                {opens(k) ? (
                  <button
                    type="button"
                    className="accLink"
                    onClick={() => open(k)}
                  >
                    {name(k)}
                  </button>
                ) : (
                  name(k)
                )}
              </th>
              <td className="num">{k.papers}</td>
              <td className="num postMoney">{hidden(k.approvedPaise, t)}</td>
              <td className="num postMoney">{hidden(k.booksPaise, t)}</td>
              <td>
                <Word of={k.word} words={bookWords} tones={bookTones} t={t} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Row({ of, opens, open, children }) {
  return opens(of) ? (
    <button type="button" className="workRow accPick" onClick={() => open(of)}>
      {children}
      <ChevronRight size={16} aria-hidden="true" />
    </button>
  ) : (
    <div className="payRow">{children}</div>
  );
}
// The papers of one line, each with its journal. Their sum is the line.
function Papers({ project, name, kind, month, lang, t, close }) {
  const [page, turn] = useState(1),
    list = useServerData(
      true,
      "fin/payroll-plant/payroll",
      "",
      { projectId: project, month, kind, page: String(page) },
      "",
      true,
    );
  return (
    <Overlay
      title={t(payrollKinds[kind]) + " · " + name}
      close={close}
      t={t}
    >
      <div className="accPage centrePage payPapers" data-papers={kind}>
        <p className="accNote">{monthWord(month, lang)}</p>
        <Loaded of={list} t={t}>
          {({ papers }) => (
            <>
              <dl className="centreFacts">
                <Fact label="Approved papers" t={t}>
                  {papers.total}
                </Fact>
                <Fact label="Total" t={t}>
                  {cash(papers.paise)}
                </Fact>
              </dl>
              <ul className="accRows">
                {papers.rows.map((p) => (
                  <li key={p.id} data-paper={p.number}>
                    <div className="payRow">
                      <span>
                        <b>{[p.number, p.person].filter(Boolean).join(" · ")}</b>
                        <small>
                          {fullDate(p.day)}
                          {p.journal && " · " + p.journal}
                        </small>
                        <span className="centreLine">
                          <span className="postMoney">{cash(p.paise)}</span>
                          {!p.journal && (
                            <State tone="bad">
                              {t(p.reason || bookWords.MISSING)}
                            </State>
                          )}
                        </span>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              {papers.total > papers.size && (
                <div className="centreClear">
                  <button
                    type="button"
                    disabled={page === 1}
                    onClick={() => turn(page - 1)}
                  >
                    {t("Previous")}
                  </button>
                  <span>
                    {page} / {Math.ceil(papers.total / papers.size)}
                  </span>
                  <button
                    type="button"
                    disabled={page * papers.size >= papers.total}
                    onClick={() => turn(page + 1)}
                  >
                    {t("Next")}
                  </button>
                </div>
              )}
            </>
          )}
        </Loaded>
      </div>
    </Overlay>
  );
}
