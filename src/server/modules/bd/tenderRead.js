import { can } from "../../platform/authz/index.js";
import {
  crmFlag,
  submissionFlag,
  tenderFlag as flag,
  tenderView as view,
} from "../../../shared/bd.js";
import {
  documentKinds,
  liveStages,
  stageMoves,
  tenderCreate,
} from "../../../shared/tenders.js";
import { toWorkbook } from "../../../client/platform/print/toXlsx.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { files } from "../core/files/service.js";
import { disciplines } from "../mdm/masters.js";
import { instant, today } from "../updates/store.js";
import { bdScope, openTender, tenderFilter } from "./access.js";
import { clientName } from "./fields.js";
import { maskNumber } from "./papers.js";
import { adviceOf } from "./decisions.js";
import { chipCounts, chipSql, readinessOf, registerExtras, sortSql } from "./tenderDesk.js";
// Everything that is read of the tenders. A list and a record hold only what the
// person may see: the decision, the money, the bid and the award have rights of
// their own.
// A right counts while the pages of its part are switched on.
const partOf = {
  "bd.lead.view": crmFlag,
  "bd.opportunity.view": crmFlag,
  "bd.emd.view": submissionFlag,
  "bd.submission.view": submissionFlag,
  "bd.award.view": submissionFlag,
};
export const sees = (deps, a, right) =>
  can(a, right) &&
  isEnabled(deps.db, partOf[right] ?? flag, deps.config.mode, a.companyId);
const parsed = (v) => (v ? JSON.parse(v) : null);
export const pages = (q) => {
  const page = Number(q.page ?? 1),
    size = Number(q.size ?? 50);
  check(
    Number.isSafeInteger(page) &&
      page > 0 &&
      Number.isSafeInteger(size) &&
      size > 0 &&
      size <= 100,
    422,
    "Invalid page",
  );
  return { page, size };
};
// "No bid" is a tender that was cancelled by a no-go.
export const noBid = (t) =>
  `EXISTS(SELECT 1 FROM tdr_bid_decisions d WHERE d.tender_id=${t}.id AND d.decision='NO_GO' AND d.state='APPROVED' AND d.deleted_at IS NULL)`;
// A tender whose own approval was refused or taken back is not live any more.
export const ended = `(t.stage NOT IN (${liveStages.map((x) => "'" + x + "'").join()}) OR t.state IN ('REJECTED','WITHDRAWN'))`;
const groups = { live: "NOT " + ended, closed: ended };
export function tenderList(deps, a, q = {}) {
  const s = bdScope(deps, a, view, flag),
    { page, size } = pages(q),
    mine = tenderFilter(a),
    where = ["t.company_id=?", "t.deleted_at IS NULL", mine.sql],
    args = [s.c, ...mine.args];
  if (q.group) {
    check(Object.hasOwn(groups, q.group), 422, "Choose live or closed");
    where.push(groups[q.group]);
  }
  if (q.stage) {
    check(Object.hasOwn(stageMoves, q.stage), 422, "Choose the stage");
    where.push("t.stage=?");
    args.push(q.stage);
  }
  if (q.chip) where.push(chipSql(q.chip, deps));
  const term = String(q.q ?? "")
    .trim()
    .toLowerCase();
  if (term) {
    check(term.length <= 100, 422, "Shorten the search");
    where.push(
      "instr(lower(t.reference||' '||coalesce(t.nit_no,'')||' '||t.name_of_work||' '||coalesce(t.client_name,p.name,'')),?)>0",
    );
    args.push(term);
  }
  const from = `FROM tdr_tenders t JOIN iam_users u ON u.id=t.owner_id LEFT JOIN mdm_catalog p ON p.id=t.client_id WHERE ${where.join(" AND ")}`,
    { total } = s.one("SELECT count(*) AS total " + from, ...args),
    rows = s.all(
      `SELECT t.*,u.name AS owner,p.name AS partner,${noBid("t")} AS noBid ${from}
       ORDER BY ${sortSql(q.sort, groups.closed)} LIMIT ? OFFSET ?`,
      ...args,
      size,
      (page - 1) * size,
    );
  const extras = registerExtras(deps, a, s, rows);
  return {
    today: today(deps),
    now: instant(deps),
    // The same people and the same search words, for each chip.
    ...(q.counts && { chips: chipCounts(deps, a, s, term) }),
    canCreate: can(a, tenderCreate),
    rows: rows.map((r) => ({
      ...extras(r),
      id: r.id,
      reference: r.reference,
      name: r.name_of_work,
      client: r.partner ?? r.client_name,
      owner: r.owner,
      stage: r.noBid ? "NO_BID" : r.stage,
      state: r.state,
      estimatedPaise: r.estimated_paise,
      submissionAt: r.submission_at,
    })),
    page: { page, size, total },
  };
}
const label = (book) => book.code + " " + book.year;
// The BOQ by discipline, at the rates of the schedules and the index of the NIT.
// A discipline may take its rates from two books, each with its own index. An
// item whose rate stands in its analysis has no price here.
function boqTotals(s, id) {
  const names = new Map(disciplines(s).map((d) => [d.code, d.name])),
    parts = s.all(
      `SELECT q.discipline,count(*) AS items,sum(CASE WHEN i.rate_paise>0 THEN 0 ELSE 1 END) AS unpriced,
        sum((q.quantity_milli*i.rate_paise+500)/1000) AS base,
        max(x.index_milli) AS indexMilli,b.code||' '||b.year_label AS book
       FROM tdr_boq_items q LEFT JOIN ra_sor_items i ON i.id=q.sor_item_id LEFT JOIN ra_sor_books b ON b.id=i.book_id
       LEFT JOIN tdr_schedules x ON x.tender_id=q.tender_id AND x.book_id=b.id AND x.use_as='PRICE' AND x.deleted_at IS NULL
       WHERE q.company_id=? AND q.tender_id=? AND q.deleted_at IS NULL GROUP BY q.discipline,b.id ORDER BY min(q.position)`,
      s.c,
      id,
    );
  return [...Map.groupBy(parts, (r) => r.discipline)].map(
    ([discipline, list]) => {
      const from = list.filter((r) => r.book),
        priced = list.filter((r) => r.items > r.unpriced),
        indexes = new Set(from.map((r) => r.indexMilli)),
        sum = (key) => list.reduce((n, r) => n + r[key], 0);
      return {
        discipline,
        name: names.get(discipline) ?? discipline,
        items: sum("items"),
        unpriced: sum("unpriced"),
        book: from.map((r) => r.book).join(", ") || null,
        indexMilli: indexes.size === 1 ? [...indexes][0] : null,
        amountPaise: priced.length
          ? priced.reduce(
              (n, r) =>
                n + Math.round((r.base * (r.indexMilli ?? 100000)) / 100000),
              0,
            )
          : null,
      };
    },
  );
}
const boqLines = `SELECT q.*,nullif(i.rate_paise,0) AS rate,b.code||' '||b.year_label AS book FROM tdr_boq_items q
  LEFT JOIN ra_sor_items i ON i.id=q.sor_item_id LEFT JOIN ra_sor_books b ON b.id=i.book_id
  WHERE q.company_id=? AND q.tender_id=? AND q.deleted_at IS NULL ORDER BY q.position`;
export function boqPage(deps, a, id, q = {}) {
  const { s, tender } = openTender(deps, a, id),
    { page, size } = pages(q),
    { total } = s.one(
      "SELECT count(*) AS total FROM tdr_boq_items WHERE company_id=? AND tender_id=? AND deleted_at IS NULL",
      s.c,
      tender.id,
    );
  return {
    rows: s
      .all(
        boqLines + " LIMIT ? OFFSET ?",
        s.c,
        tender.id,
        size,
        (page - 1) * size,
      )
      .map((r) => ({
        position: r.position,
        discipline: r.discipline,
        part: r.part,
        code: r.code,
        description: r.description,
        unit: r.unit,
        quantityMilli: r.quantity_milli,
        ratePaise: r.rate,
        book: r.book,
      })),
    page: { page, size, total },
  };
}
export function boqWorkbook(deps, a, id) {
  const { s, tender } = openTender(deps, a, id, "bd.tender.export"),
    lines = s.all(boqLines, s.c, tender.id);
  check(lines.length, 404, "The tender has no BOQ yet");
  const columns = [
    ["No."],
    ["Part of the work"],
    ["Item"],
    ["Description"],
    ["Unit"],
    ["Quantity"],
    ["Schedule rate", "money"],
    ["Schedule"],
  ].map(([name, type]) => ({ label: name, type: type ?? "" }));
  const sheets = disciplines(s)
    .map((d) => ({
      name: d.code,
      columns,
      rows: lines
        .filter((l) => l.discipline === d.code)
        .map((l) => [
          l.position,
          l.part,
          l.code,
          l.description,
          l.unit,
          l.quantity_milli / 1000,
          l.rate === null ? "" : l.rate / 100,
          l.book ?? "",
        ]),
    }))
    .filter((x) => x.rows.length);
  return {
    fileName: tender.reference + "-BOQ.xlsx",
    bytes: Buffer.concat(toWorkbook(sheets).map((x) => Buffer.from(x))),
  };
}
// With whom a paper waits now, as the approval engine knows it.
function waiting(deps, a, type, row) {
  if (row?.state !== "SUBMITTED") return null;
  try {
    const { waitingWith } = workflow(deps).protocol(a, {
      docType: type,
      docId: row.id,
    });
    return waitingWith
      ? {
          step: waitingWith.step,
          names: waitingWith.names,
          since: waitingWith.since,
        }
      : null;
  } catch (e) {
    if ([403, 404].includes(e.status)) return null;
    throw e;
  }
}
export const paper = (deps, a, type, r) => ({
  id: r.id,
  type,
  reference: r.reference,
  state: r.state,
  waiting: waiting(deps, a, type, r),
});
// The links of the files, for a person who may open them.
function downloads(deps, a, id) {
  try {
    return new Map(
      files(deps)
        .listFiles(a, "tdr_tenders", id)
        .map((f) => [f.id, f.downloadUrl]),
    );
  } catch (e) {
    if ([403, 404].includes(e.status)) return new Map();
    throw e;
  }
}
const percentAbove = (quote, lowest) =>
  Math.round(((quote - lowest) * 100000) / lowest);
export function tenderRecord(deps, a, id) {
  const { s, tender: t } = openTender(deps, a, id),
    of = (table, order = "created_at", more = "") =>
      s.all(
        `SELECT * FROM ${table} WHERE company_id=? AND tender_id=? AND deleted_at IS NULL ${more} ORDER BY ${order}`,
        s.c,
        t.id,
      ),
    people = new Map(
      s
        .all(
          `SELECT id,name FROM iam_users WHERE company_id=? AND id IN (
             SELECT owner_id FROM tdr_tenders WHERE id=? UNION SELECT user_id FROM tdr_team WHERE tender_id=? UNION
             SELECT assignee_id FROM tdr_team_tasks WHERE tender_id=? UNION SELECT acknowledged_by FROM tdr_addenda WHERE tender_id=? UNION
             SELECT created_by FROM tdr_queries WHERE tender_id=? UNION SELECT created_by FROM bd_stage_log WHERE record_id=?)`,
          s.c,
          ...Array(6).fill(t.id),
        )
        .map((u) => [u.id, u.name]),
    ),
    who = (x) => people.get(x) ?? null,
    links = downloads(deps, a, t.id),
    boq = boqTotals(s, t.id);
  const decision =
      can(a, "bd.bid_decision.view") && of("tdr_bid_decisions").at(-1),
    bid = sees(deps, a, "bd.submission.view") && of("tdr_submissions").at(-1),
    award = sees(deps, a, "bd.award.view") && of("tdr_awards").at(-1),
    opportunity =
      t.opportunity_id && sees(deps, a, "bd.opportunity.view")
        ? s.find("bd_opportunities", t.opportunity_id)
        : null,
    lead =
      opportunity?.lead_id && sees(deps, a, "bd.lead.view")
        ? s.find("bd_leads", opportunity.lead_id)
        : null,
    // The estimate and its figure belong to Estimates, with a right of their own.
    linked = bid?.estimate_id ? s.find("est_documents", bid.estimate_id) : null,
    estimate =
      linked && can(a, "est.estimate.cost", { projectId: linked.project_id })
        ? linked
        : null;
  const record = {
    id: t.id,
    reference: t.reference,
    today: today(deps),
    now: instant(deps),
    region: t.region,
    place: t.place_code,
    capacityNeededPaise: t.capacity_needed_paise,
    requirements: t.requirements_status,
    costing: t.costing_id ? "APPROVED" : "NONE",
    filedUnder: t.filed_under,
    name: t.name_of_work,
    client: clientName(s, t),
    nitNo: t.nit_no,
    portal: t.portal,
    bidType: t.bid_type,
    periodMonths: t.period_months,
    location: t.location,
    estimatedPaise: t.estimated_paise,
    emdPaise: t.emd_paise,
    feePaise: t.fee_paise,
    publishedOn: t.published_on,
    prebidAt: t.prebid_at,
    submissionAt: t.submission_at,
    openingAt: t.opening_at,
    owner: who(t.owner_id),
    stage: s.one(
      `SELECT ${noBid("t")} AS n FROM tdr_tenders t WHERE t.id=?`,
      t.id,
    ).n
      ? "NO_BID"
      : t.stage,
    lostReason: t.lost_reason,
    paper: paper(deps, a, "TDR_TENDER", t),
    team: of("tdr_team").map((m) => ({ name: who(m.user_id), duty: m.duty })),
    tasks: of("tdr_team_tasks", "due_at,created_at").map((k) => ({
      id: k.id,
      title: k.title,
      area: k.area,
      person: who(k.assignee_id),
      dueOn: k.due_at,
      doneAt: k.done_at,
      mine: k.assignee_id === a.userId,
    })),
    eligibility: of("tdr_eligibility", "position").map((e) => ({
      code: e.code,
      name: e.criterion,
      requirement: e.requirement,
      requiredPaise: e.required_paise,
      ours: e.ours,
      oursPaise: e.ours_paise,
      met: e.waived_reason ? "WAIVED" : e.met,
      why: e.waived_reason,
      worked: parsed(e.inputs),
    })),
    addenda: of("tdr_addenda", "issued_on,number").map((x) => ({
      id: x.id,
      number: x.number,
      issuedOn: x.issued_on,
      title: x.title,
      affects: parsed(x.impact).affects ?? [],
      acknowledgedAt: x.acknowledged_at,
      acknowledgedBy: who(x.acknowledged_by),
    })),
    queries: of("tdr_queries", "number").map((x) => ({
      id: x.id,
      number: x.number,
      clause: x.clause,
      question: x.question,
      askedOn: x.asked_on,
      replyBy: x.reply_by,
      answer: x.answer,
      answeredOn: x.answered_on,
      state: x.state,
      person: who(x.created_by),
    })),
    documents: of("tdr_documents", "dated_on,created_at").map((d) => ({
      id: d.id,
      kind: d.kind,
      kindName: documentKinds[d.kind],
      title: d.title,
      datedOn: d.dated_on,
      url: links.get(d.file_id) ?? null,
    })),
    schedules: s
      .all(
        `SELECT x.*,b.code,b.year_label AS year,b.state AS edition,b.source_note AS source,m.name AS publisher
         FROM tdr_schedules x LEFT JOIN ra_sor_books b ON b.id=x.book_id LEFT JOIN ra_sor_authorities m ON m.id=b.authority_id
         WHERE x.company_id=? AND x.tender_id=? AND x.deleted_at IS NULL ORDER BY x.position`,
        s.c,
        t.id,
      )
      .map((x) => ({
        id: x.id,
        useAs: x.use_as,
        bookId: x.book_id,
        name: x.book_id ? label(x) : null,
        ownPlace: x.own_place,
        publisher: x.publisher,
        edition: x.edition,
        source: x.source,
        indexMilli: x.index_milli,
        indexPlace: x.index_place,
      })),
    boq: {
      groups: boq,
      items: boq.reduce((n, g) => n + g.items, 0),
      amountPaise: boq.some((g) => g.amountPaise === null || g.unpriced)
        ? null
        : boq.reduce((n, g) => n + g.amountPaise, 0),
      canExport: can(a, "bd.tender.export"),
    },
    // Null says that the person may not see this part.
    credentials: can(a, "bd.credential.view")
      ? s.all(
          `SELECT c.id,c.reference,c.title,c.value_paise AS valuePaise,c.expires_on AS expiresOn,x.used_for AS usedFor FROM tdr_tender_credentials x JOIN tdr_credentials c ON c.id=x.credential_id
             WHERE x.company_id=? AND x.tender_id=? AND x.deleted_at IS NULL ORDER BY c.reference`,
          s.c,
          t.id,
        )
      : null,
    decision: decision
      ? {
          ...paper(deps, a, "TDR_BID_DECISION", decision),
          decision: decision.decision,
          reasons: decision.reasons,
          risks: decision.risks,
          score: decision.score,
          advice: adviceOf(decision.score),
          scores: parsed(decision.scores),
        }
      : null,
    deposits: sees(deps, a, "bd.emd.view")
      ? of("tdr_emd", "kind,created_at").map((d) => ({
          ...paper(deps, a, "TDR_EMD", d),
          kind: d.kind,
          form: d.form,
          amountPaise: d.amount_paise,
          payee: d.payee,
          neededOn: d.needed_on,
          bank: d.bank,
          instrumentNo: maskNumber(a, d.instrument_no),
          issuedOn: d.issued_on,
          validTo: d.valid_to,
          outcome: d.outcome,
          refundDueOn: d.refund_due_on,
        }))
      : null,
    bid: bid
      ? {
          ...paper(deps, a, "TDR_SUBMISSION", bid),
          quotePaise: bid.quote_paise,
          estimatePaise: estimate && bid.estimate_paise,
          estimate: estimate && {
            reference: estimate.source_code,
            revision: estimate.revision,
            state: estimate.state,
            id: estimate.id,
            project: estimate.project_id,
          },
          checklist: JSON.parse(bid.checklist),
          submittedAt: bid.submitted_at,
          receipt: bid.portal_receipt,
        }
      : null,
    results: sees(deps, a, "bd.submission.view") ? resultsOf(s, t.id) : null,
    negotiations: sees(deps, a, "bd.submission.view")
      ? of("tdr_negotiations", "round").map((n) => ({
          round: n.round,
          heldOn: n.held_on,
          offerPaise: n.offer_paise,
          note: n.note,
        }))
      : null,
    award: award
      ? {
          ...paper(deps, a, "TDR_AWARD", award),
          loaNo: award.loa_no,
          loaOn: award.loa_on,
          valuePaise: award.value_paise,
          acceptBy: award.accept_by,
          project: award.won_project,
        }
      : null,
    opportunity: opportunity && {
      ...paper(deps, a, "BD_OPPORTUNITY", opportunity),
      title: opportunity.title,
      stage: opportunity.stage,
      source: opportunity.source,
      valuePaise: opportunity.value_paise,
      chancePct: opportunity.chance_pct,
    },
    lead: lead && {
      id: lead.id,
      reference: lead.reference,
      title: lead.title,
      source: lead.source,
      score: lead.score,
      state: lead.state,
    },
    stages: s
      .all(
        "SELECT * FROM bd_stage_log WHERE company_id=? AND entity='TENDER' AND record_id=? AND deleted_at IS NULL ORDER BY created_at DESC,rowid DESC",
        s.c,
        t.id,
      )
      .map((x) => ({
        id: x.id,
        from: x.from_stage,
        to: x.to_stage,
        reason: x.reason,
        at: x.created_at,
        by: who(x.created_by),
      })),
    dates: of("tdr_date_log", "created_at DESC").map((x) => ({
      id: x.id,
      field: x.field,
      old: x.old_value,
      new: x.new_value,
      reason: x.reason,
      at: x.created_at,
    })),
  };
  return { ...record, readiness: readinessOf(record) };
}
export function resultsOf(s, id) {
  const rows = s.all(
      `SELECT r.*,c.name FROM tdr_bid_results r LEFT JOIN tdr_competitors c ON c.id=r.competitor_id
       WHERE r.company_id=? AND r.tender_id=? AND r.deleted_at IS NULL ORDER BY r.rank IS NULL,r.rank,c.name`,
      s.c,
      id,
    ),
    lowest = rows.find((r) => r.rank === 1)?.quote_paise;
  return rows.map((r) => ({
    id: r.id,
    ours: !!r.ours,
    name: r.name,
    rank: r.rank,
    technical: r.technical,
    quotePaise: r.quote_paise,
    aboveMilli: r.rank ? percentAbove(r.quote_paise, lowest) : null,
    note: r.source_note,
  }));
}
// What the people of tenders have to do now, worked out from the records: no
// list is kept beside them. The dashboard of ERP-357 reads the same rows. Each
// kind has the right that opens its paper.
const indiaDay = (at) => `date(${at},'+330 minutes')`;
const deciding = "t.stage IN ('OPEN','GO_NO_GO')";
const workKinds = [
  {
    kind: "TENDER",
    right: view,
    columns: `t.id,t.reference,CASE WHEN ${deciding} THEN 'GO_NO_GO' ELSE t.stage END,t.estimated_paise,
      CASE WHEN ${deciding} THEN coalesce((SELECT min(k.due_at) FROM tdr_team_tasks k WHERE k.tender_id=t.id AND k.area='DECISION' AND k.done_at IS NULL AND k.deleted_at IS NULL),${indiaDay("t.prebid_at")},${indiaDay("t.submission_at")}) ELSE ${indiaDay("t.submission_at")} END,
      t.owner_id,NULL,NULL`,
    join: "",
    where:
      "t.state='APPROVED' AND t.stage IN ('OPEN','GO_NO_GO','COSTING','IN_APPROVAL','READY')",
  },
  {
    // A deposit that waits for its approval, or for the payment by Accounts, who
    // see the deposits of every tender.
    kind: "DEPOSIT",
    right: "bd.emd.view",
    all: "bd.emd.view_all",
    columns:
      "d.id,d.reference,d.state,d.amount_paise,d.needed_on,d.created_by,d.form,d.payee",
    join: "JOIN tdr_emd d ON d.tender_id=t.id AND d.deleted_at IS NULL",
    where:
      "(d.state='SUBMITTED' OR (d.state='APPROVED' AND d.issued_on IS NULL AND d.form<>'EXEMPT'))",
  },
  {
    kind: "QUERY",
    right: view,
    columns:
      "x.id,'Q-'||x.number,x.state,NULL,x.reply_by,x.created_by,x.question,x.asked_on",
    join: "JOIN tdr_queries x ON x.tender_id=t.id AND x.deleted_at IS NULL",
    where: "x.state='SENT'",
  },
  {
    // An accepted award without a project waits for its hand-over.
    kind: "AWARD",
    right: "bd.award.view",
    columns:
      "w.id,w.reference,CASE w.state WHEN 'APPROVED' THEN 'HANDOVER' ELSE w.state END,w.value_paise,w.accept_by,w.created_by,w.loa_no,w.loa_on",
    join: "JOIN tdr_awards w ON w.tender_id=t.id AND w.deleted_at IS NULL",
    where:
      "(w.state='SUBMITTED' OR (w.state='APPROVED' AND w.won_project IS NULL))",
  },
];
const paperTypes = { DEPOSIT: "TDR_EMD", AWARD: "TDR_AWARD" };
export function tenderWork(deps, a, q = {}) {
  const s = bdScope(deps, a, view, flag),
    { page, size } = pages(q),
    kinds = workKinds
      .filter((k) => sees(deps, a, k.right))
      .map((k) => ({ ...k, mine: tenderFilter(a, k.all) })),
    names =
      "id,reference,word,amountPaise,due,personId,about,extra,tenderId,tender,name,kind",
    union = kinds
      .map(
        (k) =>
          `SELECT ${k.columns},t.id,t.reference,t.name_of_work,'${k.kind}' FROM tdr_tenders t ${k.join}
           WHERE t.company_id=? AND t.deleted_at IS NULL AND ${k.mine.sql} AND ${k.where}`,
      )
      .join(" UNION ALL "),
    work = `WITH work(${names}) AS (${union})`,
    args = kinds.flatMap((k) => [s.c, ...k.mine.args]),
    { total } = s.one(work + " SELECT count(*) AS total FROM work", ...args);
  return {
    today: today(deps),
    rows: s
      .all(
        work +
          ` SELECT work.*,u.name AS person FROM work JOIN iam_users u ON u.id=work.personId
           ORDER BY work.due IS NULL,work.due,work.reference LIMIT ? OFFSET ?`,
        ...args,
        size,
        (page - 1) * size,
      )
      .map(({ id, personId: _person, ...r }) => {
        const at =
          r.word === "SUBMITTED"
            ? waiting(deps, a, paperTypes[r.kind], { id, state: r.word })
            : null;
        return {
          ...r,
          kind: r.word === "HANDOVER" ? "HANDOVER" : r.kind,
          person: at?.names.join(", ") || r.person,
          step: at?.step ?? null,
        };
      }),
    page: { page, size, total },
  };
}
export const readRoutes = [
  ["get", "/bd/tenders", view, (d, a, r) => tenderList(d, a, r.query)],
  ["get", "/bd/work", view, (d, a, r) => tenderWork(d, a, r.query)],
  [
    "get",
    "/bd/tenders/:id",
    view,
    (d, a, r) => tenderRecord(d, a, r.params.id),
  ],
  [
    "get",
    "/bd/tenders/:id/boq",
    view,
    (d, a, r) => boqPage(d, a, r.params.id, r.query),
  ],
  [
    "get",
    "/bd/tenders/:id/boq.xlsx",
    "bd.tender.export",
    (d, a, r) => boqWorkbook(d, a, r.params.id),
  ],
];
