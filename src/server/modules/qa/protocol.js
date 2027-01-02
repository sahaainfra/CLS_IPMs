// What Quality adds to the approval of its papers: what stands still until the last step,
// the steps that are taken outside the engine (the decision of an NCR, the signature of
// the client, the lifting of the hold point, the release of the plant), where a decision
// was made, the outcome of each element, and the records that belong to it.
//
// The steps of the engine are data (wf_definitions). Nothing here decides who approves,
// and a comment or a file never does.
import {
  cardType,
  clearedStates,
  closureType,
  concessionType,
  itpType,
  ncrStates,
  pointKinds,
  pointTypes,
  requestStates,
  requestType,
  cardStates,
  purposes,
} from "../../../shared/qa.js";
import { leastRemark, qaPapers, hoursBeforePour } from "../../../shared/qaApprovals.js";
import { methodStates, methodType } from "../../../shared/qaContract.js";
import { cubeTestType } from "../../../shared/qaTests.js";
import { stepKind } from "../../../shared/stores.js";
import { coverOf, peopleOf, stopped, timed } from "../../platform/workflow/paperFacts.js";
import { draftProtocol } from "../core/paperDraft.js";
import { entryMarks, markHistory, withTrail } from "../core/paperTrail.js";
import { shownRefs } from "../engg/drawingRefs.js";
import { check, valid } from "../eng/validators.js";
import { nameOf } from "../site/service.js";
import { instant, store } from "../updates/store.js";
import { decisionsOf } from "./inspect.js";
import { holdsOf, pointsOf } from "./pourCards.js";
import { dueAt, linesOf } from "./requests.js";
import { onlineOnly } from "./service.js";
const scopeOf = (deps, actor, row) => ({
  deps,
  actor,
  s: store(deps, actor),
  projectId: row.project_id,
});
const tableOf = (docType) => qaPapers[docType].entity;
// ---------- what a paper is about, in one line ----------
const sampleOf = (s, row) => s.find("qa_cube_samples", row.sample_id);
const facts = {
  qa_inspection_requests: (s, row) => row.title,
  qa_pour_cards: (s, row) => [row.title, row.grade].join(" · "),
  qa_ncrs: (s, row) => row.defect,
  qa_cube_tests: (s, row) => {
    const x = sampleOf(s, row);
    return [x.location, x.grade].filter(Boolean).join(" · ");
  },
  qa_line_settings: (s, row) => row.line_text ?? row.list_ref,
  qa_contract_rules: (s, row) => row.project_id,
  qa_waivers: (s, row) => {
    const p = s.find("qa_planned_points", row.point_id);
    return [p.title, p.location].join(" · ");
  },
};
export const factOf = (s, docType, row) => (facts[tableOf(docType)] ?? ((_s, r) => r.title))(s, row);
// ---------- until when ----------
// An RFI is asked for at a time and decided within the minutes of its option; a pour card
// is decided hours before its pour. The other papers have the hours of their kind.
export const askedFor = (docType, row) => (docType === requestType ? row.requested_for : null);
export const dueOf = (g, docType, row) =>
  docType === requestType
    ? dueAt(g, row)
    : docType === cardType
      ? new Date(Date.parse(row.planned_at) - hoursBeforePour * 3600000).toISOString()
      : null;
// ---------- the steps outside the engine ----------
const online = { key: "Online" },
  portal = { key: "In the client's portal" },
  away = (metres) =>
    metres !== null && metres !== undefined
      ? [{ key: "At the site, {n} m away", values: { n: metres } }]
      : [];
// Who decided an NCR and when stands in the audit of its own row.
const decidedNcr = (s, row) =>
  row.disposition &&
  s.one(
    "SELECT a.created_at at,u.name by FROM core_audit a JOIN iam_users u ON u.id=a.created_by WHERE a.company_id=? AND a.entity='qa_ncrs' AND a.record_id=? AND json_extract(a.after_json,'$.disposition')=? ORDER BY a.created_at,a.rowid LIMIT 1",
    s.c,
    row.id,
    row.disposition,
  );
const clients = (s, row) => peopleOf(s, "CONSULTANT", row.project_id);
// The signature of the client: nobody is asked for it where the ITP does not say so.
function clientOf(s, row) {
  const state = row.consultant_state;
  if (!state || state === "NOT_NEEDED") return [];
  const base = { code: "CLIENT", label: "Signature of the client" },
    done = { by: nameOf(s, row.consultant_by), at: row.consultant_at, remark: row.consultant_note ?? null };
  if (state === "SIGNED")
    return [
      {
        ...base,
        ...done,
        state: "APPROVED",
        word: "Signed",
        title: [row.consultant_designation, row.consultant_organisation].filter(Boolean).join(", ") || null,
        marks: [portal, ...away(row.consultant_distance_m), online],
      },
    ];
  if (state === "WITNESSED") return [{ ...base, ...done, state: "REJECTED", word: "Not satisfied", marks: [portal, online] }];
  if (state === "DECLINED") return [{ ...base, ...done, state: "SKIPPED", reason: "Did not come", marks: [online] }];
  return [
    {
      ...base,
      state: ["WITNESS", "CONCESSION_REVIEW"].includes(row.state ?? row.status) ? "WAITING" : "PENDING",
      names: clients(s, row),
    },
  ];
}
function aroundRequest(g, row, result) {
  const last = decisionsOf(g, row.id).at(-1),
    step = result.steps.findLast((x) => x.at);
  // An RFI with several elements may have several decisions; the last one ends it.
  if (step && last) step.marks = [...away(last.geo_distance_m), online];
  result.after = clientOf(g.s, row);
  if (row.point_type === "HOLD" && row.state !== "REJECTED") {
    const lifted = !!row.finalized_at && clearedStates.includes(row.result);
    result.after.push({
      code: "HOLD",
      label: "Hold point",
      state: lifted ? "APPROVED" : "PENDING",
      word: lifted ? "Lifted" : "Not lifted",
      ...(lifted && { at: row.finalized_at }),
    });
  }
}
function aroundCard(g, row, result) {
  const points = pointsOf(g, row.id).filter((p) => p.kind !== "PRE_POUR"),
    open = holdsOf(g, row).length,
    done = points.filter((p) => ["DONE", "WAIVED"].includes(p.state)).length,
    pour = row.rmc_requisition_id && g.s.find("rmc_pours", row.rmc_requisition_id);
  result.before = [
    {
      code: "RFI",
      label: "Inspections before the pour",
      state: open ? "WAITING" : "APPROVED",
      word: open ? "Not all approved" : "All approved",
      words: done + " / " + points.length,
    },
  ];
  if (pour) {
    const out = ["SCHEDULED", "IN_PROGRESS", "FULFILLED"].includes(pour.production_state);
    result.after = [
      {
        code: "PLANT",
        label: "Release of the plant",
        state: out ? "APPROVED" : "PENDING",
        word: out ? "Released" : "Not yet",
      },
    ];
  }
}
function aroundNcr(g, row, result) {
  const decided = decidedNcr(g.s, row),
    way = { code: "DECISION", label: "Severity and decision" };
  result.before = [
    decided
      ? { ...way, state: "APPROVED", word: "Decided", ...decided, marks: [online] }
      : { ...way, state: "WAITING", names: peopleOf(g.s, "QCMGR", row.project_id) },
  ];
  if (row.status.startsWith("CONCESSION")) result.after = clientOf(g.s, row);
}
function aroundMethod(g, row, result) {
  if (row.client_state === "NONE") return;
  const ok = row.client_state === "APPROVED";
  result.after = [
    {
      code: "CLIENT",
      label: "Approval of the client",
      state: ok ? "APPROVED" : row.client_state === "WAITING" ? "WAITING" : "RETURNED",
      remark: row.client_note ?? null,
      names: clients(g.s, row),
    },
  ];
}
const around = {
  [requestType]: aroundRequest,
  [cardType]: aroundCard,
  [closureType]: aroundNcr,
  [concessionType]: aroundNcr,
  [methodType]: aroundMethod,
};
// ---------- the sign-off of one attempt ----------
// The end of an RFI with what came of each element. A sibling that waits keeps the end of
// the attempt empty, and an earlier attempt keeps its own outcome and dates.
export function signOff(g, row) {
  const all = linesOf(g, row.id),
    made = new Map(decisionsOf(g, row.id).map((d) => [d.id, d])),
    short = (id) => {
      const r = id && g.s.find("qa_inspection_requests", id);
      return r ? { id: r.id, reference: r.reference, stateWord: requestStates[r.state], finalizedAt: r.finalized_at } : null;
    };
  return {
    attempt: row.attempt,
    finalizedAt: row.finalized_at,
    finalizedBy: nameOf(g.s, row.finalized_by),
    outcome: row.finalized_at ? requestStates[row.result] : null,
    cleared: all.filter((l) => l.state === "CLEARED").length,
    of: all.length,
    elements: all
      .filter((l) => l.element)
      .map((l) => {
        const d = made.get(l.decision_id);
        return {
          element: l.element,
          state: l.state,
          result: d ? requestStates[d.result] : null,
          decidedAt: d?.decided_at ?? l.decided_at,
          by: d ? nameOf(g.s, d.decided_by) : null,
          finalizedAt: d?.finalized_at ?? null,
        };
      }),
    before: short(row.reinspection_of_id),
    after: short(
      g.s.one(
        "SELECT id FROM qa_inspection_requests WHERE company_id=? AND reinspection_of_id=? AND state<>'DRAFT' AND deleted_at IS NULL ORDER BY attempt DESC LIMIT 1",
        g.s.c,
        row.id,
      )?.id,
    ),
  };
}
// ---------- the records that belong to it ----------
// Only what this reader may open is named; a record that is closed to the reader is not
// even counted.
const found = {
  [requestType]: (g, row) => [
    ...decisionsOf(g, row.id).map((d) => [closureType, d.ncr_id]),
    ...g.s
      .all(
        "SELECT DISTINCT pour_card_id id FROM qa_pour_card_points WHERE company_id=? AND point_id=? AND deleted_at IS NULL",
        g.s.c,
        row.point_id,
      )
      .map((x) => [cardType, x.id]),
  ],
  [cardType]: (g, row) =>
    pointsOf(g, row.id)
      .filter((p) => p.request_no)
      .map((p) => [requestType, p.request_id]),
  [closureType]: (g, row) => [
    ...g.s
      .all(
        "SELECT DISTINCT request_id id FROM qa_request_decisions WHERE company_id=? AND ncr_id=? AND deleted_at IS NULL",
        g.s.c,
        row.id,
      )
      .map((x) => [requestType, x.id]),
    [requestType, row.reinspection_id],
  ],
  [cubeTestType]: (g, row) => [[cardType, sampleOf(g.s, row)?.pour_card_id]],
};
found[concessionType] = found[closureType];
const words = {
  [requestType]: (x) => [purposes[x.purpose], requestStates[x.state]],
  [cardType]: (x) => [cardStates[x.state]],
  [closureType]: (x) => [ncrStates[x.status]],
};
export function linkedTo(g, docType, row) {
  const ids = new Map();
  for (const [type, id] of found[docType]?.(g, row) ?? []) if (id) ids.set(type + id, [type, id]);
  return [...ids.values()].flatMap(([type, id]) => {
    const x = g.s.find(tableOf(type), id),
      resolver = g.deps.workflowResolvers[type];
    return x && resolver.canView(g.actor, id, x.project_id) === true
      ? [
          {
            id,
            docType: type,
            reference: x.reference,
            words: words[type](x).filter(Boolean),
            link: resolver.card({ doc_id: id, project_id: x.project_id }).link,
          },
        ]
      : [];
  });
}
const stateWords = {
  [requestType]: (row) => requestStates[row.state],
  [closureType]: (row) => ncrStates[row.status],
  [concessionType]: (row) => ncrStates[row.status],
  [cardType]: (row) => cardStates[row.state],
  [methodType]: (row) => methodStates[row.state],
};
const drawingsOf = (g, row) =>
  shownRefs({ ...g, refs: JSON.parse(row.drawing_refs_json ?? "[]") }).map((r) => ({
    revisionId: r.revisionId,
    drawingNo: r.drawingNo,
    revision: r.revision,
    statusWord: r.statusWord,
    replacedBy: r.supersededBy ?? null,
  }));
// How much was said about a record.
export const saidOf = (s, docType, id) =>
  s.one(
    "SELECT count(*) n FROM ui_record_comments WHERE company_id=? AND entity_type=? AND entity_id=? AND deleted_at IS NULL",
    s.c,
    tableOf(docType),
    id,
  ).n;
// ---------- the protocol ----------
function describe(g, docType, d, row, result) {
  const clocked = timed(result, d);
  result.steps = result.steps.map((x) =>
    clocked({ ...x, kind: stepKind(x), ...(x.at && { marks: [online] }) }),
  );
  const cover = coverOf(g.s, instant(g.deps), d, result.waitingWith);
  if (cover) result.waitingWith.cover = cover;
  // The time that was asked for is the one that everybody waits for.
  if (result.waitingWith && askedFor(docType, row)) result.waitingWith.dueBy = askedFor(docType, row);
  result.blocked = stopped(qaPapers[docType].stops, result);
  result.leastRemark = leastRemark;
}
// Only for a page that shows one paper: the lists do not ask for it.
function tell(g, docType, row, result) {
  around[docType]?.(g, row, result);
  result.fact = { text: factOf(g.s, docType, row) };
  result.carried = { activities: [], drawings: drawingsOf(g, row), inspections: [] };
  result.linked = linkedTo(g, docType, row);
  if (docType === requestType) result.signOff = signOff(g, row);
  if (docType === itpType)
    result.plan = JSON.parse(row.steps_json).map((x) => ({
      no: x.no,
      title: x.title,
      what: pointKinds[x.kind],
      type: pointTypes[x.type],
    }));
  // The record may stand further than its paper: the client signs after our decision.
  const word = stateWords[docType]?.(row);
  if (word) result.statusWord = word;
  result.said = saidOf(g.s, docType, row.id);
}
// A record that was not sent yet: who made it, and the steps it will take.
const unsent = (deps, docType, resolver) => (actor, id) => {
  const s = store(deps, actor),
    row = valid(id) && s.find(tableOf(docType), id);
  if (!row || !resolver.canView(actor, id, row.project_id)) return null;
  const g = scopeOf(deps, actor, row),
    { title, stops } = qaPapers[docType],
    maker = s.person(row.maker_id ?? row.created_by);
  let context = {};
  try {
    context = resolver.draftContext(maker ?? actor, row.project_id, id);
  } catch (e) {
    // Who made the record may not see its approval, as the laboratory an NCR.
    if (!e.status) throw e;
    context = resolver.draftContext(actor, row.project_id, id);
  }
  const chain = typeof resolver.chain === "function" ? resolver.chain({ docId: id }) : resolver.chain,
    result = draftProtocol(deps, s, {
      chain,
      card: resolver.card({ doc_id: id, project_id: row.project_id }),
      docNo: row.reference ?? title,
      maker,
      at: row.created_at,
      projectId: row.project_id,
      context,
      stops,
      leastRemark,
    });
  // An NCR is sent for its closure by who verifies it, not by who raised it.
  if (docType === closureType || docType === concessionType) result.blocked = stops;
  tell(g, docType, row, result);
  return result;
};
// Gives every resolver of Quality the same protocol.
export function withProtocol(deps, docType, resolver) {
  const rowOf = (actor, id) => store(deps, actor).find(tableOf(docType), id);
  return {
    ...resolver,
    lateHours: qaPapers[docType].lateHours,
    dueAt(actor, d) {
      const row = rowOf(actor, d.doc_id);
      return dueOf(scopeOf(deps, actor, row), docType, row);
    },
    enrich(actor, d, result) {
      resolver.enrich?.(actor, d, result);
      const row = rowOf(actor, d.doc_id),
        g = scopeOf(deps, actor, row);
      describe(g, docType, d, row, result);
      // The lists read a paper without its card.
      if (!("card" in result)) return;
      markHistory(g.s, d, result.history, entryMarks(g.s, tableOf(docType), d));
      tell(g, docType, row, result);
    },
    // Whatever page or queue it comes from, a decision is made online and a paper that
    // goes back says what to correct.
    beforeAction(actor, d, task, action, body) {
      onlineOnly(body);
      check(
        action !== "return" || (body?.comment ?? body?.remark ?? "").trim().length >= leastRemark,
        422,
        "Write at least 10 characters",
      );
      resolver.beforeAction?.(actor, d, task, action, body);
    },
    unsent: unsent(deps, docType, resolver),
  };
}
export const withHistory = (deps) =>
  withTrail(deps, qaPapers, {
    qa_inspection_requests: ["qa_request_decisions", "request_id"],
    qa_ncrs: ["qa_capa_actions", "ncr_id"],
    qa_pour_cards: ["qa_pour_weather", "pour_card_id"],
  });
