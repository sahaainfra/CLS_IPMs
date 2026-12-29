// Before the work: the safety plan of the project, the hazards and risks of a kind
// of work (HIRA) and the job safety analysis of a task (JSA). The HIRA says which
// permits the work needs; the hard gate asks permitNeeds and nothing else.
import { randomUUID } from "node:crypto";
import {
  hiraType,
  jsaCreate,
  jsaType,
  permitCodes,
  planType,
  riskCreate,
  riskFlag,
  riskView,
} from "../../../shared/hse.js";
import { attachDrawingRefs } from "../engg/drawingRefs.js";
import { listOf, textOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { act, qaPaper, sendForApproval } from "../qa/papers.js";
import { activityOf, wbsOf } from "../site/service.js";
import { openItem } from "../site/workItems.js";
import { atomic, instant } from "../updates/store.js";
import { isHighRisk } from "./permitTypes.js";
import { hseRecord, hseScope, nextNumber, onlineOnly, shown } from "./service.js";
const plans = "hse_plans",
  hira = "hse_hira",
  jsa = "hse_jsa";
const typesOf = (list) => {
  const codes = listOf(list, "Choose the permit types", 20);
  check(codes.every((c) => Object.hasOwn(permitCodes, c)), 422, "Choose the permit types");
  return [...new Set(codes)];
};
// The next revision of a paper: 0 for a new one, one more than the approved one.
function nextRevision(g, table, reference) {
  const last = g.s.one(
    `SELECT revision,state FROM ${table} WHERE company_id=? AND project_id=? AND reference=? AND deleted_at IS NULL ORDER BY revision DESC LIMIT 1`,
    g.s.c,
    g.projectId,
    reference,
  );
  check(last, 422, "Choose a paper of this project");
  check(last.state === "APPROVED", 409, "The last revision is not approved yet");
  return last.revision + 1;
}
// ---------- the safety plan ----------
export function createPlan(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, riskCreate, riskFlag);
  return atomic(deps.db, () => {
    const e = b.emergency ?? {},
      words = (v) => textOf(v, "The text is too long", { most: 500 });
    return page(
      g,
      plans,
      g.s.save(plans, {
        project_id: g.projectId,
        reference: b.revisionOf ?? nextNumber(g, "HSP", key),
        revision: b.revisionOf ? nextRevision(g, plans, b.revisionOf) : 0,
        title: textOf(b.title, "Write the title", { needed: true }),
        emergency_json: JSON.stringify({
          contacts: words(e.contacts),
          hospital: words(e.hospital),
          assembly: words(e.assembly),
          firstAid: words(e.firstAid),
          fire: words(e.fire),
        }),
        permit_types_json: JSON.stringify(typesOf(b.permitTypes)),
      }),
    );
  });
}
// ---------- HIRA ----------
const score = (v) => {
  check(Number.isInteger(v) && v >= 1 && v <= 5, 422, "Give a score from 1 to 5");
  return v;
};
export function createHira(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, riskCreate, riskFlag),
    activity = activityOf(g, b.activityId),
    wbs = wbsOf(g, b.wbsCode ?? activity?.wbs_code),
    hazards = listOf(b.hazards, "Write the hazards", 60).map((h) => ({
      hazard: textOf(h?.hazard, "Write the hazards", { needed: true, most: 300 }),
      controls: textOf(h?.controls, "Write what is done against each hazard", {
        needed: true,
        most: 500,
      }),
      likelihood: score(h.likelihood),
      severity: score(h.severity),
      residualLikelihood: score(h.residualLikelihood),
      residualSeverity: score(h.residualSeverity),
    }));
  check(wbs, 422, "Check the WBS code");
  check(hazards.length, 422, "Write the hazards");
  check(
    hazards.every(
      (h) => h.residualLikelihood * h.residualSeverity <= h.likelihood * h.severity,
    ),
    422,
    "The risk after the controls is not higher than before",
  );
  return atomic(deps.db, () =>
    page(
      g,
      hira,
      g.s.save(hira, {
        project_id: g.projectId,
        reference: b.revisionOf ?? nextNumber(g, "HIRA", key),
        revision: b.revisionOf ? nextRevision(g, hira, b.revisionOf) : 0,
        title: textOf(b.title, "Write the title", { needed: true }),
        activity_id: activity?.id ?? null,
        wbs_code: wbs,
        hazards_json: JSON.stringify(hazards),
        risk: Math.max(...hazards.map((h) => h.likelihood * h.severity)),
        residual: Math.max(...hazards.map((h) => h.residualLikelihood * h.residualSeverity)),
        permit_types_json: JSON.stringify(typesOf(b.permitTypes)),
      }),
    ),
  );
}
// The approved HIRA of a piece of work: the one of its activity first, then the one
// of the nearest WBS code above it. A HIRA of another activity does not count.
export function hiraOf(g, { activityId, wbsCode }) {
  const wbs =
    wbsCode ??
    (activityId ? g.s.find("plan_activities", activityId)?.wbs_code : null) ??
    "";
  return (
    g.s.one(
      `SELECT * FROM hse_hira WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL
         AND ((activity_id IS NOT NULL AND activity_id=?) OR (activity_id IS NULL AND (wbs_code=? OR substr(?,1,length(wbs_code)+1)=wbs_code||'.')))
       ORDER BY activity_id IS NULL,length(wbs_code) DESC,reference LIMIT 1`,
      g.s.c,
      g.projectId,
      activityId ?? "",
      wbs,
      wbs,
    ) ?? null
  );
}
// The permit types that a piece of work needs. ERP-117 adds the height, the depth
// and the machines of the work item here; every gate reads this one place.
export function permitNeeds(g, work) {
  const row = hiraOf(g, work);
  return {
    hiraId: row?.id ?? null,
    hira: row?.reference ?? null,
    types: row ? JSON.parse(row.permit_types_json) : [],
  };
}
// ---------- JSA ----------
export function createJsa(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, jsaCreate, riskFlag),
    { item } = b.workItemId ? openItem(deps, actor, b.workItemId) : {};
  check(!item || item.project_id === g.projectId, 404, "Record not found");
  const activity = activityOf(g, b.activityId ?? item?.activity_id),
    wbs = wbsOf(g, b.wbsCode ?? item?.wbs_code ?? activity?.wbs_code),
    location = textOf(b.location ?? item?.location, "Name the place", { needed: true }),
    base = hiraOf(g, { activityId: activity?.id, wbsCode: wbs });
  check(base, 422, "Approve the HIRA of this activity first");
  // The hazards of the HIRA are the first steps; the supervisor adds the own ones.
  const steps = [
    ...JSON.parse(base.hazards_json).map((h) => ({ step: h.hazard, controls: h.controls })),
    ...listOf(b.steps, "Check the steps", 60).map((x) => ({
      step: textOf(x?.step, "Check the steps", { needed: true, most: 300 }),
      controls: textOf(x?.controls, "Write what is done against each hazard", {
        needed: true,
        most: 500,
      }),
    })),
  ];
  return atomic(deps.db, () => {
    const id = randomUUID(),
      reference = nextNumber(g, "JSA", key),
      refs = attachDrawingRefs({
        deps,
        actor,
        projectId: g.projectId,
        work: { wbsCode: wbs, activityId: activity?.id, locationId: location },
        refs: b.drawingRefs,
        removed: b.removedDrawings,
        source: { module: "hse", docType: jsaType, docId: id, docNo: reference, fresh: true },
      });
    g.s.save(
      jsa,
      {
        project_id: g.projectId,
        reference,
        hira_id: base.id,
        title: textOf(b.title ?? item?.title, "Write the title", { needed: true }),
        location,
        activity_id: activity?.id ?? null,
        wbs_code: wbs,
        work_item_id: item?.id ?? null,
        steps_json: JSON.stringify(steps),
        drawing_refs_json: JSON.stringify(refs),
        high_risk: Number(
          JSON.parse(base.permit_types_json).some((code) => isHighRisk(g, code)),
        ),
      },
      null,
      id,
    );
    return page(g, jsa, id);
  });
}
// A released JSA that covers this work: of the item, or else of the same activity
// or WBS code.
export const jsaFor = (g, { workItemId, activityId, wbsCode }) =>
  g.s.one(
    `SELECT * FROM hse_jsa WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL
       AND ((work_item_id IS NOT NULL AND work_item_id=?) OR (activity_id IS NOT NULL AND activity_id=?) OR (work_item_id IS NULL AND activity_id IS NULL AND wbs_code=?))
     ORDER BY work_item_id IS NULL,approved_at DESC,id LIMIT 1`,
    g.s.c,
    g.projectId,
    workItemId ?? "",
    activityId ?? "",
    wbsCode ?? "",
  ) ?? null;
// ---------- the three papers ----------
const kinds = {
  [plans]: { type: planType, make: riskCreate, prefix: "HSP" },
  [hira]: { type: hiraType, make: riskCreate, prefix: "HIRA" },
  [jsa]: { type: jsaType, make: jsaCreate, prefix: "JSA" },
};
const page = (g, table, id) => shown(g.s.find(table, id));
const sendOf = (table) => (deps, { actor, params, body }, key) => {
  const { type, make } = kinds[table],
    { row, ...g } = hseRecord(deps, actor, table, params?.id, make, riskFlag);
  onlineOnly(body);
  check(row.state === "DRAFT", 409, "This paper is on its way already");
  return atomic(deps.db, () => {
    g.s.save(table, { state: "SUBMITTED", sent_back: null }, row);
    sendForApproval(g, { type, id: row.id, number: row.reference }, key);
    return page(g, table, row.id);
  });
};
const decideOf = (table) => (deps, { actor, params, body }, key) => {
  const { row, ...g } = hseRecord(deps, actor, table, params?.id, riskView, riskFlag);
  onlineOnly(body);
  return atomic(deps.db, () => {
    act(g, kinds[table].type, row.id, { action: body?.action, comment: body?.comment }, key);
    return page(g, table, row.id);
  });
};
const readOf = (table) => (deps, { actor, params }) => {
  const { row, ...g } = hseRecord(deps, actor, table, params?.id, riskView, riskFlag);
  return page(g, table, row.id);
};
const listAll = (table) => (deps, { actor, query }) => {
  const g = hseScope(deps, actor, query?.projectId, riskView, riskFlag);
  return {
    rows: g.s
      .all(
        `SELECT * FROM ${table} WHERE company_id=? AND project_id=? AND state<>'REPLACED' AND deleted_at IS NULL ORDER BY reference,created_at LIMIT 200`,
        g.s.c,
        g.projectId,
      )
      .map(shown),
  };
};
export const sendPlan = sendOf(plans),
  sendHira = sendOf(hira),
  sendJsa = sendOf(jsa),
  decidePlan = decideOf(plans),
  decideHira = decideOf(hira),
  decideJsa = decideOf(jsa);
const paths = { [plans]: "/hse/plans", [hira]: "/hse/hira", [jsa]: "/hse/jsa" };
// An approved revision takes the place of the one before it.
export const riskResolvers = (deps) =>
  Object.fromEntries(
    Object.entries(kinds).map(([table, { type }]) => [
      type,
      qaPaper(deps, {
        type,
        table,
        scope: (d, actor, projectId) => hseScope(d, actor, projectId, riskView, riskFlag),
        right: riskView,
        flag: riskFlag,
        waiting: "SUBMITTED",
        link: (x) => `${paths[table]}?id=${x.doc_id}&project=${x.project_id}`,
        context(actor, projectId, id) {
          const row = hseScope(deps, actor, projectId, riskView, riskFlag).s.find(table, id);
          return table === hira
            ? { extreme: row.residual > 15 }
            : table === jsa
              ? { highRisk: !!row.high_risk }
              : {};
        },
        approved(g, row) {
          if (table !== jsa)
            for (const old of g.s.all(
              `SELECT * FROM ${table} WHERE company_id=? AND project_id=? AND reference=? AND state='APPROVED' AND deleted_at IS NULL`,
              g.s.c,
              row.project_id,
              row.reference,
            ))
              g.s.save(table, { state: "REPLACED" }, old);
          g.s.save(
            table,
            { state: "APPROVED", approved_at: instant(deps), approved_by: g.actor.userId },
            row,
          );
        },
        returned: (g, row, words) => g.s.save(table, { state: "DRAFT", sent_back: words }, row),
        send: sendOf(table),
      }),
    ]),
  );
export const routes = [
  [plans, "plans", createPlan],
  [hira, "hira", createHira],
  [jsa, "jsa", createJsa],
].flatMap(([table, name, create]) => {
  const path = "/hse/" + name;
  return [
    ["get", path, riskView, listAll(table)],
    ["post", path, kinds[table].make, create, 201],
    ["get", path + "/:id", riskView, readOf(table)],
    ["post", path + "/:id/send", kinds[table].make, sendOf(table)],
    ["post", path + "/:id/decide", riskView, decideOf(table)],
  ];
});
