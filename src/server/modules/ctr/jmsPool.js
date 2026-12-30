import { drawingRefsBlock } from "../engg/drawingRefs.js";
import { refsOf } from "./jmsDrawings.js";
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
import { workHolds } from "../core/workHolds.js";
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
export function pageBounds(q) {
  const limit = Number(q.limit ?? 50),
    offset = Number(q.offset ?? 0);
  check(
    Number.isSafeInteger(limit) &&
      limit > 0 &&
      Number.isSafeInteger(offset) &&
      offset >= 0,
    422,
    "Check page",
  );
  return { limit: Math.min(100, limit), offset };
}
export function pool(d, a, q, holds = false, editing = null) {
  const g = scoped(d, a, q),
    { s, orders, projectId, projects, money } = g,
    { limit, offset } = pageBounds(q),
    orderId = q.workOrderId ? g.o.id : "",
    rows = [],
    // Approved work whose hold point is still open waits, with its reason.
    waits = holds
      ? new Map()
      : workHolds(
          g,
          s.all(
            `SELECT l.id,l.wbs_code wbsCode,l.activity_id activityId,l.location,l.unit FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id
             WHERE m.company_id=? AND m.project_id=? AND m.state IN ('APPROVED','BILLED') AND l.wbs_code IS NOT NULL AND m.deleted_at IS NULL AND l.deleted_at IS NULL`,
            s.c,
            projectId,
          ),
        );
  const select = (waiting, limit, offset) => s.all(
    `
    WITH used AS (
      SELECT x.measurement_id,x.work_order_item_id,sum(abs(x.quantity_milli)) qty
      FROM ctr_bill_lines x JOIN ctr_bills b ON b.id=x.bill_id
      WHERE x.company_id=? AND x.project_id=? AND x.deleted_at IS NULL AND b.deleted_at IS NULL
        AND b.id<>? AND b.state NOT IN ('REJECTED','CANCELLED','WITHDRAWN')
      GROUP BY x.measurement_id,x.work_order_item_id
    ), quality AS (
      SELECT line_id,min(reduced_rate_paise) FILTER (WHERE status='CONCESSION_APPROVED') concession,
        json_group_array(json_object('reference',reference,'id',id,'status',status,'severity',severity,'created_at',created_at))
        FILTER (WHERE status NOT IN ('CLOSED','CONCESSION_APPROVED')) issues
      FROM ctr_jms_ncrs WHERE company_id=? AND project_id=? GROUP BY line_id
    )
    SELECT l.*,o.reference order_no,o.id order_id,m.reference,quality.issues,
      l.quantity_milli-coalesce(used.qty,0) remaining,quality.concession,count(*) over() as total
    FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id
    JOIN ctr_work_orders o ON o.id=m.work_order_id
    LEFT JOIN used ON used.measurement_id=m.id AND used.work_order_item_id=l.work_order_item_id
    LEFT JOIN quality ON quality.line_id=l.id
    WHERE m.company_id=? AND m.project_id=? AND m.state IN ('APPROVED','BILLED')
      AND (?=0 OR (m.signed_at IS NOT NULL AND m.signed_by IS NOT NULL AND m.checked_on IS NOT NULL
        AND json_extract(m.review_json,'$.approvedOn') IS NOT NULL
        AND (coalesce(json_array_length(m.review_json,'$.selected'),0)=0 OR
            (json_extract(m.review_json,'$.testDay') IS NOT NULL AND json_array_length(m.review_json,'$.selected')=json_array_length(m.review_json,'$.tests')))
        AND NOT EXISTS(SELECT 1 FROM json_each(m.review_json,'$.tests') test WHERE json_extract(test.value,'$.outside')=1))) AND m.deleted_at IS NULL AND l.deleted_at IS NULL AND o.deleted_at IS NULL
      AND o.state IN ('APPROVED','ISSUED','CLOSED') AND (?='' OR o.id=?)
      AND (l.quantity_milli>coalesce(used.qty,0) OR (l.balance_of IS NOT NULL AND used.qty IS NULL))
      AND (coalesce(json_array_length(quality.issues),0)>0)=?
      AND (l.id IN (SELECT value FROM json_each(?)))=?
    ORDER BY o.reference,m.reference,l.position,l.id LIMIT ? OFFSET ?`,
    s.c,
    projectId,editing??"",
    s.c,
    projectId,
    s.c,
    projectId,Number(editing!==null),
    orderId,
    orderId,
    Number(holds),
    JSON.stringify([...waits.keys()]),
    Number(waiting),
    limit,
    offset,
  ), lines = select(false, limit, offset);
  const todayMs = Date.parse(today(d));
  for (const l of lines) {
    const remaining = l.remaining,
      rate = Math.min(l.rate_paise, l.concession ?? l.rate_paise);
    const open = JSON.parse(l.issues || "[]").map((n) => ({
      ...n,
      held: true,
      age: Math.max(
        0,
        Math.floor(
          (todayMs - Date.parse(n.created_at.slice(0, 10))) / 86400000,
        ),
      ),
    }));
    const working = JSON.parse(l.working || "{}");
    const sign = l.correction_of ? -1 : 1;
    rows.push({
      id: l.id,
      order: l.order_no,
      workOrderId: l.order_id,
      measurementId: l.measurement_id,
      itemId: l.work_order_item_id,
      activityId: l.activity_id,partBp:l.part_bp,correctionOf:l.correction_of,reason:working.reason, milestone:working.kind==="milestone"&&working.rows?.[0]?.achieved===true,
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
  return {
    limit,
    offset,
    total: lines[0]?.total || 0,
    orders,
    projects,
    project: projectId,
    rows,
    waiting: waits.size
      ? select(true, 100, 0).map((l) => ({
          id: l.id,
          order: l.order_no,
          reference: l.reference,
          description: l.description,
          location: l.location,
          quantity: (l.correction_of ? -1 : 1) * l.remaining,
          unit: l.unit,
          word: waits.get(l.id).word,
          reason: waits.get(l.id).reason,
          rfi: waits.get(l.id).reference,
          requestId: waits.get(l.id).requestId,
        }))
      : [],
    canBill: can(a, "ctr.subbill.create", { projectId }),
  };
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
  // Aggregate each source independently so multiple bills and site sheets
  // for one item cannot multiply each other's quantities.
  const list = s.all(
    `
    WITH measured AS (
      SELECT l.work_order_item_id id,sum(CASE WHEN l.correction_of IS NULL THEN l.quantity_milli ELSE -l.quantity_milli END) qty
      FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id
      WHERE m.company_id=? AND m.project_id=? AND m.state IN ('APPROVED','BILLED')
        AND coalesce(m.checked_on,m.measured_to)<=? AND m.deleted_at IS NULL AND l.deleted_at IS NULL
      GROUP BY l.work_order_item_id
    ), billed AS (
      SELECT l.work_order_item_id id,sum(l.quantity_milli) qty FROM ctr_bill_lines l JOIN ctr_bills b ON b.id=l.bill_id
      WHERE b.company_id=? AND b.project_id=? AND b.state='APPROVED' AND coalesce(b.approved_on,b.billed_on)<=?
        AND b.deleted_at IS NULL AND l.deleted_at IS NULL GROUP BY l.work_order_item_id
    ), client AS (
      SELECT l.boq_line_id id,sum(l.certified_milli) qty FROM bill_client_lines l JOIN bill_client_bills b ON b.id=l.bill_id
      WHERE l.company_id=? AND l.project_id=? AND b.posted_on<=? AND b.deleted_at IS NULL AND l.deleted_at IS NULL
      GROUP BY l.boq_line_id
    ), boq AS (
      SELECT b.*,w.code,w.name wbs_name,row_number() OVER(PARTITION BY w.code ORDER BY b.created_at DESC,b.id) rn
      FROM proj_boq_lines b JOIN proj_wbs w ON w.id=b.wbs_id JOIN proj_records r ON r.id=b.record_id
      WHERE b.company_id=? AND b.project_id=? AND b.deleted_at IS NULL AND r.state='APPROVED'
        AND r.deleted_at IS NULL AND w.deleted_at IS NULL
    )
    SELECT i.*,o.reference,boq.id mapped_id,boq.wbs_name,boq.item_code,boq.quantity_milli boq_qty,boq.unit boq_unit,
      coalesce(measured.qty,0)+i.certified_milli measured,coalesce(billed.qty,0)+i.certified_milli billed,client.qty client
    FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id
    LEFT JOIN measured ON measured.id=i.id LEFT JOIN billed ON billed.id=i.id
    LEFT JOIN boq ON boq.code=i.wbs_code AND (boq.id=i.boq_line_id OR (i.boq_line_id IS NULL AND boq.rn=1))
    LEFT JOIN client ON client.id=boq.id AND boq.unit=i.unit
    WHERE i.company_id=? AND i.project_id=? AND o.state IN ('APPROVED','ISSUED','CLOSED')
      AND i.deleted_at IS NULL AND o.deleted_at IS NULL ORDER BY o.reference,i.position`,
    s.c,
    p,
    upTo,
    s.c,
    p,
    upTo,
    s.c,
    p,
    upTo,
    s.c,
    p,
    s.c,
    p,
  );
  const plans = s.all(
    `SELECT a.wbs_code,a.unit,sum(round(a.quantity_milli*a.progress_bp/10000.0)) qty
    FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id
    WHERE a.company_id=? AND a.project_id=? AND a.starts<=? AND a.deleted_at IS NULL
      AND d.deleted_at IS NULL AND d.state='APPROVED' GROUP BY a.wbs_code,a.unit`,
    s.c,
    p,
    upTo,
  );
  const parts = list.map((i) => {
    const { id: item, measured, billed, client } = i;
    const b = all.find((x) => x.items.some((y) => y.id === item));
    return {
      id: item,
      order: i.reference,
      description: i.description,
      boqId: i.mapped_id,
      code:
        i.client_boq_code ||
        i.item_code ||
        i.wbs_name?.split(" ")[0] ||
        i.wbs_code,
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
      boqQuantity: i.boq_qty,
      boqUnit: i.boq_unit,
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
    const plan =
      plans.find((x) => x.wbs_code === row.wbs && x.unit === row.unit)?.qty ??
      null;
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
          `SELECT id,reference,state,review_json FROM ctr_measurements WHERE work_order_id=? AND coalesce(checked_on,measured_to)<=? AND state IN ('APPROVED','BILLED') AND deleted_at IS NULL ORDER BY reference DESC LIMIT 50`,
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
            tests: ["APPROVED", "BILLED"].includes(x.state) ? r.tests : [],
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
// The drawings of the approved lines that the abstract adds up.
const measuredRefs = (s, x) =>
  refsOf(
    s.all(
      "SELECT l.drawing_refs_json FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id WHERE m.company_id=? AND m.work_order_id=? AND m.state IN ('APPROVED','BILLED') AND coalesce(m.checked_on,m.measured_to)<=? AND l.drawing_refs_json<>'[]' AND m.deleted_at IS NULL AND l.deleted_at IS NULL",
      s.c,
      x.order?.id ?? null,
      x.upTo,
    ),
  );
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
    ...drawingRefsBlock({
      deps: d,
      actor: a,
      projectId: x.project,
      refs: measuredRefs(store(d, a), x),
    }),
    ...data,
    digest: createHash("sha256").update(JSON.stringify(data)).digest("hex"),
  };
}
export function exportAbstract(d, r) {
  if (!r.query.format) return abstract(d, r.actor, r.query);
  check(["pdf", "xlsx"].includes(r.query.format), 422, "Choose Excel or PDF");
  return reportPaper(d, r.actor, sheet(d, r.actor, r.query), r.query);
}
