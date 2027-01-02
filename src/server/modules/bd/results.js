import { can } from "../../platform/authz/index.js";
import { submissionFlag as flag } from "../../../shared/bd.js";
import { bidChecks } from "../../../shared/tenders.js";
import {
  awardChips,
  awardView,
  competitorView,
  submissionView,
} from "../../../shared/tenderMoney.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { states } from "../mdm/masters.js";
import { today } from "../updates/store.js";
import { bdScope, seesTender, tenderFilter } from "./access.js";
import { pages, paper, resultsOf } from "./tenderRead.js";
// What is read of the bids after they went out: the bids, the opening, the firms we met
// and the awards. Every list holds only the tenders that the person may see. The full
// pages of the bid and of the award come with ERP-370 and ERP-371.
const india = (column) => `date(${column},'+330 minutes')`;
const ofTender = "t.id AS tenderId,t.reference AS tender,t.name_of_work AS name,coalesce(p.name,t.client_name) AS client",
  client = "LEFT JOIN mdm_catalog p ON p.id=t.client_id";
// The record of a tender has a right of its own.
const opens = (a) => can(a, "bd.tender.view");
// ---------- our bids ----------
const bidSql = `FROM tdr_submissions b JOIN tdr_tenders t ON t.id=b.tender_id AND t.deleted_at IS NULL ${client} WHERE b.company_id=? AND b.deleted_at IS NULL`,
  bidColumns = `b.id,b.reference,b.state,b.quote_paise AS quotePaise,b.submitted_at AS submittedAt,b.portal_receipt AS receipt,b.checklist,t.submission_at AS closesAt,t.stage,${ofTender}`,
  bidRow = ({ checklist, ...r }) => ({ ...r, checked: JSON.parse(checklist).length, checks: Object.keys(bidChecks).length });
export function bidList(deps, a, q = {}) {
  const s = bdScope(deps, a, submissionView, flag),
    { page, size } = pages(q),
    mine = tenderFilter(a),
    args = [s.c, ...mine.args];
  return {
    rows: s.all(`SELECT ${bidColumns} ${bidSql} AND ${mine.sql} ORDER BY b.submitted_at IS NOT NULL,t.submission_at DESC,b.reference DESC LIMIT ? OFFSET ?`, ...args, size, (page - 1) * size).map(bidRow),
    page: { page, size, total: s.one(`SELECT count(*) AS n ${bidSql} AND ${mine.sql}`, ...args).n },
  };
}
export function bidRecord(deps, a, id) {
  const s = bdScope(deps, a, submissionView, flag),
    row = s.find("tdr_submissions", id);
  check(row && seesTender(s, a, row.tender_id), 404, "Bid not found");
  return {
    ...bidRow(s.one(`SELECT ${bidColumns} ${bidSql} AND b.id=?`, s.c, id)),
    ...paper(deps, a, "TDR_SUBMISSION", row),
    filedUnder: s.find("tdr_tenders", row.tender_id).filed_under,
    opensTender: opens(a),
  };
}
// ---------- the opening ----------
const openedSql = `FROM tdr_tenders t ${client} WHERE t.company_id=? AND t.deleted_at IS NULL AND EXISTS(SELECT 1 FROM tdr_bid_results r WHERE r.tender_id=t.id AND r.deleted_at IS NULL)`;
const ours = (rows) => {
  const own = rows.find((r) => r.ours);
  return {
    bidders: rows.length,
    rank: own?.rank ?? null,
    technical: own?.technical ?? null,
    quotePaise: own?.quotePaise ?? null,
    lowestPaise: rows.find((r) => r.rank === 1)?.quotePaise ?? null,
    aboveMilli: own?.aboveMilli ?? null,
  };
};
export function openingList(deps, a, q = {}) {
  const s = bdScope(deps, a, awardView, flag),
    { page, size } = pages(q),
    mine = tenderFilter(a),
    args = [s.c, ...mine.args],
    rows = s.all(`SELECT ${ofTender},t.stage,t.opening_at AS openedAt ${openedSql} AND ${mine.sql} ORDER BY t.opening_at DESC,t.reference DESC LIMIT ? OFFSET ?`, ...args, size, (page - 1) * size);
  return {
    rows: rows.map((r) => ({ ...r, ...ours(resultsOf(s, r.tenderId)) })),
    page: { page, size, total: s.one(`SELECT count(*) AS n ${openedSql} AND ${mine.sql}`, ...args).n },
  };
}
export function openingRecord(deps, a, id) {
  const s = bdScope(deps, a, awardView, flag),
    row = s.one(`SELECT ${ofTender},t.stage,t.opening_at AS openedAt ${openedSql} AND t.id=?`, s.c, id);
  check(row && seesTender(s, a, id), 404, "Tender not found");
  const bids = resultsOf(s, id);
  return { ...row, ...ours(bids), bids, opensTender: opens(a) };
}
// ---------- awards and losses ----------
// A won tender has a paper of its own. A loss stands on the tender, so its row carries the
// id of the tender.
const awardSql = (mine) => `SELECT * FROM (
  SELECT w.id,w.reference,CASE WHEN w.state='APPROVED' THEN 'WON' ELSE 'WAITING' END AS outcome,w.state,w.loa_no AS loaNo,w.loa_on AS loaOn,w.value_paise AS valuePaise,w.security_paise AS securityPaise,w.accept_by AS acceptBy,w.won_project AS project,NULL AS reason,w.loa_on AS day,${ofTender}
   FROM tdr_awards w JOIN tdr_tenders t ON t.id=w.tender_id AND t.deleted_at IS NULL ${client} WHERE w.company_id=? AND w.deleted_at IS NULL AND w.state NOT IN ('REJECTED','WITHDRAWN') AND ${mine.sql}
  UNION ALL
  SELECT t.id,t.reference,'LOST',t.state,NULL,NULL,(SELECT r.quote_paise FROM tdr_bid_results r WHERE r.tender_id=t.id AND r.rank=1 AND r.ours=0 AND r.deleted_at IS NULL LIMIT 1),NULL,NULL,NULL,t.lost_reason,
   (SELECT ${india("g.created_at")} FROM bd_stage_log g WHERE g.entity='TENDER' AND g.record_id=t.id AND g.to_stage='LOST' ORDER BY g.created_at DESC LIMIT 1),${ofTender}
   FROM tdr_tenders t ${client} WHERE t.company_id=? AND t.deleted_at IS NULL AND t.stage='LOST' AND ${mine.sql})`;
const winnerOf = (s, tender) =>
  s.one("SELECT c.name FROM tdr_bid_results r JOIN tdr_competitors c ON c.id=r.competitor_id WHERE r.company_id=? AND r.tender_id=? AND r.rank=1 AND r.deleted_at IS NULL LIMIT 1", s.c, tender)?.name ?? null;
const awardRow = (s) => (r) => ({
  ...r,
  awardedTo: r.outcome === "LOST" ? winnerOf(s, r.tenderId) : null,
  // Set up, to hand over, or nothing while the award is not accepted.
  handover: r.outcome === "WON" ? (r.project ? "SET_UP" : "TO_DO") : null,
});
const ofOutcome = { all: "1=1", won: "outcome='WON'", lost: "outcome='LOST'", waiting: "outcome='WAITING'" };
export function awardList(deps, a, q = {}) {
  const s = bdScope(deps, a, awardView, flag),
    { page, size } = pages(q),
    mine = tenderFilter(a),
    chip = q.chip || "all",
    args = [s.c, ...mine.args, s.c, ...mine.args];
  check(Object.hasOwn(awardChips, chip), 422, "Choose a list");
  const counts = s.one(
    `SELECT ${Object.entries(ofOutcome)
      .map(([k, where]) => `count(*) FILTER(WHERE ${where}) AS "${k}"`)
      .join()} FROM (${awardSql(mine)})`,
    ...args,
  );
  return {
    counts,
    rows: s.all(`${awardSql(mine)} WHERE ${ofOutcome[chip]} ORDER BY outcome<>'WAITING',day DESC,reference DESC LIMIT ? OFFSET ?`, ...args, size, (page - 1) * size).map(awardRow(s)),
    page: { page, size, total: counts[chip] },
  };
}
export function awardRecord(deps, a, id) {
  const s = bdScope(deps, a, awardView, flag),
    mine = tenderFilter(a),
    row = s.one(`${awardSql(mine)} WHERE id=?`, s.c, ...mine.args, s.c, ...mine.args, id);
  check(row, 404, "Award not found");
  const award = row.outcome === "LOST" ? null : s.find("tdr_awards", id);
  return {
    ...awardRow(s)(row),
    ...(award && paper(deps, a, "TDR_AWARD", award)),
    filedUnder: s.find("tdr_tenders", row.tenderId).filed_under,
    opensTender: opens(a),
  };
}
// ---------- the firms we meet ----------
const region = "coalesce(nullif(t.region,''),t.state_code)";
// Every bid of another firm in a tender that was opened, with our own bid beside it.
function met(deps, a, q) {
  const s = bdScope(deps, a, competitorView, flag),
    mine = tenderFilter(a),
    where = [],
    args = [s.c, ...mine.args];
  for (const [value, sql] of [
    [q.sector, "o.sector=?"],
    [q.region, region + "=?"],
    [q.from, india("t.opening_at") + ">=?"],
    [q.to, india("t.opening_at") + "<=?"],
  ])
    if (value) {
      where.push(sql);
      args.push(String(value));
    }
  check([q.from, q.to].every((d) => !d || date(d)) && (!q.from || !q.to || q.from <= q.to), 422, "Check the dates");
  const source = `FROM tdr_bid_results r JOIN tdr_competitors c ON c.id=r.competitor_id JOIN tdr_tenders t ON t.id=r.tender_id AND t.deleted_at IS NULL
      LEFT JOIN bd_opportunities o ON o.id=t.opportunity_id ${client}
      WHERE r.company_id=? AND r.ours=0 AND r.deleted_at IS NULL AND ${mine.sql}`;
  return { s, mine, source, where: where.map((w) => " AND " + w).join(""), args };
}
const metRow = `c.id,c.name AS firm,r.rank,r.technical,r.quote_paise AS quotePaise,t.stage,t.opening_at AS openedAt,o.sector,${region} AS region,${ofTender},
  (SELECT min(x.quote_paise) FROM tdr_bid_results x WHERE x.tender_id=t.id AND x.rank=1 AND x.deleted_at IS NULL) AS lowest,
  (SELECT x.rank FROM tdr_bid_results x WHERE x.tender_id=t.id AND x.ours=1 AND x.deleted_at IS NULL) AS ourRank`;
const above = (r) => (r.rank && r.lowest ? Math.round(((r.quotePaise - r.lowest) * 100000) / r.lowest) : null);
// The lowest bidder of a tender that we lost took the work.
const won = (r) => r.stage === "LOST" && r.rank === 1;
const figures = (rows) => {
  const gaps = rows.map(above).filter((x) => x !== null);
  return {
    met: rows.length,
    wins: rows.filter(won).length,
    ourWins: rows.filter((r) => r.stage === "WON").length,
    averageMilli: gaps.length ? Math.round(gaps.reduce((n, x) => n + x, 0) / gaps.length) : null,
  };
};
export function competitorList(deps, a, q = {}) {
  const { s, mine, source, where, args } = met(deps, a, q),
    { page, size } = pages(q),
    firms = Map.groupBy(s.all(`SELECT ${metRow} ${source}${where} ORDER BY t.opening_at DESC`, ...args), (r) => r.id),
    rows = [...firms.values()]
      .map((list) => ({ id: list[0].id, name: list[0].firm, lastMetAt: list[0].openedAt, ...figures(list) }))
      .sort((x, y) => y.met - x.met || y.wins - x.wins || x.name.localeCompare(y.name)),
    offered = (sql) => s.all(`SELECT DISTINCT ${sql} AS v ${source} AND ${sql} IS NOT NULL ORDER BY 1`, s.c, ...mine.args).map((r) => r.v),
    names = new Map(states(s).map((x) => [x.code, x.name]));
  return {
    today: today(deps),
    sectors: offered("o.sector"),
    regions: offered(region).map((code) => ({ code, name: names.get(code) ?? code })),
    rows: rows.slice((page - 1) * size, page * size),
    page: { page, size, total: rows.length },
  };
}
export function competitorRecord(deps, a, id, q = {}) {
  const { s, source, where, args } = met(deps, a, q),
    rows = s.all(`SELECT ${metRow} ${source}${where} AND c.id=? ORDER BY t.opening_at DESC,t.reference DESC`, ...args, id);
  check(rows.length, 404, "Competitor not found");
  return {
    id,
    name: rows[0].firm,
    ...figures(rows),
    opensTender: opens(a),
    bids: rows.map((r) => ({
      tenderId: r.tenderId,
      tender: r.tender,
      name: r.name,
      client: r.client,
      openedAt: r.openedAt,
      stage: r.stage,
      rank: r.rank,
      ourRank: r.ourRank,
      quotePaise: r.quotePaise,
      aboveMilli: above(r),
      won: won(r),
    })),
  };
}
export const routes = [
  ["get", "/bd/submissions", submissionView, (d, a, r) => bidList(d, a, r.query)],
  ["get", "/bd/submissions/:id", submissionView, (d, a, r) => bidRecord(d, a, r.params.id)],
  ["get", "/bd/bid-results", awardView, (d, a, r) => openingList(d, a, r.query)],
  ["get", "/bd/bid-results/:id", awardView, (d, a, r) => openingRecord(d, a, r.params.id)],
  ["get", "/bd/competitors", competitorView, (d, a, r) => competitorList(d, a, r.query)],
  ["get", "/bd/competitors/:id", competitorView, (d, a, r) => competitorRecord(d, a, r.params.id, r.query)],
  ["get", "/bd/awards", awardView, (d, a, r) => awardList(d, a, r.query)],
  ["get", "/bd/awards/:id", awardView, (d, a, r) => awardRecord(d, a, r.params.id)],
];
