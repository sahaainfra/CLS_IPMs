// The QS dashboard: the work of the Quantity Surveyor for one project or both.
// It types nothing again: the client's side comes from billingComparison.js, the
// subcontractors from Subcontracts, the work of the days from Site work and the
// cost from the budget. Each block has its option bill.opt.qs_*.
import {
  homePath,
  qsFlag,
  qsPath,
  qsView,
} from "../../../shared/billHome.js";
import { buildHome } from "../../platform/widgets/home.js";
import { budgetMargin, current } from "../bud/service.js";
import { workItems } from "../ctr/budgetComparison.js";
import { projectData } from "../ctr/home.js";
import { shareBp, projectComparison } from "./billingComparison.js";
import { mulDiv, priced, sum } from "./calc.js";
import { nextBill, rulesOf } from "./dashboard.js";
import { daysAfter } from "./followups.js";
import { link } from "./home.js";
import { optionsOf } from "./options.js";
import { billProjects, billScope, may } from "./service.js";
const all = (g, sql, ...args) => g.s.all(sql, g.s.c, g.projectId, ...args),
  age = (g, day) => (day ? Math.max(0, daysAfter(g.day, day.slice(0, 10))) : null),
  oldest = (days) => (days.length ? Math.max(...days) : null);
// ---------- 1. the money chain ----------
// Work that Site approved and the client's book does not have yet, at the rate of
// the client's BOQ. A row in another unit than its item has no value here.
function siteWork(g) {
  const rows = all(
      g,
      `SELECT m.day,m.unit,m.quantity_milli,l.rate_paise,l.unit AS item_unit FROM site_daily_measures m LEFT JOIN proj_boq_lines l ON l.id=m.boq_line_id AND l.deleted_at IS NULL
       WHERE m.company_id=? AND m.project_id=? AND m.state='APPROVED' AND m.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM bill_mb_entries e,json_each(e.source_ids_json) x WHERE e.company_id=m.company_id AND e.state<>'WITHDRAWN' AND e.deleted_at IS NULL AND x.value=m.id) ORDER BY m.day`,
    ),
    known = rows.filter((r) => r.rate_paise && r.unit === r.item_unit);
  return {
    paise: known.reduce((n, r) => n + priced(r.quantity_milli, r.rate_paise), 0),
    unpriced: rows.length - known.length,
    oldestOn: known[0]?.day ?? null,
  };
}
// Executed, measured, billed, certified, received. The gap of a step is the work
// that has not come that far, and how long the oldest of it has waited.
function chain(g, x) {
  const site = siteWork(g),
    measured = x.billedPaise + x.unbilled.amountPaise,
    executed = measured + site.paise,
    lag = (list, key) => oldest(list.map((b) => age(g, b[key])).filter((n) => n !== null)),
    sent = all(
      g,
      "SELECT submitted_on FROM bill_bills WHERE company_id=? AND project_id=? AND state='SUBMITTED' AND bill_kind_detail<>'ESCALATION' AND deleted_at IS NULL",
    ),
    owed = all(
      g,
      `SELECT certified_on FROM bill_bills WHERE company_id=? AND project_id=? AND id IN (SELECT value FROM json_each(?))`,
      JSON.stringify(x.figures.receivable.bills.map((b) => b.id)),
    ),
    step = (key, paise, gapPaise = null, days = null) => ({ key, paise, gapPaise, days });
  return {
    projectId: g.projectId,
    name: x.name,
    wipPaise: executed - x.billedPaise,
    unpriced: site.unpriced + x.unbilled.unpriced,
    stagesKnown: x.unbilled.stagesKnown,
    steps: [
      step("executed", executed),
      step("measured", measured, site.paise, age(g, site.oldestOn)),
      step("billed", x.billedPaise, x.unbilled.amountPaise, age(g, x.unbilled.oldestOn)),
      step("certified", x.certifiedPaise, x.billedPaise - x.certifiedPaise, lag(sent, "submitted_on")),
      step("received", x.receivedPaise, x.certifiedPaise - x.receivedPaise, lag(owed, "certified_on")),
    ],
  };
}
// ---------- 2. is the next bill ready ----------
function readiness(g, next) {
  if (!next) return null;
  const { bill } = next,
    items = bill
      ? all(
          g,
          "SELECT * FROM bill_client_bill_items WHERE company_id=? AND project_id=? AND bill_id=? AND deleted_at IS NULL",
          bill.id,
        )
      : [],
    open = all(
      g,
      "SELECT state FROM bill_mb_entries WHERE company_id=? AND project_id=? AND state IN ('DRAFT','SUBMITTED') AND measured_on<=? AND deleted_at IS NULL",
      next.cutOffOn,
    ).length,
    entries = bill
      ? all(
          g,
          "SELECT e.drawing_ref,e.drawing_id,e.photo_ids_json,e.eligibility_json FROM bill_mb_entries e JOIN bill_client_bill_items i ON i.id=e.item_id WHERE e.company_id=? AND e.project_id=? AND i.bill_id=? AND e.deleted_at IS NULL AND i.deleted_at IS NULL",
          bill.id,
        )
      : [],
    held = items.filter((i) => i.held),
    gates = entries.flatMap((e) => JSON.parse(e.eligibility_json)),
    unseen = gates.some((x) => ["RFI", "NCR"].includes(x.gate) && x.word === "NOT_CHECKED"),
    line = (key, label, word, more = {}) => ({ key, label, word, ...more }),
    // So many of all the lines have it.
    counted = (key, label, list, has) => {
      const good = list.filter(has).length;
      return line(key, label, !list.length ? "NOT_CHECKED" : good === list.length ? "READY" : "NOT_READY", {
        done: good,
        of: list.length,
      });
    },
    papers = [
      ...entries.map((e) => ({ drawing: e.drawing_ref || e.drawing_id, photos: JSON.parse(e.photo_ids_json) })),
      ...items
        .filter((i) => i.stage_id)
        .map((i) => ({ drawing: JSON.parse(i.drawing_refs_json).length, photos: JSON.parse(i.photo_ids_json) })),
    ];
  return {
    projectId: g.projectId,
    id: next.id,
    reference: next.reference,
    cutOffOn: next.cutOffOn,
    amountPaise: next.amountPaise,
    daysLeft: daysAfter(next.cutOffOn, g.day),
    link: next.id ? link("/bill/client-bills", g.projectId, next.id) : null,
    lines: [
      line("measured", "Measurements checked", !items.length || open ? "NOT_READY" : "READY", { open }),
      counted("drawings", "Drawings referred", papers, (p) => p.drawing),
      line(
        "tests",
        "Test reports and RFIs closed",
        held.length ? "NOT_READY" : !items.length || unseen ? "NOT_CHECKED" : "READY",
        { records: [...new Set(held.map((i) => i.held_source_no).filter(Boolean))] },
      ),
      line("deductions", "Deductions worked out", bill?.gross_paise && bill.net_paise !== null ? "READY" : "NOT_READY"),
      counted("photos", "Photos", papers, (p) => p.photos.length),
      // The lines that the bill itself asks for before it can leave.
      ...next.lines
        .filter((l) => !["MEASURED", "GATES", "DEDUCTIONS"].includes(l.key) && l.word !== "NOT_NEEDED")
        .map((l) =>
          line(
            l.key,
            l.label,
            { DONE: "READY", OVERRIDDEN: "READY", MISSING: "NOT_READY" }[l.word] ?? "NOT_CHECKED",
            { reason: l.reason ?? null, minimumPaise: l.minimumPaise ?? null },
          ),
        ),
    ],
  };
}
// ---------- 3. the subcontractors ----------
const paperRow = (g, d, money, paise) => ({
  id: d.id,
  projectId: g.projectId,
  reference: d.reference,
  name: d.name,
  days: age(g, d.updated_at),
  ...(money && { amountPaise: paise }),
  link: d.path + "?" + new URLSearchParams({ project: g.projectId, id: d.id }),
});
function subcontract(g) {
  if (!may(g, "ctr.subhome.view")) return null;
  const x = projectData(g.deps, g.actor, g.s, g.projectId),
    money = may(g, "ctr.statement.view");
  return {
    projectId: g.projectId,
    measurements: x.measurements
      .filter((m) => m.state === "SUBMITTED")
      .map((m) => paperRow(g, m, money, m.amount_paise)),
    bills: x.bills
      .filter((b) => b.state === "SUBMITTED")
      .map((b) => paperRow(g, b, money, b.net_paise)),
    notes: x.notes.map((n) => paperRow(g, n, money, n.amount_paise)),
    ...(money && {
      advancePaise: sum(x.running, "advance"),
      retentionPaise: sum(x.orders, "retention"),
    }),
  };
}
// ---------- 4. the margin of an item ----------
// Our subcontractor against the client for the same work and the same unit: the
// rates side by side, and what we paid for against what the client certified.
function margins(g) {
  if (!may(g, "ctr.statement.view")) return [];
  const rates = new Map(
      all(
        g,
        `SELECT w.code,l.unit,l.rate_paise FROM proj_boq_lines l JOIN proj_wbs w ON w.id=l.wbs_id JOIN proj_records r ON r.id=l.record_id
         WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND r.deleted_at IS NULL AND l.unit<>'lot' ORDER BY r.created_at,r.reference`,
      ).map((l) => [l.code + "|" + l.unit, l.rate_paise]),
    ),
    certified = new Map(
      all(
        g,
        `SELECT i.wbs_code,i.unit,sum(coalesce(i.certified_milli,i.this_milli)) milli FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
         WHERE i.company_id=? AND i.project_id=? AND i.item_kind='BOQ' AND i.held=0 AND i.wbs_code IS NOT NULL AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state='CERTIFIED' GROUP BY 1,2`,
      ).map((l) => [l.wbs_code + "|" + l.unit, l.milli]),
    ),
    own = new Map(
      all(
        g,
        "SELECT id,rate_paise,client_rate_paise FROM ctr_work_order_items WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
      ).map((i) => [i.id, i]),
    );
  return workItems(g)
    .filter((i) => i.orderMilli > 0 || i.billedMilli > 0)
    .map((i) => {
      const key = i.wbs + "|" + i.unit,
        { rate_paise: ratePaise, client_rate_paise: named } = own.get(i.id),
        clientRatePaise = named || (rates.get(key) ?? null),
        certifiedMilli = certified.get(key) ?? null,
        beyond = certifiedMilli === null ? 0 : Math.max(0, i.billedMilli - certifiedMilli);
      return {
        id: i.id,
        projectId: g.projectId,
        reference: i.reference,
        name: i.subcontractor,
        description: i.description,
        wbsCode: i.wbs,
        unit: i.unit,
        ratePaise,
        clientRatePaise,
        measuredMilli: i.measuredMilli,
        paidMilli: i.billedMilli,
        certifiedMilli,
        beyondMilli: beyond,
        word: beyond
          ? "PAID_ABOVE"
          : clientRatePaise !== null && ratePaise > clientRatePaise
            ? "RATE_ABOVE"
            : certifiedMilli === null
              ? "UNKNOWN"
              : "OK",
        link:
          (i.source === "OPENING" ? "/ctr/opening-work-orders?" : "/ctr/work-orders?") +
          new URLSearchParams({ project: g.projectId, id: i.orderId }),
      };
    });
}
const bad = (r) => Number(["PAID_ABOVE", "RATE_ABOVE"].includes(r.word)),
  // What needs a look comes first, whatever its project.
  worstFirst = (a, b) => bad(b) - bad(a) || a.reference.localeCompare(b.reference),
  longestFirst = (a, b) => (b.days ?? 0) - (a.days ?? 0);
// ---------- 5. deviations, extra items, instructions ----------
function variations(g) {
  const rates = new Map(
      all(
        g,
        "SELECT i.item_code,i.rate_paise FROM bill_client_bill_items i WHERE i.company_id=? AND i.project_id=? AND i.item_kind='BOQ' AND i.rate_paise>0 AND i.deleted_at IS NULL ORDER BY i.created_at",
      ).map((i) => [i.item_code, i.rate_paise]),
    ),
    row = (d, kind, description, amountPaise, since) => ({
      id: d.id,
      projectId: g.projectId,
      reference: d.reference,
      kind,
      description,
      amountPaise,
      withClient: d.state === "WITH_CLIENT",
      days: age(g, since),
      rateNeeded: false,
      link: link(
        kind === "Deviation" ? "/bill/deviations" : kind === "Client instruction" ? "/bill/instructions" : "/bill/extra-items",
        g.projectId,
        d.id,
      ),
    });
  return [
    ...all(
      g,
      "SELECT * FROM bill_deviation_statements WHERE company_id=? AND project_id=? AND state NOT IN ('WITHDRAWN','CLOSED') AND deleted_at IS NULL",
    ).map((d) => {
      const more = d.executed_milli + d.forecast_milli - d.contract_milli,
        rate = rates.get(d.item_code);
      return {
        ...row(
          d,
          "Deviation",
          d.item_code + " " + d.description,
          rate ? Math.sign(more) * priced(Math.abs(more), rate) : null,
          d.sent_on ?? d.statement_on,
        ),
        deviationBp: d.deviation_bp,
      };
    }),
    ...all(
      g,
      "SELECT * FROM bill_extra_items WHERE company_id=? AND project_id=? AND state NOT IN ('WITHDRAWN','REJECTED','APPROVED') AND deleted_at IS NULL",
    ).map((d) => ({
      ...row(
        d,
        { EXTRA: "Extra item", SUBSTITUTED: "Substituted item", CHANGE_OF_SCOPE: "Change of scope" }[d.kind],
        d.description,
        d.amount_paise,
        d.sent_on ?? d.created_at,
      ),
      // A rate that is not in the schedule stands on its own analysis.
      rateNeeded: d.kind !== "CHANGE_OF_SCOPE" && !(d.rate_paise && d.rate_basis),
    })),
    // An instruction for extra work that nobody has made an item of.
    ...all(
      g,
      `SELECT * FROM bill_client_instructions i WHERE company_id=? AND project_id=? AND state<>'WITHDRAWN' AND leads_to IN ('EXTRA','SUBSTITUTED','CHANGE_OF_SCOPE') AND deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM bill_extra_items x WHERE x.instruction_id=i.id AND x.deleted_at IS NULL)`,
    ).map((d) => ({ ...row(d, "Client instruction", d.description, null, d.given_on), rateNeeded: true })),
  ];
}
// ---------- 6. price variation of the quarter, and the material ----------
const quarterOf = (day) => {
  const from = Math.floor((Number(day.slice(5, 7)) - 1) / 3) * 3 + 1,
    two = (n) => String(n).padStart(2, "0");
  return {
    from: day.slice(0, 5) + two(from) + "-01",
    to: new Date(Date.UTC(Number(day.slice(0, 4)), from + 2, 0)).toISOString().slice(0, 10),
  };
};
function escalation(g) {
  const quarter = quarterOf(g.day),
    bills = all(
      g,
      "SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND bill_kind_detail='ESCALATION' AND state NOT IN ('CERTIFIED','WITHDRAWN','SUPERSEDED') AND period_to>=? AND period_from<=? AND deleted_at IS NULL ORDER BY period_to,reference",
      quarter.from,
      quarter.to,
    );
  return {
    projectId: g.projectId,
    ...quarter,
    bills: bills.map((b) => ({
      id: b.id,
      reference: b.reference,
      amountPaise: b.gross_paise,
      note: b.note,
      withClient: b.state === "SUBMITTED",
      link: link("/bill/price-variation", g.projectId, b.id),
    })),
    // The newest check of each material.
    materials: all(
      g,
      `SELECT * FROM bill_consumption_checks c WHERE company_id=? AND project_id=? AND deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM bill_consumption_checks n WHERE n.company_id=c.company_id AND n.project_id=c.project_id AND n.material=c.material AND n.deleted_at IS NULL AND (n.checked_on,n.id)>(c.checked_on,c.id)) ORDER BY material`,
    ).map((c) => ({
      id: c.id,
      projectId: g.projectId,
      reference: c.reference,
      material: c.material,
      unit: c.unit,
      on: c.checked_on,
      theoreticalMilli: c.theoretical_milli,
      actualMilli: c.actual_milli,
      differenceBp: c.difference_bp,
      limitBp: c.difference_bp < 0 ? c.minus_bp : c.plus_bp,
      beyondMilli: c.beyond_milli,
      word: c.word,
    })),
  };
}
// ---------- 7. sale value against cost ----------
function budgetRow(g, x) {
  if (!may(g, "bud.budget.view")) return null;
  const d = current(g);
  if (!d) return { projectId: g.projectId, name: x.name, salePaise: x.salePaise, costPaise: null };
  const m = budgetMargin(g, d);
  return {
    projectId: g.projectId,
    name: x.name,
    salePaise: m.salePaise,
    costPaise: m.costPaise,
    marginPaise: m.salePaise - m.costPaise,
    marginBp: Math.sign(m.salePaise - m.costPaise) * mulDiv(Math.abs(m.salePaise - m.costPaise), 10000, m.salePaise),
    billedBp: shareBp(x.billedPaise, x.salePaise),
    low: m.warning,
    link: "/budgets?" + new URLSearchParams({ project: g.projectId }),
  };
}
// ---------- the page ----------
function load(deps, actor, projects, asked) {
  const groups = projects.map((p) => {
    const g = billScope(deps, actor, p.code, qsView, qsFlag),
      rules = rulesOf(g),
      opt = rules?.opt ?? optionsOf(g, null),
      x = projectComparison(g),
      on = (key) => opt("qs_" + key);
    return {
      g,
      x,
      on,
      chain: chain(g, x),
      next: on("next_bill") ? readiness(g, nextBill(g, rules)) : null,
      sub: on("subcontract") ? subcontract(g) : null,
      margin: on("margin") ? margins(g) : [],
      variations: on("variations") ? variations(g) : [],
      escalation: on("escalation") ? escalation(g) : null,
      budget: on("budget") ? budgetRow(g, x) : null,
    };
  });
  // A block goes when it is off in every project; one project may keep it.
  const block = (key, read) =>
      groups.some((v) => v.on(key)) ? groups.filter((v) => v.on(key)).flatMap(read).filter(Boolean) : null,
    flat = (read) => groups.flatMap(read),
    open = flat((v) => v.variations),
    alarms = flat((v) => v.margin).filter(bad),
    bills = flat((v) => [...(v.sub?.bills ?? []), ...(v.sub?.measurements ?? [])]),
    unpaid = (v) => v.x.figures.receivable.amountPaise,
    due = (v) => sum(v.escalation?.bills ?? []),
    above = flat((v) => v.escalation?.materials ?? []).filter((m) => m.word === "ABOVE");
  const tile = (key, formula, value, more = {}) => ({
    key,
    formula,
    unit: "paise",
    link: qsPath + "?" + new URLSearchParams({ project: asked }),
    value: groups.reduce((n, v) => n + value(v), 0),
    values: groups.map(value),
    ...more,
  });
  const work = [
    ...alarms.map((r) => ({
      id: "margin-" + r.id,
      project: r.projectId,
      kind: r.word,
      no: r.reference,
      text: r.description,
      link: r.link,
    })),
    ...above.map((m) => ({
      id: "material-" + m.id,
      project: m.projectId,
      kind: "MATERIAL",
      no: m.reference,
      text: m.material,
      quantityMilli: m.beyondMilli,
      unit: m.unit,
      link: homePath + "?" + new URLSearchParams({ project: m.projectId }),
    })),
    ...flat((v) =>
      (v.next?.lines ?? [])
        .filter((l) => l.word === "NOT_READY")
        .map((l) => ({
          id: "ready-" + v.g.projectId + "-" + l.key,
          project: v.g.projectId,
          kind: "NOT_READY",
          no: v.next.reference,
          text: l.label,
          link: v.next.link,
        })),
    ),
  ];
  return {
    extra: {
      available: projects,
      blocks: {
        chain: block("chain", (v) => v.chain),
        next_bill: block("next_bill", (v) => v.next),
        subcontract: block("subcontract", (v) => v.sub),
        margin: block("margin", (v) => v.margin)?.sort(worstFirst) ?? null,
        variations: block("variations", (v) => v.variations)?.sort(longestFirst) ?? null,
        escalation: block("escalation", (v) => v.escalation),
        budget: block("budget", (v) => v.budget),
      },
      checkNow: work,
    },
    tiles: [
      tile("wip", "Work that Site approved, that is measured or that is achieved, and is not with the client yet", (v) => v.chain.wipPaise),
      tile("receivable", "Certified net of each bill, less the money received for it", unpaid, {
        overduePaise: flat((v) => v.x.figures.overdue).reduce((n, o) => n + o.amountPaise, 0),
      }),
      tile("variations", "Deviations, extra items and client instructions without a decision", (v) => v.variations.length, {
        unit: "count",
        withClientPaise: sum(open.filter((r) => r.withClient)),
        rates: open.filter((r) => r.rateNeeded).length,
      }),
      tile("margin", "Items that we pay above the rate or above the certified quantity of the client", (v) => v.margin.filter(bad).length, {
        unit: "count",
        tone: alarms.length ? "error" : "",
      }),
      tile("subBills", "Measurements and running account bills of subcontractors that wait", (v) => (v.sub?.bills.length ?? 0) + (v.sub?.measurements.length ?? 0), {
        unit: "count",
        days: oldest(bills.map((b) => b.days)),
      }),
      tile("escalation", "Price variation bills of this quarter that are not certified yet", due, {
        bills: flat((v) => v.escalation?.bills ?? []).length,
      }),
    ],
    chips: [],
    // The alert strip of the dashboards reads what is late from here.
    work: [],
    chart: null,
  };
}
export function getQs(deps, { actor, query: q = {} }) {
  const projectId = q.projectId || "all",
    projects = billProjects(deps, actor, projectId, qsView, qsFlag);
  return buildHome(actor, {
    module: "bill",
    projectId,
    deps,
    view: "qs",
    sections: {
      permission: qsView,
      projects: projects.map((p) => ({ code: p.code, name: p.name })),
      clock: deps.clock,
      load: ({ projects: chosen }) => load(deps, actor, chosen, projectId),
    },
  });
}
export const routes = [["get", "/bill/qs/home", qsView, getQs]];
