import { settingOf } from "./values.js";
import { check } from "../eng/validators.js";
import { today, store } from "../updates/store.js";
import { ctrScope, chooseProject } from "./service.js";
import { can } from "../../platform/authz/index.js";
import {
  moneyView,
  budgetView,
  budgetWords,
} from "../../../shared/subcontracts.js";
import { projectLines, wordOf } from "./budgetComparison.js";
import { createHash } from "node:crypto";
import { reportPaper } from "../core/reportPaper.js";
const view = "ctr.jms.view",
  flag = "ff.ctr.p1709";
export function ncrs(g, line) {
  return g.s
    .all(
      "SELECT * FROM ctr_jms_ncrs WHERE company_id=? AND project_id=? AND line_id=?",
      g.s.c,
      g.projectId,
      line,
    )
    .map((n) => ({
      ...n,
      held: !["CLOSED", "CONCESSION_APPROVED"].includes(n.status),
      age: Math.max(
        0,
        Math.floor(
          (Date.parse(today(g.deps)) - Date.parse(n.created_at.slice(0, 10))) /
            86400000,
        ),
      ),
    }));
}
function scoped(d, a, q) {
  const s = store(d, a),
    id = q.workOrderId || "",
    o =
      id &&
      s.one(
        "SELECT * FROM ctr_work_orders WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
        s.c,
        id,
        id,
      );
  check(!id || o, 404, "Work order unavailable");
  const { project, projects } = chooseProject(
    d,
    a,
    q.projectId && q.projectId !== "all" ? q.projectId : o?.project_id,
    view,
  );
  const g = ctrScope(d, a, project, view, flag);
  check(!o || o.project_id === project, 403, "Wrong project");
  const orders = s.all(
    "SELECT id,reference,revision FROM ctr_work_orders WHERE company_id=? AND project_id=? AND state IN ('APPROVED','ISSUED','CLOSED') AND deleted_at IS NULL ORDER BY reference",
    s.c,
    project,
  );
  check(
    !id || orders.some((x) => x.id === o.id),
    422,
    "Choose an approved work order",
  );
  return {
    ...g,
    orders,
    projects,
    o: o || orders[0],
    money: can(a, moneyView, { projectId: project }),
  };
}
export function pool(d, a, q, holds = false) {
  const g = scoped(d, a, q),
    { s, orders, projectId, projects, money } = g,
    rows = [];
  for (const o of orders.filter((x) => !q.workOrderId || x.id === g.o.id)) {
    const lines = s.all(
      `SELECT l.*,m.reference,m.state FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id WHERE m.work_order_id=? AND m.company_id=? AND m.project_id=? AND m.deleted_at IS NULL AND l.deleted_at IS NULL AND m.state IN ('APPROVED','BILLED') ORDER BY m.reference,l.position`,
      o.id,
      s.c,
      projectId,
    );
    for (const l of lines) {
      const used = s.one(
        `SELECT sum(abs(x.quantity_milli)) qty,count(*) n FROM ctr_bill_lines x JOIN ctr_bills b ON b.id=x.bill_id WHERE x.measurement_id=? AND x.work_order_item_id=? AND x.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state NOT IN ('REJECTED','CANCELLED','WITHDRAWN')`,
        l.measurement_id,
        l.work_order_item_id,
      );
      const remaining = l.quantity_milli - (used.qty || 0);
      if (remaining <= 0 && (!l.balance_of || used.n)) continue;
      const all = ncrs(g, l.id),
        open = all.filter((x) => x.held);
      if (holds !== !!open.length) continue;
      const rate = Math.min(
        l.rate_paise,
        ...all
          .filter(
            (x) =>
              x.status === "CONCESSION_APPROVED" &&
              x.reduced_rate_paise != null,
          )
          .map((x) => x.reduced_rate_paise),
      );
      const sign = l.correction_of ? -1 : 1;
      rows.push({
        id: l.id,
        order: o.reference,
        workOrderId: o.id,
        measurementId: l.measurement_id,
        itemId: l.work_order_item_id,
        reference: l.reference,
        description: l.description,
        location: l.location,
        quantity: sign * remaining,
        unit: l.unit,
        holds: open,
        ...(money && {
          rate,
          amount:
            sign *
            (l.balance_of
              ? l.amount_paise
              : Math.round((rate * remaining * l.part_bp) / 1e7)),
        }),
      });
    }
  }
  return { orders, projects, project: projectId, rows };
}
export function abstract(d, a, q) {
  const g = scoped(d, a, q),
    { s, o, orders, projectId: p, projects } = g,
    upTo = q.upTo || today(d);
  check(
    /^\d{4}-\d\d-\d\d$/.test(upTo) &&
      isFinite(Date.parse(upTo)) &&
      new Date(upTo).toISOString().startsWith(upTo),
    422,
    "Check date",
  );
  const all = projectLines(g);
  const pending = s
    .all(
      "SELECT data FROM ctr_wo_revisions WHERE company_id=? AND project_id=? AND state='SUBMITTED' AND kind='AMEND' AND deleted_at IS NULL AND substr(created_at,1,10)<=?",
      s.c,
      p,
      upTo,
    )
    .flatMap((x) => [
      ...new Map(
        (JSON.parse(x.data).gates || [])
          .filter(Boolean)
          .map((g) => [JSON.stringify([g.wbsCode, g.item, g.costCode]), g]),
      ).values(),
    ]);
  for (const b of all) {
    const extra = pending
      .filter(
        (x) =>
          x?.wbsCode === b.wbs &&
          x.item === b.name &&
          x.costCode === b.costCode,
      )
      .reduce((n, x) => n + x.amountPaise, 0);
    if (extra && b.budgetPaise) {
      const forecast = b.forecastPaise + extra;
      b.word = wordOf(
        b.budgetPaise,
        forecast,
        settingOf(s, p, "ctr.budget_warn_pct"),
      );
      b.usedBp = Math.round((10000 * forecast) / b.budgetPaise);
    }
  }
  const list = s.all(
    `SELECT i.*,o.reference FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id WHERE i.company_id=? AND i.project_id=? AND o.state IN ('APPROVED','ISSUED','CLOSED') AND i.deleted_at IS NULL AND o.deleted_at IS NULL ORDER BY o.reference,i.position`,
    s.c,
    p,
  );
  const parts = list.map((i) => {
    const item = i.id;
    const measured =
      i.certified_milli +
      s.one(
        `SELECT coalesce(sum(CASE WHEN l.correction_of IS NULL THEN l.quantity_milli ELSE -l.quantity_milli END),0) n FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id WHERE l.work_order_item_id=? AND m.state IN ('APPROVED','BILLED') AND coalesce(m.checked_on,m.measured_to)<=? AND m.deleted_at IS NULL AND l.deleted_at IS NULL`,
        item,
        upTo,
      ).n;
    const billed =
      i.certified_milli +
      s.one(
        `SELECT coalesce(sum(l.quantity_milli),0) n FROM ctr_bill_lines l JOIN ctr_bills b ON b.id=l.bill_id WHERE l.work_order_item_id=? AND b.state='APPROVED' AND coalesce(b.approved_on,b.billed_on)<=? AND b.deleted_at IS NULL AND l.deleted_at IS NULL`,
        item,
        upTo,
      ).n;
    const b = all.find((x) => x.items.some((y) => y.id === item));
    const boq = s.one(
      `SELECT b.* FROM proj_boq_lines b JOIN proj_wbs w ON w.id=b.wbs_id JOIN proj_records r ON r.id=b.record_id WHERE b.project_id=? AND b.company_id=? AND w.code=? AND b.deleted_at IS NULL AND r.state='APPROVED' AND (? IS NULL OR b.id=?) ORDER BY b.created_at DESC LIMIT 1`,
      p,
      s.c,
      i.wbs_code,
      i.boq_line_id,
      i.boq_line_id,
    );
    const client =
      boq?.unit === i.unit
        ? s.one(
            `SELECT sum(l.certified_milli) n FROM bill_client_lines l JOIN bill_client_bills b ON b.id=l.bill_id WHERE l.boq_line_id=? AND l.company_id=? AND l.project_id=? AND b.posted_on<=? AND b.deleted_at IS NULL AND l.deleted_at IS NULL`,
            boq.id,
            s.c,
            p,
            upTo,
          ).n
        : null;
    return {
      id: item,
      order: i.reference,
      description: i.description,
      boqId: boq?.id,
      code: i.client_boq_code || boq?.item_code || i.wbs_code,
      wbs: i.wbs_code,
      unit: i.unit,
      ordered: i.quantity_milli,
      measured,
      billed,
      unbilled: measured - billed,
      balance: i.quantity_milli - measured,
      done: i.quantity_milli
        ? Math.round((measured * 10000) / i.quantity_milli) / 100
        : 0,
      budget: b?.budgetMilli,
      budgetUnit: b?.unit,
      budgetAmount: can(a, budgetView, { projectId: p })
        ? b?.budgetPaise
        : null,
      word: budgetWords[b?.word || "MISSING"],
      usage: b?.usedBp,
      client,
      boqQuantity: boq?.quantity_milli,
    };
  });
  const rows = parts.filter((x) => x.order === o?.reference);
  const reconciliation = [];
  for (const row of rows) {
    row.parts = parts
      .filter((x) => x.unit === row.unit && x.boqId && x.boqId === row.boqId)
      .map((x) => ({ order: x.order, measured: x.measured }));
    row.total = row.parts.reduce((n, x) => n + x.measured, 0);
    row.difference = row.client == null ? null : row.total - row.client;
    if (reconciliation.some((x) => x.wbs === row.wbs && x.unit === row.unit))
      continue;
    const plan = s.one(
      `SELECT sum(round(a.quantity_milli*a.progress_bp/10000.0)) n FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id WHERE a.company_id=? AND a.project_id=? AND a.wbs_code=? AND a.unit=? AND a.starts<=? AND a.deleted_at IS NULL AND d.deleted_at IS NULL AND d.state='APPROVED'`,
      s.c,
      p,
      row.wbs,
      row.unit,
      upTo,
    ).n;
    const group = parts.filter((x) => x.wbs === row.wbs && x.unit === row.unit),
      measured = group.reduce((n, x) => n + x.measured, 0);
    const client = group.every((x) => x.client != null)
      ? [...new Map(group.map((x) => [x.boqId, x.client])).values()].reduce(
          (n, x) => n + x,
          0,
        )
      : null;
    reconciliation.push({
      wbs: row.wbs,
      unit: row.unit,
      plan,
      client,
      measured,
      word:
        plan == null && client == null
          ? "No records"
          : [plan, client].every((x) => x == null || x === measured)
            ? "Same"
            : "Differs",
    });
  }
  const history = o
    ? s
        .all(
          `SELECT id,reference,state,review_json FROM ctr_measurements WHERE work_order_id=? AND measured_to<=? AND deleted_at IS NULL ORDER BY reference`,
          o.id,
          upTo,
        )
        .map((x) => {
          const r = JSON.parse(x.review_json || "{}");
          return {
            id: x.id,
            reference: x.reference,
            state: x.state,
            qs: r.qs,
            pm: r.pm,
            tests: x.state === "APPROVED" ? r.tests : [],
          };
        })
    : [];
  return {
    orders,
    projects,
    project: p,
    order: o,
    upTo,
    rows,
    reconciliation,
    history,
  };
}
export const reportKey = "ctr-measurement-abstract";
export function sheet(d, a, q) {
  const x = abstract(d, a, q);
  const columns = [
    "code",
    "wbs",
    "description",
    "unit",
    "ordered",
    "measured",
    "billed",
    "unbilled",
    "balance",
    "done",
    "budget",
    "word",
    "client",
    "difference",
  ].map((key, i) => ({
    key,
    label: [
      "BOQ",
      "WBS",
      "Item",
      "Unit",
      "Ordered",
      "Measured",
      "Billed",
      "Not billed",
      "Balance",
      "Done %",
      "Budget",
      "Status",
      "Client",
      "Difference",
    ][i],
    width: i === 2 ? 36 : 16,
  }));
  const rows = x.rows.map((r) =>
    Object.fromEntries(
      columns.map(({ key }, i) => [
        key,
        i >= 4 && i !== 9 && i !== 11
          ? r[key] == null
            ? "—"
            : (r[key] / 1000).toFixed(3)
          : r[key],
      ]),
    ),
  );
  const data = {
    key: "measurement-abstract",
    logKey: reportKey,
    title: "Abstract of quantities",
    name: x.order?.reference,
    projectId: x.project,
    asOf: x.upTo,
    filters: { workOrderId: x.order?.id, upTo: x.upTo },
    rows,
    columns,
  };
  return {
    ...data,
    digest: createHash("sha256").update(JSON.stringify(data)).digest("hex"),
  };
}
export function exportAbstract(d, r) {
  if (!r.query.format) return abstract(d, r.actor, r.query);
  check(["pdf", "xlsx"].includes(r.query.format), 422, "Choose Excel or PDF");
  return reportPaper(d, r.actor, sheet(d, r.actor, r.query), r.query);
}
