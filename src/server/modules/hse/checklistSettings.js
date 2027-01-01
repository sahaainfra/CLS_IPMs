// The check lines of permits and inspections. Every line is on or off for a project,
// with own lines beside the standard ones. A change counts when it is approved, and
// makes the next version; a permit and an inspection keep the version they started
// with. A locked line is never switched off.
import { randomUUID } from "node:crypto";
import {
  checkFlag,
  checklistChange,
  checklistType,
  checkView,
  permitCodes,
  rulesEdit,
} from "../../../shared/hse.js";
import { checklistsPath, checkSubjects, howOften, inLimits, lineKinds } from "../../../shared/hseChecks.js";
import { protocolOf } from "../engg/papers.js";
import { everywhere, listOf, textOf } from "../engg/service.js";
import { check, valid } from "../eng/validators.js";
import { act, qaPaper, sendForApproval, waitingWith } from "../qa/papers.js";
import { may, nameOf, wholeOf } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { option } from "./options.js";
import { typeOf } from "./permitTypes.js";
import { hseProjects, hseRecord, hseScope, indiaDay, oneOf, onlineOnly, shown } from "./service.js";
const changes = "hse_checklist_changes",
  schedules = "hse_inspection_schedules";
// ---------- one line ----------
const keyOf = /^[A-Z][A-Z0-9_]{1,39}$/,
  limit = (value) => {
    check(value === undefined || value === null || (Number.isSafeInteger(value) && Math.abs(value) <= 1e12), 422, "Check the limit");
    return value ?? null;
  };
// stop: No here refuses the permit. Limits are in thousandths.
export function checkLineOf(l, key = l?.key) {
  check(keyOf.test(key ?? ""), 422, "Check the lines");
  const kind = oneOf(l.kind ?? "YES_NO", lineKinds, "Choose what is entered"),
    value = kind === "VALUE",
    least = value ? limit(l.least) : null,
    most = value ? limit(l.most) : null;
  check(!value || least !== null || most !== null, 422, "Give the limit of the value");
  check(least === null || most === null || least <= most, 422, "Check the limit");
  return {
    key,
    text: textOf(l.text, "Write the text of the line", { needed: true }),
    te: textOf(l.te, "Check the lines"),
    kind,
    unit: value ? textOf(l.unit, "Write the unit", { needed: true, most: 20 }) : null,
    least,
    most,
    stop: !!l.stop,
    locked: !!l.locked,
    ...(Object.hasOwn(checkSubjects, l.shows ?? "") && { shows: l.shows }),
  };
}
// ---------- the lists ----------
// A list is the one of a permit type or of an inspection type.
const scheduleOf = (g, code) =>
  g.s.one(
    "SELECT * FROM hse_inspection_schedules WHERE company_id=? AND code=? AND (project_id IS NULL OR project_id=?) AND deleted_at IS NULL",
    g.s.c,
    String(code ?? ""),
    g.projectId,
  );
export const schedulesOf = (g, all = false) =>
  g.s
    .all(
      "SELECT * FROM hse_inspection_schedules WHERE company_id=? AND (project_id IS NULL OR project_id=?) AND deleted_at IS NULL ORDER BY created_at,rowid",
      g.s.c,
      g.projectId,
    )
    .filter((x) => all || x.in_use);
const listFor = (g, code) =>
  Object.hasOwn(permitCodes, String(code ?? "")) ? typeOf(g, code) : scheduleOf(g, code);
// What was approved for a list, the oldest first: for this project and for every one.
const approvedFor = (g, code) =>
  option(g, "inspection_lines_custom")
    ? g.s.all(
        "SELECT *,rowid FROM hse_checklist_changes WHERE company_id=? AND (project_id=? OR company_wide=1) AND type_code=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY approved_at,rowid",
        g.s.c,
        g.projectId,
        code,
      )
    : [];
// The lines after these changes, each with `off` and where it came from.
function replay(list, changed) {
  const off = new Set(),
    added = new Map();
  for (const c of changed)
    if (c.action === "ADD")
      added.set(c.line_key, { ...JSON.parse(c.line_json), source: c.company_wide ? "COMPANY" : "OWN", by: c.created_by });
    else if (c.action === "OFF") off.add(c.line_key);
    else off.delete(c.line_key);
  return [...JSON.parse(list.lines_json).map((l) => ({ ...l, source: "STANDARD" })), ...added.values()].map((l) => ({
    ...l,
    kind: l.kind ?? "YES_NO",
    off: !l.locked && off.has(l.key),
  }));
}
const bookOf = (g, list) => replay(list, approvedFor(g, list.code));
const inForce = (lines) => lines.filter((l) => !l.off).map(({ off: _, source: __, by: ___, ...l }) => l);
// The lines that a new permit gets.
export const linesFor = (g, type) => inForce(bookOf(g, type));
// The lines of an inspection type now: { version, lines }.
export function listNow(g, schedule) {
  const changed = approvedFor(g, schedule.code);
  return { version: changed.length + 1, lines: inForce(replay(schedule, changed)) };
}
// The lines that an inspection started with. A phone without signal could not know
// of a later change; with signal the change must be newer than the start.
export function listAt(g, schedule, version, startedAt, offline) {
  const changed = approvedFor(g, schedule.code),
    now = changed.length + 1,
    asked = wholeOf(version, "Check the version of the list") ?? now;
  check(asked >= 1 && asked <= now, 422, "Check the version of the list");
  check(asked === now || offline || changed[asked - 1].approved_at > startedAt, 409, "The check lines have changed. Look at the new lines.");
  return { version: asked, lines: inForce(replay(schedule, changed.slice(0, asked - 1))) };
}
// What the Safety Engineer answered on the lines of a permit: yes or no for each
// line, and the values. A value outside its limit is a No.
export function permitAnswers(lines, raw, photos) {
  const answers = {},
    values = {};
  for (const l of lines) {
    const a = raw?.[l.key];
    if (l.kind === "VALUE") {
      const milli = a?.valueMilli;
      check(milli === undefined || milli === null || Number.isSafeInteger(milli), 422, "Enter the value");
      if (milli === undefined || milli === null) continue;
      values[l.key] = milli;
      answers[l.key] = inLimits(l, milli);
    } else {
      check(l.kind !== "PHOTO" || a !== true || photos > 0, 422, "Add a photo");
      answers[l.key] = a;
    }
  }
  return { answers, values };
}
// ---------- a change ----------
export function requestChange(deps, { actor, body: b }, key) {
  const g = hseScope(deps, actor, b?.projectId, checklistChange, checkFlag),
    list = listFor(g, b.type);
  onlineOnly(b);
  check(option(g, "inspection_lines_custom"), 409, "Own lines of safety checks are switched off");
  check(list, 422, "Choose the checklist");
  check(["OFF", "ON", "ADD"].includes(b.action), 422, "Choose an action");
  const adds = b.action === "ADD",
    line = adds
      ? { ...checkLineOf(b.line, b.line?.key ?? "OWN_" + randomUUID().slice(0, 8).toUpperCase()), locked: false }
      : null,
    name = line?.key ?? String(b.lineKey ?? ""),
    book = bookOf(g, list),
    same = (l) => l.text.trim().toLowerCase() === line.text.toLowerCase(),
    old = book.find((l) => l.key === name),
    reason = textOf(b.reason, "Give a reason", { needed: true, most: 300 });
  check(!old?.locked, 422, "This line is locked and stays");
  if (adds) check(!old && !book.some(same), 409, "This line is there already");
  if (b.action === "OFF") check(old && !old.off, 422, "Choose a line of this checklist");
  if (b.action === "ON") check(old?.off, 422, "Choose a line that is switched off");
  // The last line of a list stays on: an empty list would pass everything.
  if (b.action === "OFF") check(book.filter((l) => !l.off).length > 1, 422, "The last line of a list stays on");
  const waits = waitingFor(g).filter((c) => c.type_code === list.code);
  check(!waits.some((c) => (adds ? c.action === "ADD" && same(JSON.parse(c.line_json)) : c.line_key === name)), 409, "This change waits for approval already");
  return atomic(deps.db, () => {
    const id = g.s.save(changes, {
      project_id: g.projectId,
      type_code: list.code,
      action: b.action,
      line_key: name,
      line_json: JSON.stringify(line ?? {}),
      reason,
      company_wide: Number(b.company === true),
    });
    sendForApproval(g, { type: checklistType, id, number: list.code + " " + name }, key);
    return shown(g.s.find(changes, id));
  });
}
export function decideChange(deps, { actor, params, body }, key) {
  const { row, ...g } = hseRecord(deps, actor, changes, params?.id, checkView, checkFlag);
  onlineOnly(body);
  return atomic(deps.db, () => {
    act(g, checklistType, row.id, { action: body?.action, comment: body?.comment }, key);
    return shown(g.s.find(changes, row.id));
  });
}
// ---------- the page ----------
const waitingFor = (g) =>
  g.s.all(
    "SELECT * FROM hse_checklist_changes WHERE company_id=? AND (project_id=? OR company_wide=1) AND state='SUBMITTED' AND deleted_at IS NULL ORDER BY created_at,rowid",
    g.s.c,
    g.projectId,
  );
// The text of the line that a change speaks of.
const textFor = (g, c) => {
  if (c.action === "ADD") return JSON.parse(c.line_json);
  const list = listFor(g, c.type_code);
  return (list && bookOf(g, list).find((l) => l.key === c.line_key)) ?? { text: c.line_key };
};
const changeView = (g, c) => {
  const line = textFor(g, c),
    waits = c.state === "SUBMITTED";
  return {
    id: c.id,
    type: c.type_code,
    title: listFor(g, c.type_code)?.title ?? c.type_code,
    action: c.action,
    lineKey: c.line_key,
    text: line.text,
    te: line.te ?? null,
    companyWide: !!c.company_wide,
    projectId: c.project_id,
    reason: c.reason,
    by: nameOf(g.s, c.created_by),
    on: indiaDay(c.created_at),
    state: c.state,
    sentBack: c.sent_back,
    with: waits && c.project_id === g.projectId ? waitingWith(g, checklistType, c.id) : [],
    canDecide: waits && c.project_id === g.projectId && !!protocolOf(g, checklistType, c.id)?.canAct.includes("approve"),
  };
};
export function checklistSettings(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, checkView, checkFlag),
    asked = q.change ? g.s.find(changes, String(q.change)) : null,
    waiting = waitingFor(g),
    lists = [
      ...schedulesOf(g, true).map((x) => ({ ...x, kind: "INSPECTION" })),
      ...g.s
        .all("SELECT * FROM hse_permit_types WHERE company_id=? AND deleted_at IS NULL ORDER BY code", g.s.c)
        .map((x) => ({ ...x, kind: "PERMIT" })),
    ],
    code = q.type || (asked?.project_id === g.projectId && asked.type_code) || lists[0]?.code,
    list = lists.find((x) => x.code === code);
  check(list || !lists.length, 422, "Choose the checklist");
  const changed = list ? approvedFor(g, code) : [],
    book = list ? replay(list, changed) : [],
    asks = waiting.filter((c) => c.type_code === code);
  return {
    projectId: g.projectId,
    lists: lists.map((x) => {
      const lines = x === list ? book : bookOf(g, x);
      return {
        code: x.code,
        title: x.title,
        kind: x.kind,
        every: x.every ?? null,
        on: lines.filter((l) => !l.off).length,
        all: lines.length,
        waiting: waiting.filter((c) => c.type_code === x.code).length,
      };
    }),
    type: list?.code ?? null,
    title: list?.title ?? null,
    kind: list?.kind ?? null,
    every: list?.every ?? null,
    version: changed.length + 1,
    lines: book.map(({ by, ...l }) => ({
      ...l,
      addedBy: l.source === "STANDARD" ? null : nameOf(g.s, by),
      asked: asks.find((c) => c.line_key === l.key)?.action ?? null,
    })),
    waiting: waiting.map((c) => changeView(g, c)),
    // What came back in the last two weeks, so that the person who asked sees why.
    refused: g.s
      .all(
        "SELECT * FROM hse_checklist_changes WHERE company_id=? AND project_id=? AND type_code=? AND state='REFUSED' AND created_by=? AND updated_at>=? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 5",
        g.s.c,
        g.projectId,
        code ?? "",
        actor.userId,
        new Date(Date.parse(instant(deps)) - 14 * 86400000).toISOString(),
      )
      .map((c) => changeView(g, c)),
    versions: [
      ...changed.map((c, i) => ({
        version: i + 2,
        action: c.action,
        text: textFor(g, c).text,
        te: textFor(g, c).te ?? null,
        companyWide: !!c.company_wide,
        reason: c.reason,
        askedBy: nameOf(g.s, c.created_by),
        by: nameOf(g.s, c.approved_by),
        on: indiaDay(c.approved_at),
      })),
    ].reverse(),
    open: !!option(g, "inspection_lines_custom"),
    can: { ask: !!option(g, "inspection_lines_custom") && may(g, checklistChange), types: may(g, rulesEdit) },
  };
}
export const checklistResolver = (deps) =>
  qaPaper(deps, {
    type: checklistType,
    table: changes,
    scope: (d, actor, projectId) => hseScope(d, actor, projectId, checkView, checkFlag),
    right: checkView,
    flag: checkFlag,
    waiting: "SUBMITTED",
    link: (x) => `${checklistsPath}?id=${x.doc_id}&project=${x.project_id}`,
    context: (actor, projectId, id) => ({
      companyWide: !!hseScope(deps, actor, projectId, checkView, checkFlag).s.find(changes, id).company_wide,
    }),
    approved(g, row) {
      // The line may have been locked while the change waited.
      const list = listFor(g, row.type_code);
      check(row.action !== "OFF" || !JSON.parse(list.lines_json).find((l) => l.key === row.line_key)?.locked, 409, "This line is locked and stays");
      g.s.save(changes, { state: "APPROVED", approved_at: instant(deps), approved_by: g.actor.userId }, row);
    },
    returned: (g, row, words) => g.s.save(changes, { state: "REFUSED", sent_back: words }, row),
    send: () => check(false, 409, "Ask for a new change"),
  });
// ---------- the inspection types ----------
const scheduleView = (x) => ({
  id: x.id,
  version: x.version,
  projectId: x.project_id,
  code: x.code,
  title: x.title,
  every: x.every,
  subject: x.subject,
  inUse: !!x.in_use,
  lines: JSON.parse(x.lines_json),
});
export function listSchedules(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, checkView, checkFlag);
  return { rows: schedulesOf(g, true).map(scheduleView), can: { edit: may(g, rulesEdit) } };
}
// A new type with its first lines. projectId null: for every project. Later the
// title, how often and whether it is used change here; the lines only by a change.
export function saveSchedule(deps, { actor, params, body: b }) {
  const own = b?.projectId || null,
    g = own
      ? hseScope(deps, actor, own, rulesEdit, checkFlag)
      : { ...hseScope(deps, actor, hseProjects(deps, actor, null, rulesEdit, checkFlag)[0].code, rulesEdit, checkFlag), projectId: null };
  onlineOnly(b);
  check(own || everywhere(g.s, actor, rulesEdit), 403, "Safety access denied");
  const fields = {
    title: textOf(b.title, "Write the title", { needed: true, most: 120 }),
    every: oneOf(b.every, howOften, "Choose how often"),
  };
  return atomic(deps.db, () => {
    if (params?.id) {
      const old = g.s.find(schedules, params.id);
      check(old && old.project_id === own, 404, "Record not found");
      check(old.version === b.version, 409, "Record changed");
      g.s.save(schedules, { ...fields, in_use: Number(b.inUse !== false) }, old);
      return scheduleView(g.s.find(schedules, old.id));
    }
    const lines = listOf(b.lines, "Check the lines", 60).map((l, i) => checkLineOf(l, l?.key ?? "L" + (i + 1))),
      code = b.code ?? "INS_" + randomUUID().slice(0, 8).toUpperCase();
    check(valid(code) && keyOf.test(code) && !Object.hasOwn(permitCodes, code), 422, "Check the code");
    check(lines.length && new Set(lines.map((l) => l.key)).size === lines.length, 422, "Check the lines");
    check(
      !g.s.one("SELECT 1 FROM hse_inspection_schedules WHERE company_id=? AND (code=? OR (lower(title)=lower(?) AND deleted_at IS NULL))", g.s.c, code, fields.title),
      409,
      "This inspection is there already",
    );
    return scheduleView(
      g.s.find(
        schedules,
        g.s.save(schedules, {
          project_id: own,
          code,
          ...fields,
          subject: oneOf(b.subject, checkSubjects, "Choose what is inspected"),
          lines_json: JSON.stringify(lines),
        }),
      ),
    );
  });
}
export const routes = [
  ["get", "/hse/checklist-settings", checkView, checklistSettings],
  ["post", "/hse/checklist-changes", checklistChange, requestChange, 201],
  ["post", "/hse/checklist-changes/:id/decide", checkView, decideChange],
  ["get", "/hse/inspection-schedules", checkView, listSchedules],
  ["post", "/hse/inspection-schedules", rulesEdit, saveSchedule, 201],
  ["put", "/hse/inspection-schedules/:id", rulesEdit, saveSchedule],
];
