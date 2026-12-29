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
import { emit } from "../../platform/events/index.js";
import { current, effective } from "../bud/service.js";
import { check } from "../eng/validators.js";
import { listOf, textOf } from "../engg/service.js";
import { atomic, instant } from "../updates/store.js";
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
const papers = "site_daily_labour",
  lines = "site_daily_labour_lines";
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
// The approved wage rate of a trade on a day.
export const wageRate = (g, trade, day, skill = null) =>
  g.s.one(
    `SELECT r.id,r.skill,r.daily_paise FROM hr_wages r JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_type='HR_WAGE' AND w.doc_id=r.id AND w.status='APPROVED' AND w.deleted_at IS NULL
     WHERE r.company_id=? AND r.project_id=? AND lower(r.trade)=lower(?) AND (? IS NULL OR lower(r.skill)=lower(?)) AND r.effective_on<=? AND r.deleted_at IS NULL ORDER BY r.effective_on DESC,r.created_at DESC LIMIT 1`,
    g.s.c,
    g.projectId,
    trade,
    skill,
    skill,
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
const committedAll = (g, orderId, day) =>
  g.s.one(
    "SELECT sum(workers) n FROM ctr_labour_commitments WHERE company_id=? AND project_id=? AND work_order_id=? AND from_on<=? AND to_on>=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    orderId,
    day,
    day,
  ).n;
// The work that a gang did: parts of its man-days by activity or WBS code. They
// add up to the whole line.
function splitOf(g, value, manDays, needed) {
  const parts = listOf(value, "Check the work of the gang", 20).map((x) => {
    const activity = activityOf(g, x?.activityId),
      wbsCode = wbsOf(g, x?.wbsCode ?? activity?.wbs_code);
    check(wbsCode, 422, "Choose the WBS code of the work");
    return {
      activityId: activity?.id ?? null,
      wbsCode,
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
    paid = paidLabour.includes(b.category),
    order = b.category === "SUBCONTRACTOR" ? orderOf(g, b.workOrderId) : null;
  check(
    b.category !== "SUBCONTRACTOR" || order,
    422,
    "Choose the work order of the subcontractor",
  );
  check(manDays <= headcount * 1000, 422, "More man-days than people");
  // Our own rates come from the wage rates. A hired gang has the rate that was
  // agreed, with the paper it stands on.
  const wage =
      b.category === "OWN_GANG" ? wageRate(g, trade, day, skill) : null,
    agreed =
      b.category === "HIRED"
        ? wholeOf(b.ratePaise, "Write the agreed rate", { needed: true })
        : null,
    rate = wage?.daily_paise ?? agreed;
  check(
    b.category !== "OWN_GANG" || wage,
    422,
    "No approved wage rate for " + trade,
  );
  check(
    b.category === "HIRED" || b.ratePaise === undefined,
    422,
    "The rate comes from the wage rates",
  );
  return {
    category: b.category,
    subcontractor_id: order?.subcontractor_id ?? null,
    work_order_id: order?.id ?? null,
    trade,
    skill: wage?.skill ?? skill,
    foreman_name: textOf(b.foreman, "Check the name"),
    headcount,
    man_days_milli: manDays,
    ot_hours_milli:
      wholeOf(b.otHoursMilli, "Check the overtime", { most: 1e8 }) ?? 0,
    needed: order
      ? committed(g, order.id, trade, day)
      : wholeOf(b.needed, "Check the number of people", { most: 10000 }),
    rate_source: wage ? "WAGE_RATE" : paid ? "AGREED" : null,
    rate_id: wage?.id ?? null,
    rate_note: textOf(b.rateNote, "Write where the rate was agreed", {
      needed: b.category === "HIRED",
    }),
    rate_paise: rate,
    amount_paise: paid ? Math.round((rate * manDays) / 1000) : 0,
    split_json: JSON.stringify(splitOf(g, b.split, manDays, paid)),
  };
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
  return made;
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
    check(linesOf(g, row.id).length, 422, "Enter the labour first");
    g.s.save(
      papers,
      { state: "SUBMITTED", sent_at: instant(deps), sent_back: null },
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
// The budget line that pays for a gang: the only labour line of its WBS code and
// cost code, or none when that is not clear.
function budgetLine(g, wbsCode, costCode) {
  const budget = current(g),
    found = budget
      ? effective(g, budget).filter(
          (l) =>
            l.wbs_code === wbsCode &&
            l.cost_code === costCode &&
            l.category === "LABOUR",
        )
      : [];
  return found.length === 1 ? found[0].id : null;
}
const costCode = (l) =>
  l.category === "HIRED"
    ? "LAB-CON"
    : /^un-?skilled$/i.test(l.skill ?? "")
      ? "LAB-UNS"
      : "LAB-SKL";
// Our own cost by WBS code and cost code. The parts of a line share its amount
// to the last paisa. A subcontractor's gang is not in here.
export function costParts(rows) {
  const parts = new Map();
  for (const l of rows.filter((x) => paidLabour.includes(x.category))) {
    let days = 0,
      given = 0;
    for (const p of JSON.parse(l.split_json)) {
      days += p.manDaysMilli;
      const upTo = l.man_days_milli
          ? Math.round((l.amount_paise * days) / l.man_days_milli)
          : 0,
        key = p.wbsCode + " " + costCode(l),
        part = parts.get(key) ?? {
          wbsCode: p.wbsCode,
          costCode: costCode(l),
          manDaysMilli: 0,
          amountPaise: 0,
          trades: [],
        };
      part.manDaysMilli += p.manDaysMilli;
      part.amountPaise += upTo - given;
      part.trades.push({
        trade: l.trade,
        manDaysMilli: p.manDaysMilli,
        ratePaise: l.rate_paise,
      });
      given = upTo;
      parts.set(key, part);
    }
  }
  return [...parts.values()].filter((p) => p.amountPaise);
}
function approved(g, row) {
  g.s.save(papers, { state: "APPROVED", approved_at: instant(g.deps) }, row);
  const fields = {
    projectId: g.projectId,
    docId: row.id,
    docNo: row.reference,
  };
  if (optionOf(g.s, g.projectId, "site.opt.labour_cost_posting"))
    for (const p of costParts(linesOf(g, row.id)))
      emit(g.deps, g.actor, "site.post.labour_cost", {
        ...fields,
        ...p,
        // One for each document and part: the budget never counts it twice.
        eventId: ["site-labour", row.id, p.wbsCode, p.costCode].join(":"),
        docType: labourType,
        docOn: row.day,
        postingDate: row.day,
        budgetLine: budgetLine(g, p.wbsCode, p.costCode),
        costHead: "LABOUR",
      });
  emit(g.deps, g.actor, "site.labour.approved", {
    ...fields,
    day: row.day,
    amountPaise: row.amount_paise,
  });
}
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
    lines: rows.map(({ rate_paise, amount_paise: amount, ...l }) => ({
      ...l,
      split: JSON.parse(l.split_json),
      short: shortOf(l.headcount, l.needed),
      ...(money && { rate_paise, amount_paise: amount }),
    })),
    staff: count(of("STAFF")),
    ours: count(of("OWN_GANG")),
    hired: count(of("HIRED")),
    gangs: count(gangs),
    committed: promised,
    short: shortOf(count(gangs), promised),
  };
}
// ERP-094 adds the page of the daily labour and its routes here.
export const routes = [];
