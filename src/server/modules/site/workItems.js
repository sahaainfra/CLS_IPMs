// The work desk: a piece of work with its owner, the person who has it now, its
// reviewer and its history. An item never changes without a row of its history.
import { randomUUID } from "node:crypto";
import {
  deskAssign,
  deskCreate,
  deskFlag as flag,
  deskView,
  doneStates,
  evidenceKinds,
  itemKinds,
  itemPriorities,
  itemType,
} from "../../../shared/site.js";
import { deskPath } from "../../../shared/siteDesk.js";
import { can } from "../../platform/authz/index.js";
import { emit } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check } from "../eng/validators.js";
import { checkDrawingRefs } from "../engg/drawingRefs.js";
import { instanceOf } from "../engg/papers.js";
import { dayOf, textOf } from "../engg/service.js";
import { machinesOf } from "../hse/checks.js";
import { stopWithoutPermit } from "../hse/permitGate.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { sendPaper, sitePaper } from "./papers.js";
import {
  activityOf,
  may,
  nextNumber,
  offlineFacts,
  orderItemOf,
  personOf,
  photosOf,
  sameVersion,
  siteOf,
  siteRecord,
  siteScope,
  wbsOf,
  wholeOf,
} from "./service.js";
export const items = "site_work_items";
const history = "site_work_item_events";
const time = (v) => {
  check(
    v == null || (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)),
    422,
    "Check the time",
  );
  return v ?? null;
};
// Also for the steps of a requisition that this work asked for (requisitions.js).
export function record(g, item, step) {
  g.s.save(history, {
    project_id: g.projectId,
    item_id: item.id,
    sequence: g.s.one(
      "SELECT coalesce(max(sequence),0)+1 n FROM site_work_item_events WHERE item_id=?",
      item.id,
    ).n,
    action: step.action,
    from_state: step.from ?? null,
    to_state: item.state,
    actor_id: g.actor.userId,
    holder_id: item.holder_id,
    note: step.note ?? null,
    proof: step.proof ?? null,
    photo_ids_json: JSON.stringify(step.photos ?? []),
    actual_milli: step.actual ?? null,
    at: instant(g.deps),
    ...step.offline,
  });
  emit(g.deps, g.actor, "site.workitem.changed", {
    projectId: g.projectId,
    docId: item.id,
    docNo: item.reference,
    action: step.action,
    state: item.state,
    holderId: item.holder_id,
    itemVersion: item.version,
    day: item.day,
    activityId: item.activity_id,
  });
}
// Everybody makes work for oneself; work for another person needs its own right.
// `source` is for the makers inside the ERP (weekly plan, work authorisation):
// one line of a source makes one item, however often it is asked.
export function createItem(deps, { actor, body: b, source }, key) {
  const g = siteScope(deps, actor, b?.projectId, deskCreate, flag),
    { s } = g;
  if (source?.id) {
    const made = s.one(
      "SELECT id FROM site_work_items WHERE company_id=? AND source=? AND source_id=? AND deleted_at IS NULL",
      s.c,
      source.kind,
      source.id,
    );
    if (made) return made.id;
  }
  const owner = personOf(
      g,
      b.ownerId ?? actor.userId,
      deskView,
      "Choose a person of this project",
    ),
    holder =
      personOf(g, b.holderId, deskView, "Choose a person of this project") ??
      owner,
    supervisor = personOf(
      g,
      b.supervisorId,
      deskView,
      "Choose a person of this project",
    ),
    reviewer = personOf(g, b.reviewerId, deskView, "Choose the reviewer"),
    work = orderItemOf(g, b.workOrderItemId),
    activity = activityOf(g, b.activityId);
  check(
    owner.userId === actor.userId || may(g, deskAssign),
    403,
    "Site work access denied",
  );
  check(
    reviewer?.userId !== owner.userId && reviewer?.userId !== holder.userId,
    422,
    "The reviewer is another person",
  );
  check(Object.hasOwn(itemKinds, b.kind), 422, "Choose the kind of work");
  check(
    Object.hasOwn(itemPriorities, b.priority ?? "NORMAL"),
    422,
    "Choose the priority",
  );
  check(
    Object.hasOwn(evidenceKinds, b.evidence ?? "NONE"),
    422,
    "Choose the proof",
  );
  const planned = wholeOf(b.plannedMilli, "Check the quantity"),
    unit = textOf(b.unit, "Choose the unit", {
      needed: planned !== null,
      most: 20,
    }),
    wbs = wbsOf(g, b.wbsCode ?? work?.item.wbs_code ?? activity?.wbs_code),
    machines = machinesOf(g, b.machineIds);
  return atomic(deps.db, () => {
    const offline = offlineFacts(g, b.offline),
      id = randomUUID(),
      reference = nextNumber(g, "WI", key),
      refs = checkDrawingRefs({
        deps,
        actor,
        projectId: g.projectId,
        refs: b.drawingRefs ?? [],
        source: {
          module: "site",
          docType: "SITE_WORK_ITEM",
          docId: id,
          docNo: reference,
        },
      });
    s.save(
      items,
      {
        project_id: g.projectId,
        reference,
        site_id: siteOf(g, b.siteId),
        kind: b.kind,
        title: textOf(b.title, "Write what is to be done", {
          needed: true,
          most: 200,
        }),
        detail: textOf(b.detail, "The text is too long", { most: 1000 }),
        day: dayOf(b.day, "Check the date"),
        wbs_code: wbs,
        activity_id: activity?.id ?? null,
        location: textOf(b.location, "Check the place"),
        work_order_id: work?.order.id ?? null,
        work_order_item_id: work?.item.id ?? null,
        height_milli: wholeOf(b.heightMilli, "Check the height", { most: 1e6 }),
        depth_milli: wholeOf(b.depthMilli, "Check the depth", { most: 1e6 }),
        machine_ids_json: JSON.stringify(machines),
        planned_milli: planned,
        unit,
        crew: wholeOf(b.crew, "Check the crew", { most: 10000 }),
        crew_needed: wholeOf(b.crewNeeded, "Check the crew", { most: 10000 }),
        labour_rate_paise: wholeOf(b.labourRatePaise, "Check the rate"),
        material_rate_paise: wholeOf(b.materialRatePaise, "Check the rate"),
        owner_id: owner.userId,
        holder_id: holder.userId,
        reviewer_id: reviewer?.userId ?? null,
        supervisor_id: supervisor?.userId ?? null,
        foreman_name: textOf(b.foreman, "Check the name"),
        priority: b.priority ?? "NORMAL",
        due_on: dayOf(b.dueOn, "Check the date", { needed: true }),
        due_time: time(b.dueTime),
        evidence: b.evidence ?? "NONE",
        state: "ASSIGNED",
        source: source?.kind ?? "MANUAL",
        source_id: source?.id ?? null,
        drawing_refs_json: JSON.stringify(refs),
        ...offline,
      },
      null,
      id,
    );
    record(g, s.find(items, id), {
      action: "assign",
      note: textOf(b.note, "The text is too long", { most: 1000 }),
      offline,
    });
    return id;
  });
}
// Who sees an item: the people named on it, and everybody who gives out or reads
// the work of the project. A Site Supervisor sees the own work, and work that was
// in the own hands before.
export const seesItem = (g, item) =>
  may(g, deskView) &&
  (may(g, deskAssign) ||
    !may(g, deskCreate) ||
    [
      item.owner_id,
      item.holder_id,
      item.reviewer_id,
      item.supervisor_id,
      item.created_by,
    ].includes(g.actor.userId) ||
    !!g.s.one(
      "SELECT 1 FROM site_work_item_events WHERE item_id=? AND (actor_id=? OR holder_id=?)",
      item.id,
      g.actor.userId,
      g.actor.userId,
    ));
export function openItem(deps, actor, id, right = deskView) {
  const { row: item, ...g } = siteRecord(deps, actor, items, id, right, flag);
  check(seesItem(g, item), 404, "Record not found");
  return { ...g, item };
}
// from: the states in which it is possible. to: the state after it. by: who may.
// note, proof: what must come with it.
const holds = (g, x) => x.holder_id === g.actor.userId,
  reviews = (g, x) =>
    x.reviewer_id === g.actor.userId &&
    x.owner_id !== g.actor.userId &&
    x.delegated_from !== g.actor.userId,
  runs = (g, x) => holds(g, x) || x.owner_id === g.actor.userId;
const active = ["ASSIGNED", "ACCEPTED", "WORKING", "RETURNED"];
export const itemActions = {
  accept: { from: ["ASSIGNED"], to: "ACCEPTED", by: holds },
  start: {
    from: ["ASSIGNED", "ACCEPTED", "RETURNED"],
    to: "WORKING",
    by: holds,
  },
  progress: { from: ["WORKING"], by: holds, note: true, actual: true },
  block: { from: active, to: "BLOCKED", by: holds, note: true },
  help: { from: [...active, "BLOCKED"], by: holds, note: true },
  unblock: { from: ["BLOCKED"], to: "WORKING", by: runs },
  hold: { from: [...active, "BLOCKED"], to: "ON_HOLD", by: runs, note: true },
  resume: { from: ["ON_HOLD"], to: "WORKING", by: runs },
  submit: { from: ["WORKING"], to: "REVIEW", by: holds, evidence: true },
  return: { from: ["REVIEW"], to: "RETURNED", by: reviews, note: true },
  reject: { from: ["REVIEW"], to: "REJECTED", by: reviews, note: true },
  close: { from: ["REVIEW"], to: "CLOSED", by: reviews },
  delegate: { from: [...active, "BLOCKED"], by: runs, note: true },
  comment: { by: () => true, note: true },
};
// What this person may do with the item now.
export const actionsOf = (g, item) =>
  Object.keys(itemActions).filter((k) => {
    const x = itemActions[k];
    return (
      (x.from?.includes(item.state) ?? !doneStates.includes(item.state)) &&
      x.by(g, item)
    );
  });
// The last proof that came with the work since it was last sent back.
const proven = (g, item) =>
  !!g.s.one(
    `SELECT 1 FROM site_work_item_events e WHERE e.item_id=? AND ${item.evidence === "PHOTO" ? "json_array_length(e.photo_ids_json)>0" : "e.proof IS NOT NULL"}
     AND e.sequence>(SELECT coalesce(max(sequence),0) FROM site_work_item_events WHERE item_id=e.item_id AND action='return')`,
    item.id,
  );
// The reviewer decides in the approval engine, from the desk or from a list of
// approvals. What came with a decision of the desk waits here until the engine
// has written it.
const deciding = new Map(),
  decisions = { close: "approve", return: "return", reject: "reject" };
function decide(g, item, action, facts, key) {
  const flow = workflow(g.deps),
    { taskId } = flow.protocol(g.actor, { docType: itemType, docId: item.id });
  deciding.set(item.id, facts);
  try {
    flow.transition(
      g.actor,
      taskId,
      "act",
      { action: decisions[action], comment: facts.note ?? "" },
      key,
    );
  } finally {
    deciding.delete(item.id);
  }
}
// The engine decided: the item goes to its next state and its history says why.
function decided(g, item, paper) {
  const action = { APPROVED: "close", RETURNED: "return", REJECTED: "reject" }[
    paper.status
  ];
  if (!action) return;
  const facts = deciding.get(item.id) ?? {
      note: g.s.one(
        "SELECT comment FROM wf_history WHERE instance_id=? ORDER BY ordinal DESC LIMIT 1",
        paper.id,
      )?.comment,
    },
    next = { state: itemActions[action].to };
  if (action === "return")
    Object.assign(next, {
      holder_id: senderOf(g, item),
      delegated_from: null,
      delegate_until: null,
    });
  else next.closed_at = instant(g.deps);
  g.s.save(items, next, item);
  record(g, g.s.find(items, item.id), { ...facts, action, from: item.state });
}
// It goes back to the person who sent it.
const senderOf = (g, item) =>
  g.s.one(
    "SELECT actor_id FROM site_work_item_events WHERE item_id=? AND action='submit' ORDER BY sequence DESC LIMIT 1",
    item.id,
  )?.actor_id ?? item.owner_id;
// The work item in the approval engine (SITE_WORK_ITEM): one step, and the person
// who is named as its reviewer takes it, or who stands in for that person.
export function itemResolver(deps) {
  const paper = sitePaper(deps, {
      type: itemType,
      table: items,
      right: deskView,
      flag,
      waiting: "REVIEW",
      link: (x) => deskPath + "?id=" + x.doc_id + "&project=" + x.project_id,
      sees: seesItem,
    }),
    read = (actor, id) => store(deps, actor).find(items, id);
  return {
    ...paper,
    assignee: (x) =>
      read({ companyId: x.company_id }, x.doc_id)?.reviewer_id ?? null,
    // It is sent from the desk, with its proof, also after it came back. Whoever
    // has the work by then sends it.
    resend: undefined,
    enrich(actor, x, result) {
      result.canWithdraw = false;
      result.canResubmit =
        x.status === "RETURNED" &&
        read(actor, x.doc_id)?.state === "REVIEW" &&
        can(actor, "workflow.protocol.act", { projectId: x.project_id });
    },
    beforeAction(actor, x, task, action) {
      const item = read(actor, x.doc_id);
      check(
        item?.state === "REVIEW" && Object.values(decisions).includes(action),
        409,
        "This is not possible in the present state",
      );
    },
    onDecision(actor, x) {
      const item = read(actor, x.doc_id);
      if (item.state === "REVIEW")
        decided(
          { deps, actor, s: store(deps, actor), projectId: item.project_id },
          item,
          x,
        );
    },
  };
}
export function actOnItem(deps, { actor, params, body: b = {} }, key) {
  const { item, ...g } = openItem(deps, actor, params?.id),
    { s } = g,
    step = Object.hasOwn(itemActions, b.action) && itemActions[b.action];
  check(step, 422, "Choose an action");
  sameVersion(item, b, () => itemView(g, s.find(items, item.id)));
  check(
    step.from?.includes(item.state) ?? !doneStates.includes(item.state),
    409,
    "This is not possible in the present state",
  );
  check(step.by(g, item), 403, "Site work access denied");
  const note = textOf(b.note, "Give a reason", {
      needed: !!step.note,
      most: 1000,
    }),
    proof = textOf(b.proof, "Check the number of the proof"),
    photos = photosOf(g, b.photoIds),
    actual = wholeOf(b.actualMilli, "Check the quantity", {
      needed: !!step.actual && item.planned_milli !== null,
    });
  if (step.evidence) {
    check(item.reviewer_id, 422, "Choose the reviewer first");
    check(
      item.evidence === "NONE" ||
        (item.evidence === "PHOTO" ? photos.length : proof) ||
        proven(g, item),
      422,
      item.evidence === "PHOTO"
        ? "Add a photo of the work"
        : "Write the book or note number",
    );
  }
  // High-risk work goes on only with an active permit.
  if (step.to === "WORKING") stopWithoutPermit(deps, actor, item);
  const request = key ?? "item-" + item.id + "-" + item.version;
  if (
    decisions[b.action] &&
    instanceOf(g, itemType, item.id)?.status === "SUBMITTED"
  )
    return atomic(deps.db, () => {
      const offline = offlineFacts(g, b.offline);
      decide(g, item, b.action, { note, proof, photos, actual, offline }, request);
      return itemView(g, s.find(items, item.id));
    });
  const next = { state: step.to ?? item.state };
  if (step.actual && actual !== null) next.actual_milli = actual;
  if (b.action === "block")
    next.blocked_by_json = JSON.stringify({
      note,
      kind: textOf(b.blockedBy?.kind, "Check what stops the work", {
        most: 40,
      }),
      id: textOf(b.blockedBy?.id, "Check what stops the work", { most: 100 }),
      number: textOf(b.blockedBy?.number, "Check what stops the work", {
        most: 40,
      }),
    });
  if (["unblock", "hold"].includes(b.action)) next.blocked_by_json = null;
  if (b.action === "submit") next.holder_id = item.reviewer_id;
  // Below: an item that was sent before it had a paper in the engine.
  if (b.action === "return") next.holder_id = senderOf(g, item);
  if (b.action === "close" || b.action === "reject")
    next.closed_at = instant(deps);
  if (b.action === "delegate") {
    const to = personOf(g, b.toId, deskView, "Choose a person of this project");
    check(
      to && to.userId !== item.holder_id && to.userId !== item.reviewer_id,
      422,
      "Choose another person",
    );
    const until = dayOf(b.until, "Check the date", { needed: true });
    check(until >= g.day, 422, "Check the date");
    Object.assign(next, {
      holder_id: to.userId,
      delegated_from: item.delegated_from ?? item.holder_id,
      delegate_until: until,
    });
  } else if (["submit", "return"].includes(b.action))
    Object.assign(next, { delegated_from: null, delegate_until: null });
  return atomic(deps.db, () => {
    const offline = offlineFacts(g, b.offline);
    s.save(items, next, item);
    const now = s.find(items, item.id);
    record(g, now, {
      action: b.action,
      from: item.state,
      note,
      proof,
      photos,
      actual,
      offline,
    });
    if (b.action === "submit")
      sendPaper(
        g,
        { type: itemType, id: item.id, number: item.reference },
        request,
      );
    return itemView(g, s.find(items, item.id));
  });
}
// A delegation ends with its last day: the work goes back to the person who had
// it. Called by the readers of the desk before they list.
export function endDelegations(deps, actor, projectId) {
  const g = siteScope(deps, actor, projectId, deskView, flag);
  return atomic(deps.db, () => {
    const over = g.s.all(
      "SELECT * FROM site_work_items WHERE company_id=? AND project_id=? AND delegate_until<? AND deleted_at IS NULL",
      g.s.c,
      projectId,
      today(deps),
    );
    for (const item of over) {
      g.s.save(
        items,
        {
          holder_id: item.delegated_from,
          delegated_from: null,
          delegate_until: null,
        },
        item,
      );
      record(g, g.s.find(items, item.id), {
        action: "delegation_ended",
        from: item.state,
      });
    }
    return over.length;
  });
}
export const overdue = (item, day) =>
  !doneStates.includes(item.state) && item.due_on < day;
// The item as a page reads it. Money only with the right to see the budget.
export function itemView(g, item) {
  const { labour_rate_paise, material_rate_paise, ...row } = item;
  return {
    ...row,
    ...(may(g, "bud.ledger.view") && {
      labour_rate_paise,
      material_rate_paise,
    }),
    drawingRefs: JSON.parse(row.drawing_refs_json),
    blockedBy: JSON.parse(row.blocked_by_json ?? "null"),
    overdue: overdue(item, g.day),
    actions: actionsOf(g, item),
  };
}
export const historyOf = (g, itemId) =>
  g.s
    .all(
      `SELECT e.*,a.name actor_name,h.name holder_name FROM site_work_item_events e JOIN iam_users a ON a.id=e.actor_id JOIN iam_users h ON h.id=e.holder_id
       WHERE e.company_id=? AND e.item_id=? AND e.deleted_at IS NULL ORDER BY e.sequence`,
      g.s.c,
      itemId,
    )
    .map((e) => ({ ...e, photoIds: JSON.parse(e.photo_ids_json) }));
// The list, the page of an item and the routes are in desk.js.
