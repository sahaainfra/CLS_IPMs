// The daily labour of a site: our staff, our gangs, hired labour and the gangs
// of the subcontractors, against what is needed. One paper for a site and a day.
import {
  labourCategories,
  labourCreate,
  labourFlag as flag,
  labourType,
  labourView,
  paidLabour,
  shortOf,
} from "../../../shared/site.js";
import { crewWord } from "../../../shared/siteDesk.js";
import { emit } from "../../platform/events/index.js";
import { check } from "../eng/validators.js";
import { listOf, textOf } from "../engg/service.js";
import { holdLabour, logLabour } from "../hse/permitDays.js";
import { atomic, instant } from "../updates/store.js";
import { postCost, reverseCost } from "./labourCost.js";
import { optionOf } from "./options.js";
import { sendPaper, sitePaper } from "./papers.js";
import {
  activityOf,
  entryDay,
  may,
  nextNumber,
  offlineFacts,
  orderOf,
  sameVersion,
  siteOf,
  siteRecord,
  siteScope,
  wbsOf,
  wholeOf,
} from "./service.js";
export const papers = "site_daily_labour";
const lines = "site_daily_labour_lines";
export { costParts } from "./labourCost.js";
export const linesOf = (g, id) =>
  g.s.all(
    "SELECT * FROM site_daily_labour_lines WHERE company_id=? AND labour_id=? AND deleted_at IS NULL ORDER BY position",
    g.s.c,
    id,
  );
// The staff who punched in on this day at this project.
export const staffPresent = (g, day) =>
  g.s.one(
    `SELECT count(DISTINCT p.person_code) n FROM hr_punches p JOIN hr_people h ON h.company_id=p.company_id AND h.project_id=p.project_id AND h.code=p.person_code
     WHERE p.company_id=? AND p.project_id=? AND p.work_day=? AND p.direction='in' AND p.channel<>'crew-punch' AND h.kind='Staff' AND p.deleted_at IS NULL AND h.deleted_at IS NULL`,
    g.s.c,
    g.projectId,
    day,
  ).n;
// The approved wage rate of a trade on a day: ours, or the rate card of a labour
// contractor.
export const wageRate = (g, trade, day, skill = null, contractor = null) =>
  g.s.one(
    `SELECT r.id,r.skill,r.daily_paise,r.ot_hour_paise FROM hr_wages r JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type='HR_WAGE' AND w.doc_id=r.id AND w.status='APPROVED' AND w.deleted_at IS NULL
     WHERE r.company_id=? AND r.project_id=? AND lower(r.trade)=lower(?) AND (? IS NULL OR lower(r.skill)=lower(?)) AND lower(coalesce(r.contractor,''))=lower(?) AND r.effective_on<=? AND r.deleted_at IS NULL ORDER BY r.effective_on DESC,r.created_at DESC LIMIT 1`,
    g.s.c,
    g.projectId,
    trade,
    skill,
    skill,
    contractor ?? "",
    day,
  );
// The people that a subcontractor promised for a trade on a day.
export const committed = (g, orderId, trade, day) =>
  g.s.one(
    "SELECT sum(workers) n FROM ctr_labour_commitments WHERE company_id=? AND project_id=? AND work_order_id=? AND lower(trade)=lower(?) AND from_on<=? AND to_on>=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    orderId,
    trade,
    day,
    day,
  ).n;
export const committedAll = (g, orderId, day) =>
  g.s.one(
    "SELECT sum(workers) n FROM ctr_labour_commitments WHERE company_id=? AND project_id=? AND work_order_id=? AND from_on<=? AND to_on>=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    orderId,
    day,
    day,
  ).n;
// The planned work that a part of a gang names.
export const plannedItem = (g, id) =>
  g.s.one(
    "SELECT * FROM site_work_items WHERE company_id=? AND project_id=? AND id=? AND kind IN ('PLAN','TASK') AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    id,
  );
// The work that a gang did: parts of its man-days by planned work, activity or
// WBS code. They add up to the whole line.
function splitOf(g, value, manDays, needed) {
  const parts = listOf(value, "Check the work of the gang", 20).map((x) => {
    const item = x?.workItemId ? plannedItem(g, String(x.workItemId)) : null;
    check(!x?.workItemId || item, 422, "Choose planned work of this project");
    const activity = activityOf(g, item ? item.activity_id : x?.activityId),
      wbsCode = wbsOf(
        g,
        item?.wbs_code ?? x?.wbsCode ?? activity?.wbs_code,
      );
    check(wbsCode, 422, "Choose the WBS code of the work");
    return {
      ...(item && { workItemId: item.id }),
      activityId: activity?.id ?? null,
      wbsCode,
      ...(x.note && {
        note: textOf(x.note, "Check the name of the work", { most: 80 }),
      }),
      manDaysMilli: wholeOf(x.manDaysMilli, "Check the man-days", {
        needed: true,
      }),
    };
  });
  check(!needed || parts.length, 422, "Choose the WBS code of the work");
  check(
    !parts.length || parts.reduce((n, p) => n + p.manDaysMilli, 0) === manDays,
    422,
    "The parts must add up to the man-days of the gang",
  );
  return parts;
}
// The rate of a gang that we pay. Ours comes from the approved wage rates, and a
// labour contractor's from its approved rate card. Where a contractor has no rate
// for the trade, the agreed rate stands with the paper that it was agreed on.
function rateOf(g, b, trade, skill, day, contractor) {
  if (!paidLabour.includes(b.category)) return {};
  const hired = b.category === "HIRED",
    wage =
      hired && !contractor ? null : wageRate(g, trade, day, skill, contractor);
  check(hired || wage, 422, "No approved wage rate for " + trade);
  check(!wage || b.ratePaise == null, 422, "The rate comes from the wage rates");
  if (wage)
    return {
      skill: wage.skill,
      rate_source: "WAGE_RATE",
      rate_id: wage.id,
      rate_paise: wage.daily_paise,
      ot_rate_paise: wage.ot_hour_paise,
    };
  return {
    rate_source: "AGREED",
    rate_paise: wholeOf(b.ratePaise, "Write the agreed rate", { needed: true }),
    ot_rate_paise: wholeOf(b.otRatePaise, "Check the overtime"),
    rate_note: textOf(b.rateNote, "Write where the rate was agreed", {
      needed: true,
    }),
  };
}
const contractorOf = (g, name) => {
  const wanted = textOf(name, "Check the contractor", { most: 80 });
  if (!wanted) return null;
  const row = g.s.one(
    "SELECT contractor FROM hr_expiries WHERE company_id=? AND project_id=? AND category='contractor' AND lower(contractor)=lower(?) AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    wanted,
  );
  check(row, 422, "Choose a labour contractor of this project");
  return row.contractor;
};
function lineOf(g, b, day) {
  check(Object.hasOwn(labourCategories, b?.category), 422, "Choose who worked");
  const trade = textOf(b.trade, "Choose the trade", { needed: true, most: 80 }),
    headcount = wholeOf(b.headcount, "Check the number of people", {
      needed: true,
      most: 10000,
    }),
    skill = textOf(b.skill, "Check the skill", { most: 40 }),
    manDays =
      wholeOf(b.manDaysMilli, "Check the man-days", { most: 1e8 }) ??
      headcount * 1000,
    overtime =
      wholeOf(b.otHoursMilli, "Check the overtime", { most: 1e8 }) ?? 0,
    paid = paidLabour.includes(b.category),
    order = b.category === "SUBCONTRACTOR" ? orderOf(g, b.workOrderId) : null,
    contractor = b.category === "HIRED" ? contractorOf(g, b.contractor) : null;
  check(
    b.category !== "SUBCONTRACTOR" || order,
    422,
    "Choose the work order of the subcontractor",
  );
  check(manDays <= headcount * 1000, 422, "More man-days than people");
  check(!overtime || manDays, 422, "Overtime needs man-days");
  check(
    b.needed == null,
    422,
    "What is needed comes from the plan and the work orders",
  );
  check(
    b.category === "HIRED" || b.ratePaise === undefined,
    422,
    "The rate comes from the wage rates",
  );
  const rate = rateOf(g, b, trade, skill, day, contractor),
    // Without an approved rate the overtime stands on the paper and not in the
    // cost, and the page says so.
    otPaise = Math.round(((rate.ot_rate_paise ?? 0) * overtime) / 1000);
  return {
    category: b.category,
    subcontractor_id: order?.subcontractor_id ?? null,
    work_order_id: order?.id ?? null,
    contractor,
    trade,
    skill,
    foreman_name: textOf(b.foreman, "Check the name"),
    headcount,
    man_days_milli: manDays,
    ot_hours_milli: overtime,
    needed: order ? committed(g, order.id, trade, day) : null,
    ...rate,
    ot_paise: otPaise,
    amount_paise: paid
      ? Math.round((rate.rate_paise * manDays) / 1000) + otPaise
      : 0,
    split_json: JSON.stringify(splitOf(g, b.split, manDays, paid)),
  };
}
// The people that the day's plan needs. The plan says how many a piece of work
// needs and not of which trade. So a gang has a need of its own only where it is
// the only one on its work; otherwise the paper compares by work.
function planNeeds(g, made) {
  const uses = new Map();
  for (const l of made)
    for (const p of JSON.parse(l.split_json))
      if (p.workItemId)
        uses.set(p.workItemId, (uses.get(p.workItemId) ?? new Set()).add(l));
  for (const l of made.filter((x) => paidLabour.includes(x.category))) {
    const ids = [...new Set(JSON.parse(l.split_json).map((p) => p.workItemId))],
      works = ids.map(
        (id) => id && uses.get(id).size === 1 && plannedItem(g, id),
      );
    if (works.every((i) => i && !i.work_order_id && i.crew_needed !== null))
      l.needed = works.reduce((n, i) => n + i.crew_needed, 0);
  }
  return made;
}
const staffLine = (staff) => ({
  category: "STAFF",
  trade: "Staff",
  headcount: staff,
  man_days_milli: staff * 1000,
  ot_hours_milli: 0,
  amount_paise: 0,
  split_json: "[]",
});
const fromPunches = (g) =>
  optionOf(g.s, g.projectId, "site.opt.labour_from_attendance");
function allLines(g, b, day) {
  const typed = listOf(b.lines, "Check the labour", 100),
    punched = fromPunches(g);
  check(
    !punched || !typed.some((x) => x?.category === "STAFF"),
    422,
    "Our staff come from the punches of the day",
  );
  const staff = punched ? staffPresent(g, day) : 0,
    made = typed.map((x) => lineOf(g, x, day));
  if (staff) made.unshift(staffLine(staff));
  // The man-days that no permit covers are held for it, and not work (ERP-118).
  return holdLabour(g, planNeeds(g, made), day);
}
// What the list shows without counting again: the promise of the subcontractors
// for the day and all the people that are missing.
function shortFacts(g, made, day) {
  const orders = new Map();
  for (const l of made)
    if (l.work_order_id)
      orders.set(
        l.work_order_id,
        (orders.get(l.work_order_id) ?? 0) + l.headcount,
      );
  let promised = 0,
    missing = 0;
  for (const [id, came] of orders) {
    const due = committedAll(g, id, day) ?? 0;
    promised += due;
    missing += Math.max(0, due - came);
  }
  for (const l of made)
    if (paidLabour.includes(l.category) && l.needed)
      missing += Math.max(0, l.needed - l.headcount);
  return { committed_people: promised, short_people: missing };
}
// Staff who punched in after the paper was saved count too: the line is set again
// when the paper is sent.
function countStaff(g, row) {
  if (!fromPunches(g)) return;
  const staff = staffPresent(g, row.day),
    old = linesOf(g, row.id).find((l) => l.category === "STAFF");
  if (staff === (old?.headcount ?? 0)) return;
  if (staff)
    g.s.save(
      lines,
      old
        ? staffLine(staff)
        : {
            project_id: g.projectId,
            labour_id: row.id,
            position: -1,
            ...staffLine(staff),
          },
      old,
    );
  else g.s.save(lines, { deleted_at: instant(g.deps) }, old);
}
// A permit may have come, or may have been suspended, since the paper was saved.
function holdAgain(g, row) {
  const now = linesOf(g, row.id),
    held = holdLabour(g, now.map((l) => ({ ...l })), row.day);
  held.forEach((l, n) => {
    if (l.split_json !== now[n].split_json)
      g.s.save(lines, { split_json: l.split_json }, now[n]);
  });
  logLabour(g, held, row.day);
}
// Makes the paper of a day, or changes it while it is a draft. The lines of the
// request replace the lines that are there.
export function saveLabour(deps, { actor, params, body: b }, key) {
  const old = params?.id
      ? siteRecord(deps, actor, papers, params.id, labourCreate, flag)
      : null,
    g = old ?? siteScope(deps, actor, b?.projectId, labourCreate, flag),
    { s } = g;
  if (old) {
    check(old.row.state === "DRAFT", 409, "Only a draft can be changed");
    sameVersion(old.row, b, () => labourPaper(g, s.find(papers, old.row.id)));
  }
  return atomic(deps.db, () => {
    const day = old?.row.day ?? entryDay(g, b.day),
      siteId = old ? old.row.site_id : siteOf(g, b.siteId),
      facts = offlineFacts(g, b.offline),
      made = allLines(g, b, day);
    check(
      old ||
        !s.one(
          "SELECT 1 FROM site_daily_labour WHERE company_id=? AND project_id=? AND coalesce(site_id,'')=? AND day=? AND deleted_at IS NULL",
          s.c,
          g.projectId,
          siteId ?? "",
          day,
        ),
      409,
      "The labour of this day is entered already",
    );
    const id = s.save(
      papers,
      {
        ...(!old && {
          project_id: g.projectId,
          reference: nextNumber(g, "DLR", key),
          site_id: siteId,
          day,
        }),
        amount_paise: made.reduce((n, l) => n + l.amount_paise, 0),
        ...shortFacts(g, made, day),
        ...facts,
      },
      old?.row,
    );
    for (const l of linesOf(g, id))
      s.save(lines, { deleted_at: instant(deps) }, l);
    made.forEach((l, position) =>
      s.save(lines, {
        project_id: g.projectId,
        labour_id: id,
        position,
        ...l,
      }),
    );
    logLabour(g, made, day);
    // Saved and sent in one step: the phone may do both without signal.
    if (b.send === true)
      sendLabour(deps, { actor, params: { id } }, key + "-send");
    return labourPaper(g, s.find(papers, id));
  });
}
export function sendLabour(deps, { actor, params }, key) {
  const { row, ...g } = siteRecord(
    deps,
    actor,
    papers,
    params?.id,
    labourCreate,
    flag,
  );
  check(row.state === "DRAFT", 409, "Only a draft can be sent");
  check(row.created_by === actor.userId, 403, "Only the maker can do this");
  return atomic(deps.db, () => {
    countStaff(g, row);
    holdAgain(g, row);
    check(linesOf(g, row.id).length, 422, "Enter the labour first");
    g.s.save(
      papers,
      {
        state: "SUBMITTED",
        sent_at: instant(deps),
        sent_back: null,
        ...shortFacts(g, linesOf(g, row.id), row.day),
      },
      row,
    );
    return sendPaper(
      g,
      {
        type: labourType,
        id: row.id,
        number: row.reference,
        amount: row.amount_paise,
      },
      key,
    );
  });
}
// The gangs of the subcontractors that are approved for a day of the project, on
// every paper of the day.
const gangsOf = (g, day) =>
  g.s.all(
    `SELECT l.subcontractor_id subcontractorId,l.trade,sum(l.headcount) workers FROM site_daily_labour_lines l JOIN site_daily_labour h ON h.id=l.labour_id
     WHERE l.company_id=? AND l.project_id=? AND l.category='SUBCONTRACTOR' AND l.deleted_at IS NULL AND h.day=? AND h.state='APPROVED' AND h.reversed_at IS NULL AND h.deleted_at IS NULL GROUP BY 1,2 ORDER BY 1,2`,
    g.s.c,
    g.projectId,
    day,
  );
function approved(g, row) {
  const own = linesOf(g, row.id),
    old = row.replaces_id ? g.s.find(papers, row.replaces_id) : null,
    before = old ? linesOf(g, old.id) : [];
  if (old) {
    check(!old.reversed_at, 409, "This paper is corrected already");
    g.s.save(papers, { reversed_at: instant(g.deps) }, old);
    reverseCost(g, old, before);
  }
  g.s.save(papers, { state: "APPROVED", approved_at: instant(g.deps) }, row);
  postCost(g, row, own);
  emit(g.deps, g.actor, "site.labour.approved", {
    projectId: g.projectId,
    docId: row.id,
    docNo: row.reference,
    day: row.day,
    amountPaise: row.amount_paise,
    replacesId: old?.id ?? null,
    // Every subcontractor of this paper or of the one that it corrects, with the
    // people that count now. One without a gang has nobody on site.
    firms: [
      ...new Set(
        [...own, ...before].map((l) => l.subcontractor_id).filter(Boolean),
      ),
    ],
    gangs: gangsOf(g, row.day),
  });
}
// A correction of an approved paper: a new draft with the same lines, that names
// the older one. The older one stands until the correction is approved.
export function correctLabour(deps, { actor, params, body: b }, key) {
  const { row, ...g } = siteRecord(
      deps,
      actor,
      papers,
      params?.id,
      labourCreate,
      flag,
    ),
    reason = textOf(b?.reason, "Give a reason", { needed: true, most: 300 });
  check(
    row.state === "APPROVED" && !row.reversed_at,
    409,
    "Only an approved paper can be corrected",
  );
  check(
    !g.s.one(
      "SELECT 1 FROM site_daily_labour WHERE company_id=? AND replaces_id=? AND deleted_at IS NULL",
      g.s.c,
      row.id,
    ),
    409,
    "A correction of this paper is open already",
  );
  return atomic(deps.db, () => {
    const id = g.s.save(papers, {
      project_id: g.projectId,
      reference: nextNumber(g, "DLR", key),
      site_id: row.site_id,
      day: row.day,
      amount_paise: row.amount_paise,
      short_people: row.short_people,
      committed_people: row.committed_people,
      replaces_id: row.id,
      correct_reason: reason,
    });
    for (const l of linesOf(g, row.id))
      g.s.save(lines, {
        project_id: g.projectId,
        labour_id: id,
        ...Object.fromEntries(lineColumns.map((k) => [k, l[k]])),
      });
    return labourPaper(g, g.s.find(papers, id));
  });
}
const lineColumns =
  "position category subcontractor_id work_order_id contractor trade skill foreman_name headcount man_days_milli ot_hours_milli needed rate_source rate_id rate_note rate_paise ot_rate_paise ot_paise amount_paise split_json".split(
    " ",
  );
export const labourResolver = (deps) => ({
  ...sitePaper(deps, {
    type: labourType,
    table: papers,
    right: labourView,
    flag,
    link: (x) => "/site/labour?id=" + x.doc_id + "&project=" + x.project_id,
    approved,
    returned: (g, row, words) =>
      g.s.save(papers, { state: "DRAFT", sent_back: words }, row),
    send: sendLabour,
  }),
  resubmitAmount: (actor, d) =>
    siteRecord(deps, actor, papers, d.doc_id, labourView, flag).row
      .amount_paise,
});
// The paper as a page reads it. Rates and amounts only with the right to see the
// budget; the people and the short of each gang are for everybody.
export function labourPaper(g, row) {
  const money = may(g, "bud.ledger.view"),
    writes = may(g, labourCreate),
    rows = linesOf(g, row.id),
    count = (list) => list.reduce((n, l) => n + l.headcount, 0),
    of = (...kinds) => rows.filter((l) => kinds.includes(l.category)),
    gangs = of("SUBCONTRACTOR"),
    // The site may count other trades than the ones that were promised, so the
    // whole work order is compared, not only the trades with the same name.
    promised = [...new Set(gangs.map((l) => l.work_order_id))].reduce(
      (n, id) => n + (committedAll(g, id, row.day) ?? 0),
      0,
    );
  const { amount_paise, ...head } = row;
  return {
    ...head,
    ...(money && { amount_paise }),
    // The man-days that no active permit covered: held, neither work nor idle time.
    heldMilli: rows.flatMap((l) => JSON.parse(l.split_json)).reduce((n, p) => n + (p.heldMilli ?? 0), 0),
    lines: rows.map(
      ({ rate_paise, ot_rate_paise, ot_paise, amount_paise: amount, ...l }) => ({
        ...l,
        split: JSON.parse(l.split_json),
        word: crewWord(l.headcount, l.needed),
        short: shortOf(l.headcount, l.needed),
        // Overtime that no approved rate pays for is told to everybody.
        otUnpriced:
          paidLabour.includes(l.category) &&
          l.ot_hours_milli > 0 &&
          !ot_rate_paise,
        // The one who enters the paper wrote the agreed rate and changes it.
        ...((money || (l.rate_source === "AGREED" && writes)) && {
          rate_paise,
          ot_rate_paise,
        }),
        ...(money && { ot_paise, amount_paise: amount }),
      }),
    ),
    staff: count(of("STAFF")),
    ours: count(of("OWN_GANG")),
    hired: count(of("HIRED")),
    gangs: count(gangs),
    committed: promised,
    word: crewWord(count(gangs), promised || null),
    short: shortOf(count(gangs), promised),
  };
}
