import { cash } from "../../../shared/rupees.js";
import {
  approvalLimits,
  countType,
  exceptionType,
  gatepassType,
  grnType,
  issueType,
  lateHours,
  measuredUnits,
  papers,
  reconType,
  reqType,
  stepKind,
  transferType,
} from "../../../shared/stores.js";
import { workflow } from "../../platform/workflow/service.js";
import { signoffTitle } from "../hr/designations.js";
import { check, valid } from "../eng/validators.js";
import { instant, store } from "../updates/store.js";
import { quantity } from "./service.js";
import { setting } from "./transferGst.js";
// What Stores adds to the approval protocol of its papers: the kind of each
// step, the amount it starts from, what waits until the last one, and the
// people who act outside the chain (the receiver, the guard, the site that gets
// the material).

// The amounts in force for one kind of paper of a project, by step.
export function limitsOf(s, projectId, docType) {
  return Object.fromEntries(
    Object.entries(approvalLimits[docType] ?? {}).map(
      ([code, [key, standard]]) => {
        const own = Number(setting(s, projectId, key));
        return [code, Number.isSafeInteger(own) && own > 0 ? own : standard];
      },
    ),
  );
}
const below = (paise) => "below " + cash(paise);
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const perUnit = (rows, key) => {
  const units = [...new Set(rows.map((r) => r.unit))];
  return units
    .map(
      (unit) =>
        quantity(
          sum(
            rows.filter((r) => r.unit === unit),
            key,
          ),
        ) +
        " " +
        unit,
    )
    .join(", ");
};
const rowsOf = (s, table, key, id) =>
  s.all(
    `SELECT * FROM inv_${table} WHERE company_id=? AND ${key}=? AND deleted_at IS NULL ORDER BY position`,
    s.c,
    id,
  );
const people = (s, role, projectId) =>
  s
    .all(
      "SELECT DISTINCT u.name FROM iam_assignments a JOIN iam_users u ON u.id=a.user_id WHERE a.company_id=? AND a.role_code=? AND (a.project_id IS NULL OR a.project_id=?) AND a.deleted_at IS NULL AND u.deleted_at IS NULL ORDER BY u.name",
      s.c,
      role,
      projectId,
    )
    .map((u) => u.name);
const nameOf = (s, id) => s.person(id)?.name ?? null;
const step = (code, label, kind, more) => ({ code, label, kind, ...more });
const done = (by, at, words) => ({
  state: "APPROVED",
  by,
  at,
  ...(words && { words }),
});
// What a person did outside the chain, after it or without one.
function outside(s, docType, row) {
  if (docType === transferType) {
    const out = [
      step("OUT", "Dispatch", "CHECK", {
        ...(row.dispatched_at
          ? done(nameOf(s, row.dispatched_by), row.dispatched_at)
          : { state: "PENDING" }),
      }),
    ];
    if (row.received_at)
      out.push(
        step(
          "IN",
          "Receipt",
          "CHECK",
          done(nameOf(s, row.received_by), row.received_at),
        ),
      );
    if (row.project_id !== row.to_project_id)
      out.push(
        step(
          "SEIN",
          "Site Engineer check, receiving",
          "CHECK",
          row.checked_at
            ? done(nameOf(s, row.checked_by), row.checked_at)
            : {
                state: row.dispatched_at ? "WAITING" : "PENDING",
                names: people(s, "SE", row.to_project_id),
              },
        ),
      );
    return out;
  }
  if (docType === issueType) {
    const receiver = row.receiver_name ?? nameOf(s, row.issued_to);
    return [
      step("RECEIVER", "Receiver check", "CHECK", {
        ...(row.acknowledged_at
          ? done(row.acknowledged_name ?? receiver, row.acknowledged_at)
          : {
              state: row.state === "POSTED" ? "WAITING" : "PENDING",
              names: receiver ? [receiver] : [],
            }),
      }),
    ];
  }
  if (docType === gatepassType)
    return [
      step("GATEOUT", "Gate, out", "CHECK", {
        ...(row.out_at ? done(null, row.out_at) : { state: "PENDING" }),
      }),
      ...(row.returnable
        ? [
            step("GATEIN", "Gate, back", "CHECK", {
              ...(row.back_at
                ? done(null, row.back_at)
                : {
                    state: row.out_at ? "WAITING" : "PENDING",
                    dueOn: row.due_on,
                  }),
            }),
          ]
        : []),
    ];
  return [];
}
// The fact that a check confirmed.
function fact(s, docType, row, code) {
  if (docType === reqType && code === "SK") {
    const lines = rowsOf(s, "requisition_lines", "requisition_id", row.id);
    if (sum(lines, "allocated_milli"))
      return (
        perUnit(
          lines.filter((l) => l.allocated_milli),
          "allocated_milli",
        ) + " allocated"
      );
  }
  if (docType === grnType && code === "SE") {
    const lines = rowsOf(s, "grn_lines", "grn_id", row.id).filter((l) =>
      [l.unit, l.order_unit ?? l.unit].some((u) =>
        measuredUnits.includes(u.toLowerCase()),
      ),
    );
    if (lines.length) return "measured " + perUnit(lines, "accepted_milli");
  }
  return null;
}
const saysYes = (kind) => (kind === "CHECK" ? "checks" : "approves");
// "Not dispatched until Lakshmi V approves", while the paper is on its way.
function stopped(docType, result) {
  const { status, steps, generatedBy } = result,
    { stops } = papers[docType];
  if (status === "RETURNED")
    return `${stops} until ${generatedBy.name} sends it again`;
  if (status !== "SUBMITTED") return null;
  const last = steps
    .filter((x) => ["WAITING", "PENDING"].includes(x.state))
    .at(-1);
  if (!last) return null;
  return `${stops} until ${last.names?.join(" or ") || last.label} ${saysYes(last.kind)}`;
}
// The stand-in of a person who gave the step away, for the day.
function covers(s, now, d, role, names) {
  return s
    .all(
      `SELECT u.name AS holder,v.name AS cover FROM wf_delegations g JOIN iam_users u ON u.id=g.user_id JOIN iam_users v ON v.id=g.delegate_id
       WHERE g.company_id=? AND g.role=? AND (g.instance_id IS NULL OR g.instance_id=?) AND g.starts_at<=? AND g.ends_at>? AND g.deleted_at IS NULL ORDER BY v.name`,
      s.c,
      role,
      d.id,
      now,
      now,
    )
    .filter((x) => names.includes(x.cover));
}
const recordOf = (s, docType, id) => s.find(papers[docType].entity, id);
// Called with what the engine knows of a paper. Adds what Stores knows.
export const describePaper = (deps, docType) => (actor, d, result) => {
  const s = store(deps, actor),
    row = recordOf(s, docType, d.doc_id),
    context = JSON.parse(d.context),
    { limits = {} } = context;
  let since = result.generatedBy.at;
  const cycle = result.history.filter((h) => h.cycle === d.cycle);
  if (cycle[0]) since = cycle[0].at;
  const definition = workflowSteps(s, d.definition_id);
  result.steps = result.steps.map((x, i) => {
    const kind = stepKind(x),
      from = limits[x.code] ?? definition[i].when?.min,
      out = { ...x, kind };
    if (x.state === "SKIPPED" && from) {
      out.reason =
        docType === reqType
          ? "In the plan, within budget and " + below(from)
          : docType === exceptionType && !context.financePaise
            ? "Not a cash purchase"
            : below(from);
    }
    const words = x.state === "APPROVED" && fact(s, docType, row, x.code);
    if (words) out.words = words;
    if (x.at) {
      out.tookMs = Math.max(0, Date.parse(x.at) - Date.parse(since));
      since = x.at;
    }
    return out;
  });
  const cover =
    result.waitingWith?.role &&
    covers(
      s,
      instant(deps),
      d,
      result.waitingWith.role,
      result.waitingWith.names,
    );
  if (cover?.length) result.waitingWith.cover = cover[0];
  result.after = d.status === "APPROVED" ? outside(s, docType, row) : [];
  result.blocked = stopped(docType, result);
};
const workflowSteps = (s, id) =>
  JSON.parse(s.one("SELECT steps FROM wf_definitions WHERE id=?", id).steps);
// A paper that never went to an approver says so in the same words: who made
// it, and why nobody has to decide.
export const unsentPaper = (deps, docType) => (actor, id) => {
  const s = store(deps, actor),
    row = valid(id) && recordOf(s, docType, id),
    resolver = deps.workflowResolvers[docType];
  if (!row || !resolver.canView(actor, id, row.project_id)) return null;
  const draft = ["DRAFT", "COUNTING", "BLOCKED"].includes(row.state),
    limits = limitsOf(s, row.project_id, docType),
    skipped = (code, label, kind, reason) =>
      step(code, label, kind, { state: "SKIPPED", reason });
  const maker = s.find("iam_users", row.created_by);
  const result = {
    instanceId: null,
    taskId: null,
    docNo: row.reference,
    generatedBy: {
      userId: row.created_by,
      name: maker?.name ?? null,
      designation: maker
        ? signoffTitle(
            deps.db,
            s.c,
            maker.id,
            row.project_id,
            maker.designation,
          )
        : null,
      at: row.received_at ?? row.posted_at ?? row.created_at,
    },
    status: draft ? "DRAFT" : "NOT_NEEDED",
    cycle: 1,
    waitingWith: null,
    steps: [],
    history: [],
    canAct: [],
    canResubmit: false,
    canWithdraw: false,
    after: outside(s, docType, row),
    blocked: null,
  };
  if (docType === grnType) {
    const measured = rowsOf(s, "grn_lines", "grn_id", id).some((l) =>
      measuredUnits.includes(l.unit.toLowerCase()),
    );
    result.steps = [
      measured
        ? step("SE", "Site Engineer check", "CHECK", {
            state: "PENDING",
            names: people(s, "SE", row.project_id),
          })
        : skipped(
            "SE",
            "Site Engineer check",
            "CHECK",
            "Not received by measurement",
          ),
    ];
    if (draft) {
      const photo = s.one(
        "SELECT 1 FROM core_file_meta m JOIN core_files f ON f.id=m.file_id WHERE m.company_id=? AND m.entity_type='inv_grns' AND m.entity_id=? AND m.purpose='CHALLAN' AND f.deleted_at IS NULL LIMIT 1",
        s.c,
        id,
      );
      result.blocked = photo
        ? "Not posted to stock until " + result.generatedBy.name + " sends it"
        : "Waiting for the challan photo";
    }
  } else if (docType === reqType) {
    const allocated = fact(s, docType, row, "SK");
    result.steps = [
      step("SK", "Storekeeper check", "CHECK", {
        state: allocated ? "APPROVED" : "PENDING",
        ...(allocated
          ? { words: allocated }
          : { names: people(s, "SK", row.project_id) }),
      }),
      draft
        ? step("PM", "Project Manager", "APPROVE", { state: "PENDING" })
        : skipped(
            "PM",
            "Project Manager",
            "APPROVE",
            "In the plan, within budget and " + below(limits.PM),
          ),
    ];
    if (row.state === "BLOCKED")
      result.blocked = "The budget stops this requisition";
  } else if (docType === issueType)
    result.steps = [
      skipped(
        "PM",
        "Project Manager",
        "APPROVE",
        row.kind === "SUBCON" ? below(limits.PM) : "No free issue",
      ),
    ];
  else if (docType === gatepassType)
    result.steps = [
      skipped("PM", "Project Manager", "APPROVE", below(limits.PM)),
    ];
  else if (docType === countType) {
    const second = nameOf(s, row.second_counter_id),
      accountant = people(s, "SACC", row.project_id);
    result.steps = [
      second
        ? step("SACC", "Second counter check", "CHECK", {
            state: draft ? "PENDING" : "APPROVED",
            ...(draft ? { names: [second] } : { by: second }),
          })
        : skipped(
            "SACC",
            "Second counter check",
            "CHECK",
            accountant.length
              ? "No second counter was named"
              : "no Site Accountant on this project",
          ),
    ];
    const paper = s.one(
      "SELECT reference FROM inv_adjustments WHERE company_id=? AND count_id=? AND deleted_at IS NULL",
      s.c,
      id,
    );
    result.goesOnAs = paper?.reference ?? null;
  }
  return result;
};
// The words that stop an action while a paper is on its way, or null.
export function blockedBy(deps, actor, docType, docId) {
  const s = store(deps, actor),
    there = s.one(
      "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND status IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL",
      s.c,
      docType,
      docId,
    );
  return there ? workflow(deps).blocked(actor, there.id) : null;
}
export function mustBeDecided(g, docType, docId) {
  const words = blockedBy(g.deps, g.actor, docType, docId);
  check(!words, 422, words);
}
// Gives every Stores resolver the same protocol.
export function withProtocol(deps, docType, resolver) {
  const limits = (actor, projectId) => ({
      limits: limitsOf(store(deps, actor), projectId, docType),
    }),
    out = {
      ...resolver,
      lateHours,
      enrich: describePaper(deps, docType),
      submitContext: (actor, projectId, id) => ({
        ...resolver.submitContext?.(actor, projectId, id),
        ...limits(actor, projectId),
      }),
      resubmitContext: (actor, d) => ({
        ...resolver.resubmitContext?.(actor, d),
        ...limits(actor, d.project_id),
      }),
    };
  if (
    [grnType, reqType, issueType, gatepassType, countType, reconType].includes(
      docType,
    )
  )
    out.unsent = unsentPaper(deps, docType);
  return out;
}
