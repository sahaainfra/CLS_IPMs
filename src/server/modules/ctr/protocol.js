import {
  advanceType,
  approvalLimits,
  certificateType,
  closeType,
  debitNoteType,
  materialType,
  measurementType,
  noDuesType,
  releaseType,
  retentionType,
  subBillType,
  workComparisonType,
  workOrderType,
} from "../../../shared/subcontracts.js";
import {
  changeType,
  subLateHours as lateHours,
  subPapers as papers,
  subStepKind as stepKind,
} from "../../../shared/subApprovals.js";
import {
  below,
  coverOf,
  peopleOf,
  stepsOf,
  stepsOfChain,
  stopped,
  timed,
} from "../../platform/workflow/paperFacts.js";
import { applies } from "../../platform/workflow/chains.js";
import { signoffTitle } from "../hr/designations.js";
import { valid } from "../eng/validators.js";
import { instant, store, today } from "../updates/store.js";
import { holdWords } from "./payCheck.js";
import { chainContext } from "./service.js";
import { settingOf } from "./values.js";
// What Subcontracts adds to the approval of its papers: the kind of each step,
// the amount it starts from, what waits until the last one, and what the
// subcontractor does outside the chain. The subcontractor signs, answers and
// accepts by a code. An approval is never theirs.
const never = Number.MAX_SAFE_INTEGER;
// The amounts in force for one kind of paper of a project, by step.
export const limitsOf = (s, projectId, docType) =>
  Object.fromEntries(
    Object.entries(approvalLimits[docType] ?? {}).map(([code, [key]]) => [
      code,
      settingOf(s, projectId, key),
    ]),
  );
const firmOf = (s, orderId) =>
  s.one(
    "SELECT r.* FROM ctr_subcontractors r JOIN ctr_work_orders o ON o.subcontractor_id=r.id WHERE o.company_id=? AND o.id=?",
    s.c,
    orderId,
  );
const outside = (code, label, state, more) => ({ code, label, state, ...more });
const read = (json) => JSON.parse(json || "{}");
// What the subcontractor does before the managers see the paper.
function first(docType, row) {
  if (docType === measurementType) {
    const refused = row.state === "NOT_AGREED";
    return [
      outside(
        "SIGN",
        "Signature of the subcontractor",
        row.signed_at
          ? "ACKNOWLEDGED"
          : refused
            ? "RETURNED"
            : row.state === "TO_SIGN"
              ? "WAITING"
              : "PENDING",
        row.signed_at
          ? { word: "Signed", by: row.signed_by, at: row.signed_at }
          : {
              ...(refused && { word: "Not agreed", remark: row.remark }),
              names: [row.representative].filter(Boolean),
            },
      ),
    ];
  }
  if (docType === debitNoteType)
    return [
      outside(
        "ANSWER",
        "Answer of the subcontractor",
        row.answer
          ? "ACKNOWLEDGED"
          : row.state === "SENT"
            ? "WAITING"
            : row.state === "DRAFT"
              ? "PENDING"
              : "SKIPPED",
        row.answer
          ? {
              word: row.answer === "DISPUTED" ? "Disputed" : "Acknowledged",
              by: row.answered_by,
              at: row.answered_at,
              remark: row.answer_words,
            }
          : ["SENT", "DRAFT"].includes(row.state)
            ? { names: [row.representative].filter(Boolean) }
            : { reason: "No answer in the days given" },
      ),
    ];
  return [];
}
// A work order goes to the subcontractor after its approval.
function then(docType, row) {
  if (![workOrderType, releaseType].includes(docType)) return [];
  const last = read(row.acceptance).history?.at(-1);
  return [
    outside(
      "ACCEPT",
      "Acceptance of the subcontractor",
      row.accepted_at
        ? "ACKNOWLEDGED"
        : row.state === "ISSUED"
          ? "WAITING"
          : "PENDING",
      row.accepted_at
        ? { word: "Accepted", words: last?.method, at: row.accepted_at }
        : {},
    ),
  ];
}
// "Slab 13 RCC, 0.10 %": what the Project Manager measured again.
const tested = (review) =>
  (review.tests ?? [])
    .map(
      (x) =>
        x.description +
        (x.diffBp == null ? "" : ", " + (x.diffBp / 100).toFixed(2) + " %"),
    )
    .join(" · ") || null;
// The fact that a step confirmed, or why it is asked.
function fact(docType, row, step) {
  if (docType === measurementType && step.code === "PM")
    return step.state === "APPROVED" ? tested(read(row.review_json)) : null;
  if (docType === workOrderType && step.code === "PD") {
    const { why } = read(row.order_detail);
    return step.state !== "SKIPPED" && /^Beyond /.test(why ?? "") ? why : null;
  }
  return null;
}
function skippedFor(docType, code, from) {
  if (from === never) return "The Project Director made it";
  if (docType === changeType)
    return (
      "change " + below(from) + (code === "DIR" ? ", no negative margin" : "")
    );
  if (code === "DIR" && [workOrderType, workComparisonType].includes(docType))
    return below(from) + ", no negative margin";
  return below(from);
}
const small = (words) =>
  /^[A-Z][a-z]/.test(words) ? words[0].toLowerCase() + words.slice(1) : words;
// Why an approved bill cannot be paid.
function held(deps, actor, s, row) {
  const words = [
    row.hold_words,
    holdWords(
      { deps, actor, s, projectId: row.project_id, day: today(deps) },
      firmOf(s, row.work_order_id),
    ),
  ]
    .filter(Boolean)
    .map(small)
    .join(" · ");
  return words ? "Approved, payment on hold: " + words : null;
}
const recordOf = (s, docType, id) => s.find(papers[docType].entity, id);
// Called with what the engine knows of a paper. Adds what Subcontracts knows.
export const describePaper = (deps, docType) => (actor, d, result) => {
  const s = store(deps, actor),
    row = recordOf(s, docType, d.doc_id),
    { limits = {} } = JSON.parse(d.context),
    clocked = timed(result, d),
    definition = stepsOf(s, d.definition_id);
  result.steps = result.steps.map((x, i) => {
    const from = limits[x.code] ?? definition[i].when?.min,
      out = { ...x, kind: stepKind(x) };
    if (x.state === "SKIPPED" && definition[i].when?.min !== undefined)
      out.reason = skippedFor(docType, x.code, from);
    const words = row && fact(docType, row, out);
    if (words) out.words = words;
    return clocked(out);
  });
  // A measurement is signed again and a note is answered again before it goes.
  const again = { [measurementType]: "TO_CHECK", [debitNoteType]: "SUBMITTED" };
  if (again[docType] && row?.state !== again[docType])
    result.canResubmit = false;
  const cover = coverOf(s, instant(deps), d, result.waitingWith);
  if (cover) result.waitingWith.cover = cover;
  result.before = row ? first(docType, row) : [];
  result.after = row && d.status === "APPROVED" ? then(docType, row) : [];
  result.blocked =
    stopped(papers[docType].stops, result) ??
    (docType === subBillType && d.status === "APPROVED"
      ? held(deps, actor, s, row)
      : null);
};
// ---------- a paper that no manager has seen yet ----------
// What its chain asks of it, as the paper stands now.
const asks = {
  [measurementType]: () => ({ testCheck: true }),
  [subBillType]: (s, b) => ({
    amountPaise: b.net_paise,
    final: !!b.final,
    siteAccountant: !!s.role("SACC", b.project_id),
  }),
  [advanceType]: (s, b) => ({ amountPaise: b.amount_paise }),
  [retentionType]: (s, b) => ({ amountPaise: b.amount_paise }),
  [debitNoteType]: (s, b) => ({ amountPaise: b.amount_paise }),
  [materialType]: (s, b) => ({
    amountPaise: b.recovery_paise,
    recovery: b.recovery_paise > 0,
  }),
  [noDuesType]: () => ({}),
  [certificateType]: () => ({}),
  [closeType]: () => ({ full: true }),
};
const closureKinds = {
  [noDuesType]: "NO_DUES",
  [certificateType]: "CERTIFICATE",
  [closeType]: "CLOSE",
};
export const unsentPaper = (deps, docType) => (actor, id) => {
  const s = store(deps, actor),
    row = valid(id) && recordOf(s, docType, id),
    resolver = deps.workflowResolvers[docType];
  if (
    !row ||
    (closureKinds[docType] && row.kind !== closureKinds[docType]) ||
    !resolver.canView(actor, id, row.project_id)
  )
    return null;
  const { amountPaise = 0, ...more } = asks[docType](s, row),
    context = {
      amount: amountPaise,
      makerRole: null,
      ...chainContext(s, row.project_id, docType, { amountPaise, ...more }),
    },
    maker = s.find("iam_users", row.created_by),
    review = docType === measurementType ? read(row.review_json) : {},
    // A sheet that was checked before the approvals kept their own record.
    checked = row.state === "APPROVED" && review.approvedBy,
    said = { QS: [review.qs, review.day], PM: [review.pm, review.testDay] };
  const steps = stepsOfChain(s, docType).map((x, i) => {
    const { code, role, label, when, reason } = x,
      base = { seq: i + 1, code, role, label, kind: stepKind(x) };
    if (!applies(x, context))
      return {
        ...base,
        state: "SKIPPED",
        reason:
          when.min === undefined
            ? reason
            : skippedFor(docType, code, context.limits[code] ?? when.min),
      };
    const [by, day] = said[code] ?? [];
    if (checked && by) {
      const step = { ...base, state: "APPROVED", by, on: day };
      return { ...step, words: fact(docType, row, step) };
    }
    return {
      ...base,
      state: "PENDING",
      names: peopleOf(s, role, row.project_id).filter((n) => n !== maker?.name),
    };
  });
  const before = first(docType, row),
    open = before.find((x) => x.state === "WAITING"),
    { stops } = papers[docType];
  return {
    instanceId: null,
    taskId: null,
    docNo: row.reference ?? papers[docType].title,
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
      at: row.created_at,
    },
    status: checked ? "APPROVED" : "DRAFT",
    cycle: 1,
    waitingWith: null,
    steps,
    history: [],
    canAct: [],
    canResubmit: false,
    canWithdraw: false,
    before,
    after: [],
    blocked: checked
      ? null
      : open
        ? `${stops} until ${open.names[0] ?? "The subcontractor"} ${open.code === "SIGN" ? "signs" : "answers"}`
        : `${stops} until ${maker?.name ?? "The maker"} sends it`,
  };
};
// Gives every Subcontracts resolver the same protocol.
export function withProtocol(deps, docType, resolver, send) {
  const add = describePaper(deps, docType);
  return {
    ...resolver,
    lateHours,
    enrich(actor, d, result) {
      resolver.enrich?.(actor, d, result);
      add(actor, d, result);
    },
    ...(asks[docType] && { unsent: unsentPaper(deps, docType) }),
    ...(send && {
      resend(actor, d, key) {
        const row = recordOf(store(deps, actor), docType, d.doc_id);
        // Its own sending comes back here once the paper is on its way.
        if (row.state !== "DRAFT") return false;
        send(
          deps,
          { actor, params: { id: d.doc_id }, body: {} },
          key ?? "resend-" + d.id + "-" + d.cycle,
        );
        return true;
      },
    }),
  };
}
