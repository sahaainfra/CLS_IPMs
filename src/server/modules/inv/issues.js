import {maySeeMaterial} from "./materialAccess.js";
import {orderFlag} from "../../../shared/workOrders.js";
import { can } from "../../platform/authz/index.js";
import { emit, queuePosting } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  fuelCostCode,
  issueCreate,
  issueEntity,
  issueFlag as flag,
  issueKinds,
  issuePhotos,
  issuesPath,
  issueStates,
  issueType,
  reqType,
  storesHome,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { cardLink, cardScope } from "../proc/cards.js";
import { budgetInForce } from "../proc/service.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { limitsOf, mustBeDecided } from "./protocol.js";
import { confirmReceipt, person, resendCode, sendCode } from "./acknowledge.js";
import { costMoves } from "./costMoves.js";
import {
  issueLines,
  issueScope,
  oneIssue,
  partner,
  photosOf,
} from "./issueRead.js";
import { lastReading } from "./machines.js";
import { averageRate, post, stockOf, unitOf, valueOf } from "./posting.js";
import {
  askWork,
  budgetPerson,
  freeStock,
  useReserved,
} from "./requisitions.js";
import { invScope, nextNumber, quantity } from "./service.js";
// Material that leaves the store: to a work, a batching plant, a machine or a
// subcontractor. The Storekeeper makes the slip and it posts at once. Only a
// free issue of a high value waits for the Project Manager.
const whole = (n) => Number.isSafeInteger(n) && n > 0;
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const text = (v, max) => {
  const t = typeof v === "string" ? v.trim() : "";
  check(t.length <= max, 422, "The text is too long");
  return t || null;
};
// ---------- the budget's answer ----------
// Fuel has a line of its own in few budgets. Without one it belongs to the
// machinery line of the project, which has no litres to compare with.
function askFuel(g, { wbsCode, item, milli, unit }, before) {
  const { lines, budget } = budgetInForce(g),
    own = lines.filter(
      (l) =>
        (l.item_id === item.id ||
          l.resource.toLowerCase() === item.name.toLowerCase()) &&
        (!wbsCode || l.wbs_code === wbsCode),
    )[0];
  if (own)
    return askWork(
      g,
      { wbsCode: own.wbs_code, item, milli, unit },
      "ISSUE",
      before,
    );
  const line = lines.find(
    (l) =>
      l.wbs_code &&
      (l.cost_code === fuelCostCode || l.category === "EQUIPMENT") &&
      (!wbsCode || l.wbs_code === wbsCode),
  );
  if (!line)
    return askWork(
      g,
      { wbsCode: wbsCode || g.projectId, item, milli, unit },
      "ISSUE",
      before,
    );
  return {
    place: {
      now: line,
      wbs_code: line.wbs_code,
      budget_line_id: line.id,
      cost_code: fuelCostCode,
      resource: item.name,
    },
    answer: {},
    blocked: false,
    result: "Allowed",
    words: `Within budget · Rev ${budget?.revision ?? 0} · ${line.resource}, litres not compared`,
  };
}
export const stopWords = (g, item, asked) => {
  const who = budgetPerson(g);
  return (
    item.name +
    ": " +
    asked.words +
    (who ? ". " + who + " can start a budget revision" : "")
  );
};
export const askIssue = (g, kind, line, before = 0) =>
  kind === "MACHINE"
    ? askFuel(g, line, before)
    : askWork(g, line, "ISSUE", before);
// ---------- reading what is asked ----------
export const roleOf = { PLANT: "BPIC", MACHINE: "PMSUP" };
const inRole = (s, code, projectId, userId) =>
  s.one(
    "SELECT 1 FROM iam_assignments WHERE company_id=? AND user_id=? AND role_code=? AND (project_id IS NULL OR project_id=?) AND deleted_at IS NULL",
    s.c,
    userId,
    code,
    projectId,
  );
function receiverOf(g, kind, asked, usual) {
  const { s } = g,
    id = asked || usual || s.role(roleOf[kind], g.projectId)?.id,
    who = id && s.person(String(id));
  check(
    who && can(who, storesHome, { projectId: g.projectId }),
    422,
    "Choose who takes the material",
  );
  check(who.userId !== s.me, 422, "The Storekeeper cannot be the receiver");
  check(
    !roleOf[kind] || inRole(s, roleOf[kind], g.projectId, who.userId),
    422,
    kind === "PLANT"
      ? "The in-charge of the plant takes it"
      : "The machinery supervisor takes it",
  );
  return who.userId;
}
function placeIn(g, storeId, kind) {
  const place = g.s.find("inv_stores", String(storeId ?? ""));
  check(place?.project_id === g.projectId, 422, "Choose a store");
  check(place.state === "ACTIVE", 422, place.name + " is closed");
  check(
    (kind === "MACHINE") === (place.kind === "FUEL"),
    422,
    kind === "MACHINE"
      ? "Diesel leaves a fuel tank"
      : "A fuel tank gives diesel to machines only",
  );
  return place;
}
// One line with its place in the budget and the stock it takes.
function readLine(g, { kind, slipStore, machine }, l) {
  const { s } = g,
    req = l?.requisitionLineId
      ? s.find("inv_requisition_lines", String(l.requisitionLineId))
      : null;
  check(
    !l?.requisitionLineId || req?.project_id === g.projectId,
    422,
    "Choose a requisition line of this project",
  );
  check(
    kind !== "WBS" || req,
    422,
    "Material to a work needs an allocated requisition line",
  );
  check(!req || ["WBS", "SUBCON"].includes(kind), 422, "Check the line");
  const head = req && s.find("inv_requisitions", req.requisition_id),
    place = placeIn(g, head?.store_id ?? l.storeId ?? slipStore.id, kind);
  const item = s.find("mdm_items", String(req?.item_id ?? l.itemId ?? ""));
  check(item?.project_id === g.projectId, 422, "Choose an item");
  const unit = unitOf(s, item.id),
    milli = l.quantityMilli;
  check(valid(unit), 422, item.name + " has no stock unit yet");
  check(whole(milli), 422, "Enter a quantity");
  const wbsCode = req?.wbs_code ?? l.wbsCode ?? null;
  check(
    kind === "MACHINE" ||
      (valid(wbsCode) &&
        s.one(
          "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
          s.c,
          g.projectId,
          wbsCode,
        )),
    422,
    "Choose a WBS code of this project",
  );
  const returnable = kind === "SUBCON" && l.returnable === true;
  check(
    !returnable || date(l.dueOn),
    422,
    "Enter the day it comes back: " + item.name,
  );
  check(
    l.recoveryPaise == null ||
      (Number.isSafeInteger(l.recoveryPaise) && l.recoveryPaise >= 0),
    422,
    "Check the recovery rate",
  );
  return {
    item,
    unit,
    milli,
    wbsCode,
    req,
    head,
    machine,
    storeId: place.id,
    returnable,
    dueOn: returnable ? l.dueOn : null,
    recoveryPaise: kind === "SUBCON" ? (l.recoveryPaise ?? null) : null,
  };
}
// Every line has to pass the budget and find its stock before anything moves.
function weigh(g, kind, lines) {
  const taken = new Map(),
    outOf = new Map();
  return lines.map((l) => {
    const key = l.wbsCode + "|" + l.item.id,
      before = taken.get(key) ?? 0,
      asked = askIssue(g, kind, l, before);
    taken.set(key, before + l.milli);
    check(!asked.blocked, 422, stopWords(g, l.item, asked));
    const from = l.req ? "req:" + l.req.id : l.storeId + "|" + l.item.id,
      earlier = outOf.get(from) ?? 0;
    outOf.set(from, earlier + l.milli);
    fits(g, l, earlier);
    return { ...l, asked };
  });
}
// The quantity a line may take now: what was kept aside for its requisition, or
// the stock that nobody else has reserved.
export function fits(g, l, earlier = 0) {
  const { s } = g;
  if (l.req) {
    const kept =
      s.one(
        "SELECT quantity_milli AS n FROM inv_reservations WHERE company_id=? AND requisition_line_id=? AND deleted_at IS NULL",
        s.c,
        l.req.id,
      )?.n ?? 0;
    mustBeDecided(g, reqType, l.head.id);
    check(l.head.state === "APPROVED", 409, l.head.reference + " is not open");
    check(
      earlier + l.milli <= kept,
      422,
      `${l.item.name}: only ${quantity(Math.max(0, kept - earlier))} ${l.unit} is allocated on ${l.head.reference}`,
    );
    return;
  }
  const free = freeStock(s, l.storeId, l.item.id, today(g.deps));
  check(
    earlier + l.milli <= free.freeMilli,
    422,
    [
      `${l.item.name}: only ${quantity(Math.max(0, free.freeMilli - earlier))} ${l.unit} is free. In stock ${quantity(free.stockMilli)}, on hold ${quantity(free.heldMilli)}, reserved ${quantity(free.reservedMilli)}`,
      ...free.heldWords,
    ].join(". "),
  );
}
export const averageOf = (s, l) => {
  const own = stockOf(s, l.storeId, l.item.id);
  return own ? averageRate(own.value_paise, own.quantity_milli) : 0;
};
function readSlip(g, b) {
  const { s } = g,
    { kind } = b;
  check(Object.hasOwn(issueKinds, kind), 422, "Choose what the issue is for");
  const slipStore = placeIn(g, b.storeId, kind),
    at = b.issuedAt ? new Date(b.issuedAt) : new Date(instant(g.deps));
  check(
    !Number.isNaN(at.getTime()) && at.toISOString() <= instant(g.deps),
    422,
    "Check the time of the issue",
  );
  check(
    Array.isArray(b.lines) && b.lines.length && b.lines.length <= 50,
    422,
    "Add a line",
  );
  const head = { kind, store_id: slipStore.id, note: text(b.note, 300) };
  let machine = null;
  if (kind === "PLANT") {
    const plant = s.find("rmc_plants", String(b.plantId ?? ""));
    check(plant?.project_id === g.projectId, 422, "Choose a batching plant");
    head.plant_id = plant.id;
  }
  if (kind === "MACHINE") {
    machine = s.find("plant_machines", String(b.machineId ?? ""));
    check(
      machine?.project_id === g.projectId && machine.on_site,
      422,
      "Choose a machine on this project",
    );
    check(b.lines.length === 1, 422, "One slip holds one fill of one machine");
    const last = lastReading(
      s,
      machine.id,
      today({ clock: () => at.getTime() }),
    );
    check(
      Number.isSafeInteger(b.meterMilli) && b.meterMilli >= 0,
      422,
      "Enter the meter reading",
    );
    check(
      last === null || b.meterMilli >= last,
      422,
      "The meter was at " + quantity(last ?? 0) + " already",
    );
    head.machine_id = machine.id;
    head.meter_milli = b.meterMilli;
    head.operator_name = text(b.operator, 80);
    check(head.operator_name, 422, "Enter the operator");
  }
  const lines = b.lines.map((l) =>
    readLine(g, { kind, slipStore, machine }, l),
  );
  check(
    new Set(
      lines.map((l) => l.req?.id ?? [l.storeId, l.item.id, l.wbsCode].join()),
    ).size === lines.length,
    422,
    "The same item is there twice",
  );
  const requests = [...new Set(lines.map((l) => l.head?.id).filter(Boolean))];
  check(requests.length < 2, 422, "One slip meets one requisition");
  head.requisition_id = requests[0] ?? null;
  let mobile = "";
  if (kind === "SUBCON") {
    const sub = partner(s, g.projectId, b.subcontractorId),
      who = person(b.issuedTo);
    check(sub, 422, "Choose a subcontractor");
    if (b.workOrderId || isEnabled(g.deps.db,orderFlag,g.deps.config.mode,s.c)) {
      const available=s.all("SELECT o.id,o.source FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id WHERE o.company_id=? AND o.project_id=? AND f.partner_id=? AND o.deleted_at IS NULL AND o.state IN ('APPROVED','ISSUED')",s.c,g.projectId,sub.id);
      if (b.workOrderId) {
        check(available.some(o=>o.id===b.workOrderId),422,"Choose a live work order for this subcontractor");
        head.work_order_id=b.workOrderId;
      } else check(!available.some(o=>o.source!=="OPENING"),422,"Choose the work order");
    }
    if(b.gatePassId){
      const gate=s.find("inv_gate_passes",String(b.gatePassId));
      check(gate?.project_id===g.projectId&&gate.store_id===head.store_id&&gate.state==="OUT"&&gate.party===sub.name,422,"Choose the gate pass for this subcontractor");
      head.gate_pass_id=gate.id;
    }
    head.subcontractor_id = sub.id;
    head.receiver_name = who.name;
    mobile = who.mobile;
  } else
    head.issued_to = receiverOf(g, kind, b.issuedTo, lines[0].head?.raised_by);
  const places = [...new Set(lines.map((l) => l.wbsCode).filter(Boolean))];
  head.wbs_code = places.length === 1 ? places[0] : null;
  return { head, lines, at, mobile };
}
// ---------- photos ----------
export function attachPhotos(g, entityType, id, labels, photos, key) {
  check(
    photos === undefined || (Array.isArray(photos) && photos.length <= 10),
    422,
    "Check the photos",
  );
  for (const [i, p] of (photos ?? []).entries()) {
    check(
      Object.hasOwn(labels, p?.purpose),
      422,
      "Choose what the photo shows",
    );
    files(g.deps).attach(
      g.actor,
      {
        entityType,
        entityId: id,
        fileId: p.fileId,
        kind: "PHOTO",
        purpose: p.purpose,
        caption: labels[p.purpose],
      },
      key + ":photo:" + i,
    );
  }
}
export const issueFiles = (deps) => (actor, id) => {
  const s = store(deps, actor),
    slip = valid(id) && s.find("inv_issue_slips", id);
  if (!slip) return null;
  const { project_id: projectId } = slip;
  return {
    projectId,
    canView: can(actor, storesHome, { projectId }) || maySeeMaterial(deps,actor,projectId,{issueId:id}),
    // The receiver adds the photo of the material at the work front.
    canAttach: can(actor, issueCreate, { projectId }) || (slip.issued_to === actor.userId && can(actor, storesHome, { projectId })),
  };
};
// ---------- making ----------
const projectOfStore = (deps, actor, b) => {
  check(actor?.userId, 401, "Sign in required");
  const place = store(deps, actor).find("inv_stores", String(b?.storeId ?? ""));
  check(place, 422, "Choose a store");
  return place.project_id;
};
export const siteStore = (s, place) =>
  place.site_store_id ??
  s.one(
    "SELECT id FROM proj_stores WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY id",
    s.c,
    place.project_id,
  )?.id;
export function createIssue(deps, actor, b, key) {
  const g = invScope(
      deps,
      actor,
      projectOfStore(deps, actor, b),
      issueCreate,
      flag,
    ),
    { s } = g,
    { head, lines, at, mobile } = readSlip(g, b);
  return atomic(deps.db, () => {
    const rows = weigh(g, head.kind, lines),
      amount = rows.reduce((n, l) => n + valueOf(l.milli, averageOf(s, l)), 0),
      asks =
        head.kind === "SUBCON" &&
        (amount >= limitsOf(s, g.projectId, issueType).PM ||
          (head.work_order_id && rows.some(l=>!s.one("SELECT 1 FROM ctr_wo_free_issue WHERE company_id=? AND work_order_id=? AND item_id=? AND (wbs_code IS NULL OR wbs_code=?) AND deleted_at IS NULL",s.c,head.work_order_id,l.item.id,l.wbsCode)))),
      day = today({ clock: () => at.getTime() }),
      id = s.save("inv_issue_slips", {
        ...head,
        project_id: g.projectId,
        reference: nextNumber(g, "ISS", key),
        day,
        amount_paise: amount,
        state: "DRAFT",
      });
    rows.forEach((l, position) => {
      const place = s.find("inv_stores", l.storeId);
      s.save("inv_issues", {
        project_id: g.projectId,
        slip_id: id,
        position,
        store_id: siteStore(s, place),
        inv_store_id: place.id,
        item_id: l.item.id,
        plant_id: head.plant_id ?? null,
        day,
        quantity_milli: l.milli,
        unit: l.unit,
        requisition_line_id: l.req?.id ?? null,
        wbs_code: l.wbsCode ?? l.asked.place.wbs_code,
        budget_line_id: l.asked.place.budget_line_id,
        cost_code: l.asked.place.cost_code,
        recovery_paise:
          head.kind === "SUBCON" ? (l.recoveryPaise ?? averageOf(s, l)) : null,
        returnable: +l.returnable,
        due_on: l.dueOn,
      });
    });
    attachPhotos(g, issueEntity, id, issuePhotos, b.photos, key);
    const slip = () => s.find("inv_issue_slips", id);
    if (asks) {
      s.save("inv_issue_slips", { state: "SUBMITTED" }, slip());
      workflow(deps).submit(
        actor,
        {
          docType: issueType,
          docId: id,
          docNo: slip().reference,
          projectId: g.projectId,
          amount,
        },
        key + ":submit",
      );
    } else handOut(g, id, at.toISOString(), mobile);
    return oneIssue(deps, actor, id);
  });
}
// The stock leaves. Everything is asked again: a free issue may have waited.
// `resource`: the budget head of a slip of another module (safetyIssue.js).
export function handOut(g, id, at, mobile, resource = null) {
  const { s, deps, actor } = g,
    slip = s.find("inv_issue_slips", id),
    subcon = slip.kind === "SUBCON",
    photos = slip.purpose ? [] : photosOf(g, id);
  check(
    // Of PPE each worker confirms the own pieces.
    !subcon || slip.purpose || photos.some((p) => p.purpose === "HANDOVER"),
    422,
    "Add a photo of the handover",
  );
  const sent = [],
    moves = [];
  let total = 0;
  for (const l of issueLines(s, id)) {
    const item = s.find("mdm_items", l.item_id),
      req =
        l.requisition_line_id &&
        s.find("inv_requisition_lines", l.requisition_line_id);
    fits(g, {
      item,
      unit: l.unit,
      milli: l.quantity_milli,
      storeId: l.inv_store_id,
      req,
      head: req && s.find("inv_requisitions", req.requisition_id),
    });
    if (req) useReserved(g, req, l.quantity_milli);
    const [done] = post(g, {
      docType: issueType,
      docId: id,
      docNo: slip.reference,
      movedOn: slip.day,
      lines: [
        {
          lineId: l.id,
          storeId: l.inv_store_id,
          itemId: l.item_id,
          outMilli: l.quantity_milli,
          wbsCode: l.wbs_code,
          budgetLineId: l.budget_line_id,
          costCode: l.cost_code,
        },
      ],
    });
    total += done.valuePaise;
    s.save(
      "inv_issues",
      {
        rate_paise: done.ratePaise,
        value_paise: done.valuePaise,
        quality_state: done.uses.some((u) => u.qualityState === "NO_REPORT")
          ? "NO_REPORT"
          : null,
        event_id: l.id,
      },
      l,
    );
    // Without a cost code the cost stays where the receipt brought it.
    if (l.cost_code) moves.push(
      ...costMoves(
        s,
        { ...l, resource: resource ?? item.name },
        done.uses,
        l.quantity_milli,
        done.valuePaise,
      ),
    );
    sent.push({
      id: l.id,
      itemId: l.item_id,
      wbsCode: l.wbs_code,
      budgetLineId: l.budget_line_id,
      costCode: l.cost_code,
      unit: l.unit,
      quantityMilli: l.quantity_milli,
      amountPaise: done.valuePaise,
      releasePaise: done.releasedPaise,
      recoveryPaise: l.recovery_paise,
      returnable: !!l.returnable,
      dueOn: l.due_on,
    });
  }
  s.save(
    "inv_issue_slips",
    {
      state: "POSTED",
      posted_on: slip.day,
      posted_at: at,
      amount_paise: total,
    },
    s.find("inv_issue_slips", id),
  );
  const event = emit(deps, actor, "inv.issue.posted", {
    projectId: g.projectId,
    docNo: slip.reference,
    docId: id,
    kind: slip.kind,
    purpose: slip.purpose,
    plantId: slip.plant_id,
    machineId: slip.machine_id,
    amountPaise: total,
    lines: sent,
    moves,
    ...(subcon && {
      subcontractorId: slip.subcontractor_id,
      workOrderId: slip.work_order_id,
      issueLineIds: sent.map((l) => l.id),
      documentIds: photos.map((p) => p.id),
      recoverableValue: sent.reduce(
        (n, l) => n + valueOf(l.quantityMilli, l.recoveryPaise),
        0,
      ),
    }),
  });
  if (total)
    queuePosting(deps, actor, {
      eventId: event,
      module: "inv",
      eventName: "inv.issue.posted",
      docType: issueType,
      docId: id,
      docNo: slip.reference,
      projectId: g.projectId,
      amountPaise: total,
      postingDate: slip.day,
    });
  if (mobile) sendCode(g, "inv_issue_slips", id, mobile);
}
// A free issue that the Project Manager agreed to is handed over with its photo.
export function handOver(deps, actor, id, b, key) {
  const { g, slip } = issueScope(deps, actor, id, issueCreate);
  check(slip.created_by === g.s.me, 403, "The maker of the slip hands it over");
  if (slip.state === "POSTED") return oneIssue(deps, actor, slip.id);
  mustBeDecided(g, issueType, slip.id);
  check(
    slip.state === "APPROVED",
    409,
    "This issue is " + issueStates[slip.state].toLowerCase(),
  );
  const { mobile } = person({ name: slip.receiver_name, mobile: b?.mobile });
  return atomic(deps.db, () => {
    attachPhotos(g, issueEntity, slip.id, issuePhotos, b?.photos, key);
    askAgain(g, slip);
    g.s.save(
      "inv_issue_slips",
      { day: today(deps) },
      g.s.find("inv_issue_slips", slip.id),
    );
    handOut(g, slip.id, instant(deps), mobile);
    return oneIssue(deps, actor, slip.id);
  });
}
function askAgain(g, slip) {
  for (const l of issueLines(g.s, slip.id)) {
    const item = g.s.find("mdm_items", l.item_id),
      asked = askWork(
        g,
        {
          wbsCode: l.wbs_code,
          item,
          milli: l.quantity_milli,
          unit: l.unit,
        },
        "ISSUE",
      );
    check(!asked.blocked, 422, stopWords(g, item, asked));
  }
}
// ---------- who took it ----------
export function acknowledgeIssue(deps, actor, id, b, key) {
  const { g, slip } = issueScope(deps, actor, id);
  check(slip.state === "POSTED", 409, "The material is not handed over yet");
  return atomic(deps.db, () => {
    const said = confirmReceipt(g, "inv_issue_slips", slip, b, (fileId) =>
      attachPhotos(
        g,
        issueEntity,
        slip.id,
        issuePhotos,
        [{ fileId, purpose: "SIGNED_SLIP" }],
        key,
      ),
    );
    const now = g.s.find("inv_issue_slips", slip.id);
    if (!slip.acknowledged_at && now.acknowledged_at) {
      // The photos that the receiver took. They come with the entry of the phone.
      if (now.acknowledged_how === "APP")
        attachPhotos(
          g,
          issueEntity,
          slip.id,
          issuePhotos,
          b?.photoIds === undefined
            ? undefined
            : Array.isArray(b.photoIds) &&
                b.photoIds.map((fileId) => ({ fileId, purpose: "RECEIVER" })),
          key,
        );
      emit(deps, actor, "inv.issue.acknowledged", {
        projectId: g.projectId,
        docId: slip.id,
        docNo: slip.reference,
      });
    }
    return { ...said, issue: oneIssue(deps, actor, slip.id) };
  });
}
export function newCode(deps, actor, id, b) {
  const { g, slip } = issueScope(deps, actor, id, issueCreate);
  check(slip.state === "POSTED", 409, "The material is not handed over yet");
  resendCode(g, "inv_issue_slips", slip, b);
  return oneIssue(deps, actor, slip.id);
}
// ---------- approval of a free issue ----------
export const issueResolver = (deps) => ({
  chain: issueType,
  submitContext: () => ({ freeIssue: true }),
  card(d) {
    const { s } = cardScope(deps, d),
      slip = s.find("inv_issue_slips", d.doc_id);
    return {
      vendor: s.find("mdm_catalog", slip.subcontractor_id)?.name,
      amountPaise: slip.amount_paise,
      note: "Free issue of ₹1 lakh or more",
      link: cardLink(issuesPath, d),
    };
  },
  withdrawReturned: true,
  canView: (a, id, projectId) =>
    valid(id) &&
    store(deps, a).find("inv_issue_slips", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    (can(a, storesHome, { projectId }) || maySeeMaterial(deps,a,projectId,{issueId:id})),
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      slip = s.find("inv_issue_slips", d.doc_id);
    return {
      issue: [
        slip.reference,
        slip.subcontractor_id,
        issueLines(s, slip.id).map((l) => [
          l.item_id,
          l.wbs_code,
          l.quantity_milli,
        ]),
      ],
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      slip = s.find("inv_issue_slips", d.doc_id);
    if (slip.state !== d.status && slip.state !== "POSTED")
      s.save("inv_issue_slips", { state: d.status }, slip);
  },
});
