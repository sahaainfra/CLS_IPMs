import {
  BookOpen,
  ChevronRight,
  CircleAlert,
  FileText,
  ListChecks,
  RotateCcw,
  Scale,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { changeStates, dimensions } from "../../../shared/finance";
import {
  coverageStates,
  failReasons,
  figureLabels,
  matchStates,
  postingModules,
  postingsPath,
  postingTabs,
  replayKind,
} from "../../../shared/finPostings";
import { cash } from "../../../shared/rupees";
import { todayIST } from "../../../shared/today";
import { say } from "../../../shared/words/say";
import { Overlay } from "../../platform/shell/ShellParts";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskSection, DeskTabs } from "../../platform/workdesk/DeskParts";
import { PageHeader, usePhone } from "../../platform/workdesk/PageHeader";
import { useSend } from "../proc/parts";
import { ChangeApproval } from "./ChangeApproval";
import { RuleLineList } from "./RuleLines";
import { finText, fullDate } from "./words";
import "./accountSettings.css";
import "./postings.css";
// Every module posts by itself. This page shows whether it did: the match of
// each module with the books, the papers that failed with their reason, the
// events with their rules, and the replay after a new version of a rule.
const settings = "/finance/settings/accounts";
const tones = {
  COVERED: "good",
  EQUAL: "good",
  NOT_COVERED: "bad",
  UNKNOWN: "bad",
  DIFFERENT: "bad",
  MEMO: undefined,
  AWAITED: "off",
};
const State = ({ tone = undefined, children }) => (
  <span className="accState" data-tone={tone}>
    {children}
  </span>
);
const money = (n, t) => (n == null ? t("Hidden") : cash(n));
const monthWord = (m, lang) =>
  new Date(m + "-15T00:00:00Z").toLocaleDateString(
    { te: "te-IN", hi: "hi-IN" }[lang] ?? "en-IN",
    { month: "long", year: "numeric", timeZone: "UTC" },
  );
// The last twelve months, this one first.
const months = () => {
  const [y, m] = todayIST().split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) =>
    new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7),
  );
};
const moduleWord = (m, t) => t(postingModules[m] ?? m);
/** Why a paper failed, in one sentence with what is missing. */
export function faultWords(r, lang, t) {
  const f = r.facts ?? {},
    words = (text, values) => say(lang, text, values);
  switch (r.reason) {
    case "NO_RULE":
      return f.startsOn
        ? words("The rule starts on {start}. The paper is of {day}", {
            start: fullDate(f.startsOn),
            day: fullDate(f.day),
          })
        : words("There is no rule in force on {day}", { day: fullDate(f.day) });
    case "FIGURE":
      return words("The rule has no line for: {figure}", {
        figure: t(figureLabels[f.figure] ?? f.figure),
      });
    case "ACCOUNT":
      return words("Account {account} is not there or is blocked", {
        account: f.account,
      });
    case "DIMENSION":
      return words("{name} is required on {code}", {
        name: t(
          f.dimension === "COST_CODE"
            ? "Cost code"
            : (dimensions.find(([k]) => k === f.dimension)?.[1] ?? f.dimension),
        ),
        code: f.account,
      });
    case "PERIOD":
      return words("{day} is in a closed period: {period}", {
        day: fullDate(f.day),
        period: f.period,
      });
    case "PARTNER":
      return words("{party} is not in the partner master", { party: f.party });
    case "BALANCE":
      return words("Debit {debit}, credit {credit}", {
        debit: cash(f.debitPaise),
        credit: cash(f.creditPaise),
      });
    case "WAITING":
      return t("It posts within a minute");
    case "NOT_SENT":
      return t("The module did not send it to the books");
    case "PAPER":
      return f.words ? t(f.words) : t("The paper cannot be read");
    default:
      return t(failReasons[r.reason] ?? "");
  }
}
const tabOf = (route) =>
  postingTabs.some(([q]) => q === route.q) ? (route.q ?? "") : "";
export default function Postings({ actor, go, route, scope, hasPath }) {
  const lang = actor.language,
    t = finText(lang),
    phone = usePhone(699),
    narrow = usePhone(),
    tab = tabOf(route),
    [version, refresh] = useState(0),
    [month, choose] = useState(() => todayIST().slice(0, 7)),
    [reading, read] = useState(null),
    [told, tell] = useState(null),
    { busy, send, error: wrong } = useSend("fin/postings/", t),
    reload = () => refresh((n) => n + 1),
    query = { projectId: scope || "all", month },
    { data, error } = useServerData(
      true,
      "fin/postings/coverage",
      "",
      query,
      String(version),
      true,
    ),
    n = data?.counts,
    open = n ? n.failed + n.waiting : 0,
    again = data?.canRun && open > 0 && (
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() =>
          send("run", "POST", { failed: true }, (r) => {
            tell(
              say(lang, "In the books: {posted}. Still failed: {failed}", r),
            );
            reload();
          })
        }
      >
        {t("Re-post failed")}
      </button>
    ),
    shared = {
      data,
      lang,
      t,
      phone,
      scope,
      month,
      version,
      reload,
      go,
      hasPath,
      read,
      tell,
      actor,
    };
  return (
    <div className="accPage postPage">
      <PageHeader
        title={t("Postings")}
        parent={t("Accounts settings")}
        t={t}
        glyph={<Wallet />}
        back={() =>
          go(hasPath(settings) ? settings : "/home", "All", "", scope)
        }
        primary={narrow ? null : again}
      />
      {!data ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <>
          <dl className="postFigures">
            {[
              ["Event types", n.events],
              ["Covered", n.covered, "good"],
              ["Memo", n.memo],
              ["Waiting for its module", n.awaited],
              [
                "Not covered",
                n.notCovered + n.unknown,
                n.notCovered + n.unknown ? "bad" : "",
              ],
              ["Failed", n.failed, n.failed ? "bad" : ""],
            ].map(([label, value, tone]) => (
              <div key={label} data-figure={label}>
                <dt>{t(label)}</dt>
                <dd data-tone={tone || undefined}>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="postBar">
            <DeskTabs label={t("Postings")}>
              {postingTabs.map(([q, label]) => (
                <button
                  key={q}
                  type="button"
                  aria-pressed={tab === q}
                  onClick={() =>
                    go(postingsPath, "All", "", scope, q ? { q } : {})
                  }
                >
                  {t(label)}
                  {q === "failed" && n.failed > 0 && " " + n.failed}
                </button>
              ))}
            </DeskTabs>
            {["", "coverage"].includes(tab) && (
              <select
                aria-label={t("Month")}
                value={month}
                onChange={(e) => choose(e.target.value)}
              >
                {months().map((m) => (
                  <option key={m} value={m}>
                    {monthWord(m, lang)}
                  </option>
                ))}
              </select>
            )}
            {narrow && ["", "failed"].includes(tab) && again}
          </div>
          {told && (
            <p role="status" className="accCard accNote postTold">
              {told}
            </p>
          )}
          {wrong}
          {tab === "" && <Match {...shared} />}
          {tab === "failed" && <Failed {...shared} />}
          {tab === "coverage" && <Coverage {...shared} />}
          {tab === "rules" && <Rules {...shared} />}
          {tab === "replay" && <Replay {...shared} />}
          {reading && (
            <Journal
              id={reading}
              close={() => read(null)}
              {...{ lang, t, read }}
            />
          )}
        </>
      )}
    </div>
  );
}
function Page({ of: { data, error }, t, children }) {
  return data ? (
    children(data)
  ) : error ? (
    <ApiState error={error} t={t} />
  ) : (
    <p role="status">{t("Loading")}</p>
  );
}
// One row for each module: what it approved, and what the books hold of it.
function Match({ scope, month, version, lang, t, read }) {
  const [module, open] = useState(null),
    q = { projectId: scope || "all", month },
    page = useServerData(
      true,
      "fin/postings/module-match",
      "",
      q,
      String(version),
      true,
    ),
    one = useServerData(
      !!module,
      "fin/postings/module-match",
      "",
      { ...q, module: module ?? "" },
      String(version),
      true,
    ),
    row = one.data?.rows.find((r) => r.module === module);
  return (
    <Page of={page} t={t}>
      {(d) => (
        <section className="accCard">
          <DeskSection
            title={t("Module match") + " · " + monthWord(d.month, lang)}
            icon={Scale}
            count={d.rows.length}
          >
            {d.rows.length ? (
              <div className="accTable">
                <table>
                  <thead>
                    <tr>
                      <th>{t("Module")}</th>
                      <th className="num">{t("Module total")}</th>
                      <th className="num">{t("Total in the books")}</th>
                      <th>{t("Status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.rows.map((r) => (
                      <tr key={r.module} data-module={r.module}>
                        <th scope="row">
                          <button
                            type="button"
                            className="accLink"
                            aria-haspopup="dialog"
                            onClick={() => open(r.module)}
                          >
                            {moduleWord(r.module, t)}
                            <ChevronRight size={14} aria-hidden="true" />
                          </button>
                        </th>
                        <td className="num" data-name={t("Module total")}>
                          {money(r.modulePaise, t)}
                        </td>
                        <td className="num" data-name={t("Total in the books")}>
                          {money(r.booksPaise, t)}
                        </td>
                        <td data-name={t("Status")}>
                          <State tone={tones[r.state]}>
                            {r.state === "EQUAL"
                              ? t("Equal")
                              : r.hidden
                                ? t(matchStates.DIFFERENT)
                                : say(lang, "Not posted {amount}", {
                                    amount: cash(r.differencePaise),
                                  })}
                          </State>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="accNote">
                {t("No module approved money in this month.")}
              </p>
            )}
            {d.differences > 0 && (
              <p className="accNote">
                {say(lang, "Papers to put right before the month closes: {n}", {
                  n: d.differences,
                })}
              </p>
            )}
          </DeskSection>
          {module && (
            <Overlay
              title={moduleWord(module, t)}
              close={() => open(null)}
              t={t}
            >
              {row ? (
                <Papers
                  {...{ row, lang, t }}
                  show={(id) => {
                    open(null);
                    read(id);
                  }}
                />
              ) : (
                <p role="status">{t("Loading")}</p>
              )}
            </Overlay>
          )}
        </section>
      )}
    </Page>
  );
}
function Papers({ row, lang, t, show }) {
  return (
    <div className="accAbout">
      <ul className="accLevels">
        {row.list.map((p, i) => (
          <li key={p.id + i} data-paper={p.no}>
            <span>
              <b>{p.no}</b>
              <small>
                {t(p.label)} · {p.project}
              </small>
              {p.why && (
                <small>
                  {faultWords({ reason: p.why, facts: p.facts }, lang, t)}
                </small>
              )}
              {p.journal && (
                <button
                  type="button"
                  className="accLink"
                  onClick={() => show(p.journal.id)}
                >
                  {p.journal.number}
                </button>
              )}
            </span>
            <span className="postMoney">{money(p.modulePaise, t)}</span>
            <State tone={p.why ? "bad" : "good"}>
              {p.why ? t(failReasons[p.why] ?? "Not posted") : t("Equal")}
            </State>
          </li>
        ))}
      </ul>
      {row.papers > row.list.length && (
        <p>
          {say(lang, "The first {n} papers are shown.", { n: row.list.length })}
        </p>
      )}
    </div>
  );
}
function Failed({ scope, version, lang, t, reload, read, tell }) {
  const page = useServerData(
      true,
      "fin/postings/failed",
      "",
      { projectId: scope || "all" },
      String(version),
      true,
    ),
    { busy, send, error } = useSend("fin/postings/failed/", t);
  const repost = (r) =>
    send(r.id + "/repost", "POST", {}, (x) => {
      tell(
        x.posted
          ? x.journal
            ? say(lang, "{paper} is in the books as {number}", {
                paper: r.docNo,
                number: x.journal.number,
              })
            : say(lang, "{paper} is noted", { paper: r.docNo })
          : r.docNo + ": " + faultWords(x, lang, t),
      );
      if (x.journal) read(x.journal.id);
      reload();
    });
  return (
    <Page of={page} t={t}>
      {(d) => (
        <section className="accCard">
          <DeskSection
            title={t("Failed postings")}
            icon={CircleAlert}
            count={d.rows.length}
          >
            {error}
            {d.rows.length ? (
              <ul className="accLevels postFailed">
                {d.rows.map((r) => (
                  <li key={r.id} data-failed={r.docNo}>
                    <span>
                      <b>{[r.docNo, r.party].filter(Boolean).join(" · ")}</b>
                      <small>
                        {[
                          t(r.label),
                          moduleWord(r.module, t),
                          r.project,
                          fullDate(r.day),
                        ].join(" · ")}
                      </small>
                      <small className="postWhy">
                        {faultWords(r, lang, t)}
                      </small>
                      <small>
                        {say(lang, "To put right: {who}", {
                          who:
                            r.fixedBy === "ACCOUNTS"
                              ? t("Accounts")
                              : moduleWord(r.fixedBy, t),
                        })}
                      </small>
                    </span>
                    <span className="postMoney">{money(r.amountPaise, t)}</span>
                    <State tone="bad">{t(failReasons[r.reason])}</State>
                    {r.canRepost && (
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={t("Re-post") + ": " + r.docNo}
                        onClick={() => repost(r)}
                      >
                        {t("Re-post")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="accNote">
                {t("Every approved paper is in the books.")}
              </p>
            )}
            {d.waiting > 0 && (
              <p className="accNote">
                {say(lang, "Waiting to post: {n}", { n: d.waiting })}
              </p>
            )}
          </DeskSection>
        </section>
      )}
    </Page>
  );
}
function Coverage({ data, lang, t, phone }) {
  const modules = [...new Set(data.rows.map((r) => r.module))];
  return (
    <div className="accList">
      {modules.map((module) => {
        const rows = data.rows.filter((r) => r.module === module);
        return (
          <section className="accCard" key={module} data-cover={module}>
            <DeskSection
              title={moduleWord(module, t)}
              icon={ListChecks}
              count={rows.length}
              // A phone opens the module that needs work.
              initial={
                !phone ||
                rows.some(
                  (r) =>
                    r.failed || ["NOT_COVERED", "UNKNOWN"].includes(r.state),
                )
              }
            >
              <div className="accTable postCover">
                <table>
                  <thead>
                    <tr>
                      <th>{t("Event")}</th>
                      <th className="num">{t("Rule version")}</th>
                      <th className="num">{t("Posted")}</th>
                      <th className="num">{t("Failed")}</th>
                      <th className="num">{t("Waiting")}</th>
                      <th>{t("Status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.event} data-event={r.event}>
                        <th scope="row">
                          {t(r.label)}
                          <small>{r.event}</small>
                          {(r.memo || r.act) && (
                            <small>{t(r.memo ?? r.act)}</small>
                          )}
                          {r.lastPosted && (
                            <small>
                              {t("Last posted")}{" "}
                              {fullDate(r.lastPosted.slice(0, 10))}
                            </small>
                          )}
                          {r.rule?.startsOn && (
                            <small>
                              {say(lang, "The rule starts on {start}", {
                                start: fullDate(r.rule.startsOn),
                              })}
                            </small>
                          )}
                        </th>
                        <td className="num" data-name={t("Rule version")}>
                          {r.rule ? r.rule.version : "—"}
                        </td>
                        <td className="num" data-name={t("Posted")}>
                          {r.posted}
                        </td>
                        <td className="num" data-name={t("Failed")}>
                          {r.failed}
                        </td>
                        <td className="num" data-name={t("Waiting")}>
                          {r.waiting}
                        </td>
                        <td data-name={t("Status")}>
                          <State tone={tones[r.state]}>
                            {t(coverageStates[r.state])}
                          </State>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </DeskSection>
          </section>
        );
      })}
    </div>
  );
}
// The rules in force with their lines. A rule changes on its own page, with its
// revisions and the approval of the change.
function Rules({ version, lang, t, go, scope, hasPath, reload, actor }) {
  const page = useServerData(
      true,
      "fin/posting-rules",
      "",
      {},
      String(version),
      true,
    ),
    { data: first } = useServerData(
      true,
      "fin/postings/defaults",
      "",
      {},
      String(version),
      true,
    ),
    [asking, ask] = useState(false),
    { busy, send, error } = useSend("fin/postings/", t),
    waits = first?.waiting;
  return (
    <Page of={page} t={t}>
      {(d) => (
        <>
          {first && (waits || (first.rules > 0 && first.canPropose)) && (
            <section className="accCard postFirst">
              <p className="accNote">
                {waits
                  ? say(lang, "New rules wait for approval in {number}", {
                      number: waits.reference,
                    })
                  : say(
                      lang,
                      "First rules that the company does not have: {n}",
                      { n: first.rules },
                    )}
              </p>
              <button
                type="button"
                className="accLink"
                aria-haspopup="dialog"
                onClick={() => ask(true)}
              >
                {waits ? waits.reference : t("Propose the first rules")}
              </button>
            </section>
          )}
          <section className="accCard">
            <DeskSection
              title={t("Posting rules")}
              icon={BookOpen}
              count={d.rows.length}
            >
              <ul className="accLevels postRules">
                {d.rows.map((r) => (
                  <li key={r.event} data-rule={r.event}>
                    <span>
                      <b>{t(r.name)}</b>
                      <small>
                        {[
                          moduleWord(r.module, t),
                          r.version &&
                            say(lang, "Version {n}", { n: r.version }),
                          r.effectiveFrom &&
                            say(lang, "from {day}", {
                              day: fullDate(r.effectiveFrom),
                            }),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                    <RuleLineList lines={r.ruleLines} t={t} />
                    <State
                      tone={
                        r.waiting
                          ? undefined
                          : r.state === "ACTIVE"
                            ? "good"
                            : "off"
                      }
                    >
                      {t(r.label)}
                    </State>
                    {hasPath("/finance/posting-rules") && (
                      <button
                        type="button"
                        className="accLink"
                        aria-label={say(lang, "Open|button") + ": " + t(r.name)}
                        onClick={() =>
                          go("/finance/posting-rules", "All", r.event, scope)
                        }
                      >
                        {say(lang, "Open|button")}
                        <ChevronRight size={14} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {!d.rows.length && (
                <p className="accNote">{t("No matching records")}</p>
              )}
            </DeskSection>
          </section>
          {asking && (
            <Overlay
              title={waits ? waits.reference : t("Propose the first rules")}
              close={() => ask(false)}
              t={t}
            >
              {waits ? (
                <div className="accAbout">
                  <ChangeApproval
                    id={waits.id}
                    t={t}
                    language={actor.language}
                    reload={reload}
                  />
                </div>
              ) : (
                <form
                  className="accForm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget);
                    send("defaults", "POST", Object.fromEntries(form), () => {
                      ask(false);
                      reload();
                    });
                  }}
                >
                  <p>
                    {say(
                      lang,
                      "One request adds {rules} rules and {accounts} accounts. Nothing posts by them before the CFO approves.",
                      first,
                    )}
                  </p>
                  <label>
                    {t("First day")}
                    <input
                      name="from"
                      type="date"
                      required
                      defaultValue={yearStart()}
                    />
                  </label>
                  <label>
                    {t("Reason")}
                    <textarea name="reason" required maxLength={500} />
                  </label>
                  {error}
                  <div className="accActs">
                    <button type="button" onClick={() => ask(false)}>
                      {t("Cancel")}
                    </button>
                    <button className="primary" disabled={busy}>
                      {t("Send for approval")}
                    </button>
                  </div>
                </form>
              )}
            </Overlay>
          )}
        </>
      )}
    </Page>
  );
}
const yearStart = () => {
  const [y, m] = todayIST().split("-").map(Number);
  return (m < 4 ? y - 1 : y) + "-04-01";
};
function Replay({ data, version, lang, t, reload, read, actor }) {
  const [asked, dry] = useState(null),
    [request, show] = useState(null),
    { busy, send, error } = useSend("fin/postings/", t),
    page = useServerData(
      !!asked,
      "fin/postings/replay",
      "",
      asked ?? {},
      String(version),
      true,
    ),
    { data: changes } = useServerData(
      true,
      "fin/changes",
      "",
      { kind: replayKind },
      String(version),
      true,
    ),
    events = data.rows.filter((r) => r.state === "COVERED");
  return (
    <>
      {data.canRun && (
        <section className="accCard">
          <DeskSection title={t("Dry run")} icon={RotateCcw}>
            <form
              className="accForm postDry"
              onSubmit={(e) => {
                e.preventDefault();
                dry(Object.fromEntries(new FormData(e.currentTarget)));
              }}
            >
              <label>
                {t("Event")}
                <select name="event" required defaultValue="">
                  <option value="">{t("Choose")}</option>
                  {events.map((r) => (
                    <option key={r.event} value={r.event}>
                      {t(r.label)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("From")}
                <input
                  name="from"
                  type="date"
                  required
                  defaultValue={yearStart()}
                />
              </label>
              <label>
                {t("To")}
                <input
                  name="to"
                  type="date"
                  required
                  defaultValue={todayIST()}
                />
              </label>
              <button className="primary">{t("Show what changes")}</button>
            </form>
            {asked && (
              <Page of={page} t={t}>
                {(d) => (
                  <Changed
                    key={d.print}
                    {...{ d, lang, t, busy, error, read }}
                    commit={(reason) =>
                      send(
                        "replay",
                        "POST",
                        { ...asked, print: d.print, reason },
                        () => {
                          dry(null);
                          reload();
                        },
                      )
                    }
                  />
                )}
              </Page>
            )}
          </DeskSection>
        </section>
      )}
      <section className="accCard">
        <DeskSection
          title={t("Replays")}
          icon={FileText}
          count={changes?.rows.length ?? 0}
        >
          {changes?.rows.length ? (
            <ul className="accRows">
              {changes.rows.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="workRow accPick"
                    data-replay={c.reference}
                    aria-haspopup="dialog"
                    onClick={() => show(c)}
                  >
                    <span>
                      <b>{c.title}</b>
                      <small>
                        {[c.reference, c.maker, c.reason].join(" · ")}
                      </small>
                    </span>
                    <State
                      tone={
                        { APPROVED: "good", REJECTED: "bad", RETURNED: "bad" }[
                          c.state
                        ]
                      }
                    >
                      {t(changeStates[c.state])}
                    </State>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="accNote">
              {t(
                "No replay yet. Journals are made again only after a new version of a rule.",
              )}
            </p>
          )}
        </DeskSection>
      </section>
      {request && (
        <Overlay title={request.reference} close={() => show(null)} t={t}>
          <div className="accAbout">
            <p>
              <b>{request.title}</b>
            </p>
            <p>{request.reason}</p>
            <ChangeApproval
              key={request.id + version}
              {...{ id: request.id, t, language: actor.language, reload }}
            />
          </div>
        </Overlay>
      )}
    </>
  );
}
function Changed({ d, lang, t, busy, error, commit, read }) {
  return (
    <div className="accAbout postChanged">
      <p role="status">
        {say(
          lang,
          "Journals looked at: {looked}. Journals that change: {count}",
          d,
        )}
      </p>
      {d.held.map((h) => (
        <p key={h.number}>
          <b>{h.number}</b> · {h.sourceNo} · {faultWords(h, lang, t)}
        </p>
      ))}
      {d.rows.map((r) => (
        <div key={r.id} data-changes={r.number}>
          <button
            type="button"
            className="accLink"
            aria-haspopup="dialog"
            onClick={() => read(r.id)}
          >
            {r.number}
          </button>
          <small>
            {[r.sourceNo, r.project, fullDate(r.day)]
              .filter(Boolean)
              .join(" · ")}
          </small>
          {r.hidden ? (
            <p>{t("Hidden")}</p>
          ) : (
            <div className="postTwo">
              {[
                ["Now", r.before],
                ["After the replay", r.after],
              ].map(([label, lines]) => (
                <div key={label}>
                  <b>{t(label)}</b>
                  {lines.map((l, i) => (
                    <p key={i}>
                      <span>
                        {t(l.debitPaise ? "Dr" : "Cr")} {l.account}
                      </span>
                      <span>{cash(l.debitPaise || l.creditPaise)}</span>
                    </p>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
      {d.count > d.rows.length && (
        <p>
          {say(lang, "The first {n} journals are shown.", { n: d.rows.length })}
        </p>
      )}
      {d.count > 0 && !d.held.length && (
        <form
          className="accForm"
          onSubmit={(e) => {
            e.preventDefault();
            commit(String(new FormData(e.currentTarget).get("reason")));
          }}
        >
          <p>
            {t(
              "Each journal that changes is reversed, and its paper gets a new one. The Accounts Manager checks it and the CFO approves it.",
            )}
          </p>
          <label>
            {t("Reason")}
            <textarea name="reason" required maxLength={500} />
          </label>
          {error}
          <button className="primary" disabled={busy}>
            {t("Send for approval")}
          </button>
        </form>
      )}
    </div>
  );
}
/** One journal, with where each line belongs. */
export function Journal({ id, close, read, lang, t }) {
  const { data: j, error } = useServerData(true, "fin/journals/" + id),
    placeOf = (l) =>
      [
        l.project,
        l.wbs,
        l.costCode,
        l.partner,
        l.department,
        l.employee,
        l.machine,
        l.gstin,
        l.reference,
      ]
        .filter(Boolean)
        .join(" · ");
  return (
    <Overlay title={j?.number ?? t("Journal")} close={close} t={t}>
      {!j ? (
        error ? (
          <ApiState error={error} t={t} />
        ) : (
          <p role="status">{t("Loading")}</p>
        )
      ) : (
        <div className="accAbout postJournal" data-journal={j.number}>
          <p>
            <b>{j.source.no}</b> · {fullDate(j.day)} ·{" "}
            {j.narration.split(" · ").slice(1).map(t).join(" · ")}
          </p>
          {[
            [j.reverses, "Reverses {number}"],
            [j.reversedBy, "Reversed by {number}"],
          ].map(
            ([other, text]) =>
              other && (
                <p key={text}>
                  <button
                    type="button"
                    className="accLink"
                    onClick={() => read(other.id)}
                  >
                    {say(lang, text, { number: other.number })}
                  </button>
                </p>
              ),
          )}
          <div className="accTable">
            <table>
              <thead>
                <tr>
                  <th>{t("Account")}</th>
                  <th className="num">{t("Dr")}</th>
                  <th className="num">{t("Cr")}</th>
                </tr>
              </thead>
              <tbody>
                {j.lines.map((l) => (
                  <tr key={l.no}>
                    <th scope="row">
                      {l.account} {t(l.accountName)}
                      <small>{placeOf(l)}</small>
                    </th>
                    <td
                      className="num"
                      data-name={t("Dr")}
                      data-none={!l.debitPaise || undefined}
                    >
                      {l.debitPaise ? cash(l.debitPaise) : ""}
                    </td>
                    <td
                      className="num"
                      data-name={t("Cr")}
                      data-none={!l.creditPaise || undefined}
                    >
                      {l.creditPaise ? cash(l.creditPaise) : ""}
                    </td>
                  </tr>
                ))}
                <tr className="postTotal">
                  <th scope="row">{t("Total")}</th>
                  <td className="num" data-name={t("Dr")}>
                    {cash(j.debitPaise)}
                  </td>
                  <td className="num" data-name={t("Cr")}>
                    {cash(j.creditPaise)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Overlay>
  );
}
