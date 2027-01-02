import { FileText, Gavel, Send, Trophy, Users } from "lucide-react";
import { stageWords, tenderPath } from "../../../../shared/tenders";
import {
  awardChips,
  awardPath,
  awardsPath,
  competitorsPath,
  outcomeWords,
  resultsPath,
  submissionPath,
  technicalWords,
} from "../../../../shared/tenderMoney";
import { useServerData } from "../../../platform/shell/useNavigation";
import { DeskTabs } from "../../../platform/workdesk/DeskParts";
import { PageHeader } from "../../../platform/workdesk/PageHeader";
import { Card, Facts, StageWord, StateWord, Word } from "../tenderParts";
import { Pages, useDesk, Wait } from "./desk";
import { Entries, Entry } from "./parts";
// What happens after the bid: the bids that went out, their opening, the firms that we meet
// and the awards. The full pages of the bid and of the award come with ERP-370 and ERP-371.
const percent = (milli) => (milli === null || milli === undefined ? "—" : (milli / 1000).toFixed(2) + " %");
const place = (rank) => (rank ? "L" + rank : "—");
/** The way a list and a record of this file are read.
 *  @param {any} props @param {string} path @param {any} query */
function useRead({ actor, route, go, scope }, path, query = {}) {
  const words = useDesk({ actor, go, scope }),
    { page = "1" } = route.listParams,
    record = route.id ? "/" + encodeURIComponent(route.id) : "",
    { data, error } = useServerData(true, path + record, "", record ? query : { ...query, page, size: "25" }, "", true);
  return { ...words, data, error, turn: (params = {}) => (n) => go(route.path, "All", "", scope, { ...params, ...(n > 1 && { page: String(n) }) }) };
}
/** @param {any} props */
const Page = ({ title, glyph, back, parent = "Tenders", status = null, data, error, t, go, scope, children }) => (
  <div className="ratePage tdrPage">
    <PageHeader t={t} title={title} glyph={glyph} parent={t(parent)} back={() => go(back ?? "/tenders", "All", "", scope)} status={status} />
    {data ? children : <Wait error={error} t={t} />}
  </div>
);
const Doors = ({ d, t, go, scope, hasPath }) => (
  <div className="rateFoot tdrActs">
    {d.type && d.state !== "DRAFT" && (
      <button type="button" className="rateAdd" onClick={() => go("/work/approvals", "All", d.id, d.filedUnder, { q: d.type })}>
        {t("Open the approval")}
      </button>
    )}
    {d.opensTender && hasPath(tenderPath) && (
      <button type="button" className="rateAdd" onClick={() => go(tenderPath, "All", d.tenderId, scope, { q: "related" })}>
        {t("Open the tender")}
      </button>
    )}
  </div>
);
// ---------- our bids ----------
export function Submissions(props) {
  const { route, go, scope } = props,
    { t, moment, money, data: d, error, turn } = useRead(props, "bd/submissions"),
    bidFacts = (b) => [
      [t("Our bid"), money(b.quotePaise)],
      [t("Bids close"), moment(b.closesAt)],
      [t("Checklist"), t("{n} of {all}", { n: b.checked, all: b.checks })],
      [t("Submitted"), b.submittedAt ? moment(b.submittedAt) : t("Not submitted yet")],
    ],
    page = { ...props, t, data: d, error, glyph: <Send /> };
  if (route.id)
    return (
      <Page {...page} title={d?.reference ?? t("Bid submission")} parent="Bid submission" back={submissionPath} status={d && <StateWord state={d.state} t={t} />}>
        {d && (
          <Card name="bid" title={t("Record details")} icon={FileText}>
            <p className="tdrWork">{d.name}</p>
            <Facts rows={[[t("Tender"), d.tender], [t("Client"), d.client], ...bidFacts(d), [t("Receipt|paper"), d.receipt]]} />
            <Doors {...props} {...{ d, t }} />
          </Card>
        )}
      </Page>
    );
  return (
    <Page {...page} title={t("Bid submission")}>
      {d && (
        <>
          <Entries empty={t("No bid here")}>
            {d.rows.map((b) => (
              <Entry key={b.id} id={b.reference} number={b.reference} more={b.tender} name={b.name} small={b.client} end={<StateWord state={b.state} t={t} />} facts={bidFacts(b)} open={() => go(submissionPath, "All", b.id, scope)} />
            ))}
          </Entries>
          <Pages page={d.page} turn={turn()} t={t} />
        </>
      )}
    </Page>
  );
}
// ---------- the opening ----------
export function BidResults(props) {
  const { route, go, scope } = props,
    { t, moment, money, data: d, error, turn } = useRead(props, "bd/bid-results"),
    openingFacts = (r) => [
      [t("Bids open"), moment(r.openedAt)],
      [t("Bidders"), r.bidders],
      [t("Our bid"), money(r.quotePaise)],
      [t("Lowest bid"), money(r.lowestPaise)],
      [t("Above the lowest"), r.rank ? percent(r.aboveMilli) : null],
    ],
    page = { ...props, t, data: d, error, glyph: <Gavel /> };
  if (route.id)
    return (
      <Page {...page} title={d?.tender ?? t("Bid opening results")} parent="Bid opening results" back={resultsPath} status={d && <StageWord stage={d.stage} t={t} />}>
        {d && (
          <>
            <Card name="opening" title={t("Record details")} icon={FileText}>
              <p className="tdrWork">{d.name}</p>
              <Facts rows={[[t("Client"), d.client], [t("Our place"), place(d.rank)], ...openingFacts(d)]} />
              <Doors {...props} {...{ d, t }} />
            </Card>
            <Entries empty="">
              {d.bids.map((b) => (
                <Entry
                  key={b.id}
                  id={b.ours ? "ours" : b.name}
                  number={place(b.rank)}
                  more={b.ours ? t("Our bid") : b.name}
                  end={<Word tone={b.technical === "FAILED" ? "bad" : b.technical === "PASSED" ? "good" : ""}>{t(technicalWords[b.technical])}</Word>}
                  facts={[
                    [t("Amount"), money(b.quotePaise)],
                    [t("Above the lowest"), b.rank ? percent(b.aboveMilli) : null],
                    [t("Note"), b.note],
                  ]}
                />
              ))}
            </Entries>
          </>
        )}
      </Page>
    );
  return (
    <Page {...page} title={t("Bid opening results")}>
      {d && (
        <>
          <Entries empty={t("No bids are opened yet")}>
            {d.rows.map((r) => (
              <Entry
                key={r.tenderId}
                id={r.tender}
                number={r.tender}
                more={place(r.rank)}
                name={r.name}
                small={r.client}
                end={<StageWord stage={r.stage} t={t} />}
                facts={openingFacts(r)}
                open={() => go(resultsPath, "All", r.tenderId, scope)}
              />
            ))}
          </Entries>
          <Pages page={d.page} turn={turn()} t={t} />
        </>
      )}
    </Page>
  );
}
// ---------- awards and losses ----------
const outcomeTone = { WON: "good", LOST: "bad" };
const Outcome = ({ r, t }) => <Word tone={outcomeTone[r.outcome]}>{t(outcomeWords[r.outcome])}</Word>;
const awardFacts = (r, { t, date, money }) => [
  r.loaNo && [t("Letter of acceptance"), [r.loaNo, date(r.loaOn)].join(" · ")],
  [t(r.outcome === "LOST" ? "Lowest bid" : "Value of the award"), money(r.valuePaise)],
  r.awardedTo && [t("Lowest bidder"), r.awardedTo],
  r.reason && [t("Why we lost"), t(r.reason)],
  r.handover && [t("Project"), r.handover === "SET_UP" ? t("Set up") + " · " + r.project : t("To hand over")],
];
export function Awards(props) {
  const { route, go, scope } = props,
    { status } = route.listParams,
    chip = Object.hasOwn(awardChips, status) ? status : "all",
    { t, date, money, data: d, error, turn } = useRead(props, "bd/awards", { chip }),
    keep = chip === "all" ? {} : { status: chip };
  return (
    <Page {...props} {...{ t, data: d, error }} title={t("Awards and losses")} glyph={<Trophy />}>
      {d && (
        <>
          <DeskTabs label={t("Awards and losses")}>
            {Object.entries(awardChips).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={chip === key} onClick={() => go(awardsPath, "All", "", scope, key === "all" ? {} : { status: key })}>
                {t(label)}
                <span className="tdrCount">{d.counts[key]}</span>
              </button>
            ))}
          </DeskTabs>
          <Entries empty={t("No award here")}>
            {d.rows.map((r) => (
              <Entry
                key={r.id}
                id={r.reference}
                number={r.reference}
                more={r.reference === r.tender ? "" : r.tender}
                name={r.name}
                small={r.client}
                end={
                  <>
                    <Outcome r={r} t={t} />
                    {r.outcome === "WAITING" && <StateWord state={r.state} t={t} />}
                  </>
                }
                facts={awardFacts(r, { t, date, money })}
                open={() => go(awardPath, "All", r.id, scope)}
              />
            ))}
          </Entries>
          <Pages page={d.page} turn={turn(keep)} t={t} />
        </>
      )}
    </Page>
  );
}
export function Award(props) {
  const { t, date, money, data, error } = useRead(props, "bd/awards"),
    d = props.route.id ? data : null;
  return (
    <Page
      {...props}
      {...{ t, data: d }}
      error={props.route.id ? error : { state: "missing" }}
      title={d?.reference ?? t("Award or loss")}
      glyph={<Trophy />}
      parent="Awards and losses"
      back={awardsPath}
      status={d && <Outcome r={d} t={t} />}
    >
      {d && (
        <Card name="award" title={t("Record details")} icon={FileText}>
          <p className="tdrWork">{d.name}</p>
          <Facts
            rows={[
              [t("Tender"), d.tender],
              [t("Client"), d.client],
              ...awardFacts(d, { t, date, money }),
              [t("Security deposit"), money(d.securityPaise)],
              d.acceptBy && [t("Accept until"), date(d.acceptBy)],
              d.waiting && [t("Approval"), t(d.waiting.step), d.waiting.names.join(", ")],
            ]}
          />
          <Doors {...props} {...{ d, t }} />
        </Card>
      )}
    </Page>
  );
}
// ---------- the firms we meet ----------
export function Competitors(props) {
  const { route, go, scope } = props,
    { category: sector = "", by: region = "", from = "", to = "" } = route.listParams,
    { t, date, moment, money, data: d, error, turn } = useRead(props, "bd/competitors", Object.fromEntries(Object.entries({ sector, region, from, to }).filter(([, v]) => v))),
    now = Object.fromEntries(Object.entries({ category: sector, by: region, from, to }).filter(([, v]) => v)),
    show = (part) => go(competitorsPath, "All", "", scope, Object.fromEntries(Object.entries({ ...now, ...part }).filter(([, v]) => v))),
    firmFacts = (r) => [
      [t("Tenders we both bid for"), r.met],
      [t("They were lowest and we lost"), r.wins],
      [t("We won"), r.ourWins],
      [t("Above the lowest on average"), percent(r.averageMilli)],
    ],
    page = { ...props, t, data: d, error, glyph: <Users /> };
  if (route.id)
    return (
      <Page {...page} title={d?.name ?? t("Competitor")} parent="Competitors" back={competitorsPath}>
        {d && (
          <>
            <Card name="firm" title={t("Record details")} icon={FileText}>
              <Facts rows={firmFacts(d)} />
            </Card>
            <Entries empty="">
              {d.bids.map((b) => (
                <Entry
                  key={b.tenderId}
                  id={b.tender}
                  number={b.tender}
                  more={place(b.rank)}
                  name={b.name}
                  small={b.client}
                  end={<Word tone={b.stage === "WON" ? "good" : b.stage === "LOST" ? "bad" : ""}>{t(stageWords[b.stage])}</Word>}
                  facts={[
                    [t("Bids open"), moment(b.openedAt)],
                    [t("Amount"), money(b.quotePaise)],
                    [t("Above the lowest"), b.rank ? percent(b.aboveMilli) : t("Did not qualify")],
                    [t("Our place"), place(b.ourRank)],
                  ]}
                  open={d.opensTender && props.hasPath(tenderPath) ? () => go(tenderPath, "All", b.tenderId, scope, { q: "related" }) : null}
                />
              ))}
            </Entries>
          </>
        )}
      </Page>
    );
  return (
    <Page {...page} title={t("Competitors")}>
      {d && (
        <>
          <section className="rateCard tdrFilters">
            <label>
              {t("Sector")}
              <select value={sector} onChange={(e) => show({ category: e.target.value })}>
                <option value="">{t("All")}</option>
                {d.sectors.map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Region")}
              <select value={region} onChange={(e) => show({ by: e.target.value })}>
                <option value="">{t("All")}</option>
                {d.regions.map((x) => (
                  <option key={x.code} value={x.code}>
                    {t(x.name)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("From")}
              <input type="date" value={from} max={to || undefined} onChange={(e) => show({ from: e.target.value })} />
            </label>
            <label>
              {t("To")}
              <input type="date" value={to} min={from || undefined} onChange={(e) => show({ to: e.target.value })} />
            </label>
          </section>
          <Entries empty={t("No competitor in this choice")}>
            {d.rows.map((r) => (
              <Entry key={r.id} id={r.name} number={r.name} end={<small>{t("Last met on {date}", { date: date(r.lastMetAt) })}</small>} facts={firmFacts(r)} open={() => go(competitorsPath, "All", r.id, scope, now)} />
            ))}
          </Entries>
          <Pages page={d.page} turn={turn(now)} t={t} />
        </>
      )}
    </Page>
  );
}
