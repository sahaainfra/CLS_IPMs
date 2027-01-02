// Before the work: the safety plan of the project and the hazards and risks of a kind of
// work (HIRA). Here too is what these two and the JSA share as papers: reading, sending,
// deciding, and a revision that takes the place of the one before it.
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
import { extremeAbove } from "../../../shared/hseRisk.js";
import { listOf, textOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { act, qaPaper, sendForApproval, waitingWith } from "../qa/papers.js";
import { photosShown } from "../qa/testFiles.js";
import { activityOf, may, nameOf, sameVersion, wbsOf, wholeOf } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { createJsa, jsaExtra, updateJsa } from "./jsa.js";
import { hseProjects, hseRecord, hseScope, linkPaper, nextNumber, onlineOnly, paperFileOf, shown } from "./service.js";
export { createJsa, updateJsa };
const plans = "hse_plans",
  hira = "hse_hira",
  jsa = "hse_jsa";
const typesOf = (list) => {
  const codes = listOf(list, "Choose the permit types", 20);
  check(codes.every((c) => Object.hasOwn(permitCodes, c)), 422, "Choose the permit types");
  return [...new Set(codes)];
};
// The revision that follows an approved paper. One is open at a time.
function nextRevision(g, table, reference) {
  const last = g.s.one(
    `SELECT revision,state FROM ${table} WHERE company_id=? AND project_id=? AND reference=? AND deleted_at IS NULL ORDER BY revision DESC LIMIT 1`,
    g.s.c,
    g.projectId,
    String(reference),
  );
  check(last, 422, "Choose a paper of this project");
  check(last.state === "APPROVED", 409, "The last revision is not approved yet");
  return last.revision + 1;
}
// A new paper, the next revision of one, or the change of a draft by its maker.
const saveOf = (table, prefix, fields, after) => (deps, { actor, params, body: b }, key) => {
  if (params?.id) {
    const { row, ...g } = ownDraft(deps, actor, table, params.id, b);
    return atomic(deps.db, () => {
      g.s.save(table, fields(g, b, row), row);
      after?.(g, row.id, b);
      return page(g, table, row.id);
    });
  }
  const g = hseScope(deps, actor, b?.projectId, riskCreate, riskFlag);
  return atomic(deps.db, () => {
    const id = g.s.save(table, {
      project_id: g.projectId,
      reference: b.revisionOf ?? nextNumber(g, prefix, key),
      revision: b.revisionOf ? nextRevision(g, table, b.revisionOf) : 0,
      ...fields(g, b, null),
    });
    after?.(g, id, b);
    return page(g, table, id);
  });
};
// A draft is changed by the person who made it, on the version that was read.
export function ownDraft(deps, actor, table, id, b) {
  const found = hseRecord(deps, actor, table, id, kinds[table].make, riskFlag),
    { row } = found;
  onlineOnly(b);
  sameVersion(row, b ?? {}, () => page(found, table, row.id));
  check(row.created_by === actor.userId, 403, "Only the maker can do this");
  check(row.state === "DRAFT", 409, "Only a draft can be changed");
  return found;
}
// ---------- the safety plan ----------
const short = (v, message, more) => textOf(v, message, { most: 200, ...more });
const phoneOf = (v) => {
  const phone = short(v, "Check the phone number", { most: 30 });
  check(!phone || /^[0-9+][0-9 ()/-]{2,29}$/.test(phone), 422, "Check the phone number");
  return phone;
};
// Who is called, the hospital with its way, where people gather, first aid and fire.
function emergencyOf(g, e = {}, before = null) {
  const kept = new Set((before?.assembly ?? []).map((a) => a.fileId).filter(Boolean)),
    hospital = e.hospital ?? {};
  return {
    contacts: listOf(e.contacts, "Check the contacts", 20).map((c) => ({
      name: short(c?.name, "Write the name of each contact", { needed: true }),
      role: short(c?.role, "Check the name"),
      phone: phoneOf(c?.phone),
    })),
    hospital: {
      name: short(hospital.name, "Check the name"),
      metres: wholeOf(hospital.metres, "Check the distance", { most: 1000000 }),
      minutes: wholeOf(hospital.minutes, "Check the minutes", { most: 1000 }),
      phone: phoneOf(hospital.phone),
    },
    assembly: listOf(e.assembly, "Check the assembly points", 20).map((a) => ({
      place: short(a?.place, "Name the place", { needed: true }),
      fileId: kept.has(a?.fileId) ? a.fileId : paperFileOf(g, a?.fileId, "Add the photo again", { needed: false }),
    })),
    aiders: listOf(e.aiders, "Check the first aiders", 40).map((a) => ({
      name: short(a?.name, "Write the name of each first aider", { needed: true }),
      phone: phoneOf(a?.phone),
    })),
    firstAid: textOf(e.firstAid, "The text is too long", { most: 500 }),
    fire: textOf(e.fire, "The text is too long", { most: 500 }),
  };
}
export const createPlan = saveOf(
  plans,
  "HSP",
  (g, b, row) => {
    const before =
      row ??
      (b.revisionOf
        ? g.s.one(
            "SELECT emergency_json FROM hse_plans WHERE company_id=? AND project_id=? AND reference=? AND state='APPROVED' AND deleted_at IS NULL",
            g.s.c,
            g.projectId,
            b.revisionOf,
          )
        : null);
    check(
      row ||
        b.revisionOf ||
        !g.s.one("SELECT 1 FROM hse_plans WHERE company_id=? AND project_id=? AND state<>'REPLACED' AND deleted_at IS NULL", g.s.c, g.projectId),
      409,
      "This project has its safety plan. Make a new revision",
    );
    return {
      title: textOf(b.title, "Write the title", { needed: true }),
      emergency_json: JSON.stringify(emergencyOf(g, b.emergency, before && JSON.parse(before.emergency_json))),
      permit_types_json: JSON.stringify(typesOf(b.permitTypes)),
    };
  },
  (g, id, b) => {
    const files = new Set(listOf(b.emergency?.assembly, "Check the assembly points", 20).map((a) => a?.fileId).filter(Boolean));
    for (const fileId of files)
      if (g.s.one("SELECT 1 FROM core_files WHERE id=? AND created_by=?", fileId, g.actor.userId)) linkPaper(g, plans, id, fileId, "PHOTO");
  },
);
// What a plan needs before it goes for approval.
function planComplete(row) {
  const e = JSON.parse(row.emergency_json);
  check(e.contacts?.length, 422, "Write who is called in an emergency");
  check(e.hospital?.name, 422, "Name the nearest hospital");
  check(e.assembly?.length, 422, "Name an assembly point");
  check(e.fire, 422, "Write how a fire is fought at the site");
}
// The first-aid boxes and the extinguishers of the register, as they are today.
function planExtra(g, row) {
  const e = JSON.parse(row.emergency_json),
    tools = (kind) =>
      g.s
        .all(
          "SELECT tag,location,expires_on valid_to FROM hse_equipment WHERE company_id=? AND project_id=? AND kind=? AND deleted_at IS NULL ORDER BY tag LIMIT 50",
          g.s.c,
          row.project_id,
          kind,
        )
        .map((x) => ({ tag: x.tag, location: x.location, validTo: x.valid_to, over: !!x.valid_to && x.valid_to < g.day }));
  return {
    emergency: {
      ...e,
      assembly: (e.assembly ?? []).map((a) => ({ ...a, photo: a.fileId ? (photosShown(g, [a.fileId])[0] ?? null) : null })),
    },
    boxes: tools("FIRST_AID_BOX"),
    extinguishers: tools("EXTINGUISHER"),
  };
}
// ---------- HIRA ----------
const score = (v) => {
  check(Number.isInteger(v) && v >= 1 && v <= 5, 422, "Give a score from 1 to 5");
  return v;
};
export const createHira = saveOf(hira, "HIRA", (g, b, row) => {
  const activities = [...new Set([b.activityId, ...listOf(b.activityIds, "Check the activity", 200)].filter(Boolean))].map((id) =>
      activityOf(g, id),
    ),
    wbs = wbsOf(g, b.wbsCode ?? activities[0]?.wbs_code),
    hazards = listOf(b.hazards, "Write the hazards", 60).map((h) => ({
      hazard: textOf(h?.hazard, "Write the hazards", { needed: true, most: 300 }),
      who: textOf(h?.who, "Check who is at risk", { most: 120 }),
      controls: textOf(h?.controls, "Write what is done against each hazard", {
        needed: true,
        most: 500,
      }),
      likelihood: score(h.likelihood),
      severity: score(h.severity),
      residualLikelihood: score(h.residualLikelihood),
      residualSeverity: score(h.residualSeverity),
    })),
    reference = row?.reference ?? b.revisionOf ?? "";
  check(wbs, 422, "Check the WBS code");
  check(hazards.length, 422, "Write the hazards");
  check(
    hazards.every(
      (h) => h.residualLikelihood * h.residualSeverity <= h.likelihood * h.severity,
    ),
    422,
    "The risk after the controls is not higher than before",
  );
  // One kind of work has one HIRA: two would answer differently for the same permit.
  const other = g.s.one(
    `SELECT reference FROM hse_hira WHERE company_id=? AND project_id=? AND reference<>? AND state<>'REPLACED' AND deleted_at IS NULL
       AND (EXISTS (SELECT 1 FROM json_each(activities_json) a JOIN json_each(?) b ON b.value=a.value) OR (?=0 AND activity_id IS NULL AND wbs_code=?)) LIMIT 1`,
    g.s.c,
    g.projectId,
    reference,
    JSON.stringify(activities.map((a) => a.id)),
    activities.length,
    wbs,
  );
  check(!other, 409, `${other?.reference} is the HIRA of this work already`);
  return {
    title: textOf(b.title, "Write the title", { needed: true }),
    activity_id: activities[0]?.id ?? null,
    activities_json: JSON.stringify(activities.map((a) => a.id)),
    wbs_code: wbs,
    hazards_json: JSON.stringify(hazards),
    risk: Math.max(...hazards.map((h) => h.likelihood * h.severity)),
    residual: Math.max(...hazards.map((h) => h.residualLikelihood * h.residualSeverity)),
    permit_types_json: JSON.stringify(typesOf(b.permitTypes)),
  };
});
const hiraExtra = (g, row) => ({
  activities: g.s
    .all(
      "SELECT id,code,title FROM plan_activities WHERE company_id=? AND id IN (SELECT value FROM json_each(?)) ORDER BY code",
      g.s.c,
      row.activities_json,
    )
    .map((a) => ({ ...a })),
});
// ---------- the three papers ----------
const kinds = {
  [plans]: { type: planType, make: riskCreate, extra: planExtra, complete: planComplete },
  [hira]: { type: hiraType, make: riskCreate, extra: hiraExtra },
  [jsa]: { type: jsaType, make: jsaCreate, extra: jsaExtra },
};
export const page = (g, table, id) => {
  const row = g.s.find(table, id),
    { type, make, extra } = kinds[table],
    own = row.created_by === g.actor.userId && may(g, make);
  return {
    ...shown(row),
    by: nameOf(g.s, row.created_by),
    approvedBy: nameOf(g.s, row.approved_by),
    waitingWith: row.state === "SUBMITTED" ? waitingWith(g, type, id) : [],
    ...extra(g, row),
    can: {
      edit: own && row.state === "DRAFT",
      decide: row.state === "SUBMITTED" && !own && waitingWith(g, type, id).includes(g.actor.name),
      revise: table !== jsa && row.state === "APPROVED" && may(g, make),
    },
  };
};
const sendOf = (table) => (deps, { actor, params, body }, key) => {
  const { type, make, complete } = kinds[table],
    { row, ...g } = hseRecord(deps, actor, table, params?.id, make, riskFlag);
  onlineOnly(body);
  check(row.state === "DRAFT", 409, "This paper is on its way already");
  check(row.created_by === actor.userId, 403, "Only the maker can do this");
  complete?.(row);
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
// One project, or every one that the person may see. The paper in force and a newer
// revision on its way stand together; an older one is read through its number.
const listAll = (table) => (deps, { actor, query: q = {} }) => {
  const projects = hseProjects(deps, actor, q.projectId, riskView, riskFlag),
    { size, skip } = pageOf(q),
    g = hseScope(deps, actor, projects[0].code, riskView, riskFlag),
    list = JSON.stringify(projects.map((p) => p.code)),
    state = q.state || null,
    search = q.search ? "%" + String(q.search).slice(0, 80).replace(/[\\%_]/g, "\\$&") + "%" : null;
  check(!state || ["DRAFT", "SUBMITTED", "APPROVED", "REPLACED"].includes(state), 422, "Choose a state");
  const rows = g.s.all(
    `SELECT x.*,u.name by_name,count(*) OVER() total FROM ${table} x LEFT JOIN iam_users u ON u.id=x.created_by
       WHERE x.company_id=? AND x.project_id IN (SELECT value FROM json_each(?)) AND x.deleted_at IS NULL
       AND CASE WHEN ? IS NULL THEN x.state<>'REPLACED' ELSE x.state=? END
       AND (? IS NULL OR x.title LIKE ? ESCAPE '\\' OR x.reference LIKE ? ESCAPE '\\')
     ORDER BY x.reference DESC,x.project_id,x.created_at DESC LIMIT ? OFFSET ?`,
    g.s.c,
    list,
    state,
    state,
    search,
    search,
    search,
    size,
    skip,
  );
  // A project has one safety plan; after that come its revisions.
  const planned = table === plans ? g.s.all("SELECT DISTINCT project_id FROM hse_plans WHERE company_id=? AND state<>'REPLACED' AND deleted_at IS NULL", g.s.c).map((x) => x.project_id) : [];
  return {
    projects: projects.map((p) => ({ ...p, canMake: !planned.includes(p.code) && may({ actor, projectId: p.code }, kinds[table].make) })),
    rows: rows.map(({ total, by_name, ...row }) => ({
      ...shown(row),
      by: by_name,
      waitingWith: row.state === "SUBMITTED" ? waitingWith({ ...g, projectId: row.project_id }, kinds[table].type, row.id) : [],
    })),
    total: rows[0]?.total ?? 0,
    size,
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
            ? { extreme: row.residual > extremeAbove }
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
// ---------- what the forms need ----------
// The activities and the WBS codes of the project, for the form of a HIRA.
export function riskForm(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, riskCreate, riskFlag),
    search = "%" + String(q.search ?? "").slice(0, 80).replace(/[\\%_]/g, "\\$&") + "%";
  return {
    activities: g.s
      .all(
        `SELECT a.id,a.code,a.title,a.wbs_code FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id AND d.kind='SCHEDULE' AND d.state='APPROVED' AND d.deleted_at IS NULL
         WHERE a.company_id=? AND a.project_id=? AND coalesce(a.milestone,'')='' AND a.deleted_at IS NULL AND (a.title LIKE ? ESCAPE '\\' OR a.code LIKE ? ESCAPE '\\') ORDER BY a.code LIMIT 50`,
        g.s.c,
        g.projectId,
        search,
        search,
      )
      .map((a) => ({ id: a.id, code: a.code, title: a.title, wbsCode: a.wbs_code })),
    wbs: g.s
      .all("SELECT code,name title FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code LIMIT 500", g.s.c, g.projectId)
      .map((w) => ({ ...w })),
  };
}
export const routes = [
  ["get", "/hse/hira-form", riskCreate, riskForm],
  ...[
    [plans, "plans", createPlan],
    [hira, "hira", createHira],
  ].flatMap(([table, name, save]) => [
    ["get", "/hse/" + name, riskView, listAll(table)],
    ["post", "/hse/" + name, kinds[table].make, save, 201],
    ["put", `/hse/${name}/:id`, kinds[table].make, save],
  ]),
  ["get", "/hse/jsa", riskView, listAll(jsa)],
  ...[
    [plans, "plans"],
    [hira, "hira"],
    [jsa, "jsa"],
  ].flatMap(([table, name]) => [
    ["get", `/hse/${name}/:id`, riskView, readOf(table)],
    ["post", `/hse/${name}/:id/send`, kinds[table].make, sendOf(table)],
    ["post", `/hse/${name}/:id/decide`, riskView, decideOf(table)],
  ]),
];
