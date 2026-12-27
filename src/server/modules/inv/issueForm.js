import {isEnabled} from "../core/flags.js";
import {orderFlag} from "../../../shared/workOrders.js";
import {
  issueCreate,
  issueFlag as flag,
  issueKinds,
} from "../../../shared/stores.js";
import { check, valid } from "../eng/validators.js";
import { machineUnits } from "../plant/shifts.js";
import { budgetInForce } from "../proc/service.js";
import { today } from "../updates/store.js";
import { placeOf } from "./grns.js";
import { askIssue, averageOf, roleOf } from "./issues.js";
import { lastReading } from "./machines.js";
import { unitOf } from "./posting.js";
import { budgetPerson, freeStock } from "./requisitions.js";
import { chooseProject, invScope } from "./service.js";
import { storesOf } from "./stores.js";
import { weekOf } from "./uses.js";
// The choices of the issue form, for one kind of issue.
const people = (s, code, projectId, except) =>
  s
    .all(
      "SELECT DISTINCT u.id,u.name FROM iam_users u JOIN iam_assignments a ON a.user_id=u.id AND a.company_id=u.company_id WHERE u.company_id=? AND a.role_code=? AND (a.project_id IS NULL OR a.project_id=?) AND u.deleted_at IS NULL AND a.deleted_at IS NULL ORDER BY u.name",
      s.c,
      code,
      projectId,
    )
    .filter((u) => u.id !== except);
const allocated = ({ s, projectId }) =>
  s
    .all(
      `SELECT l.id,l.wbs_code,l.item_id,l.unit,v.quantity_milli AS kept,r.reference,r.raised_by,i.name AS item,i.code,t.name AS store,t.id AS store_id,u.name AS raised,w.name AS work
       FROM inv_reservations v JOIN inv_requisition_lines l ON l.id=v.requisition_line_id JOIN inv_requisitions r ON r.id=l.requisition_id
       JOIN mdm_items i ON i.id=l.item_id JOIN inv_stores t ON t.id=v.store_id JOIN iam_users u ON u.id=r.raised_by
       LEFT JOIN proj_wbs w ON w.company_id=l.company_id AND w.project_id=l.project_id AND w.code=l.wbs_code AND w.deleted_at IS NULL
       WHERE v.company_id=? AND v.project_id=? AND v.quantity_milli>0 AND r.state='APPROVED' AND v.deleted_at IS NULL ORDER BY r.reference,l.position`,
      s.c,
      projectId,
    )
    .map((r) => ({
      id: r.id,
      reference: r.reference,
      storeId: r.store_id,
      store: r.store,
      itemId: r.item_id,
      item: r.item,
      itemCode: r.code,
      unit: r.unit,
      wbsCode: r.wbs_code,
      work: r.work,
      allocatedMilli: r.kept,
      raisedBy: { id: r.raised_by, name: r.raised },
    }));
// What the stores of a kind hold, with what may go out now.
const stocked = (g, places) =>
  places.flatMap((place) =>
    g.s
      .all(
        `SELECT i.id,i.code,i.name,coalesce(p.stock_unit,p.unit) AS unit FROM inv_stock k JOIN mdm_items i ON i.id=k.item_id JOIN mdm_item_profiles p ON p.id=i.id
         WHERE k.company_id=? AND k.store_id=? AND k.quantity_milli>0 AND k.deleted_at IS NULL ORDER BY i.name`,
        g.s.c,
        place.id,
      )
      .map((i) => ({
        id: i.id,
        code: i.code,
        name: i.name,
        unit: i.unit,
        storeId: place.id,
        store: place.name,
        freeMilli: freeStock(g.s, place.id, i.id, today(g.deps)).freeMilli,
        ratePaise: averageOf(g.s, { storeId: place.id, item: i }),
      })),
  );
const machines = ({ s, projectId, deps }) =>
  s
    .all(
      `SELECT m.id,m.site_tag AS tag,m.name,coalesce(i.machine_type,'MCH') AS machineType FROM plant_machines m
       LEFT JOIN plant_machine_units u ON u.id=m.id AND u.deleted_at IS NULL LEFT JOIN mdm_items i ON i.id=u.class_item_id
       WHERE m.company_id=? AND m.project_id=? AND m.on_site=1 AND m.deleted_at IS NULL ORDER BY m.site_tag`,
      s.c,
      projectId,
    )
    .map((m) => ({
      ...m,
      meter: machineUnits(s, m.id).meter ?? "HOUR",
      operator: machineUnits(s, m.id).operator_name ?? "",
      lastMilli: lastReading(s, m.id, today(deps)),
    }));
export function issueStart(
  deps,
  actor,
  { projectId = "all", kind = "WBS" } = {},
) {
  const { projects, project } = chooseProject(
      deps,
      actor,
      projectId,
      issueCreate,
    ),
    g = invScope(deps, actor, project, issueCreate, flag),
    { s } = g;
  check(Object.hasOwn(issueKinds, kind), 422, "Choose what the issue is for");
  const places = storesOf(g).filter(
    (x) => x.state === "ACTIVE" && (x.kind === "FUEL") === (kind === "MACHINE"),
  );
  return {
    projects,
    project,
    kind,
    stores: places.map((x) => ({ id: x.id, name: x.name })),
    ...(kind === "WBS" && {
      lines: allocated(g),
      receivers: people(s, "SE", project, s.me),
    }),
    ...(kind !== "WBS" && { items: stocked(g, places) }),
    ...(roleOf[kind] && {
      receivers: people(s, roleOf[kind], project, s.me),
    }),
    ...(kind === "PLANT" && {
      plants: s.all(
        "SELECT id,name FROM rmc_plants WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY name",
        s.c,
        project,
      ),
    }),
    ...(kind === "MACHINE" && { machines: machines(g) }),
    ...(kind === "SUBCON" && {
      allocations:allocated(g),
      gatePasses:s.all("SELECT id,store_id storeId,party,reference FROM inv_gate_passes WHERE company_id=? AND project_id=? AND state='OUT' AND deleted_at IS NULL",s.c,project),
      workOrders: isEnabled(deps.db,orderFlag,deps.config.mode,s.c) ? s.all(
        `SELECT o.id,o.reference,f.partner_id partnerId FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id WHERE o.company_id=? AND o.project_id=? AND o.deleted_at IS NULL AND o.state IN ('APPROVED','ISSUED') AND f.deleted_at IS NULL ORDER BY o.reference`,s.c,project
      ).map(order=>({...order,freeIssue:s.all("SELECT item_id itemId,name,wbs_code wbsCode,unit,allowance_bp allowanceBp,basis FROM ctr_wo_free_issue WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL",s.c,order.id)})):[],
      subcontractors: s
        .all(
          "SELECT id,name,details FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL ORDER BY name",
          s.c,
          project,
        )
        .filter((p) => JSON.parse(p.details).kind === "Subcontractor")
        .map(({ id, name }) => ({ id, name })),
    }),
  };
}
// The works whose budget has an item, for material that goes to a plant or a
// subcontractor.
export function issueWorks(deps, actor, { projectId, itemId }) {
  const g = invScope(deps, actor, projectId, issueCreate, flag),
    { s } = g,
    item = s.find("mdm_items", String(itemId ?? ""));
  check(item?.project_id === g.projectId, 422, "Choose an item");
  const names = new Map(
    s
      .all(
        "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
        s.c,
        g.projectId,
      )
      .map((w) => [w.code, w.name]),
  );
  return [...new Set(budgetInForce(g).lines.map((l) => l.wbs_code))]
    .filter((code) => names.has(code) && placeOf(g, item, code).now)
    .map((code) => ({ code, name: names.get(code) }));
}
// The budget's words and the stock of one line that is being typed.
export function issueCheck(
  deps,
  actor,
  { projectId, kind, storeId, itemId, wbsCode = null, quantityMilli },
) {
  const g = invScope(deps, actor, projectId, issueCreate, flag),
    { s } = g,
    place = s.find("inv_stores", String(storeId ?? "")),
    item = s.find("mdm_items", String(itemId ?? "")),
    milli = Number(quantityMilli);
  check(
    Object.hasOwn(issueKinds, kind ?? "") &&
      place?.project_id === g.projectId &&
      item?.project_id === g.projectId &&
      (kind === "MACHINE" || valid(wbsCode)),
    422,
    "Check store and item",
  );
  check(Number.isSafeInteger(milli) && milli > 0, 422, "Enter a quantity");
  const unit = unitOf(s, item.id),
    asked = askIssue(g, kind, { wbsCode, item, milli, unit }),
    lot = s.one(
      "SELECT made_on FROM inv_lots WHERE company_id=? AND store_id=? AND item_id=? AND quantity_milli>0 AND deleted_at IS NULL ORDER BY made_on LIMIT 1",
      s.c,
      place.id,
      item.id,
    );
  return {
    unit,
    store: place.name,
    stock: freeStock(s, place.id, item.id, today(deps)),
    result: asked.result,
    words: asked.words,
    // Who can change the budget, for a line that it stops.
    ask: asked.blocked ? budgetPerson(g) : null,
    oldestWeek: lot ? weekOf(lot.made_on) : null,
  };
}
