import { FileText, Gavel, Scale } from "lucide-react";
import { decisionPath, decisionsPath, scoreWords, tenderPath } from "../../../../shared/tenders";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { Card, Facts, None, StateWord, Word } from "../tenderParts";
import { Pages, useDesk, Wait } from "./desk";
// The go and no-go of the tenders, and one of them with its score. The score advises, a
// person decides, and a decision against the advice says so.
const groups = { all: "All", waiting: "Open|state", against: "Against the advice" };
const goWord = (v) => (v === "GO" ? "Go" : "No-go");
const Advice = ({ d, t }) =>
  d.score === null ? (
    <span>{t("No score")}</span>
  ) : (
    <span>
      {t("{n} of 100", { n: d.score })} · {t("Go from {n}", { n: d.line })} · {t("Advice: {word}", { word: t(goWord(d.advice)) })}
    </span>
  );
export default function Decisions(props) {
  return props.route.path === decisionPath ? <Evaluation {...props} /> : <List {...props} />;
}
function List({ actor, route, go, scope }) {
  const { t, moment, openDecision } = useDesk({ actor, go, scope }),
    { status, page = "1" } = route.listParams,
    group = Object.hasOwn(groups, status) ? status : "all",
    show = (next) => go(decisionsPath, "All", "", scope, next),
    { data, error } = useServerData(true, "bd/decisions", "", { group, page, size: "25" }, "", true);
  return (
    <div className="ratePage tdrPage">
      <PageHeader t={t} title={t("Go or no-go")} glyph={<Gavel />} parent={t("Tenders")} back={() => go("/tenders", "All", "", scope)} />
      <DeskTabs label={t("Go or no-go")}>
        {Object.entries(groups).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={group === key} onClick={() => show(key === "all" ? {} : { status: key })}>
            {t(label)}
            {data && <span className="tdrCount">{data.counts[key]}</span>}
          </button>
        ))}
      </DeskTabs>
      {!data ? (
        <Wait error={error} t={t} />
      ) : (
        <section className="rateCard tdrRegister">
          {!data.rows.length && <None>{t("No decision here")}</None>}
          <ul>
            {data.rows.map((d) => (
              <li key={d.id} data-decision={d.reference}>
                <button type="button" className="workRow tdrRow" onClick={() => openDecision(d.id)}>
                  <span className="tdrRowMain">
                    <b>
                      {d.reference} <small>{d.tender}</small>
                    </b>
                    <span className="tdrRowName">{d.name}</span>
                    <small>{d.client}</small>
                  </span>
                  <span className="tdrRowEnd">
                    <Word tone={d.decision === "GO" ? "good" : "quiet"}>{t(goWord(d.decision))}</Word>
                    <StateWord state={d.state} t={t} />
                  </span>
                  <span className="tdrRowFacts">
                    <span>
                      <small>{t("Score")}</small>
                      <Advice d={d} t={t} />
                    </span>
                    <span>
                      <small>{t("Bids close")}</small>
                      {moment(d.submissionAt)}
                    </span>
                    <span>
                      <small>{t("Made by")}</small>
                      {d.by}
                    </span>
                    {d.against && (
                      <span>
                        <Word tone="bad">{t("Against the advice")}</Word>
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Pages page={data.page} turn={(n) => show({ ...(group !== "all" && { status: group }), page: String(n) })} t={t} />
        </section>
      )}
    </div>
  );
}
function Evaluation({ actor, route, go, scope, hasPath }) {
  const { t, date, moment, money } = useDesk({ actor, go, scope }),
    { data: d, error } = useServerData(!!route.id, "bd/decisions/" + encodeURIComponent(route.id), "", undefined, "", true);
  return (
    <div className="ratePage tdrPage">
      <PageHeader
        t={t}
        title={d?.reference ?? t("Go or no-go")}
        glyph={<Gavel />}
        parent={t("Go or no-go")}
        back={() => go(decisionsPath, "All", "", scope)}
        status={d && <StateWord state={d.state} t={t} />}
      />
      {!d ? (
        <Wait error={route.id ? error : { state: "missing" }} t={t} />
      ) : (
        <div className="rateGrid">
          <div className="rateSide">
            <Card name="decided" title={t("The decision")} icon={Gavel}>
              <p className="tdrWork">
                <Word tone={d.decision === "GO" ? "good" : "quiet"}>{t(goWord(d.decision))}</Word> {d.against && <Word tone="bad">{t("Against the advice")}</Word>}
              </p>
              <Facts
                rows={[
                  [t("Reason"), d.reasons],
                  [t("Risk"), d.risks],
                  [t("Bid cost budget"), money(d.budgetPaise)],
                  [t("Made by"), d.by],
                  [t("Last change"), date(d.on)],
                ]}
              />
              <div className="rateFoot">
                <button type="button" className="rateAdd" disabled={d.state === "DRAFT"} onClick={() => go("/work/approvals", "All", d.id, d.filedUnder, { q: d.type })}>
                  {t("Open the approval")}
                </button>
              </div>
            </Card>
            <Card name="tender" title={t("Tender")} icon={FileText}>
              <Facts
                rows={[
                  [t("Number"), d.tender],
                  [t("Name of work"), d.name],
                  [t("Client"), d.client],
                  [t("Estimated cost"), money(d.estimatedPaise)],
                  [t("Bid capacity needed"), money(d.capacityNeededPaise)],
                  [t("Bids close"), moment(d.submissionAt)],
                ]}
              />
              {hasPath(tenderPath) && (
                <div className="rateFoot">
                  <button type="button" className="rateAdd" onClick={() => go(tenderPath, "All", d.tenderId, scope)}>
                    {t("Open the tender")}
                  </button>
                </div>
              )}
            </Card>
          </div>
          <div className="rateSide">
            <Card name="score" title={t("Score")} icon={Scale}>
              {!d.scores ? (
                <None>{t("This decision has no score")}</None>
              ) : (
                <>
                  <ul className="tdrScore">
                    {Object.entries(d.weights).map(([key, weight]) => (
                      <li key={key} data-score={key}>
                        <span>
                          {t(scoreWords[key])} <small>{t("{n} of 5", { n: d.scores[key] })} · {t("Weight {n}", { n: weight })}</small>
                        </span>
                        <b>{(weight * d.scores[key]) / 5}</b>
                        <progress max={5} value={d.scores[key]} aria-label={t(scoreWords[key])} />
                      </li>
                    ))}
                  </ul>
                  <p className="tdrWork">
                    <Advice d={d} t={t} />
                  </p>
                </>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
