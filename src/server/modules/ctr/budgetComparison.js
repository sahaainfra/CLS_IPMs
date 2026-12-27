import { createHash } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import {
  budgetView,
  budgetWords,
  comparisonWays,
  homeFlag,
  moneyView,
  notPaidWord,
  subHomeView,
} from "../../../shared/subcontracts.js";
import { comparisonReportKey } from "../../../shared/subcontractReports.js";
import { fullDate } from "../../../shared/longDate.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { budgetInForce } from "../proc/service.js";
import { store, today } from "../updates/store.js";
import { settingOf } from "./values.js";
// The one place that works out how subcontract work stands against its budget.
// The dashboard, the papers, the statements and the reports all ask here.
export const ordered = ["APPROVED", "ISSUED", "CLOSED"],
  live = ["APPROVED", "ISSUED"],
  asked = ["DRAFT", "SUBMITTED", "RETURNED"];
const zero = {
    orderPaise: 0,
    pendingPaise: 0,
    measuredPaise: 0,
    billedPaise: 0,
    orderMilli: 0,
    pendingMilli: 0,
    measuredMilli: 0,
    billedMilli: 0,
  },
  parts = Object.keys(zero),
  rank = Object.keys(budgetWords);
const add = (to, from) => {
  for (const k of parts) to[k] += from[k];
};
const marks = (list) => "(" + list.map(() => "?").join() + ")";
const same = (a, b) => (a ?? "").toLowerCase() === (b ?? "").toLowerCase();
const read = (g, sql, ...args) => g.s.all(sql, g.s.c, g.projectId, ...args);
// The checked measurements and the approved bills of each work order item. What
// was certified before the ERP stands on the item itself.
function doneOn(g) {
  const done = new Map();
  const put = (rows, paise, milli) => {
    for (const r of rows) {
      const own = done.get(r.item) ?? { ...zero };
      own[paise] += r.paise;
      own[milli] += r.milli;
      done.set(r.item, own);
    }
  };
  const part = (lines, papers, link) => {
    const sign = lines==="ctr_measurement_lines"?"CASE WHEN l.correction_of IS NOT NULL THEN -1 ELSE 1 END":"1";
    return read(
      g,
      `SELECT l.work_order_item_id AS item,sum(l.amount_paise*${sign}) AS paise,sum(l.quantity_milli*${sign}) AS milli FROM ${lines} l JOIN ${papers} d ON d.id=l.${link}
       WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND d.deleted_at IS NULL AND d.state='APPROVED' GROUP BY l.work_order_item_id`,
    );
  };
  put(
    part("ctr_measurement_lines", "ctr_measurements", "measurement_id"),
    "measuredPaise",
    "measuredMilli",
  );
  put(
    part("ctr_bill_lines", "ctr_bills", "bill_id"),
    "billedPaise",
    "billedMilli",
  );
  return done;
}
// Every line of work that is ordered, or asks to be, with its own figures. A
// closed order is worth what was billed on it: the rest was given up.
export function workItems(g) {
  const done = doneOn(g);
  return read(
    g,
    `SELECT i.*,o.reference,o.source,o.paper_no,o.state,o.subcontractor_id,p.name AS subcontractor FROM ctr_work_order_items i
     JOIN ctr_work_orders o ON o.id=i.work_order_id JOIN ctr_subcontractors r ON r.id=o.subcontractor_id JOIN mdm_catalog p ON p.id=r.partner_id
     WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL AND o.deleted_at IS NULL AND o.state IN ${marks([...ordered, ...asked])}
     ORDER BY o.reference,i.position`,
    ...ordered,
    ...asked,
  ).map((i) => {
    const own = done.get(i.id) ?? zero,
      open = asked.includes(i.state),
      billedPaise = i.certified_paise + own.billedPaise,
      billedMilli = i.certified_milli + own.billedMilli,
      closed = i.state === "CLOSED";
    return {
      id: i.id,
      line: i.budget_line_id,
      wbs: i.wbs_code,
      costCode: i.cost_code,
      unit: i.unit,
      description: i.description,
      orderId: i.work_order_id,
      reference: i.reference,
      paperNo: i.paper_no,
      source: i.source,
      subcontractorId: i.subcontractor_id,
      subcontractor: i.subcontractor,
      amountPaise: i.amount_paise,
      orderPaise: open ? 0 : closed ? billedPaise : i.amount_paise,
      orderMilli: open ? 0 : closed ? billedMilli : i.quantity_milli,
      pendingPaise: open ? i.amount_paise : 0,
      pendingMilli: open ? i.quantity_milli : 0,
      measuredPaise: i.certified_paise + own.measuredPaise,
      measuredMilli: i.certified_milli + own.measuredMilli,
      billedPaise,
      billedMilli,
    };
  });
}
// The line in force of a work order item. An item keeps the line of the
// revision it was made on, so its line is followed to the revision of today.
function lineFinder(g, lines) {
  const all = new Map(
      read(
        g,
        "SELECT id,source_line_id FROM bud_lines WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
      ).map((l) => [l.id, l.source_line_id]),
    ),
    now = new Map();
  for (const line of lines)
    for (let id = line.id; id && !now.has(id); id = all.get(id))
      now.set(id, line);
  return (item) =>
    now.get(item.line) ??
    lines.find(
      (l) =>
        l.category === "SUBCONTRACT" &&
        l.wbs_code === item.wbs &&
        l.cost_code === item.costCode,
    );
}
export function wordOf(budgetPaise, forecastPaise, warnBp) {
  if (budgetPaise == null) return "MISSING";
  if (forecastPaise > budgetPaise) return "OVER";
  return forecastPaise * 10000 > budgetPaise * warnBp ? "CLOSE" : "WITHIN";
}
const usedBp = (budget, forecast) =>
  budget ? Math.round((forecast * 10000) / budget) : null;
// The figures of a row that follow from the others.
const worked = (r) => ({
  ...r,
  forecastPaise: r.orderPaise + r.pendingPaise,
  paidPaise: null,
  balancePaise: r.orderPaise - r.billedPaise,
  unbilledPaise: r.measuredPaise - r.billedPaise,
});
// The subcontract lines of the budget of one project, and every other line
// that a work order stands on.
export function projectLines(g) {
  const { budget: document, lines: budget } = budgetInForce(g),
    warn = settingOf(g.s, g.projectId, "ctr.budget_warn_pct"),
    find = lineFinder(g, budget),
    rows = new Map();
  const row = (key, l, item) => {
    if (!rows.has(key))
      rows.set(key, {
        id: key,
        project: g.projectId,
        budgetId: l ? document.id : null,
        wbs: l?.wbs_code ?? item.wbs,
        name: l?.resource ?? item.description,
        costCode: l?.cost_code ?? item?.costCode ?? null,
        unit: l?.unit ?? item.unit,
        budgetPaise: l?.amount_paise ?? null,
        budgetMilli: l?.quantity_milli ?? null,
        ...zero,
        items: [],
      });
    return rows.get(key);
  };
  for (const l of budget) if (l.category === "SUBCONTRACT") row(l.id, l, null);
  for (const item of workItems(g)) {
    const l = find(item),
      to = row(
        l?.id ?? "none:" + item.wbs + ":" + item.description.toLowerCase(),
        l,
        item,
      );
    add(to, item);
    to.items.push(item);
  }
  return [...rows.values()].map((r) => {
    const all = worked(r),
      { budgetPaise, budgetMilli, unit } = r,
      // Kilograms are never set against tonnes, or numbers against a lump sum.
      agree =
        budgetMilli != null &&
        r.items.length > 0 &&
        r.items.every((i) => same(i.unit, unit));
    return {
      ...all,
      leftPaise: budgetPaise == null ? null : budgetPaise - all.forecastPaise,
      usedBp: usedBp(budgetPaise, all.forecastPaise),
      word: wordOf(budgetPaise, all.forecastPaise, warn),
      check: agree
        ? {
            unit,
            budgetMilli,
            orderedMilli: r.orderMilli + r.pendingMilli,
            measuredMilli: r.measuredMilli,
            over:
              r.orderMilli + r.pendingMilli > budgetMilli ||
              r.measuredMilli > budgetMilli,
          }
        : null,
    };
  });
}
// Lines added up. The budget of a line counts once, whatever stands on it.
export function totalsOf(lines) {
  const known = lines.filter((l) => l.budgetPaise != null),
    total = { ...zero };
  for (const l of lines) add(total, l);
  const budgetPaise = known.reduce((n, l) => n + l.budgetPaise, 0),
    planned = known.reduce((n, l) => n + l.forecastPaise, 0),
    count = (word) => lines.filter((l) => l.word === word).length;
  return {
    ...worked(total),
    budgetPaise,
    // Work without a line has no budget that it could use.
    leftPaise: budgetPaise - planned,
    usedBp: usedBp(budgetPaise, planned),
    close: count("CLOSE"),
    over: count("OVER"),
    missing: count("MISSING"),
    word: worst(lines),
  };
}
const worst = (lines) =>
  lines.length
    ? rank[Math.max(...lines.map((l) => rank.indexOf(l.word)))]
    : null;
const labels = {
  workorder: (i) => ({
    id: i.orderId,
    orderId: i.orderId,
    source: i.source,
    title: i.reference,
    detail: [i.subcontractor, i.paperNo].filter(Boolean).join(" · "),
  }),
  subcontractor: (i) => ({
    id: i.subcontractorId,
    subcontractorId: i.subcontractorId,
    title: i.subcontractor,
    detail: "",
  }),
};
// A work order or a subcontractor has its own work, and the budget of the
// lines it works on. Others may work on the same line, so what is left and the
// word are those of the whole line.
function grouped(lines, by) {
  if (by === "line")
    return lines.map((l) => ({
      ...l,
      title: l.wbs,
      detail: l.name,
      orders: [...new Set(l.items.map((i) => i.reference))],
    }));
  if (by === "wbs")
    return [...Map.groupBy(lines, (l) => l.project + "|" + l.wbs)].map(
      ([id, own]) => ({
        ...totalsOf(own),
        id,
        budgetId: own.find((l) => l.budgetId)?.budgetId ?? null,
        project: own[0].project,
        title: own[0].wbs,
        detail: [...new Set(own.map((l) => l.name))].join(", "),
      }),
    );
  const groups = new Map(),
    label = labels[by];
  for (const line of lines)
    for (const item of line.items) {
      const { id, ...more } = label(item),
        key = line.project + "|" + id;
      if (!groups.has(key))
        groups.set(key, {
          ...more,
          id: key,
          project: line.project,
          own: { ...zero },
          lines: new Set(),
        });
      const to = groups.get(key);
      add(to.own, item);
      to.lines.add(line);
    }
  const rows = [...groups.values()].map(({ own, lines: on, ...more }) => {
    const { budgetPaise, leftPaise, usedBp: used, word } = totalsOf([...on]);
    return {
      ...worked(own),
      ...more,
      budgetPaise: word === "MISSING" && !budgetPaise ? null : budgetPaise,
      leftPaise: word === "MISSING" && !budgetPaise ? null : leftPaise,
      usedBp: used,
      word,
      shared: [...on].some(
        (l) => new Set(l.items.map((i) => label(i).id)).size > 1,
      ),
    };
  });
  // Budget that no order has touched, so that nothing of it is out of sight.
  const free = lines.filter((l) => !l.items.length);
  if (free.length)
    rows.push({
      ...totalsOf(free),
      id: "free",
      project: free.length === 1 ? free[0].project : null,
      title: "No work order yet",
      detail: [...new Set(free.map((l) => l.wbs))].join(", "),
    });
  return rows;
}
const moneyKeys = [
    "orderPaise",
    "pendingPaise",
    "forecastPaise",
    "measuredPaise",
    "billedPaise",
    "balancePaise",
    "unbilledPaise",
  ],
  budgetKeys = ["budgetPaise", "leftPaise", "usedBp"];
// Leaves out what the person may not read. The word stays.
export function shownTo(r, { money, budget }) {
  const { items: _, ...row } = r;
  for (const k of moneyKeys) if (!money) delete row[k];
  for (const k of budgetKeys) if (!budget) delete row[k];
  return row;
}
export function budgetComparison(deps, actor, q = {}) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, homeFlag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  const {
      projectId = "all",
      by = "line",
      wbs = "",
      workOrderId = "",
      subcontractorId = "",
    } = q,
    s = store(deps, actor);
  check(
    comparisonWays.some(([key]) => key === by),
    422,
    "Choose how to add up",
  );
  for (const v of [projectId, wbs, workOrderId, subcontractorId])
    check(!v || valid(v), 422, "Check the filters");
  const available = s
      .all(
        "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
        s.c,
      )
      .filter((p) => can(actor, subHomeView, { projectId: p.code })),
    projects = available.filter(
      (p) => projectId === "all" || p.code === projectId,
    );
  check(projects.length, 403, "Subcontracts access denied");
  const every = (right) =>
      projects.every((p) => can(actor, right, { projectId: p.code })),
    rights = { money: every(moneyView), budget: every(budgetView) };
  const mine = (i) =>
    (!workOrderId || i.orderId === workOrderId) &&
    (!subcontractorId || i.subcontractorId === subcontractorId);
  const lines = projects
    .flatMap((p) => projectLines({ deps, actor, s, projectId: p.code }))
    .filter(
      (l) =>
        (!wbs || l.wbs === wbs || l.wbs?.startsWith(wbs + ".")) &&
        ((!workOrderId && !subcontractorId) || l.items.some(mine)),
    );
  return {
    projects: available,
    projectId,
    by,
    rights,
    paidWord: notPaidWord,
    rows: grouped(lines, by).map((r) => shownTo(r, rights)),
    totals: shownTo(totalsOf(lines), rights),
  };
}
const money = (key, label) => ({ key, label, width: 16, type: "money" }),
  text = (key, label, width = 16) => ({ key, label, width, type: "text" });
export const percentOf = (bp) =>
  bp == null ? null : String(Number((bp / 100).toFixed(2))) + " %";
// The same answer as a report of the print kit.
export function comparisonReport(deps, actor, q = {}) {
  const { asOf, ...result } = comparisonSheet(deps, actor, q);
  return {
    key: "budget-comparison",
    logKey: comparisonReportKey,
    asOf,
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
function comparisonSheet(deps, actor, q) {
  const data = budgetComparison(deps, actor, q),
    { rights, by } = data;
  check(rights.money, 403, "Report access denied");
  const line = (r) => ({
    ...r,
    project: r.project ?? "",
    used: percentOf(r.usedBp),
    word: budgetWords[r.word] ?? "",
  });
  const way = comparisonWays.find(([key]) => key === by)[1],
    { wbs = "", workOrderId = "", subcontractorId = "" } = q;
  return {
    projectId: data.projectId,
    title: "Budget and work orders",
    name: way,
    asOf: today(deps),
    filters: { by, wbs, workOrderId, subcontractorId },
    columns: [
      text("project", "Project", 10),
      text(
        "title",
        way.slice(3).replace(/^./, (c) => c.toUpperCase()),
        18,
      ),
      text("detail", "Work", 26),
      ...(rights.budget ? [money("budgetPaise", "Budget")] : []),
      money("orderPaise", "Work order value"),
      money("pendingPaise", "Pending"),
      money("forecastPaise", "Forecast"),
      money("measuredPaise", "Measured"),
      money("billedPaise", "Billed"),
      money("balancePaise", "Balance to bill"),
      ...(rights.budget
        ? [money("leftPaise", "Budget left"), text("used", "Used", 10)]
        : []),
      text("word", "Status", 18),
    ],
    rows: data.rows.map(line),
    totals: {
      ...line(data.totals),
      title: data.rows.length + (data.rows.length === 1 ? " row" : " rows"),
      word: "",
    },
    notes:
      "Paid: " +
      notPaidWord +
      ". " +
      (["workorder", "subcontractor"].includes(by)
        ? "Budget of the lines worked on; the total counts each line once. "
        : "") +
      "Values without GST on " +
      fullDate(today(deps)),
  };
}
