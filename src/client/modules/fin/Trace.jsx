import {
  BookOpen,
  ChevronRight,
  Download,
  FileText,
  Route,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { failReasons } from "../../../shared/finPostings";
import {
  paperStates,
  postedStates,
  stepLabels,
} from "../../../shared/finTrace";
import { cash } from "../../../shared/rupees";
import { say } from "../../../shared/words/say";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection } from "../../platform/workdesk/DeskParts";
import { PageHeader } from "../../platform/workdesk/PageHeader";
import {
  DrillPanel,
  lineColumns,
  lineRow,
  placeWords,
  saveSheet,
} from "./DrillPanel";
import { finText, fullDate } from "./words";
import "./accountSettings.css";
import "./postings.css";
import "./trace.css";
// Where the money of a paper came from and where it went: the steps of its chain
// with what is open at each, and the journals behind them. Every paper opens its
// own page, and every account opens its lines.
const tones = {
  DONE: "good",
  OPEN: "open",
  WAITING: "open",
  STOPPED: "bad",
};
const few = 3;
export default function Trace({ actor, route, go, scope, hasPath }) {
  const lang = actor.language,
    t = finText(lang),
    words = (text, values) => say(lang, text, values),
    { data: d, error } = useServerData(
      !!route.docType && !!route.id,
      "fin/trace/" + route.docType + "/" + encodeURIComponent(route.id),
    ),
    [figure, drill] = useState(null),
    paper = d?.paper,
    open = (p) => hasPath(p.page) && go(p.page, "All", p.id, scope),
    excel = d?.journals.length > 0 && (
      <button
        type="button"
        onClick={() =>
          saveSheet(
            t("Journals"),
            lineColumns(t),
            d.journals.flatMap((j) =>
              j.lines.map((l) => lineRow(l, j.day, j.number, j.paper.no, t)),
            ),
            "trace-" + paper.no.replace(/[^\w-]+/g, "-"),
          )
        }
      >
        <Download size={16} aria-hidden="true" />
        {t("Excel")}
      </button>
    );
  return (
    <div className="accPage tracePage">
      <PageHeader
        title={t("Where this money went")}
        parent={t("Accounts")}
        t={t}
        glyph={<Wallet />}
        back={() =>
          paper?.page && hasPath(paper.page)
            ? open(paper)
            : go("/home", "All", "", scope)
        }
        secondary={excel || null}
      />
      {!d ? (
        error || !route.id ? (
          <ApiState error={error ?? { state: "missing" }} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <p className="traceWho">
            <b>{paper.no}</b>
            {[t(paper.label), paper.party, paper.projectName ?? paper.project]
              .filter(Boolean)
              .map((x) => " · " + x)}
          </p>
          {d.steps.length > 0 && (
            <section className="accCard">
              <DeskSection title={t("Steps of the money")} icon={Route}>
                <ol className="traceSteps">
                  {d.steps.map((s) => (
                    <Step
                      key={s.step}
                      s={s}
                      root={paper}
                      {...{ t, words, open, hasPath }}
                    />
                  ))}
                </ol>
                {d.open.map((o) => (
                  <p key={o.step} className="traceOpen" data-open={o.step}>
                    {t(stepLabels[o.step])} ·{" "}
                    {words("Open {amount}", { amount: cash(o.openPaise) })}
                    {o.due &&
                      " · " + words("due {day}", { day: fullDate(o.due) })}
                  </p>
                ))}
              </DeskSection>
            </section>
          )}
          <section className="accCard">
            <DeskSection
              title={t("Journals")}
              icon={BookOpen}
              count={d.journalCount}
            >
              {paper.posted.state !== "POSTED" && (
                <p
                  className="accNote traceState"
                  data-bad={paper.posted.state === "FAILED" || undefined}
                >
                  <b>{paper.no}</b> · {t(postedStates[paper.posted.state])}
                  {paper.posted.reason &&
                    ": " + t(failReasons[paper.posted.reason])}
                </p>
              )}
              {d.journals.length > 0 && (
                <Books journals={d.journals} {...{ t, words, drill }} />
              )}
              {d.journalCount > d.journals.length && (
                <p className="accNote">
                  {words("The first {n} journals are shown.", {
                    n: d.journals.length,
                  })}
                </p>
              )}
            </DeskSection>
          </section>
          {(d.related.length > 0 || !d.steps.length) && (
            <section className="accCard">
              <DeskSection
                title={t(d.steps.length ? "Other papers" : "Paper")}
                icon={FileText}
              >
                <ul className="traceRelated">
                  {(d.steps.length ? d.related : [paper, ...d.related]).map(
                    (p) => (
                      <li key={p.type + p.id}>
                        <Paper
                          p={p}
                          root={paper}
                          {...{ t, words, open, hasPath }}
                        />
                      </li>
                    ),
                  )}
                </ul>
              </DeskSection>
            </section>
          )}
          {figure && (
            <DrillPanel
              {...figure}
              close={() => drill(null)}
              {...{ actor, go, scope }}
            />
          )}
        </>
      )}
    </div>
  );
}
const State = ({ state, children }) => (
  <span className="accState" data-tone={tones[state]}>
    {children}
  </span>
);
function Step({ s, root, t, words, open, hasPath }) {
  const [all, show] = useState(false),
    shown = s.papers.filter((p) => !p.hidden),
    list = all ? shown : shown.slice(0, few);
  return (
    <li data-step={s.step} data-state={s.state}>
      <div className="traceStep">
        <h3>{t(stepLabels[s.step])}</h3>
        <State state={s.state}>
          {s.openPaise
            ? words("Open {amount}", { amount: cash(s.openPaise) })
            : t(paperStates[s.state])}
        </State>
      </div>
      {list.map((p) => (
        <Paper
          key={p.type + p.id}
          p={p}
          root={root}
          {...{ t, words, open, hasPath }}
        />
      ))}
      {shown.length > few && !all && (
        <button type="button" className="traceMore" onClick={() => show(true)}>
          {words("{n} more", { n: s.count - few })}
        </button>
      )}
    </li>
  );
}
function Paper({ p, root, t, words, open, hasPath }) {
  const own = p.id === root.id && p.type === root.type,
    facts = [
      p.amountPaise != null && cash(p.amountPaise),
      p.day && fullDate(p.day),
      p.state !== "DONE" && t(paperStates[p.state]),
      p.waitingWith?.length > 0 && p.waitingWith.slice(0, 2).join(", "),
      p.approvedBy && words("Approved: {name}", { name: p.approvedBy.name }),
      p.note && t("Received before the order"),
    ].filter(Boolean),
    body = (
      <>
        <span>
          <b>{p.no || t(p.label)}</b>
          <small>{facts.join(" · ")}</small>
        </span>
        {hasPath(p.page) && <ChevronRight size={15} aria-hidden="true" />}
      </>
    );
  return hasPath(p.page) ? (
    <button
      type="button"
      className="tracePaper"
      data-paper={p.no}
      data-own={own || undefined}
      onClick={() => open(p)}
    >
      {body}
    </button>
  ) : (
    <div className="tracePaper" data-paper={p.no} data-own={own || undefined}>
      {body}
    </div>
  );
}
// Each journal with its lines. The account opens its own lines in the project.
function Books({ journals, t, words, drill }) {
  return (
    <div className="accTable traceBooks">
      <table>
        <thead>
          <tr>
            <th>{t("Date")}</th>
            <th>{t("Voucher")}</th>
            <th>{t("Account")}</th>
            <th className="num">{t("Dr")}</th>
            <th className="num">{t("Cr")}</th>
          </tr>
        </thead>
        <tbody>
          {journals.flatMap((j) =>
            j.lines.map((l, i) => (
              <tr
                key={j.id + l.no}
                data-journal={j.number}
                data-first={!i || undefined}
              >
                <td data-name={t("Date")} data-none={i > 0 || undefined}>
                  {!i && fullDate(j.day)}
                </td>
                <td data-name={t("Voucher")} data-none={i > 0 || undefined}>
                  {!i && (
                    <span>
                      <b>{j.number}</b>
                      <small>
                        {j.paper.no}
                        {j.reversedBy &&
                          " · " +
                            words("Reversed by {number}", {
                              number: j.reversedBy,
                            })}
                      </small>
                    </span>
                  )}
                </td>
                <th scope="row">
                  <button
                    type="button"
                    className="accLink traceAccount"
                    aria-haspopup="dialog"
                    onClick={() =>
                      drill({
                        title: l.account + " " + t(l.accountName),
                        figure: {
                          account: l.account,
                          dims: l.project ? { project: l.project } : {},
                        },
                      })
                    }
                  >
                    {l.account} {t(l.accountName)}
                  </button>
                  {placeWords(l) && <small>{placeWords(l)}</small>}
                </th>
                {["debitPaise", "creditPaise"].map((k, n) => (
                  <td
                    key={k}
                    className="num"
                    data-name={t(n ? "Cr" : "Dr")}
                    data-none={l[k] === 0 || undefined}
                  >
                    {l[k] == null ? t("Hidden") : l[k] ? cash(l[k]) : ""}
                  </td>
                ))}
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  );
}
