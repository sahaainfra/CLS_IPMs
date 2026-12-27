import {maySeeMaterial} from "./materialAccess.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  gatepassCreate,
  gatepassesPath,
  gatepassStates,
  gatepassType,
  storesHome,
  storesReport,
  transferFlag as flag,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { cardScope } from "../proc/cards.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { limitsOf, mustBeDecided } from "./protocol.js";
import { protocolOf } from "./issueRead.js";
import { post, unitOf } from "./posting.js";
import { freeStock, pageOf } from "./requisitions.js";
import { chooseProject, invScope, nextNumber, quantity } from "./service.js";
import { holds } from "./transferRead.js";
import { text } from "./transfers.js";
// Material that leaves the site and is no issue and no transfer: a pump to the
// workshop, empty bags to a vendor, scrap. The guard lets out what has a pass.
const whole = (n) => Number.isSafeInteger(n) && n > 0;
export const passLines = (s, id) =>
  s.all(
    "SELECT * FROM inv_gate_pass_lines WHERE company_id=? AND gate_pass_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    s.c,
    id,
  );
export function passScope(deps, actor, id, right = storesHome) {
  check(actor?.userId, 401, "Sign in required");
  const row = store(deps, actor).one(
    "SELECT * FROM inv_gate_passes WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    actor.companyId,
    String(id),
    String(id),
  );
  check(row, 404, "Gate pass unavailable");
  return {g:invScope(deps,actor,row.project_id,right===storesHome && maySeeMaterial(deps,actor,row.project_id,{gatePassId:row.id})?"ctr.matrecon.view":right,flag),row};
}
export function createGatePass(deps, actor, b, key) {
  check(actor?.userId, 401, "Sign in required");
  const place = store(deps, actor).find("inv_stores", String(b?.storeId ?? ""));
  check(place, 422, "Choose a store");
  const g = invScope(deps, actor, place.project_id, gatepassCreate, flag),
    { s } = g,
    day = today(deps);
  check(place.state === "ACTIVE", 422, place.name + " is closed");
  check(
    ["RETURNABLE", "NOT_RETURNABLE"].includes(b.kind),
    422,
    "Say whether it comes back",
  );
  const returnable = b.kind === "RETURNABLE",
    sale = !returnable && b.forSale === true,
    party = text(b.partyName, 120, "Enter who takes it"),
    purpose = text(b.reason, 300, "Say why it leaves the site"),
    vehicle = text(b.vehicleNo, 20);
  check(
    Array.isArray(b.lines) && b.lines.length && b.lines.length <= 50,
    422,
    "Add a line",
  );
  const lines = b.lines.map((l) => {
    const item = l?.itemId ? s.find("mdm_items", String(l.itemId)) : null;
    check(
      !l?.itemId || item?.project_id === g.projectId,
      422,
      "Choose an item",
    );
    const description = item
        ? item.name
        : text(l?.description, 200, "Say what leaves the site"),
      unit = (item && unitOf(s, item.id)) || text(l.unit, 20) || "Nos",
      milli = l.quantityMilli ?? l.qty,
      value = l.valuePaise ?? 0;
    check(whole(milli), 422, "Enter a quantity");
    check(
      Number.isSafeInteger(value) && value >= 0 && (value || !sale),
      422,
      "Enter the value of " + description,
    );
    check(
      !returnable || (date(l.expectedBackOn) && l.expectedBackOn >= day),
      422,
      "Enter the day it comes back: " + description,
    );
    return {
      item,
      description,
      unit,
      milli,
      value,
      due: returnable ? l.expectedBackOn : null,
    };
  });
  const total = lines.reduce((n, l) => n + l.value, 0),
    // A cheap thing that comes back needs nobody's word.
    approval =
      !returnable || total >= limitsOf(s, g.projectId, gatepassType).PM;
  return atomic(deps.db, () => {
    const id = s.save("inv_gate_passes", {
      project_id: g.projectId,
      reference: nextNumber(g, "GP", key),
      store_id: place.id,
      party,
      purpose,
      returnable: +returnable,
      for_sale: +sale,
      due_on: returnable ? lines.map((l) => l.due).sort()[0] : null,
      vehicle_no: vehicle,
      amount_paise: total,
      state: "SUBMITTED",
    });
    lines.forEach((l, position) =>
      s.save("inv_gate_pass_lines", {
        project_id: g.projectId,
        gate_pass_id: id,
        position,
        item_id: l.item?.id ?? null,
        description: l.description,
        unit: l.unit,
        quantity_milli: l.milli,
        value_paise: l.value,
        due_on: l.due,
      }),
    );
    if (approval)
      workflow(deps).submit(
        actor,
        {
          docType: gatepassType,
          docId: id,
          docNo: s.find("inv_gate_passes", id).reference,
          projectId: g.projectId,
          amount: total,
        },
        key + ":submit",
      );
    else letOut(g, id);
    return onePass(deps, actor, id);
  });
}
// The stores and what they hold, for a new pass.
export function passStart(deps, actor, { projectId = "all" } = {}) {
  const { projects, project } = chooseProject(
      deps,
      actor,
      projectId,
      gatepassCreate,
    ),
    { s } = invScope(deps, actor, project, gatepassCreate, flag);
  return {
    projects,
    project,
    stores: s.all(
      "SELECT id,name FROM inv_stores WHERE company_id=? AND project_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
      s.c,
      project,
    ),
    items: s
      .all(
        "SELECT i.id,i.code,i.name,k.store_id AS storeId FROM inv_stock k JOIN mdm_items i ON i.id=k.item_id WHERE k.company_id=? AND k.project_id=? AND k.quantity_milli>0 AND k.deleted_at IS NULL ORDER BY i.name",
        s.c,
        project,
      )
      .map((i) => ({ ...i, unit: unitOf(s, i.id) })),
  };
}
// Stock that does not come back leaves the store at its average. What comes
// back stays in the books of the store while it is out.
function letOut(g, id) {
  const { s, deps } = g,
    row = s.find("inv_gate_passes", id);
  if (!row.returnable)
    for (const l of passLines(s, id)) {
      if (!l.item_id) continue;
      const free = freeStock(s, row.store_id, l.item_id, today(deps));
      check(
        l.quantity_milli <= free.freeMilli,
        422,
        `${l.description}: only ${quantity(free.freeMilli)} ${l.unit} is free`,
      );
      post(g, {
        docType: gatepassType,
        docId: id,
        docNo: row.reference,
        movedOn: today(deps),
        lines: [
          {
            lineId: l.id,
            storeId: row.store_id,
            itemId: l.item_id,
            outMilli: l.quantity_milli,
          },
        ],
      });
    }
  s.save("inv_gate_passes", { state: "OUT", out_at: instant(deps) }, row);
}
export function returnGatePass(deps, actor, id, b) {
  const { g, row } = passScope(deps, actor, id, gatepassCreate),
    { s } = g,
    day = today(deps);
  mustBeDecided(g, gatepassType, row.id);
  check(
    row.returnable && row.state === "OUT",
    409,
    "Nothing is out on this pass",
  );
  const lines = passLines(s, row.id),
    asked =
      b?.lines === undefined
        ? lines
            .filter((l) => l.quantity_milli > l.returned_milli)
            .map((l) => ({
              lineId: l.id,
              quantityMilli: l.quantity_milli - l.returned_milli,
            }))
        : b.lines;
  check(Array.isArray(asked) && asked.length, 422, "Choose what came back");
  check(
    new Set(asked.map((x) => x?.lineId)).size === asked.length,
    422,
    "A line is there twice",
  );
  return atomic(deps.db, () => {
    for (const { lineId, quantityMilli } of asked) {
      const l = lines.find((x) => x.id === lineId);
      check(l, 422, "Choose what came back");
      const open = l.quantity_milli - l.returned_milli;
      check(
        whole(quantityMilli) && quantityMilli <= open,
        422,
        `${l.description}: only ${quantity(open)} ${l.unit} is out`,
      );
      s.save(
        "inv_gate_pass_lines",
        { returned_milli: l.returned_milli + quantityMilli, returned_on: day },
        l,
      );
    }
    const left = passLines(s, row.id).filter(
      (l) => l.quantity_milli > l.returned_milli,
    );
    s.save(
      "inv_gate_passes",
      left.length
        ? { due_on: left.map((l) => l.due_on).sort()[0] }
        : { state: "CLOSED", back_at: instant(deps) },
      row,
    );
    return onePass(deps, actor, row.id);
  });
}
// ---------- reading ----------
const late = (due, day) =>
  Math.round((Date.parse(day) - Date.parse(due)) / 86400000);
export function passWords(row, day) {
  if (row.state !== "OUT") return gatepassStates[row.state];
  // What does not come back is done once it is out.
  if (!row.returnable) return "Left the site";
  const days = row.due_on ? late(row.due_on, day) : 0;
  return days > 0 ? `Overdue ${days} ${days === 1 ? "day" : "days"}` : "Out";
}
export function onePass(deps, actor, id) {
  const { g, row } = passScope(deps, actor, id),
    { s } = g,
    day = today(deps),
    values = can(actor, storesReport, { projectId: g.projectId }),
    protocol = protocolOf(g, gatepassType, row.id);
  return {
    id: row.id,
    reference: row.reference,
    project: row.project_id,
    store: s.find("inv_stores", row.store_id).name,
    party: row.party,
    reason: row.purpose,
    returnable: !!row.returnable,
    forSale: !!row.for_sale,
    vehicleNo: row.vehicle_no,
    dueOn: row.due_on,
    state: row.state,
    label: passWords(row, day),
    outAt: row.out_at,
    backAt: row.back_at,
    madeBy: s.person(row.created_by)?.name ?? null,
    madeAt: row.created_at,
    amountPaise: values ? row.amount_paise : null,
    lines: passLines(s, row.id).map((l) => ({
      id: l.id,
      description: l.description,
      unit: l.unit,
      quantityMilli: l.quantity_milli,
      returnedMilli: l.returned_milli,
      dueOn: l.due_on,
      returnedOn: l.returned_on,
      valuePaise: values ? l.value_paise : null,
    })),
    canReturn:
      !!row.returnable &&
      row.state === "OUT" &&
      can(actor, gatepassCreate, { projectId: g.projectId }),
    sent: !!protocol,
    waitingWith: protocol?.waitingWith ?? null,
  };
}
export function listGatePasses(deps, actor, query = {}) {
  const { projectId = "all", storeId = "", open = "", q = "" } = query,
    { projects } = chooseProject(deps, actor, projectId, storesHome),
    codes = projects
      .map((p) => p.code)
      .filter((code) => projectId === "all" || code === projectId),
    s = store(deps, actor),
    day = today(deps),
    paging = pageOf(query);
  check(
    isEnabled(deps.db, flag, deps.config.mode, s.c),
    404,
    "Page unavailable",
  );
  check(codes.length, 403, "Stores access denied");
  check(typeof q === "string" && q.length <= 80, 422, "Shorten the search");
  const marks = codes.map(() => "?").join(),
    like = "%" + q.trim().replace(/[%_\\]/g, "\\$&") + "%",
    // Open for the guard: what is out and has to come back.
    base = `FROM inv_gate_passes d JOIN inv_stores a ON a.id=d.store_id WHERE d.company_id=? AND d.project_id IN (${marks}) AND d.deleted_at IS NULL
      ${storeId ? "AND d.store_id=?" : ""} ${open === "true" ? "AND d.state='OUT' AND d.returnable=1" : ""}
      AND (d.reference LIKE ? ESCAPE '\\' OR d.party LIKE ? ESCAPE '\\' OR EXISTS(SELECT 1 FROM inv_gate_pass_lines l WHERE l.gate_pass_id=d.id AND l.deleted_at IS NULL AND l.description LIKE ? ESCAPE '\\'))`,
    args = [
      s.c,
      ...codes,
      ...(storeId ? [String(storeId)] : []),
      like,
      like,
      like,
    ],
    { total, out } = s.one(
      `SELECT count(*) AS total,coalesce(sum(d.state='OUT' AND d.returnable=1),0) AS out ${base}`,
      ...args,
    );
  return {
    projects,
    canCreate: codes.some((code) =>
      can(actor, gatepassCreate, { projectId: code }),
    ),
    open: out,
    rows: s
      .all(
        `SELECT d.*,a.name AS store ${base} ORDER BY (d.state='OUT' AND d.returnable=1) DESC,CASE WHEN d.state='OUT' AND d.returnable=1 THEN d.due_on END,d.reference DESC LIMIT ? OFFSET ?`,
        ...args,
        paging.size,
        paging.skip,
      )
      .map((d) => {
        const lines = passLines(s, d.id);
        return {
          id: d.id,
          reference: d.reference,
          project: d.project_id,
          store: d.store,
          party: d.party,
          what:
            lines[0].description +
            (lines.length > 1 ? " + " + (lines.length - 1) : ""),
          returnable: !!d.returnable,
          outOn: d.out_at,
          dueOn: d.due_on,
          state: d.state,
          label: passWords(d, day),
          overdue:
            d.state === "OUT" && !!d.returnable && !!d.due_on && d.due_on < day,
          valuePaise: can(actor, storesReport, { projectId: d.project_id })
            ? d.amount_paise
            : null,
          canReturn:
            d.state === "OUT" &&
            !!d.returnable &&
            can(actor, gatepassCreate, { projectId: d.project_id }),
        };
      }),
    page: { page: paging.page, size: paging.size, total },
  };
}
// Passes past their day, for the Storekeeper and the Project Manager.
export function latePasses(g) {
  if (
    !isEnabled(g.deps.db, flag, g.deps.config.mode, g.s.c) ||
    !["SK", "PM"].some((code) => holds(g.actor, code, g.projectId))
  )
    return [];
  const day = today(g.deps);
  return g.s
    .all(
      "SELECT * FROM inv_gate_passes WHERE company_id=? AND project_id=? AND state='OUT' AND returnable=1 AND due_on<? AND deleted_at IS NULL ORDER BY due_on",
      g.s.c,
      g.projectId,
      day,
    )
    .map((d) => ({
      id: d.id,
      title: d.reference + " · " + passWords(d, day),
      detail: passLines(g.s, d.id)[0].description + " · " + d.party,
      since: d.due_on,
      link:
        gatepassesPath +
        "&" +
        new URLSearchParams({ project: d.project_id, id: d.id }),
    }));
}
// ---------- approval ----------
export const gatepassResolver = (deps) => ({
  chain: gatepassType,
  submitContext: (actor, projectId, docId) => ({
    approval: true,
    sale: !!store(deps, actor).find("inv_gate_passes", docId).for_sale,
  }),
  card(d) {
    const { s } = cardScope(deps, d),
      row = s.find("inv_gate_passes", d.doc_id);
    return {
      vendor: row.party,
      amountPaise: row.amount_paise,
      note: row.purpose,
      link:
        gatepassesPath +
        "&" +
        new URLSearchParams({ id: d.doc_id, project: d.project_id }),
    };
  },
  withdrawReturned: true,
  canView: (a, id, projectId) =>
    valid(id) &&
    store(deps, a).find("inv_gate_passes", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    (can(a, storesHome, { projectId }) || maySeeMaterial(deps,a,projectId,{gatePassId:id})),
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      row = s.find("inv_gate_passes", d.doc_id);
    return {
      pass: [
        row.reference,
        row.party,
        passLines(s, row.id).map((l) => [l.description, l.quantity_milli]),
      ],
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      row = s.find("inv_gate_passes", d.doc_id);
    if (["OUT", "CLOSED"].includes(row.state)) return;
    if (d.status === "APPROVED")
      letOut({ deps, actor, s, projectId: row.project_id }, row.id);
    else if (row.state !== d.status)
      s.save("inv_gate_passes", { state: d.status }, row);
  },
});
