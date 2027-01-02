// The master of the stage payments (ERP-148): the schedule of a part as the tender prints it.
// Step 11 holds the schedule in force. A change of it is a paper of its own: the Billing
// Manager asks, the Project Manager and the Project Director approve, and it is written into
// Step 11. Each paper keeps the schedule before and after it, so every version can be read
// again. A line that is switched off is not in Step 11; the last version remembers it.
import { stageTree, balance, withGiven } from "../../../client/modules/proj/billingBasis.js";
import { homeView } from "../../../shared/bill.js";
import { termsEdit } from "../../../shared/billTerms.js";
import {
  activeLines,
  childrenOf,
  differences,
  evidenceKinds,
  levelErrors,
  levelSums,
  paysOtherwise,
  placeOf,
  pricedLines,
  proRataUnits,
  stageChangeType,
  stageFlag as flag,
  stageMasterPath,
} from "../../../shared/billStages.js";
import { check, valid } from "../eng/validators.js";
import { dropPaper, paperResolver, sendForApproval } from "../engg/papers.js";
import { setPartStages } from "../proj/partBasis.js";
import { projectData } from "../proj/setup.js";
import { photosShown } from "../qa/testFiles.js";
import { atomic, instant, store } from "../updates/store.js";
import { claimedStages, partHasBills, partsOf } from "./billLines.js";
import { contractRules } from "./options.js";
import { tell } from "./events.js";
import { billProjects, billScope, clientPaper, contractOf, linkPaper, listOf, may, nextNumber, online, recordScope, textOf, whole } from "./service.js";
import { typeOf } from "./types/index.js";
import { stageTemplates, templatePoints } from "./types/stage/templates.js";
const table = "bill_stage_changes",
  json = JSON.stringify,
  parse = JSON.parse,
  byStages = () => typeOf("STAGE").basis,
  waiting = ["SUBMITTED", "RETURNED"];
const changesOf = (g, partId) =>
  g.s.all(
    "SELECT * FROM bill_stage_changes WHERE company_id=? AND part_id=? AND deleted_at IS NULL ORDER BY created_at,reference",
    g.s.c,
    partId,
  );
const approvedOf = (g, partId) =>
  changesOf(g, partId)
    .filter((c) => c.state === "APPROVED")
    .sort((a, b) => a.in_force_from.localeCompare(b.in_force_from) || a.reference.localeCompare(b.reference));
// The lines in force, and the ones that the last version has switched off, each behind the
// line that stood before it.
function linesInForce(g, part) {
  const live = stageTree(projectData(g)?.terms ?? {}).find((p) => p.name === part.name)?.stages ?? [],
    last = approvedOf(g, part.id).at(-1),
    out = [...live];
  if (!last) return out;
  const after = parse(last.after_json),
    gone = new Set(activeLines(after).map((x) => x.code));
  after.forEach((x, i) => {
    const has = (code) => out.some((y) => y.code === code);
    if (gone.has(x.code) || has(x.code) || (x.parent && !has(x.parent))) return;
    const before = after.slice(0, i).findLast((y) => has(y.code));
    out.splice(before ? out.findIndex((y) => y.code === before.code) + 1 : 0, 0, x);
  });
  return out;
}
// Two schedules are the same when every line says the same, in whatever order it says it.
const plainLine = (x) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== "" && v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))),
  same = (a, b) => json(a.map(plainLine)) === json(b.map(plainLine));
// Version 1 is the schedule of the contract. Every approved paper makes the next one, and so
// does an amendment of the terms that changed the schedule between two papers.
function versionsOf(g, part, lines) {
  const out = [],
    add = (v) => out.push({ no: out.length + 1, ...v });
  let now = null;
  for (const c of approvedOf(g, part.id)) {
    const before = parse(c.before_json),
      after = parse(c.after_json);
    if (!now || !same(now, before)) add({ lines: before, from: null, change: null });
    add({ lines: after, from: c.in_force_from, change: c });
    now = after;
  }
  if (!now || !same(now, lines)) add({ lines, from: null, change: null });
  return out;
}
// Which bills were made while a version was in force. Their lines keep their own figures.
function billsIn(g, part, versions) {
  const bills = g.s.all(
      `SELECT b.reference,min(i.created_at) at FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id JOIN proj_payment_stages s ON s.id=i.stage_id
       WHERE i.company_id=? AND i.project_id=? AND s.part=? AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL GROUP BY b.id ORDER BY b.created_at`,
      g.s.c,
      g.projectId,
      part.name,
    ),
    at = (b) => versions.findLast((v) => !v.from || v.from <= b.at) ?? versions[0];
  return (v) => bills.filter((b) => at(b) === v).map((b) => b.reference);
}
const stagesIn = (g, part) =>
  g.s.all("SELECT * FROM proj_payment_stages WHERE company_id=? AND project_id=? AND part=? AND deleted_at IS NULL", g.s.c, g.projectId, part.name);
// What a stage that is paid still needs before it can be billed without a question.
function missingOf(lines) {
  const paid = pricedLines(lines, { name: "", valuePaise: 0 }).filter((x) => x.leaf);
  return { wbs: paid.filter((x) => !x.wbs?.length).length, evidence: paid.filter((x) => !x.evidence?.length).length, count: paid.length };
}
const changeView = (g, c, part) => ({
  id: c.id,
  reference: c.reference,
  state: c.state,
  template: c.template_key,
  reason: c.reason,
  sentBack: c.sent_back,
  inForceFrom: c.in_force_from,
  at: c.created_at,
  by: g.s.person(c.created_by)?.name ?? null,
  mine: c.created_by === g.actor.userId,
  file: photosShown(g, [c.file_id].filter(Boolean))[0] ?? null,
  points: parse(c.points_json),
  // A template says what it makes as a whole.
  differences: c.template_key ? [] : differences(parse(c.before_json), parse(c.after_json)),
  lines: parse(c.after_json).length,
  part: part.name,
});
const partShown = (p) => ({ id: p.id, name: p.name, valuePaise: p.amount_paise, template: p.template || null });
function masterView(g, part, { version = null, compare = null } = {}) {
  const lines = linesInForce(g, part),
    versions = versionsOf(g, part, lines),
    bills = billsIn(g, part, versions),
    last = versions.at(-1),
    shown = version ? versions.find((v) => v.no === version) : last,
    other = compare ? versions.find((v) => v.no === compare) : null;
  check(shown && (!compare || other), 404, "This version is not there");
  const rows = new Map(stagesIn(g, part).map((r) => [r.code, r])),
    claimed = claimedStages(g),
    changes = changesOf(g, part.id),
    points = projectData(g).terms["Points to raise"],
    money = may(g, termsEdit) || may(g, "bill.control_tower.view"),
    values = { name: part.name, valuePaise: part.amount_paise };
  return {
    part: partShown(part),
    version: shown.no,
    last: last.no,
    versions: versions.map((v) => ({
      no: v.no,
      from: v.from,
      reference: v.change?.reference ?? null,
      reason: v.change?.reason ?? null,
      by: v.change ? (g.s.person(v.change.created_by)?.name ?? null) : null,
      bills: bills(v),
    })),
    lines: pricedLines(shown.lines, values).map((x) => {
      const row = shown === last ? rows.get(x.code) : null;
      return {
        ...x,
        achievedBp: row?.achieved_bp ?? null,
        claimedBp: row && money ? (claimed.get(row.id) ?? 0) : null,
        // A line that a bill has, or whose work is recorded, stays as it is.
        kept: !!row && (row.achieved_bp > 0 || claimed.has(row.id)),
      };
    }),
    partSum: levelSums(shown.lines).get("") ?? null,
    errors: levelErrors(shown.lines, part.name),
    missing: missingOf(shown.lines),
    compare: other ? { version: other.no, differences: differences(other.lines, shown.lines) } : null,
    points: (Array.isArray(points) ? points : []).filter((p) => p.Status !== "Answered").map((p) => ({ text: p.item, status: p.Status })),
    partClaim: contractRules(g).opt("stage_part_claim") === true,
    changes: changes.toReversed().slice(0, 20).map((c) => changeView(g, c, part)),
    docType: stageChangeType,
    wbs: may(g, termsEdit)
      ? g.s.all("SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code LIMIT 2000", g.s.c, g.projectId)
      : [],
    can: {
      change: may(g, termsEdit) && shown === last && !changes.some((c) => waiting.includes(c.state)),
      load: may(g, termsEdit) && !changes.some((c) => waiting.includes(c.state)) && !inUse(g, part),
    },
  };
}
// A part that a bill has or whose work is recorded takes no other schedule as a whole.
const inUse = (g, part) => partHasBills(g, part) || stagesIn(g, part).some((r) => r.achieved_bp > 0);
const stageParts = (g) =>
  partsOf(g)
    .filter((p) => p.basis === byStages())
    .sort((a, b) => a.ordinal - b.ordinal);
const contractIn = (g) =>
  g.s.one("SELECT * FROM proj_contracts WHERE company_id=? AND project_id=? AND approval='APPROVED' AND deleted_at IS NULL", g.s.c, g.projectId);
// A part of a project that the person may not see answers like one that is not there.
function partScope(deps, actor, id, right) {
  const seen = billProjects(deps, actor, null, right, flag),
    row = valid(id) ? store(deps, actor).find("proj_payment_parts", id) : null;
  check(row && !row.deleted_at && seen.some((p) => p.code === row.project_id), 403, "Client billing access denied");
  const g = billScope(deps, actor, row.project_id, right, flag),
    contract = contractOf(g),
    part = partsOf(g).find((p) => p.id === row.id);
  check(part.basis === byStages(), 422, "This part is not paid by its stages");
  return { g, part, contract };
}
const count = (v, message) => {
  if (v === undefined || v === "") return null;
  check(/^\d{1,4}$/.test(String(v)), 422, message);
  return +v;
};
export function getMaster(deps, { actor, query: q = {} }) {
  const projects = billProjects(deps, actor, q.partId ? null : q.projectId, homeView, flag),
    places = projects.flatMap((p) => {
      const g = billScope(deps, actor, p.code, homeView, flag),
        contract = contractIn(g),
        parts = contract ? stageParts(g) : [];
      return parts.length ? [{ projectId: p.code, project: p.name, contractNo: contract.contract_no, parts: parts.map(partShown) }] : [];
    }),
    // A link of My work names the change; its part is the one to show.
    linked = valid(q.changeId) ? store(deps, actor).find(table, q.changeId)?.part_id : null,
    id = q.partId || linked || places[0]?.parts[0].id;
  if (!id) return { places, part: null };
  const { g, part, contract } = partScope(deps, actor, id, homeView);
  return {
    places,
    projectId: g.projectId,
    project: g.projects[0].name,
    contractNo: contract.contract_no,
    ...masterView(g, part, { version: count(q.version, "Choose a version"), compare: count(q.compare, "Choose a version") }),
  };
}
export function getTemplates(deps, { actor, query: q = {} }) {
  billProjects(deps, actor, null, homeView, flag);
  const part = q.partId ? partScope(deps, actor, q.partId, homeView).part : null,
    values = { name: part?.name ?? "", valuePaise: part?.amount_paise ?? 0 };
  check(!q.key || Object.hasOwn(stageTemplates, q.key), 404, "Choose a template");
  return Object.entries(stageTemplates)
    .filter(([key]) => !q.key || key === q.key)
    .map(([key, t]) => {
      const lines = t.lines(),
        priced = pricedLines(lines, values);
      return {
        key,
        label: t.label,
        source: t.source,
        notes: t.notes,
        points: templatePoints(t),
        count: priced.filter((x) => x.leaf).length,
        groups: lines.filter((x) => !x.parent).length,
        errors: levelErrors(lines, part?.name ?? key),
        // The lines only of the one that is looked at, and their money only for a part.
        lines: q.key ? priced.map((x) => ({ ...x, amountPaise: part ? x.amountPaise : null })) : null,
      };
    });
}
// ---------- a change ----------
const kept = "Its work is recorded or a bill has it. It stays as it is";
const evidenceOf = (v) => {
  const list = listOf(v, "Choose what proves the stage", 10).map(String);
  check(list.length && list.every((k) => Object.hasOwn(evidenceKinds, k)), 422, "Choose what proves the stage");
  return [...new Set(list)];
};
const wbsOf = (v) => [...new Set(listOf(v, "Choose the WBS code", 20).map((c) => textOf(c, "Choose the WBS code", { needed: true, most: 60 })))];
const shareOf = (v) => {
  check(whole(v, 1, 10000), 422, "Enter a percentage from 0.01 to 100");
  return v;
};
// The schedule after the changes that were asked for. Lines are changed by their code; a line
// of our own gets the next free code below the line that it belongs to.
function changed(lines, asked, used) {
  let out = lines.map((x) => ({ ...x }));
  const at = (code) => {
    const i = out.findIndex((x) => x.code === code);
    check(i >= 0, 422, "Choose a line of this schedule");
    return i;
  };
  for (const c of listOf(asked, "Change a line first", 300)) {
    if (c?.add) {
      const { parent = "", name, givenBp, wbs, evidence, sno, note, proRata, proRataUnit } = c.add,
        above = parent ? out[at(parent)] : null,
        brothers = out.filter((x) => (x.parent || "") === parent),
        like = brothers[0] ?? null;
      let n = 1;
      const code = () => (parent ? parent + "-" : "") + "X" + n;
      while (used.has(code()) || out.some((x) => x.code === code())) n += 1;
      check(code().length <= 45, 422, "This line lies too deep in the schedule");
      const line = withGiven(
        {
          code: code(),
          name: textOf(name, "Enter the activity", { needed: true, most: 200 }),
          weight: 0,
          units: 0,
          parent,
          wbs: wbsOf(wbs),
          proof: "Photo",
          target: "",
          level: like?.level ?? "SUBACTIVITY",
          ...(above?.annexure && { annexure: above.annexure }),
          sno: textOf(sno, "Check the number of the line", { most: 20 }) || code().split("-").at(-1),
          mode: like ? (like.mode ?? "OF_PARENT") : "OF_ITEM",
          ...(note && { note: textOf(note, "Check the note of the line", { most: 300 }) }),
          proRata: proRata === true,
          ...(proRata === true && { proRataUnit: proRataUnit ?? "%" }),
          evidence: evidenceOf(evidence),
          own: true,
        },
        shareOf(givenBp),
      );
      check(line.wbs.length, 422, "Choose the WBS code");
      check(!line.proRataUnit || proRataUnits.includes(line.proRataUnit), 422, "Choose the unit of the pro rata payment");
      const inside = new Set([parent]);
      let last = above ? at(parent) : out.length - 1;
      if (above)
        out.forEach((x, i) => {
          if (inside.has(x.parent)) {
            inside.add(x.code);
            last = i;
          }
        });
      out.splice(last + 1, 0, line);
      continue;
    }
    const i = at(c?.code);
    if (c.givenBp !== undefined) out[i] = withGiven(out[i], shareOf(c.givenBp));
    if (c.active !== undefined) {
      check(typeof c.active === "boolean", 422, "Say if the line is on or off");
      const { off, ...x } = out[i];
      out[i] = c.active ? x : { ...x, off: true };
    }
    if (c.wbs !== undefined) out[i] = { ...out[i], wbs: wbsOf(c.wbs) };
    if (c.evidence !== undefined) out[i] = { ...out[i], evidence: evidenceOf(c.evidence) };
  }
  // A line of our own that is switched off again before it was ever in force is no line.
  out = out.filter((x) => !(x.off && x.own && !lines.some((y) => y.code === x.code)));
  return balance(out);
}
// What a bill has, or what is recorded as done, keeps its line and its amount.
function guard(g, part, lines) {
  const next = new Map(pricedLines(lines, { name: part.name, valuePaise: part.amount_paise }).map((x) => [x.code, x])),
    rows = stagesIn(g, part),
    claimed = claimedStages(g),
    below = childrenOf(rows.map((r) => ({ ...r, parent: r.parent_code })));
  for (const r of rows) {
    if (below.has(r.code) || (!r.achieved_bp && !claimed.has(r.id))) continue;
    const x = next.get(r.code);
    check(x && !x.off && x.leaf && x.amountPaise === r.amount_paise, 409, `${placeOf({ ...r, annexure: r.annexure_ref }, part.name)}: ${kept}`);
  }
}
const applied = (part, lines, extra = {}) => ({ name: part.name, stages: activeLines(lines).map(({ off, ...x }) => x), ...extra });
// Everything that the schedule has to answer before it counts.
function activate(g, part, lines, extra, options) {
  const wrong = levelErrors(lines, part.name);
  check(!wrong.length, 422, wrong[0]);
  guard(g, part, lines);
  setPartStages(g, applied(part, lines, extra), options);
}
const oneOpen = (g, part, exceptId) =>
  check(
    !changesOf(g, part.id).some((c) => c.id !== exceptId && waiting.includes(c.state)),
    409,
    "A change of this schedule waits for approval already",
  );
function propose({ g, part, contract }, { before, after, template = null, points = [], letter }, b, key) {
  const reason = textOf(b.reason, "Give a reason", { needed: true, most: 300 });
  check(reason.length >= 5, 422, "Give a reason");
  const fileId = letter || b.fileId ? clientPaper(g, b.fileId, letter || "Attach the client's letter") : null;
  return atomic(g.deps.db, () => {
    oneOpen(g, part);
    activate(g, part, after, { template, points }, { dry: true });
    const reference = nextNumber(g, "BILL_BSC", key),
      id = g.s.save(table, {
        project_id: g.projectId,
        contract_id: contract.id,
        part_id: part.id,
        reference,
        template_key: template,
        before_json: json(before),
        after_json: json(after),
        points_json: json(points),
        reason,
        file_id: fileId,
        state: "SUBMITTED",
      });
    if (fileId) linkPaper(g, table, id, fileId, reference, key);
    sendForApproval(g, { type: stageChangeType, id, number: reference }, key);
    return { id, reference, ...masterView(g, part) };
  });
}
export function postChange(deps, { actor, body: b = {} }, key) {
  online(b);
  const scope = partScope(deps, actor, b.partId, termsEdit),
    { g, part } = scope,
    before = linesInForce(g, part);
  check(b.version === versionsOf(g, part, before).length, 409, "The schedule changed. Open it again");
  const used = new Set(
      g.s.all("SELECT code FROM proj_payment_stages WHERE company_id=? AND project_id=?", g.s.c, g.projectId).map((r) => r.code),
    ),
    after = changed(before, b.changes, used),
    list = differences(before, after);
  check(list.length, 422, "Change a line first");
  return propose(scope, { before, after, letter: paysOtherwise(list) && "Attach the client's letter" }, b, key);
}
export function loadStageTemplate(deps, { actor, body: b = {} }, key) {
  online(b);
  const scope = partScope(deps, actor, b.partId, termsEdit),
    { g, part } = scope;
  check(Object.hasOwn(stageTemplates, b.key ?? ""), 422, "Choose a template");
  check(!inUse(g, part), 422, "Work or bills exist on this part. Change its lines instead");
  return propose(
    scope,
    {
      before: linesInForce(g, part),
      after: typeOf("STAGE").loadTemplate(g, part, b.key),
      template: b.key,
      points: templatePoints(stageTemplates[b.key]),
      letter: "Attach the page of the tender or the client's letter",
    },
    b,
    key,
  );
}
export const stageChangeResolver = (deps) =>
  paperResolver(deps, {
    type: stageChangeType,
    table,
    right: homeView,
    flag,
    waiting: "SUBMITTED",
    withdrawReturned: true,
    link: (x) => stageMasterPath + "?" + new URLSearchParams({ project: x.project_id, id: x.doc_id }),
    approved(g, row) {
      const full = billScope(deps, g.actor, g.projectId, homeView, flag),
        part = partsOf(full).find((p) => p.id === row.part_id);
      check(part?.basis === byStages() && same(linesInForce(full, part), parse(row.before_json)), 409, "The schedule changed after this request");
      check(!row.template_key || !inUse(full, part), 409, "Work or bills exist on this part. Change its lines instead");
      activate(full, part, parse(row.after_json), { template: row.template_key, points: parse(row.points_json) });
      g.s.save(table, { state: "APPROVED", sent_back: null, in_force_from: instant(deps) }, row);
      tell(full, "stages.changed", { docId: row.id, docNo: row.reference, partId: part.id });
    },
    returned: (g, row, remark) => g.s.save(table, { state: remark ? "RETURNED" : "WITHDRAWN", sent_back: remark }, row),
    send(_, r, key) {
      const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, termsEdit, flag);
      check(["RETURNED", "WITHDRAWN"].includes(row.state), 409, "Only a change that came back is sent again");
      oneOpen(g, { id: row.part_id }, row.id);
      g.s.save(table, { state: "SUBMITTED", sent_back: null }, row);
      sendForApproval(g, { type: stageChangeType, id: row.id, number: row.reference }, key);
    },
  });
// The maker drops a change that came back, so that another one can be asked for.
export function dropStageChange(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, termsEdit, flag);
  check(row.state === "RETURNED" && row.created_by === r.actor.userId, 409, "Only its maker takes back a change that came back");
  return atomic(deps.db, () => {
    dropPaper(g, stageChangeType, row.id, key + "-paper");
    g.s.save(table, { state: "WITHDRAWN" }, row);
    return masterView(g, partsOf(g).find((p) => p.id === row.part_id));
  });
}
export const routes = [
  ["get", "/bill/stages/master", homeView, getMaster],
  ["post", "/bill/stages/master/changes", termsEdit, postChange, 201],
  ["get", "/bill/stages/templates", homeView, getTemplates],
  ["post", "/bill/stages/master/load-template", termsEdit, loadStageTemplate, 201],
  ["post", "/bill/stages/master/changes/:id/withdraw", termsEdit, dropStageChange],
];
