import {
  Calculator,
  CalendarClock,
  Check,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Files,
  Gavel,
  Handshake,
  History,
  IndianRupee,
  ListChecks,
  MessageCircleQuestion,
  Scale,
  Send,
  Trophy,
  Users,
} from "lucide-react";
import { useRef, useState } from "react";
import {
  bidChecks,
  bidTypes,
  depositForms,
  goLine,
  leadSources,
  opportunityStages,
  portals,
  scoreWords,
  stageWords,
  taskAreas,
  tenderDataPath,
} from "../../../shared/tenders";
import { bookPath } from "../../../shared/rateSchedules";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { DeskTabs } from "../../platform/workdesk/DeskParts";
import { usePhone } from "../../platform/workdesk/PageHeader";
import {
  Card,
  Facts,
  Line,
  None,
  StageWord,
  StateWord,
  Word,
} from "./tenderParts";
const estimatePath = "/est/estimate";
const met = {
  YES: ["Passed", "good"],
  NO: ["Not met", "bad"],
  CHECK: ["To check", ""],
  WAIVED: ["Not applicable", "quiet"],
};
const dateFields = {
  prebid_at: "Pre-bid meeting",
  submission_at: "Bids close",
  opening_at: "Bids open",
};
const percent = (milli, digits = 2) => (milli / 1000).toFixed(digits) + " %";
export function TenderRecord({ route, go, scope, hasPath, words }) {
  const { t } = words,
    [version, refresh] = useState(0),
    { data: d, error } = useServerData(
      true,
      "bd/tenders/" + encodeURIComponent(route.id),
      "",
      undefined,
      String(version),
      true,
    ),
    tab = ["related", "history"].includes(route.q) ? route.q : "",
    show = (q) => go(tenderDataPath, "All", route.id, scope, q ? { q } : {});
  if (!d)
    return error ? (
      <ApiState error={error} t={t} />
    ) : (
      <p role="status">{t("Loading…")}</p>
    );
  const shared = {
    d,
    ...words,
    show,
    refresh: () => refresh((n) => n + 1),
    // A paper opens beside its approvals.
    paper: (p) =>
      go("/work/approvals", "All", p.id, d.filedUnder, { q: p.type }),
    // The edition itself, for a person who may open the library of schedules.
    edition: hasPath(bookPath) && ((id) => go(bookPath, "All", id, scope)),
    estimate:
      hasPath(estimatePath) && d.bid?.estimate
        ? () =>
            go(estimatePath, "All", d.bid.estimate.id, d.bid.estimate.project)
        : null,
  };
  return (
    <>
      <DeskTabs label={d.reference}>
        {[
          ["", "Details"],
          ["related", "Related"],
          ["history", "History"],
        ].map(([q, label]) => (
          <button
            key={q}
            type="button"
            aria-pressed={tab === q}
            onClick={() => show(q)}
          >
            {t(label)}
          </button>
        ))}
      </DeskTabs>
      {tab === "related" ? (
        <Related {...shared} />
      ) : tab === "history" ? (
        <Past {...shared} />
      ) : (
        <Details {...shared} />
      )}
    </>
  );
}
function Details(props) {
  const { d, t, date, moment, money } = props,
    priced = d.schedules.filter((x) => x.useAs === "PRICE"),
    index = priced.find((x) => x.indexMilli);
  return (
    <div className="rateGrid">
      <div className="rateSide">
        <section className="rateCard tdrTop">
          <div className="tdrWho">
            <strong>{d.client}</strong>
            <small>{d.nitNo}</small>
          </div>
          <div className="tdrBand">
            <div>
              <small>{d.reference}</small>
              <strong>{t(stageWords[d.stage])}</strong>
            </div>
            <span aria-hidden="true">
              <ClipboardList size={28} />
            </span>
          </div>
          <p className="tdrWork">{d.name}</p>
        </section>
        <Card name="facts" title={t("Record details")} icon={FileText}>
          <Facts
            rows={[
              [t("Tender portal"), t(portals[d.portal])],
              [t("Bid type"), t(bidTypes[d.bidType])],
              [
                t("Completion period"),
                d.periodMonths && t("{n} months", { n: d.periodMonths }),
              ],
              [t("Estimated cost"), money(d.estimatedPaise)],
              [t("EMD"), money(d.emdPaise)],
              [t("Tender fee"), money(d.feePaise)],
              [t("Published"), date(d.publishedOn)],
              [t("Pre-bid meeting"), moment(d.prebidAt)],
              [t("Bids close"), moment(d.submissionAt)],
              [t("Bids open"), moment(d.openingAt)],
              [
                t("Schedule of rates"),
                priced.length
                  ? priced.map((x) => x.name ?? ownRates(x, t)).join(", ")
                  : null,
              ],
              [
                t("Cost index"),
                index && percent(index.indexMilli),
                index?.indexPlace,
              ],
              [
                t("Bill of quantities"),
                d.boq.items ? t("{n} items", { n: d.boq.items }) : null,
              ],
              [t("Why we lost"), d.lostReason && t(d.lostReason)],
              [t("In charge"), d.owner],
            ]}
          />
        </Card>
      </div>
      <div className="rateSide">
        <FollowUp {...props} />
        <Tasks {...props} />
        <Team {...props} />
      </div>
    </div>
  );
}
export const Team = ({ d, t }) => (
  <Card name="team" title={t("Team")} icon={Users} count={d.team.length}>
    {!d.team.length && <None>{t("Nobody is on the team yet")}</None>}
    <ul className="rateRows">
      {d.team.map((m) => (
        <Line key={m.name} title={m.name} small={[m.duty && t(m.duty)]} />
      ))}
    </ul>
  </Card>
);
export const ownRates = (x, t) => t("Own rates") + " · " + x.ownPlace;
export const waits = (p, t) =>
  p.waiting &&
  t("Waiting with {name}", {
    name: p.waiting.names.join(", ") || p.waiting.step,
  });
// What has to happen next, each line with the way to its paper.
export function FollowUp({ d, t, date, money, paper, show }) {
  const lines = [
    d.paper.state !== "APPROVED" && (
      <Line
        key="tender"
        title={d.reference}
        small={[waits(d.paper, t)]}
        open={d.paper.state === "SUBMITTED" ? () => paper(d.paper) : null}
      >
        <StateWord state={d.paper.state} t={t} />
      </Line>
    ),
    ...(d.deposits ?? [])
      .filter(
        (x) => x.state !== "APPROVED" || (!x.issuedOn && x.form !== "EXEMPT"),
      )
      .map((x) => (
        <Line
          key={x.id}
          title={
            t(x.kind === "FEE" ? "Tender fee" : "EMD") + " · " + x.reference
          }
          small={[
            money(x.amountPaise) + (x.neededOn ? " · " + date(x.neededOn) : ""),
            waits(x, t),
          ]}
          open={
            x.state === "SUBMITTED" ? () => paper(x) : () => show("related")
          }
        >
          <StateWord state={x.state} t={t} />
        </Line>
      )),
    d.bid && !d.bid.submittedAt && (
      <Line
        key="bid"
        title={t("Our bid") + " · " + d.bid.reference}
        small={[
          t("{done} of {all} ready", {
            done: d.bid.checklist.length,
            all: Object.keys(bidChecks).length,
          }),
          waits(d.bid, t),
        ]}
        open={
          d.bid.state === "SUBMITTED"
            ? () => paper(d.bid)
            : () => show("related")
        }
      >
        <StateWord state={d.bid.state} t={t} />
      </Line>
    ),
    d.award && d.award.state !== "APPROVED" && (
      <Line
        key="award"
        title={t("Award") + " · " + d.award.reference}
        small={[money(d.award.valuePaise), waits(d.award, t)]}
        open={d.award.state === "SUBMITTED" ? () => paper(d.award) : null}
      >
        <StateWord state={d.award.state} t={t} />
      </Line>
    ),
    d.award?.state === "APPROVED" && !d.award.project && (
      <Line
        key="project"
        title={t("Hand-over to Projects")}
        small={[money(d.award.valuePaise)]}
      />
    ),
    ...d.queries
      .filter((q) => q.state === "SENT")
      .map((q) => (
        <Line
          key={q.id}
          title={"Q-" + q.number + " · " + (q.clause ?? "")}
          small={[
            q.question,
            t("Sent on {date}", { date: date(q.askedOn) }) +
              (q.replyBy
                ? " · " + t("Reply by {date}", { date: date(q.replyBy) })
                : ""),
          ]}
          open={() => show("history")}
        >
          <Word>{t("No reply yet")}</Word>
        </Line>
      )),
    ...(d.opportunity && d.opportunity.state === "SUBMITTED"
      ? [
          <Line
            key="opportunity"
            title={t("Opportunity") + " · " + d.opportunity.reference}
            small={[waits(d.opportunity, t)]}
            open={() => paper(d.opportunity)}
          >
            <StateWord state={d.opportunity.state} t={t} />
          </Line>,
        ]
      : []),
  ].filter(Boolean);
  return (
    <Card
      name="followUp"
      title={t("Follow-up")}
      icon={ListChecks}
      count={lines.length}
    >
      {!lines.length && <None>{t("Nothing is waiting")}</None>}
      <ul className="rateRows">{lines}</ul>
    </Card>
  );
}
export function Tasks({ d, t, date, refresh }) {
  const [busy, lock] = useState(""),
    [error, fail] = useState(""),
    request = useRef(crypto.randomUUID());
  async function done(id) {
    lock(id);
    fail("");
    try {
      await api("bd/tenders/" + d.id + "/tasks/" + id + "/done", {
        method: "POST",
        key: request.current,
        body: {},
      });
      request.current = crypto.randomUUID();
      refresh();
    } catch (e) {
      if (e.status) request.current = crypto.randomUUID();
      fail(e.message);
    } finally {
      lock("");
    }
  }
  return (
    <Card
      name="tasks"
      title={t("Tasks")}
      icon={ClipboardCheck}
      count={d.tasks.filter((x) => !x.doneAt).length}
    >
      {!d.tasks.length && <None>{t("No tasks yet")}</None>}
      {error && <p role="alert">{t(error)}</p>}
      <ul className="rateRows">
        {d.tasks.map((x) => (
          <Line
            key={x.id}
            data-task={x.area}
            title={x.title}
            small={[t(taskAreas[x.area]) + " · " + x.person, date(x.dueOn)]}
          >
            {x.doneAt ? (
              <Word tone="good">{t("Done")}</Word>
            ) : x.mine ? (
              <button
                type="button"
                className="rateState"
                disabled={!!busy}
                onClick={() => done(x.id)}
              >
                <Check size={14} aria-hidden="true" />
                {t("Mark as done")}
              </button>
            ) : (
              <Word tone={x.dueOn < d.today ? "bad" : ""}>
                {t(x.dueOn < d.today ? "Late" : "Open|state")}
              </Word>
            )}
          </Line>
        ))}
      </ul>
    </Card>
  );
}
function Related(props) {
  const { d } = props,
    phone = usePhone(),
    all = { ...props, open: !phone };
  return (
    <div className="rateGrid">
      <div className="rateSide">
        <Schedules {...all} />
        <Quantities {...all} />
        <Documents {...all} />
        {d.credentials && <Credentials {...all} />}
        {d.opportunity && <Origin {...all} />}
      </div>
      <div className="rateSide">
        <Eligibility {...all} />
        {d.decision && <Decision {...all} />}
        {d.deposits && <Deposits {...all} />}
        {d.bid && <Bid {...all} />}
        {d.results?.length > 0 && <Opening {...all} />}
        {d.award && <Award {...all} />}
      </div>
    </div>
  );
}
export function Schedules({ d, t, edition }) {
  return (
    <Card
      name="schedules"
      title={t("Schedules of rates")}
      icon={Scale}
      count={d.schedules.length}
    >
      {!d.schedules.length && (
        <None>{t("No schedule is chosen for this tender yet")}</None>
      )}
      <ul className="rateRows">
        {d.schedules.map((x) => (
          <Line
            key={x.id}
            title={x.name ?? ownRates(x, t)}
            open={edition && x.bookId ? () => edition(x.bookId) : null}
            small={[
              x.publisher && t(x.publisher),
              x.source && t(x.source),
              x.indexMilli &&
                t("Cost index") +
                  " " +
                  percent(x.indexMilli) +
                  (x.indexPlace ? " · " + x.indexPlace : ""),
              x.edition === "DRAFT" && t("Not released yet"),
            ]}
          >
            <Word tone={x.useAs === "PRICE" ? "good" : ""}>
              {t(x.useAs === "PRICE" ? "For the price" : "To compare")}
            </Word>
          </Line>
        ))}
      </ul>
    </Card>
  );
}
export function Quantities({ d, t, money, open }) {
  const { boq } = d;
  return (
    <Card
      name="boq"
      title={t("Bill of quantities")}
      icon={Calculator}
      count={boq.items}
      initial={open || boq.items > 0}
    >
      {!boq.items ? (
        <None>{t("The items are not entered yet")}</None>
      ) : (
        <>
          <ul className="rateRows">
            {boq.groups.map((g) => (
              <Line
                key={g.discipline}
                title={t(g.name)}
                small={[
                  t("{n} items", { n: g.items }),
                  g.book &&
                    g.book +
                      (g.indexMilli ? " × " + percent(g.indexMilli) : ""),
                ]}
              >
                <b className="num">{money(g.amountPaise)}</b>
              </Line>
            ))}
            {boq.amountPaise !== null && (
              <Line
                className="tdrSum"
                title={t("At the rates of the schedules")}
                small={[t("With the cost index")]}
              >
                <b className="num">{money(boq.amountPaise)}</b>
              </Line>
            )}
          </ul>
          {boq.canExport && (
            <div className="rateFoot">
              <a
                className="tdrFile"
                href={"/api/v1/bd/tenders/" + d.id + "/boq.xlsx"}
                download
              >
                <FileText size={16} aria-hidden="true" />
                {t("BOQ in Excel")}
              </a>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
export function Documents({ d, t, date, open }) {
  return (
    <Card
      name="documents"
      title={t("Documents")}
      icon={Files}
      count={d.documents.length}
      initial={open}
    >
      {!d.documents.length && <None>{t("No documents yet")}</None>}
      <ul className="rateRows">
        {d.documents.map((x) => (
          <Line
            key={x.id}
            title={x.title}
            small={[t(x.kindName) + " · " + date(x.datedOn)]}
          >
            {x.url ? (
              <a
                className="tdrFile"
                href={x.url}
                target="_blank"
                rel="noreferrer"
                aria-label={t("Open|action") + " " + x.title}
              >
                {t("Open|action")}
              </a>
            ) : (
              <Word tone="quiet">{t("Listed only")}</Word>
            )}
          </Line>
        ))}
      </ul>
    </Card>
  );
}
export function Credentials({ d, t, date, money, open }) {
  return (
    <Card
      name="credentials"
      title={t("Credentials")}
      icon={ClipboardCheck}
      count={d.credentials.length}
      initial={open}
    >
      {!d.credentials.length && <None>{t("No credentials yet")}</None>}
      <ul className="rateRows">
        {d.credentials.map((x) => (
          <Line
            key={x.id}
            title={x.title}
            small={[
              x.reference + (x.usedFor ? " · " + t(x.usedFor) : ""),
              x.expiresOn &&
                t("Valid until {date}", { date: date(x.expiresOn) }),
            ]}
          >
            {x.valuePaise !== null && (
              <b className="num">{money(x.valuePaise)}</b>
            )}
          </Line>
        ))}
      </ul>
    </Card>
  );
}
export function Origin({ d, t, money, paper, open }) {
  const { opportunity: o, lead } = d;
  return (
    <Card
      name="origin"
      title={t("Where it came from")}
      icon={Handshake}
      initial={open}
    >
      <ul className="rateRows">
        {lead && (
          <Line
            title={t("Lead") + " · " + lead.reference}
            small={[
              lead.title,
              t(leadSources[lead.source]) +
                (lead.score === null
                  ? ""
                  : " · " + t("Score") + " " + lead.score),
            ]}
          >
            <Word tone="good">
              {t(lead.state === "CONVERTED" ? "Taken up" : "Open|state")}
            </Word>
          </Line>
        )}
        <Line
          title={t("Opportunity") + " · " + o.reference}
          small={[
            o.title,
            t(opportunityStages[o.stage]) +
              " · " +
              money(o.valuePaise) +
              (o.chancePct === null ? "" : " · " + o.chancePct + " %"),
            waits(o, t),
          ]}
          open={() => paper(o)}
        >
          <StateWord state={o.state} t={t} />
        </Line>
      </ul>
    </Card>
  );
}
export function Eligibility({ d, t, money }) {
  return (
    <Card
      name="eligibility"
      title={t("What the NIT asks of us")}
      icon={ListChecks}
      count={d.eligibility.length}
    >
      <ul className="rateRows">
        {d.eligibility.map((e) => {
          const [word, tone] = met[e.met],
            w = e.worked;
          return (
            <Line
              key={e.code}
              data-check={e.code}
              title={t(e.name)}
              small={[
                e.why,
                e.ours,
                e.oursPaise !== null &&
                  t("Ours") +
                    " " +
                    money(e.oursPaise) +
                    " · " +
                    t("Needed") +
                    " " +
                    money(e.requiredPaise),
                w &&
                  money(w.turnoverPaise) +
                    " × " +
                    w.yearsMilli / 1000 +
                    " × " +
                    w.factorMilli / 1000 +
                    " − " +
                    money(w.balancePaise),
              ]}
            >
              <Word tone={tone}>{t(word)}</Word>
            </Line>
          );
        })}
      </ul>
    </Card>
  );
}
export function Decision({ d, t, paper, open }) {
  const x = d.decision;
  return (
    <Card name="decision" title={t("Go or no-go")} icon={Gavel} initial={open}>
      <ul className="rateRows">
        <Line
          title={x.reference + " · " + t(x.decision === "GO" ? "Go" : "No-go")}
          small={[
            x.reasons,
            x.risks && t("Risk") + ": " + x.risks,
            waits(x, t),
          ]}
          open={() => paper(x)}
        >
          <StateWord state={x.state} t={t} />
        </Line>
        {x.scores && (
          <Line
            title={t("{n} of 100", { n: x.score })}
            small={[
              Object.entries(x.scores)
                .map(([k, v]) => t(scoreWords[k]) + " " + v)
                .join(" · "),
              t("Go from {n}", { n: goLine }),
            ]}
          >
            <Word tone={x.advice === "GO" ? "good" : "bad"}>
              {t(x.advice === "GO" ? "Go" : "No-go")}
            </Word>
          </Line>
        )}
      </ul>
    </Card>
  );
}
/** @param {any} props */
export function Deposits({ d, t, date, money, paper, deposit = null, open }) {
  return (
    <Card
      name="deposits"
      title={t("EMD and tender fee")}
      icon={IndianRupee}
      count={d.deposits.length}
      initial={open}
    >
      {!d.deposits.length && <None>{t("No EMD or fee yet")}</None>}
      <ul className="rateRows">
        {d.deposits.map((x) => (
          <Line
            key={x.id}
            data-deposit={x.reference}
            title={x.reference + " · " + money(x.amountPaise)}
            small={[
              t(x.kind === "FEE" ? "Tender fee" : "EMD") +
                " · " +
                t(depositForms[x.form]) +
                " · " +
                x.payee,
              x.instrumentNo &&
                [x.instrumentNo, x.bank, date(x.issuedOn)]
                  .filter(Boolean)
                  .join(" · "),
              x.validTo && t("Valid until {date}", { date: date(x.validTo) }),
              x.refundDueOn &&
                t("Refund due from {date}", { date: date(x.refundDueOn) }),
              waits(x, t),
            ]}
            open={() => (deposit ?? paper)(x)}
          >
            <StateWord state={x.state} t={t} />
          </Line>
        ))}
      </ul>
    </Card>
  );
}
export function Bid({ d, t, moment, money, paper, estimate, open }) {
  const b = d.bid;
  return (
    <Card name="bid" title={t("Our bid")} icon={Send} initial={open}>
      <ul className="rateRows">
        <Line
          title={b.reference + " · " + money(b.quotePaise)}
          small={[
            b.submittedAt &&
              t("Submitted on {date}", { date: moment(b.submittedAt) }),
            b.receipt && t("Receipt|paper") + " " + b.receipt,
            waits(b, t),
          ]}
          open={b.state === "DRAFT" ? null : () => paper(b)}
        >
          <StateWord state={b.state} t={t} />
        </Line>
        {b.estimate && (
          <Line
            title={
              t("Estimate") +
              " · " +
              b.estimate.reference +
              " v" +
              b.estimate.revision
            }
            small={[money(b.estimatePaise)]}
            open={estimate}
          >
            <Word tone={b.estimate.state === "RELEASED" ? "good" : ""}>
              {t(
                b.estimate.state === "RELEASED"
                  ? "Approved"
                  : "Not approved yet",
              )}
            </Word>
          </Line>
        )}
        {Object.entries(bidChecks).map(([code, name]) => {
          const done = b.checklist.includes(code);
          return (
            <Line key={code} title={t(name)}>
              <Word tone={done ? "good" : "quiet"}>
                {t(done ? "Done" : "Not yet")}
              </Word>
            </Line>
          );
        })}
      </ul>
    </Card>
  );
}
export function Opening({ d, t, date, money, open }) {
  return (
    <Card
      name="results"
      title={t("Bids at the opening")}
      icon={Trophy}
      count={d.results.length}
      initial={open}
    >
      <ul className="rateRows">
        {d.results.map((r) => (
          <Line
            key={r.id}
            data-rank={r.rank ?? ""}
            title={
              (r.rank ? "L" + r.rank + " · " : "") +
              (r.ours ? "CLS Infra" : r.name)
            }
            small={[
              r.rank > 1 && t("{n} above L1", { n: percent(r.aboveMilli) }),
              r.ours && t("Our bid"),
              r.note,
            ]}
          >
            {r.technical === "PASSED" ? (
              <b className="num">{money(r.quotePaise)}</b>
            ) : (
              <Word tone="bad">
                {t(r.technical === "FAILED" ? "Not qualified" : "To check")}
              </Word>
            )}
          </Line>
        ))}
      </ul>
      {d.negotiations.map((n) => (
        <p className="rateNote" key={n.round}>
          <b>
            {t("Negotiation")} {n.round} · {date(n.heldOn)}
          </b>{" "}
          {n.note}
        </p>
      ))}
    </Card>
  );
}
export function Award({ d, t, date, money, paper, open }) {
  const a = d.award;
  return (
    <Card name="award" title={t("Award")} icon={Trophy} initial={open}>
      <ul className="rateRows">
        <Line
          title={a.reference + " · " + money(a.valuePaise)}
          small={[
            t("Letter of acceptance") + " " + a.loaNo + " · " + date(a.loaOn),
            a.acceptBy && t("Accept by {date}", { date: date(a.acceptBy) }),
            waits(a, t),
          ]}
          open={() => paper(a)}
        >
          <StateWord state={a.state} t={t} />
        </Line>
      </ul>
    </Card>
  );
}
function Past(props) {
  return (
    <div className="rateGrid">
      <div className="rateSide">
        <Stages {...props} />
        <MovedDates {...props} />
      </div>
      <div className="rateSide">
        <Corrigenda {...props} />
        <Queries {...props} />
      </div>
    </div>
  );
}
export function Stages({ d, t, date, moment }) {
  return (
    <Card
      name="stages"
      title={t("Stages")}
      icon={History}
      count={d.stages.length}
    >
      <ul className="rateRows">
        {d.stages.map((x) => (
          <Line
            key={x.id}
            title={
              (x.from ? t(stageWords[x.from]) + " → " : "") +
              t(stageWords[x.to])
            }
            small={[x.by + " · " + moment(x.at), x.reason]}
          />
        ))}
      </ul>
    </Card>
  );
}
export function MovedDates({ d, t, date, moment }) {
  return (
    <Card
      name="dates"
      title={t("Dates that moved")}
      icon={CalendarClock}
      count={d.dates.length}
    >
      {!d.dates.length && <None>{t("No date has moved")}</None>}
      <ul className="rateRows">
        {d.dates.map((x) => (
          <Line
            key={x.id}
            title={t(dateFields[x.field])}
            small={[moment(x.old) + " → " + moment(x.new), x.reason]}
          />
        ))}
      </ul>
    </Card>
  );
}
export function Corrigenda({ d, t, date, moment }) {
  return (
    <Card
      name="addenda"
      title={t("Corrigenda")}
      icon={FileText}
      count={d.addenda.length}
    >
      {!d.addenda.length && <None>{t("No corrigendum yet")}</None>}
      <ul className="rateRows">
        {d.addenda.map((x) => (
          <Line
            key={x.id}
            title={x.number + " · " + date(x.issuedOn)}
            small={[
              x.title,
              x.affects
                .map((k) => t(k === "DATES" ? "Dates" : "Documents"))
                .join(" · "),
              x.acknowledgedBy &&
                x.acknowledgedBy + " · " + date(x.acknowledgedAt),
            ]}
          >
            <Word tone={x.acknowledgedAt ? "good" : ""}>
              {t(x.acknowledgedAt ? "Seen by the team" : "To read")}
            </Word>
          </Line>
        ))}
      </ul>
    </Card>
  );
}
export function Queries({ d, t, date, moment }) {
  return (
    <Card
      name="queries"
      title={t("Pre-bid queries")}
      icon={MessageCircleQuestion}
      count={d.queries.length}
    >
      {!d.queries.length && <None>{t("No queries yet")}</None>}
      <ul className="rateRows">
        {d.queries.map((q) => (
          <Line
            key={q.id}
            title={"Q-" + q.number + (q.clause ? " · " + q.clause : "")}
            small={[
              q.question,
              q.answer && t("Answer") + ": " + q.answer,
              q.person +
                (q.askedOn ? " · " + date(q.askedOn) : "") +
                (q.answeredOn ? " → " + date(q.answeredOn) : ""),
            ]}
          >
            <Word
              tone={["ANSWERED", "CLOSED"].includes(q.state) ? "good" : ""}
            >
              {t(
                q.state === "DRAFT"
                  ? "Draft"
                  : q.state === "SENT"
                    ? "No reply yet"
                    : "Answered",
              )}
            </Word>
          </Line>
        ))}
      </ul>
    </Card>
  );
}
