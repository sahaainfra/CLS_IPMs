import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { bcaWords } from "../../../../shared/budgetActual";
import { tracePath, traceTo } from "../../../../shared/finTrace";
import { cash } from "../../../../shared/rupees";
import { say } from "../../../../shared/words/say";
import { displayError } from "../../../../shared/words/serverWording";
import { Overlay } from "../../../platform/shell/ShellParts";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApiState } from "../../../platform/workdesk/ApiState";
import { finText, fullDate } from "../words";
import "../accountSettings.css";
import "../postings.css";
import "./budget.css";
// What the page Budget and actual shares with its accruals and its alerts.
// Words that mean something else on other pages.
const own = { "Seen by": "Seen by|person", Balance: "Balance" };
export const budgetText = (lang) => {
  const t = finText(lang);
  return (key) => {
    if (lang === "en" || typeof key !== "string") return key;
    const words = own[key] ? say(lang, own[key]) : t(key);
    // A refusal of the server with a number or a day in it.
    return words === key ? displayError({ message: key }, lang) : words;
  };
};
export const money = (n) => (n == null ? "—" : cash(n));
export const quantity = (milli) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
export const percent = (bp) =>
  (bp / 100).toLocaleString("en-IN", {
    minimumFractionDigits: bp % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }) + " %";
const tones = { OK: "good", Watch: "wait", Warn: "wait", Over: "bad", NONE: "bad" };
export const State = ({ tone = undefined, children }) => (
  <span className="accState" data-tone={tone}>
    {children}
  </span>
);
/** The word of a row, with its share from the level Watch on. */
export const Word = ({ r, t }) =>
  r.word ? (
    <State tone={tones[r.word]}>
      {t(bcaWords[r.word])}
      {!["OK", "NONE"].includes(r.word) && " · " + percent(r.usedBp)}
    </State>
  ) : null;
export function Loaded({ of: { data, error }, t, children }) {
  return data ? (
    children(data)
  ) : error ? (
    <ApiState error={error} t={t} />
  ) : (
    <p role="status">{t("Loading")}</p>
  );
}
export const Figures = ({ rows, t }) => (
  <dl className="postFigures bcaFigures">
    {rows.map(([label, value, tone]) => (
      <div key={label} data-figure={label}>
        <dt>{t(label)}</dt>
        <dd data-tone={tone || undefined}>{value}</dd>
      </div>
    ))}
  </dl>
);
/** The number of a paper: it opens where the money of the paper went. */
export function Paper({ paper, no, tools: { go, hasPath, scope, t }, close = null }) {
  return paper?.no && hasPath(tracePath) ? (
    <button
      type="button"
      className="bcaLink"
      aria-label={t("Where this money went") + ": " + paper.no}
      onClick={() => {
        close?.();
        go(traceTo(paper.type, paper.id), "All", "", scope);
      }}
    >
      {no ?? paper.no}
      <ChevronRight size={14} aria-hidden="true" />
    </button>
  ) : (
    no
  );
}
const sources = {
  BUDGET: "Approved budget",
  LEDGER: "Orders, receipts and bills",
  WORK_DONE: "Work done, not billed",
  BOOKS: "Books of account",
};
/** The papers behind a figure. Their sum is the figure. */
export function PapersSheet({ figure, title, query, close, tools }) {
  const { t, lang } = tools,
    page = useServerData(true, "fin/bca/papers", "", { ...query, figure }, "", true);
  return (
    <Overlay title={title} close={close} t={t}>
      <Loaded of={page} t={t}>
        {(d) => (
          <div className="accAbout bcaPapers" data-papers={figure}>
            <dl className="bcaFacts">
              <div data-sum="Total">
                <dt>{t("Total")}</dt>
                <dd>{money(d.totalPaise)}</dd>
              </div>
              <div>
                <dt>{t("Papers")}</dt>
                <dd>{d.rows.length}</dd>
              </div>
            </dl>
            {d.rows.length ? (
              <ul className="accLevels">
                {d.rows.map((r, i) => (
                  <li key={i} data-paper={r.number ?? "hidden"}>
                    <span>
                      <b>
                        {r.salary ? (
                          t("Salaries")
                        ) : (
                          <Paper paper={r.paper} no={r.number ?? "—"} {...{ tools, close }} />
                        )}
                      </b>
                      <small>
                        {[
                          r.day && fullDate(r.day),
                          r.party,
                          r.item,
                          r.revision != null && "Rev " + r.revision,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                      <small>
                        {[t(sources[r.source]), r.wbs, r.costCode]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                    <span className="postMoney">{money(r.amountPaise)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{say(lang, "No paper stands behind this figure")}</p>
            )}
          </div>
        )}
      </Loaded>
    </Overlay>
  );
}
const lines = [
  ["budget", "Budget", "budgetPaise"],
  ["committed", "Committed open", "committedPaise"],
  ["actual", "Actual", "actualPaise"],
  [null, "Balance", "balancePaise"],
  [null, "Earned", "earnedPaise"],
  [null, "Variance", "variancePaise"],
];
/** One row in full: its figures, each with its papers, and the works in it. */
export function RowSheet({ title, query, close, tools }) {
  const { t } = tools,
    [papers, see] = useState(null),
    page = useServerData(true, "fin/bca", "", { ...query, level: "wbs" }, "", true);
  if (papers)
    return (
      <PapersSheet
        figure={papers[0]}
        title={title + " · " + t(papers[1])}
        close={() => see(null)}
        {...{ query, tools }}
      />
    );
  return (
    <Overlay title={title} close={close} t={t}>
      <Loaded of={page} t={t}>
        {(d) => {
          const works = d.groups.flatMap((g) => g.rows);
          return (
            <div className="accAbout bcaRow">
              <ul className="accLevels">
                {lines.map(([figure, label, k]) => (
                  <li key={label} data-line={label}>
                    <span>{t(label)}</span>
                    {figure && d.total[k] !== 0 ? (
                      <button
                        type="button"
                        aria-label={t(label) + ": " + money(d.total[k])}
                        onClick={() => see([figure, label])}
                      >
                        {money(d.total[k])}
                        <ChevronRight size={14} aria-hidden="true" />
                      </button>
                    ) : (
                      <span className="postMoney">{money(d.total[k])}</span>
                    )}
                  </li>
                ))}
              </ul>
              {works.length > 1 && (
                <>
                  <h3>{t("Works")}</h3>
                  <ul className="accLevels" data-works="true">
                    {works.map((r) => (
                      <li key={r.key}>
                        <span>
                          <b>{nameOf(r, t)}</b>
                          <small>
                            {t("Budget")} {money(r.budgetPaise)}
                          </small>
                          <small>
                            {t("Committed and actual")}{" "}
                            {money(r.committedPaise + r.actualPaise)}
                          </small>
                        </span>
                        <Word r={r} t={t} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          );
        }}
      </Loaded>
    </Overlay>
  );
}
/** A head by its word, a code or a work by its code and its name. */
export const nameOf = (r, t) =>
  [r.code, r.wbs ? r.name && t(r.name) : t(r.name)].filter(Boolean).join(" · ");
