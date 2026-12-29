// Checklists and tests, line by line: what is on where, a change with its reason and
// its approval, and the versions. A change of the Quality Manager for the own project
// counts at once; every other one waits (QA_CHECKLIST_CHANGE), and a line for the
// whole company needs the Project Director.
import { cardKinds, checklistFlag, inspectFlag, requestApprove } from "../../../shared/qa.js";
import {
  changeType,
  checklistsPath,
  elsewhere,
  lineOn,
  ownLines,
  pourList,
  templateApprove,
  templateEdit,
  templateView,
} from "../../../shared/qaChecklists.js";
import { examplePlans } from "../../../shared/qaTests.js";
import { check } from "../eng/validators.js";
import { dropPaper, protocolOf } from "../engg/papers.js";
import { textOf } from "../engg/service.js";
import { isEnabled } from "../core/flags.js";
import { may, nameOf, sameVersion, wbsOf } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { inspectionPage, inspections } from "./inspections.js";
import {
  changed,
  checkLine,
  checklists,
  limitsOf,
  linesOfRow,
  listInForce,
  pourNow,
  same,
  settings,
  wordsOf,
} from "./lineSettings.js";
import { optionOf } from "./options.js";
import { act, qaPaper, sendForApproval, waitingWith } from "./papers.js";
import { nextNumber, oneOf, onlineOnly, qaProjects, qaRecord, qaScope } from "./service.js";
import { exampleOf, inForce, plans, testLine } from "./testPlans.js";
const requests = "qa_inspection_requests",
  noList = () => check(false, 404, "Record not found");
// ---------- the lists of a project ----------
// The id of a list says what it is: "ITP-RCC-01.2" is a step of an ITP, "TEST.TMT"
// the test plan of a material, "POUR-CARD" the check before a pour.
const itpSteps = (g) =>
  g.s
    .all(
      "SELECT reference,title,steps_json FROM qa_itps WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY reference",
      g.s.c,
      g.projectId,
    )
    .flatMap((itp) =>
      JSON.parse(itp.steps_json)
        .filter((x) => x.checklistId && !cardKinds.includes(x.kind))
        .map((step) => ({ itp: itp.reference, step })),
    );
function stepList(g, { itp, step }) {
  const planned = g.s.find(checklists, step.checklistId),
    row = listInForce(g, planned.reference) ?? planned;
  return {
    id: itp + "." + step.no,
    kind: "CHECKLIST",
    ref: row.reference,
    itp,
    stepNo: step.no,
    purpose: step.purpose,
    title: step.title,
    row,
    lines: linesOfRow(row),
  };
}
function pourCheck(g) {
  return {
    id: pourList,
    kind: "POUR",
    ref: pourList,
    itp: null,
    title: "Check before the pour",
    row: listInForce(g, pourList),
    lines: pourNow(g),
  };
}
function testList(g, material, rows = inForce(g)) {
  const row = rows.find((r) => r.material === material && material !== "CUBES"),
    example = row ? null : exampleOf(g, material);
  if (!row && !example) return null;
  return {
    id: "TEST." + material,
    kind: "TEST",
    ref: material,
    itp: null,
    title: (row ?? example).title,
    row: row ?? null,
    example: !row,
    unit: row ? JSON.parse(row.rules_json).unit : example.unit,
    lines: (row ? JSON.parse(row.lines_json) : example.lines).map((l) => ({
      source: "STANDARD",
      ...l,
    })),
  };
}
const every = (g) => {
  const rows = inForce(g);
  return [
    ...itpSteps(g).map((x) => stepList(g, x)),
    pourCheck(g),
    ...[...new Set([...examplePlans, ...rows].map((p) => p.material))]
      .map((m) => testList(g, m, rows))
      // Water and the other plans without a line have nothing to switch.
      .filter((x) => x?.lines.length),
  ];
};
function listOf(g, id) {
  const text = String(id ?? "");
  if (text === pourList) return pourCheck(g);
  if (text.startsWith("TEST.")) return testList(g, text.slice(5)) ?? noList();
  const step = itpSteps(g).find((x) => x.itp + "." + x.step.no === text);
  return step ? stepList(g, step) : noList();
}
// The parts of the work that a list can be switched for: those that have a point.
function elementsFor(g, list) {
  if (list.kind === "TEST") return [];
  return g.s.all(
    `SELECT DISTINCT p.wbs_code code,w.name FROM qa_planned_points p JOIN qa_itps i ON i.id=p.itp_id
       LEFT JOIN proj_wbs w ON w.company_id=p.company_id AND w.project_id=p.project_id AND w.code=p.wbs_code AND w.deleted_at IS NULL
      WHERE p.company_id=? AND p.project_id=? AND (? IS NULL OR i.reference=?) AND p.deleted_at IS NULL ORDER BY p.wbs_code`,
    g.s.c,
    g.projectId,
    list.itp,
    list.itp,
  );
}
const elementName = (g, code) =>
  code &&
  (g.s.one(
    "SELECT name FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    code,
  )?.name ??
    code);
function elementOf(g, list, code) {
  if (!code) return null;
  check(list.kind !== "TEST", 422, "A test counts for the whole project");
  return wbsOf(g, code) ?? check(false, 422, "Check the WBS code");
}
// ---------- the changes ----------
const openChanges = (g) =>
  g.s.all(
    "SELECT * FROM qa_line_settings WHERE company_id=? AND project_id=? AND state IN ('WAITING','RETURNED','PROPOSED') AND deleted_at IS NULL ORDER BY created_at,rowid",
    g.s.c,
    g.projectId,
  );
const titleOf = (lists, x) =>
  lists.find(
    (l) => l.kind === x.list_kind && l.ref === x.list_ref && (!x.itp_reference || l.itp === x.itp_reference),
  );
function changeRow(g, x, lists) {
  const list = titleOf(lists, x),
    mine = x.created_by === g.actor.userId,
    proposed = x.state === "PROPOSED";
  return {
    id: x.id,
    version: x.version,
    reference: x.reference,
    action: x.action,
    text: x.line_text,
    line: x.line_json ? JSON.parse(x.line_json) : null,
    lineKey: x.line_key,
    list: list?.id ?? null,
    listTitle: list?.title ?? x.list_ref,
    itp: x.itp_reference,
    stepNo: list?.stepNo ?? null,
    element: x.wbs_code,
    elementName: elementName(g, x.wbs_code),
    companyWide: !!x.company_wide,
    reason: x.reason,
    by: nameOf(g.s, x.created_by),
    on: x.created_at,
    state: x.state,
    sentBack: x.sent_back,
    request: x.request_id && g.s.find(requests, x.request_id)?.reference,
    with: x.state === "WAITING" ? waitingWith(g, changeType, x.id) : [],
    canDecide: proposed
      ? may(g, templateApprove)
      : x.state === "WAITING" && !!protocolOf(g, changeType, x.id)?.canAct.includes("approve"),
    canSend: mine && x.state === "RETURNED",
  };
}
// ---------- reading ----------
const projectOf = (deps, actor, asked) => {
  const projects = qaProjects(deps, actor, asked, templateView, checklistFlag);
  return {
    projects: qaProjects(deps, actor, null, templateView, checklistFlag),
    g: qaScope(deps, actor, projects[0].code, templateView, checklistFlag),
  };
};
const rights = (g) => {
  const open = optionOf(g.s, g.projectId, ownLines);
  return { ask: open && may(g, templateEdit), approve: may(g, templateApprove), open };
};
export function getLists(deps, { actor, query: q }) {
  const { g, projects } = projectOf(deps, actor, q?.projectId),
    lists = every(g),
    // My approvals opens the page with the change: its list is the one to show.
    named = q?.change && g.s.find(settings, String(q.change));
  return {
    projectId: g.projectId,
    projects,
    can: rights(g),
    lists: lists.map((l) => ({
      id: l.id,
      kind: l.kind,
      title: l.title,
      itp: l.itp,
      stepNo: l.stepNo ?? null,
      revision: l.row?.revision ?? 0,
      example: !!l.example,
      on: l.lines.filter((x) => lineOn(x, { itp: l.itp })).length,
      all: l.lines.length,
    })),
    waiting: openChanges(g).map((x) => changeRow(g, x, lists)),
    opens: named?.project_id === g.projectId ? (titleOf(lists, named)?.id ?? null) : null,
  };
}
function listPage(g, list, wbs) {
  const place = { itp: list.itp, wbs },
    open = openChanges(g).filter(
      (x) =>
        x.list_kind === list.kind &&
        x.list_ref === list.ref &&
        (!x.itp_reference || x.itp_reference === list.itp),
    );
  return {
    id: list.id,
    projectId: g.projectId,
    kind: list.kind,
    title: list.title,
    itp: list.itp,
    stepNo: list.stepNo ?? null,
    purpose: list.purpose ?? null,
    checklist: list.kind === "CHECKLIST" ? list.ref : null,
    revision: list.row?.revision ?? 0,
    example: !!list.example,
    unit: list.unit ?? null,
    element: wbs,
    elements: elementsFor(g, list),
    can: rights(g),
    lines: list.lines.map(({ at: _, addedBy, ...l }, i) => {
      const line = list.lines[i],
        asked = open.find(
          (x) => x.line_key === l.key && x.state === "WAITING" && (!x.wbs_code || !wbs || x.wbs_code === wbs),
        );
      return {
        ...l,
        text: wordsOf(l),
        // A failed test stops its lot, so every test holds.
        hold: list.kind === "TEST" ? true : l.hold,
        on: lineOn(line, place),
        others: elsewhere(line, place).map((code) => ({ code, name: elementName(g, code) })),
        addedBy: nameOf(g.s, addedBy),
        asked: asked ? { id: asked.id, action: asked.action, element: elementName(g, asked.wbs_code) } : null,
      };
    }),
  };
}
export function getList(deps, { actor, params, query: q }) {
  const { g } = projectOf(deps, actor, q?.projectId),
    list = listOf(g, params?.templateId);
  return listPage(g, list, elementOf(g, list, q?.element));
}
// The versions of a list, the newest first: who asked, who approved, and why.
export function getHistory(deps, { actor, params, query: q }) {
  const { g } = projectOf(deps, actor, q?.projectId),
    list = listOf(g, params?.templateId),
    test = list.kind === "TEST",
    rows = g.s.all(
      `SELECT * FROM ${test ? plans : checklists} WHERE company_id=? AND project_id=? AND ${test ? "material" : "reference"}=? AND deleted_at IS NULL ORDER BY revision DESC`,
      g.s.c,
      g.projectId,
      list.ref,
    ),
    lists = [list];
  return {
    id: list.id,
    title: list.title,
    versions: rows.map((r) => {
      const x = r.change_id && g.s.find(settings, r.change_id);
      return {
        revision: r.revision,
        inForce: r.state !== "REPLACED",
        on: r.created_at,
        by: nameOf(g.s, r.created_by),
        askedBy: x ? nameOf(g.s, x.created_by) : null,
        reason: x?.reason ?? r.reason ?? null,
        lines: JSON.parse(r.lines_json).length,
        change: x ? changeRow(g, x, lists) : null,
      };
    }),
  };
}
// ---------- applying an approved change ----------
function saveList(g, list, change) {
  const lines = changed(list.lines, change),
    old = list.row,
    fields = {
      revision: old ? old.revision + 1 : 1,
      lines_json: JSON.stringify(lines),
      change_id: change.id,
    };
  if (list.kind === "TEST") {
    // An example keeps the change until the Quality Manager puts it in force.
    if (!old) return null;
    g.s.save(plans, { state: "REPLACED" }, old);
    const { material, title, category_code, item_ids_json, rules_json, certificate, certificate_accepts, window_days } = old;
    g.s.save(plans, {
      project_id: old.project_id,
      material,
      title,
      category_code,
      item_ids_json,
      rules_json,
      certificate,
      certificate_accepts,
      window_days,
      ...fields,
      reason: change.reason,
    });
    return fields.revision;
  }
  if (old?.project_id) g.s.save(checklists, { state: "REPLACED" }, old);
  g.s.save(checklists, {
    project_id: g.projectId,
    reference: list.ref,
    title: old?.title ?? list.title,
    state: "APPROVED",
    ...fields,
  });
  return fields.revision;
}
// The list of a change as it stands now, in the project of g.
const listNow = (g, x) => {
  if (x.list_kind === "POUR") return pourCheck(g);
  if (x.list_kind === "TEST") return testList(g, x.list_ref);
  const row = listInForce(g, x.list_ref);
  return row && { kind: "CHECKLIST", ref: x.list_ref, title: row.title, row, lines: linesOfRow(row) };
};
function apply(g, x) {
  const list = listNow(g, x);
  check(list, 409, "This list is not in force any more");
  const revision = saveList(g, list, x);
  if (x.company_wide)
    for (const { code } of g.s.all(
      "SELECT code FROM proj_projects WHERE company_id=? AND code<>? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
    )) {
      const there = { ...g, projectId: code },
        own = listNow(there, x);
      // A list that nobody saved there reads the company's lines by itself.
      if (own?.row?.project_id && !own.lines.some((l) => same(wordsOf(l), x.line_text)))
        saveList(there, own, x);
    }
  g.s.save(
    settings,
    {
      state: "APPROVED",
      decided_by: g.actor.userId,
      decided_at: instant(g.deps),
      list_revision: revision,
    },
    g.s.find(settings, x.id),
  );
}
// ---------- asking ----------
const reasonOf = (b) => {
  const reason = textOf(b?.reason, "Give the reason in 10 letters or more", { needed: true, most: 500 });
  check(reason.length >= 10, 422, "Give the reason in 10 letters or more");
  return reason;
};
function asking(deps, actor, b) {
  const g = qaScope(deps, actor, b?.projectId, templateEdit, checklistFlag);
  check(optionOf(g.s, g.projectId, ownLines), 422, "Own check lines are switched off for this project");
  return g;
}
// The Quality Manager decides about the own project; nobody approves the own paper.
function ask(g, list, fields, key) {
  const direct = may(g, templateApprove) && !fields.company_wide,
    row = {
      project_id: g.projectId,
      reference: nextNumber(g, "CLC", key, { byServer: true }),
      list_kind: list.kind,
      list_ref: list.ref,
      state: "WAITING",
      ...fields,
    };
  // A change that cannot be made is refused now and not after its approval.
  changed(list.lines, { ...row, created_by: g.actor.userId });
  const id = g.s.save(settings, row);
  if (direct) apply(g, g.s.find(settings, id));
  else sendForApproval(g, { type: changeType, id, number: row.reference }, key);
  return id;
}
const answer = (g, id, templateId, element) => ({
  change: changeRow(g, g.s.find(settings, id), every(g)),
  list: listPage(g, listOf(g, templateId), element),
});
export function putSetting(deps, { actor, params, body: b }, key) {
  const g = asking(deps, actor, b),
    list = listOf(g, params?.templateId),
    line = list.lines.find((l) => l.key === params?.lineKey),
    wbs = elementOf(g, list, b.element),
    lock = typeof b.locked === "boolean",
    place = { itp: list.itp, wbs };
  check(line, 404, "Record not found");
  check(lock || typeof b.on === "boolean", 422, "Switch the line on or off");
  if (lock) {
    check(may(g, templateApprove), 403, "Quality access denied");
    check(!!line.locked !== b.locked, 409, "Record changed");
    // A lock holds everywhere, so a line that is off somewhere is switched on first.
    check(
      !b.locked || (line.on !== false && !(line.at ?? []).some((r) => !r.on)),
      422,
      "Switch the line on everywhere before you lock it",
    );
  } else {
    check(b.on || !line.locked, 422, "This line is locked by the Quality Manager");
    check(
      lineOn(line, place) !== b.on || elsewhere(line, place).length,
      409,
      b.on ? "This line is on already" : "This line is off already",
    );
  }
  const where = lock
    ? { itp_reference: null, wbs_code: null }
    : { itp_reference: list.itp, wbs_code: wbs };
  return atomic(deps.db, () => {
    check(
      !openChanges(g).some(
        (x) =>
          x.list_kind === list.kind &&
          x.list_ref === list.ref &&
          x.line_key === line.key &&
          x.state !== "PROPOSED" &&
          x.itp_reference === where.itp_reference &&
          x.wbs_code === where.wbs_code,
      ),
      409,
      "A change of this line waits already",
    );
    const id = ask(
      g,
      list,
      {
        action: lock ? (b.locked ? "LOCK" : "UNLOCK") : b.on ? "ON" : "OFF",
        ...where,
        line_key: line.key,
        line_text: wordsOf(line),
        reason: reasonOf(b),
      },
      key,
    );
    return answer(g, id, list.id, wbs);
  });
}
// The own test of a material: how often, where, and the limit of its value.
const ownTest = (b) =>
  testLine({
    ...b,
    key: "OWN",
    title: b.text,
    values: b.unit
      ? [{ key: "VALUE", label: String(b.text ?? "").slice(0, 80), ...limitsOf(b) }]
      : [],
    on: true,
    locked: false,
  });
const ownLine = (g, b) =>
  checkLine({ ...b, key: "OWN", locked: b.locked === true && may(g, templateApprove) });
export function addLine(deps, { actor, params, body: b }, key) {
  const g = asking(deps, actor, b),
    list = listOf(g, params?.templateId),
    company = b.company === true,
    wbs = company ? null : elementOf(g, list, b.element),
    line = list.kind === "TEST" ? { ...ownTest(b), ...checkedTelugu(b) } : ownLine(g, b);
  return atomic(deps.db, () => {
    const text = wordsOf(line);
    check(
      !openChanges(g).some(
        (x) =>
          x.action === "ADD" &&
          x.list_kind === list.kind &&
          x.list_ref === list.ref &&
          same(x.line_text, text),
      ),
      409,
      "This line waits for approval already",
    );
    const id = ask(
      g,
      list,
      {
        action: "ADD",
        itp_reference: company ? null : list.itp,
        wbs_code: wbs,
        company_wide: Number(company),
        line_text: text,
        line_json: JSON.stringify(line),
        reason: reasonOf(b),
      },
      key,
    );
    return answer(g, id, list.id, wbs);
  });
}
const checkedTelugu = (b) => {
  const te = textOf(b.te, "The text is too long");
  return te ? { te } : {};
};
// ---------- the way of a change ----------
const mine = (deps, r, right) => qaRecord(deps, r.actor, settings, r.params?.id, right, checklistFlag);
const after = (g, id) => changeRow(g, g.s.find(settings, id), every(g));
export function sendChange(deps, r, key) {
  const { row, ...g } = mine(deps, r, templateEdit);
  check(row.state === "RETURNED", 409, "Only a change that came back can be sent again");
  check(row.created_by === r.actor.userId, 403, "Only the maker can do this");
  const reason = r.body?.reason === undefined ? row.reason : reasonOf(r.body);
  return atomic(deps.db, () => {
    g.s.save(settings, { state: "WAITING", sent_back: null, reason }, row);
    sendForApproval(g, { type: changeType, id: row.id, number: row.reference }, key);
    return after(g, row.id);
  });
}
export function dropChange(deps, r, key) {
  const { row, ...g } = mine(deps, r, templateEdit);
  check(row.state === "RETURNED", 409, "Only a change that came back can be dropped");
  check(row.created_by === r.actor.userId, 403, "Only the maker can do this");
  return atomic(deps.db, () => {
    dropPaper(g, changeType, row.id, key);
    g.s.save(settings, { state: "WITHDRAWN" }, row);
    return { id: row.id };
  });
}
export function decideChange(deps, r, key) {
  const { row, ...g } = mine(deps, r, templateView),
    b = r.body;
  onlineOnly(b);
  oneOf(b?.action, { approve: 1, return: 1 }, "Choose a submitted document");
  sameVersion(row, b, () => after(g, row.id));
  if (row.state !== "PROPOSED") {
    act(g, changeType, row.id, { action: b.action, comment: b.comment }, key);
    return after(g, row.id);
  }
  // The extra line of an inspection: the word of the Quality Manager is enough.
  check(may(g, templateApprove), 403, "Quality access denied");
  return atomic(deps.db, () => {
    if (b.action === "approve") {
      g.s.save(settings, { reference: nextNumber(g, "CLC", key, { byServer: true }) }, row);
      apply(g, g.s.find(settings, row.id));
    } else
      g.s.save(
        settings,
        {
          state: "DISMISSED",
          sent_back: textOf(b.comment, "Give a reason", { needed: true, most: 500 }),
          decided_by: r.actor.userId,
          decided_at: instant(deps),
        },
        row,
      );
    return after(g, row.id);
  });
}
export const changeResolver = (deps) =>
  qaPaper(deps, {
    type: changeType,
    table: settings,
    scope: (d, actor, projectId) => qaScope(d, actor, projectId, templateView, checklistFlag),
    right: templateView,
    flag: checklistFlag,
    waiting: "WAITING",
    withdrawReturned: true,
    link: (x) => checklistsPath + "?id=" + x.doc_id + "&project=" + x.project_id,
    context(actor, projectId, id) {
      const g = qaScope(deps, actor, projectId, templateView, checklistFlag),
        row = g.s.find(settings, id);
      return { companyWide: !!row.company_wide, byManager: may(g, templateApprove) };
    },
    approved: apply,
    returned: (g, row, words) => g.s.save(settings, { state: "RETURNED", sent_back: words }, row),
    send: sendChange,
  });
// ---------- an extra line of one inspection ----------
// It stands on this request only. The Quality Manager sees it as a proposal.
export function addExtraLine(deps, { actor, params, body: b }) {
  const { row, ...g } = qaRecord(deps, actor, inspections, params?.id, requestApprove, inspectFlag);
  check(isEnabled(deps.db, checklistFlag, deps.config.mode, actor.companyId), 404, "Page unavailable");
  check(row.inspector_id === actor.userId, 403, "This request is with another Quality Engineer");
  check(row.state === "OPEN", 409, "This request is decided already");
  check(optionOf(g.s, g.projectId, ownLines), 422, "Own check lines are switched off for this project");
  sameVersion(row, b, () => inspectionPage(g, row));
  const request = g.s.find(requests, row.request_id),
    lines = JSON.parse(request.checklist_json),
    line = checkLine({ ...b, key: "EXTRA_" + (lines.filter((l) => l.extra).length + 1), locked: false }),
    reason = reasonOf(b),
    list = request.checklist_id && g.s.find(checklists, request.checklist_id);
  check(lines.length < 60, 422, "Write the check lines");
  check(
    !lines.some((l) => same(l.text, line.text)),
    409,
    "This line is on the list already",
  );
  return atomic(deps.db, () => {
    g.s.save(
      requests,
      { checklist_json: JSON.stringify([...lines, { ...line, source: "ADDED", extra: true, reason, by: actor.name }]) },
      request,
    );
    if (list)
      g.s.save(settings, {
        project_id: g.projectId,
        list_kind: "CHECKLIST",
        list_ref: list.reference,
        itp_reference: g.s.find("qa_itps", request.itp_id).reference,
        wbs_code: request.wbs_code,
        action: "ADD",
        line_text: line.text,
        line_json: JSON.stringify(line),
        reason,
        request_id: request.id,
        state: "PROPOSED",
      });
    return inspectionPage(g, g.s.find(inspections, row.id));
  });
}
export const routes = [
  ["get", "/qa/checklists", templateView, getLists],
  ["get", "/qa/checklists/:templateId", templateView, getList],
  ["get", "/qa/checklists/:templateId/history", templateView, getHistory],
  ["put", "/qa/checklists/:templateId/lines/:lineKey/setting", templateEdit, putSetting],
  ["post", "/qa/checklists/:templateId/lines", templateEdit, addLine, 201],
  ["post", "/qa/checklist-changes/:id/send", templateEdit, sendChange],
  ["post", "/qa/checklist-changes/:id/drop", templateEdit, dropChange],
  ["post", "/qa/checklist-changes/:id/decide", templateView, decideChange],
  ["post", "/qa/inspections/:id/lines", requestApprove, addExtraLine, 201],
];
