import { randomUUID } from "node:crypto";
import { repository } from "../workflow/repository.js";
import { transaction } from "../db/index.js";
import { writeAudit } from "../audit/index.js";
import { check, valid } from "../../modules/eng/validators.js";
import { date } from "../../modules/hr/validators.js";
import { can } from "../authz/index.js";
import { validProject } from "../../../shared/numbering.js";
const definitions = new Map(),
  listeners = new Map(),
  finalActs = new Map(),
  followers = new Set();
/** Tells `fn` of every final act, in its transaction: the paper with its cycle and
 * time, the word of the act, the person, and the row of ntf_approval_alerts. A paper
 * that was rejected is told too; it has no such row. */
export function onFinalAct(fn) {
  followers.add(fn);
  return () => followers.delete(fn);
}
const tell = (deps, actor, d, act, alertId = null) => {
  for (const fn of followers) fn(deps, actor, { paper: d, act, alertId });
};
export function defineEvent(name, { module, fields = [], money = false }) {
  check(
    /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(name) &&
      module === name.split(".")[0] &&
      typeof money === "boolean",
    422,
    "Invalid event name",
  );
  const keys = Array.isArray(fields) ? fields : Object.keys(fields);
  check(keys.every(valid), 422, "Invalid fields");
  const spec = { module, fields: [...keys].sort(), money };
  const old = definitions.get(name);
  check(
    !old || JSON.stringify(old) === JSON.stringify(spec),
    409,
    "Conflicting event definition",
  );
  definitions.set(name, spec);
}
export const eventTypes = { define: defineEvent };
/** The names of the events that wait for Accounts. */
export const moneyEvents = () =>
  [...definitions].filter(([, d]) => d.money).map(([name]) => name);
defineEvent("core.revision.approved", { module: "core" });
const known = (name) =>
  definitions.has(name) ||
  /^workflow\.(?:[A-Z][A-Z0-9_]*|pay\.component)\.(submit|resubmit|approve|approved|acknowledge|return|reject|withdraw)$/.test(
    name,
  );
export function on(name, fn) {
  check(known(name) && typeof fn === "function", 422, "Unknown event");
  const set = listeners.get(name) ?? new Set();
  set.add(fn);
  listeners.set(name, set);
  return () => set.delete(fn);
}
function insert(deps, actor, table, fields) {
  const { db } = deps,
    at = new Date((deps.clock ?? Date.now)()).toISOString();
  const row = {
    id: randomUUID(),
    company_id: actor.companyId,
    created_at: at,
    created_by: actor.userId,
    updated_at: at,
    updated_by: actor.userId,
    ...fields,
  };
  db.prepare(
    "INSERT INTO " +
      table +
      " (" +
      Object.keys(row).join() +
      ") VALUES (" +
      Object.keys(row)
        .map(() => "?")
        .join() +
      ")",
  ).run(...Object.values(row));
  writeAudit(db, actor.companyId, table, row.id, null, row, actor.userId);
  return row.id;
}
export function queuePosting(deps, actor, row) {
  const {
    eventId,
    module,
    eventName,
    docType,
    docId,
    docNo,
    projectId,
    amountPaise,
    postingDate,
    taxSplit = {},
  } = row;
  check(
    deps.db.isTransaction &&
      [eventId, module, eventName, docType, docNo, String(docId ?? "")].every(
        valid,
      ) &&
      validProject(projectId) &&
      date(postingDate) &&
      Number.isSafeInteger(amountPaise) &&
      taxSplit &&
      typeof taxSplit === "object" &&
      !Array.isArray(taxSplit) &&
      Object.values(taxSplit).every(Number.isSafeInteger),
    422,
    "Invalid posting",
  );
  check(
    can(actor, "ui.home.view", { projectId }) &&
      deps.db
        .prepare(
          "SELECT 1 FROM wf_outbox WHERE company_id=? AND id=? AND event=?",
        )
        .get(actor.companyId, eventId, eventName),
    403,
    "Outside scope",
  );
  return insert(deps, actor, "core_posting_queue", {
    event_id: eventId,
    module,
    event_name: eventName,
    doc_type: docType,
    doc_id: String(docId),
    doc_no: docNo,
    project_id: projectId,
    amount_paise: amountPaise,
    posting_date: postingDate,
    tax_split: JSON.stringify(taxSplit),
    wbs_code: row.wbsCode ?? null,
    budget_line: row.budgetLine ?? null,
    cost_code: row.costCode ?? null,
    party: row.party ?? null,
  });
}
function alert(deps, actor, d, act, module) {
  if (
    deps.db
      .prepare(
        "SELECT 1 FROM ntf_approval_alerts WHERE company_id=? AND instance_id=? AND cycle=?",
      )
      .get(actor.companyId, d.id, d.cycle)
  )
    return;
  const id = insert(deps, actor, "ntf_approval_alerts", {
    instance_id: d.id,
    doc_type: d.doc_type,
    doc_id: d.doc_id,
    number: d.doc_no,
    project_id: d.project_id,
    module,
    cycle: d.cycle,
    final_act: act,
    approved_at: d.updated_at,
    approved_by: actor.userId,
  });
  tell(deps, actor, d, act, id);
}
export function registerFinalAct(docType, eventName) {
  check(known(eventName) && valid(docType), 422, "Unknown final act");
  if (finalActs.has(docType)) {
    check(finalActs.get(docType) === eventName, 409, "Conflicting final act");
    return;
  }
  finalActs.set(docType, eventName);
  on(eventName, (payload, actor, deps) => {
    if (payload.docType !== docType) return;
    const d = deps.db
      .prepare(
        "SELECT * FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND status='APPROVED' AND deleted_at IS NULL",
      )
      .get(actor.companyId, docType, payload.docId);
    check(
      d &&
        d.project_id === payload.projectId &&
        can(actor, "ui.home.view", { projectId: d.project_id }),
      409,
      "Approval required",
    );
    alert(
      deps,
      actor,
      { ...d, updated_at: new Date((deps.clock ?? Date.now)()).toISOString() },
      eventName,
      definitions.get(eventName).module,
    );
  });
}
const registered = new Set();
function notify(deps, actor, name, payload, instance) {
  for (const fn of listeners.get(name) ?? [])
    check(
      !fn(payload, actor, deps, instance)?.then,
      422,
      "Synchronous listener required",
    );
}
export function dispatch(deps, actor, message, payload, instance) {
  const name = message.event;
  notify(deps, actor, name, payload);
  if (instance?.status === "APPROVED") {
    const type = instance.doc_type,
      final = "workflow." + type + ".approved";
    if (!registered.has(final)) {
      on(final, (_data, approver, context, row) => {
        if (row?.status === "APPROVED" && !finalActs.has(type))
          alert(
            context,
            approver,
            row,
            "APPROVED",
            { "pay.component": "pay", HR_PAYROLL: "pay", PAY_OVERTIME: "pay" }[type] ??
              type.split("_")[0].toLowerCase(),
          );
      });
      registered.add(final);
    }
    notify(deps, actor, final, payload, instance);
  }
  if (instance?.status === "REJECTED") tell(deps, actor, instance, "REJECTED");
  if (
    (!instance && name !== "core.revision.approved") ||
    listeners.get(name)?.size
  )
    deps.db
      .prepare("UPDATE wf_outbox SET delivered_at=? WHERE id=?")
      .run(new Date().toISOString(), message.id);
}
export function emit(deps, actor, name, payload) {
  const def = definitions.get(name);
  check(
    def && payload && def.fields.every((key) => Object.hasOwn(payload, key)),
    422,
    "Undefined event or missing fields",
  );
  const run = () => {
    const at = new Date().toISOString();
    const message = repository(deps.db).insert("outbox", actor, at, {
      event: name,
      payload: JSON.stringify(payload),
    });
    if (def.money)
      queuePosting(deps, actor, {
        ...payload,
        module: def.module,
        eventId: message.id,
        eventName: name,
      });
    dispatch(deps, actor, message, payload);
    return message.id;
  };
  return deps.db.isTransaction ? run() : transaction(deps.db, run);
}
