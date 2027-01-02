import { ClipboardList, FileText, ListChecks } from "lucide-react";
import { useState } from "react";
import { bookPath } from "../../../../shared/rateSchedules";
import {
  bidTypes,
  costingWords,
  decisionPath,
  portals,
  readyWords,
  stageWords,
  tenderPath,
  tendersPath,
} from "../../../../shared/tenders";
import { depositPath } from "../../../../shared/tenderMoney";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { Card, Facts, Line, None, StageWord, StateWord, Word } from "../tenderParts";
import {
  Award,
  Bid,
  Corrigenda,
  Credentials,
  Decision,
  Deposits,
  Documents,
  Eligibility,
  FollowUp,
  MovedDates,
  Opening,
  Origin,
  ownRates,
  Quantities,
  Queries,
  Schedules,
  Stages,
  Tasks,
  Team,
  waits,
} from "../TenderRecord";
import { timeLeft, useDesk, Wait } from "./desk";
// One tender: where it stands, what is missing before its bid is ready, and its parts in
// nine tabs. The tab stands in the address.
const tabs = {
  details: "Details",
  eligibility: "Eligibility",
  decision: "Go or no-go",
  documents: "Documents",
  addenda: "Corrigenda",
  queries: "Queries",
  tasks: "Tasks",
  approvals: "Approvals",
  related: "Related",
};
const way = [
  ["OPEN", "Open|state"],
  ["GO_NO_GO", "Go or no-go"],
  ["COSTING", "Preparing the bid"],
  ["SUBMITTED", "Bid submitted"],
  ["OPENED", "Bids opened"],
  ["WON", "Awarded"],
];
// Costing, preparing and ready are one step of the way: the bid.
const stepOf = (stage) => way.findIndex(([k]) => k === ({ IN_APPROVAL: "COSTING", READY: "COSTING", LOST: "WON", CANCELLED: "GO_NO_GO", NO_BID: "GO_NO_GO" }[stage] ?? stage));
function Way({ stage, t }) {
  const at = stepOf(stage),
    over = ["LOST", "CANCELLED", "NO_BID"].includes(stage);
  return (
    <ol className="tdrWay" aria-label={t("Stage")}>
      {way.map(([key, word], i) => (
        <li key={key} data-step={i < at || (i === at && stage === "WON") ? "done" : i === at ? (over ? "over" : "now") : undefined} aria-current={i === at ? "step" : undefined}>
          {t(i === at && over ? stageWords[stage] : word)}
        </li>
      ))}
    </ol>
  );
}
function Readiness({ d, t, show }) {
  const to = { GO: "decision", ELIGIBILITY: "eligibility", SCHEDULES: "related", CORRIGENDA: "addenda", TASKS: "tasks", DEPOSITS: "related", CHECKS: "related", BID: "related", TENDER: "approvals" },
    missing = d.readiness.filter((r) => r.ok === false);
  return (
    <Card name="readiness" title={t("Missing before the bid is ready")} icon={ListChecks} count={missing.length}>
      {!missing.length && <None>{t("Nothing is missing")}</None>}
      <ul className="rateRows">
        {missing.map((r) => (
          <Line key={r.code} data-ready={r.code} title={t(readyWords[r.code])} small={[r.open > 0 && t("{n} open", { n: r.open })]} open={() => show(to[r.code])}>
            <Word tone="bad">{t("Missing")}</Word>
          </Line>
        ))}
      </ul>
      {d.readiness.some((r) => r.ok === null) && <None>{t("Money and the bid are shown to those who have that right")}</None>}
    </Card>
  );
}
const months = (d, t) => d.periodMonths && t("{n} months", { n: d.periodMonths });
function Details(props) {
  const { d, t, date, moment, money } = props,
    priced = d.schedules.filter((x) => x.useAs === "PRICE");
  return (
    <div className="rateGrid">
      <div className="rateSide">
        <Card name="facts" title={t("Record details")} icon={FileText}>
          <Facts
            rows={[
              [t("Client"), d.client],
              [t("NIT number"), d.nitNo],
              [t("Tender portal"), t(portals[d.portal])],
              [t("Bid type"), t(bidTypes[d.bidType])],
              [t("Place of the work"), [d.location, d.region, d.place].filter(Boolean).join(" · ") || null],
              [t("Completion period"), months(d, t)],
              [t("Estimated cost"), money(d.estimatedPaise)],
              [t("EMD"), money(d.emdPaise)],
              [t("Tender fee"), money(d.feePaise)],
              [t("Published"), date(d.publishedOn)],
              [t("Pre-bid meeting"), moment(d.prebidAt)],
              [t("Bids close"), moment(d.submissionAt)],
              [t("Bids open"), moment(d.openingAt)],
              [t("Bid capacity needed"), money(d.capacityNeededPaise)],
              [t("Schedule of rates"), priced.map((x) => x.name ?? ownRates(x, t)).join(", ") || t("No schedule yet")],
              [t("Costing"), t(costingWords[d.costing])],
              [t("Why we lost"), d.lostReason && t(d.lostReason)],
              [t("In charge"), d.owner],
            ]}
          />
        </Card>
      </div>
      <div className="rateSide">
        <FollowUp {...props} />
        <Team {...props} />
      </div>
    </div>
  );
}
function Approvals({ d, t, paper }) {
  const papers = [
    ["Tender", d.paper],
    ["Go or no-go", d.decision],
    ...(d.deposits ?? []).map((x) => [x.kind === "FEE" ? "Tender fee" : "EMD", x]),
    ["Our bid", d.bid],
    ["Award", d.award],
  ].filter(([, x]) => x);
  return (
    <Card name="approvals" title={t("Approvals")} icon={ListChecks} count={papers.length}>
      <ul className="rateRows">
        {papers.map(([word, x]) => (
          <Line key={x.type + x.id} title={t(word) + " · " + x.reference} small={[waits(x, t)]} open={x.state === "DRAFT" ? null : () => paper(x)}>
            <StateWord state={x.state} t={t} />
          </Line>
        ))}
      </ul>
    </Card>
  );
}
const Two = ({ left, right }) => (
  <div className="rateGrid">
    <div className="rateSide">{left}</div>
    <div className="rateSide">{right}</div>
  </div>
);
/** @param {any} props */
function Part({ tab, ...p }) {
  const { d, t } = p,
    /** @type {any} */
    all = { ...p, open: true };
  switch (tab) {
    case "eligibility":
      return <Two left={<Eligibility {...all} />} right={d.credentials && <Credentials {...all} />} />;
    case "decision":
      return (
        <Two
          left={d.decision ? <Decision {...all} paper={p.evaluation ?? p.paper} /> : <section className="rateCard"><None>{t("No decision yet")}</None></section>}
          right={d.opportunity && <Origin {...all} />}
        />
      );
    case "documents":
      return <Two left={<Documents {...all} />} right={<Quantities {...all} />} />;
    case "addenda":
      return <Two left={<Corrigenda {...all} />} right={<MovedDates {...all} />} />;
    case "queries":
      return <Queries {...all} />;
    case "tasks":
      return <Tasks {...all} />;
    case "approvals":
      return <Two left={<Approvals {...all} />} right={<Stages {...all} />} />;
    case "related":
      return (
        <Two
          left={
            <>
              <Schedules {...all} />
              {d.deposits && <Deposits {...all} />}
            </>
          }
          right={
            <>
              {d.bid && <Bid {...all} />}
              {d.results?.length > 0 && <Opening {...all} />}
              {d.award && <Award {...all} />}
            </>
          }
        />
      );
    default:
      return <Details {...all} />;
  }
}
const estimatePath = "/est/estimate";
export default function Tender({ actor, route, go, scope, hasPath }) {
  const { t, words } = useDesk({ actor, go, scope }),
    [version, refresh] = useState(0),
    { data: d, error } = useServerData(!!route.id, "bd/tenders/" + encodeURIComponent(route.id), "", undefined, String(version), true),
    tab = Object.hasOwn(tabs, route.q) ? route.q : "details",
    show = (q) => go(tenderPath, "All", route.id, scope, { q: q === "history" ? "queries" : q }),
    left = d && ["SUBMITTED", "OPENED", "WON", "LOST", "CANCELLED", "NO_BID"].includes(d.stage) ? null : d && timeLeft(d.submissionAt, d.now, t);
  return (
    <div className="ratePage tdrPage tdrRecord">
      <PageHeader
        t={t}
        title={d?.reference ?? t("Tender")}
        glyph={<ClipboardList />}
        parent={t("Tender register")}
        back={() => go(tendersPath, "All", "", scope)}
        status={d && <StageWord stage={d.stage} t={t} />}
      />
      {!route.id ? (
        <Wait error={{ state: "missing" }} t={t} />
      ) : !d ? (
        <Wait error={error} t={t} />
      ) : (
        <>
          <section className="rateCard tdrTop">
            <p className="tdrWork">{d.name}</p>
            <p className="tdrUnder">
              {d.client}
              {d.paper.state !== "APPROVED" && <StateWord state={d.paper.state} t={t} />}
              {left && <Word tone={left.soon ? "bad" : ""}>{t("Bids close") + ": " + words.moment(d.submissionAt) + " · " + left.words}</Word>}
            </p>
            <Way stage={d.stage} t={t} />
          </section>
          {d.readiness && <Readiness {...{ d, t, show }} />}
          <DeskTabs label={d.reference}>
            {Object.entries(tabs).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={tab === key} onClick={() => show(key)}>
                {t(label)}
              </button>
            ))}
          </DeskTabs>
          <Part
            {...{ tab, d, show }}
            {...words}
            deposit={hasPath(depositPath) ? (x) => go(depositPath, "All", x.id, scope) : null}
            refresh={() => refresh((n) => n + 1)}
            paper={(p) => go("/work/approvals", "All", p.id, d.filedUnder, { q: p.type })}
            evaluation={hasPath(decisionPath) ? (p) => go(decisionPath, "All", p.id, scope) : null}
            edition={hasPath(bookPath) && ((id) => go(bookPath, "All", id, scope))}
            estimate={hasPath(estimatePath) && d.bid?.estimate ? () => go(estimatePath, "All", d.bid.estimate.id, d.bid.estimate.project) : null}
          />
        </>
      )}
    </div>
  );
}
