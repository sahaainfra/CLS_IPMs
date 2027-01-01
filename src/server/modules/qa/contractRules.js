// The quality rules of a contract: who of the client witnesses how much, the notice,
// the agency, the approved laboratories, what goes outside, and which papers are due.
// A project starts from a template or from nothing. Every change is a new version with
// its reason; it counts after the Quality Manager and the Project Manager said so.
import { consultantWitness, contractFlag } from "../../../shared/qa.js";
import {
  accreditations,
  clientLevels,
  contractRulesEdit,
  contractRulesPath,
  contractRulesType,
  contractTemplates,
  copyKinds,
  emptyRules,
  externalView,
  nextQuarter,
  quarterEnd,
  quarterOf,
  witnessWhat,
} from "../../../shared/qaContract.js";
import { contractWords } from "../inv/holds.js";
import { check } from "../eng/validators.js";
import { dayOf, listOf, partnerName, partnerOf, textOf } from "../engg/service.js";
import { holdersOf } from "../plant/serviceVisits.js";
import { may, nameOf, personOf, sameVersion, wbsOf, wholeOf } from "../site/service.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { act, qaPaper, sendForApproval, waitingWith } from "./papers.js";
import { nextNumber, oneOf, onlineOnly, qaProjects, qaRecord, qaScope } from "./service.js";
import { fileOf, linkFile } from "./testFiles.js";
export const rulesTable = "qa_contract_rules",
  copies = "qa_register_copies";
// ---------- the rules in force ----------
const inForce = (g) =>
  g.s.one(
    "SELECT * FROM qa_contract_rules WHERE company_id=? AND project_id=? AND state='IN_FORCE' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
const open = (g) =>
  g.s.one(
    "SELECT * FROM qa_contract_rules WHERE company_id=? AND project_id=? AND state IN ('WAITING','RETURNED') AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
// from: the day when the first version came into force. What happened before it is not
// judged by these rules.
export function rulesOf(g) {
  const row = inForce(g);
  if (!row) return { ...emptyRules, from: null, reference: null };
  const first = g.s.one(
    "SELECT min(in_force_on) day FROM qa_contract_rules WHERE company_id=? AND project_id=? AND in_force_on IS NOT NULL AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  ).day;
  return { ...emptyRules, ...JSON.parse(row.rules_json), from: first, reference: row.reference };
}
// "No rule on a part of the work" counts for the whole of it.
export const atPart = (wbsCode, wbs) =>
  !wbsCode || (!!wbs && (wbs === wbsCode || wbs.startsWith(wbsCode + ".")));
// The contract wants this test outside or on its list, also without a hold in Stores.
export const contractAsks = (g, material, test) =>
  rulesOf(g).outside.find((x) => x.material === material && ["ALL", test].includes(x.test)) ?? null;
// Every how many bills of the client its registers go along, or 0.
export const registersEvery = (g) => rulesOf(g).registers.every;
// What the sheet of the hold in Stores says of a material.
contractWords.add((g, category) => {
  const { outside } = rulesOf(g);
  if (!outside.length) return [];
  const plans = g.s.all(
    "SELECT material FROM qa_test_plans WHERE company_id=? AND project_id=? AND category_code=? AND state='IN_FORCE' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    category ?? "",
  );
  return outside.filter((x) => plans.some((p) => p.material === x.material)).map((x) => x.note).filter(Boolean);
});
// ---------- the laboratories ----------
export const laboratoriesOf = (g) =>
  g.s.all(
    "SELECT id,name FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL AND (instr(lower(name),'test')>0 OR instr(lower(name),'laborator')>0) ORDER BY name",
    g.s.c,
  );
// Where the contract names its laboratories a sample goes to one of them, and only
// while its accreditation is valid. lab: the line of the rules, or null.
export function approvedLab(g, id, day) {
  const partner = partnerOf(g, id, "Choose the laboratory");
  check(partner, 422, "Choose the laboratory");
  const { labs } = rulesOf(g),
    lab = labs.find((l) => l.partnerId === partner.id) ?? null;
  check(!labs.length || lab, 422, "This laboratory is not approved in the contract rules");
  check(!lab?.validTo || lab.validTo >= day, 422, "The accreditation of this laboratory has ended");
  return { partner, lab };
}
// ---------- what a person enters ----------
const note = (x) => textOf(x?.note, "The note is too long", { most: 500 });
const share = (v) => {
  const bp = wholeOf(v, "Check the share", { needed: true, most: 10000 });
  check(bp > 0, 422, "Check the share");
  return bp;
};
const word = (v) => {
  const key = String(v ?? "").trim().toUpperCase();
  check(/^[A-Z0-9][A-Z0-9_]{0,39}$/.test(key), 422, "Choose the material and the test");
  return key;
};
const unique = (list, key, message) =>
  check(new Set(list.map(key)).size === list.length, 422, message);
function rulesFrom(g, r = {}) {
  const out = {
    witness: listOf(r.witness, "Check the witness rules", 30).map((x) => {
      const by = listOf(x?.by, "Choose who witnesses", 4);
      check(by.length && by.every((k) => Object.hasOwn(clientLevels, k)), 422, "Choose who witnesses");
      const shareBp = share(x.shareBp);
      check(x.mandatory !== true || shareBp === 10000, 422, "Only a witness at every one can be a must");
      return {
        what: oneOf(x.what, witnessWhat, "Choose what is witnessed"),
        by: [...new Set(by)],
        shareBp,
        mandatory: x.mandatory === true,
        wbsCode: wbsOf(g, x.wbsCode),
        note: note(x),
      };
    }),
    notice: {
      hours: wholeOf(r.notice?.hours, "Check the hours of the notice", { most: 720 }),
      time: r.notice?.time || null,
      note: note(r.notice),
    },
    tpqa: {
      engaged: r.tpqa?.engaged === true,
      agency: textOf(r.tpqa?.agency, "The text is too long"),
      note: note(r.tpqa),
    },
    labs: listOf(r.labs, "Choose the laboratory", 30).map((x) => ({
      partnerId: partnerOf(g, x?.partnerId, "Choose the laboratory")?.id,
      accreditation: oneOf(x?.accreditation, accreditations, "Choose the accreditation"),
      certificateNo: textOf(x.certificateNo, "The text is too long", { most: 80 }),
      validTo: dayOf(x.validTo, "Check the last day of the accreditation"),
      days: wholeOf(x.days, "Check the days of the laboratory", { most: 120 }),
      note: note(x),
    })),
    labsNote: note({ note: r.labsNote }),
    outside: listOf(r.outside, "Choose the material and the test", 60).map((x) => ({
      material: word(x?.material),
      test: word(x?.test),
      shareBp: share(x.shareBp),
      note: note(x),
    })),
    outsideNote: note({ note: r.outsideNote }),
    methods: {
      needed: r.methods?.needed === true,
      client: r.methods?.client === true,
      note: note(r.methods),
    },
    preActivity: { needed: r.preActivity?.needed === true, note: note(r.preActivity) },
    registers: {
      every: wholeOf(r.registers?.every, "Check the number of bills", { most: 12 }) ?? 0,
      quarterly: r.registers?.quarterly === true,
      note: note(r.registers),
    },
    covering: { needed: r.covering?.needed === true, note: note(r.covering) },
    people: listOf(r.people, "Choose a person of the client", 30).map((x) => {
      const person = personOf(g, x?.userId, consultantWitness, "Choose a person of the client");
      check(person, 422, "Choose a person of the client");
      return { userId: person.userId, level: oneOf(x.level, clientLevels, "Choose the designation") };
    }),
  };
  check(!out.notice.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(out.notice.time), 422, "Check the time of the tests");
  check(out.labs.every((l) => l.partnerId), 422, "Choose the laboratory");
  unique(out.labs, (l) => l.partnerId, "This laboratory stands twice");
  unique(out.outside, (x) => x.material + "|" + x.test, "This test stands twice");
  unique(out.people, (x) => x.userId, "This person stands twice");
  unique(
    out.witness,
    (x) => [x.what, [...x.by].sort().join(), x.wbsCode ?? ""].join("|"),
    "This witness rule stands twice",
  );
  return out;
}
// ---------- reading ----------
const version = (g, row) =>
  row && {
    id: row.id,
    version: row.version,
    reference: row.reference,
    revision: row.revision,
    template: row.template,
    source: contractTemplates[row.template]?.source ?? null,
    state: row.state,
    reason: row.reason,
    sentBack: row.sent_back,
    by: nameOf(g.s, row.created_by),
    at: row.created_at,
    approvedBy: nameOf(g.s, row.approved_by),
    inForceOn: row.in_force_on,
    mine: row.created_by === g.actor.userId,
    waitingWith: row.state === "WAITING" ? waitingWith(g, contractRulesType, row.id) : [],
  };
const shownRules = (g, rules) => ({
  ...emptyRules,
  ...rules,
  labs: (rules.labs ?? []).map((l) => ({
    ...l,
    name: partnerName(g.s, l.partnerId),
    word: l.validTo && l.validTo < g.day ? "Accreditation has ended" : accreditations[l.accreditation],
    ended: !!l.validTo && l.validTo < g.day,
  })),
  people: (rules.people ?? []).map((p) => ({ ...p, name: nameOf(g.s, p.userId) })),
});
// The scanned copies of the registers that the contract asks for each quarter: every
// quarter since the rules are in force that has ended, and the one that runs.
function copiesOf(g, rules) {
  if (!rules.registers.quarterly || !rules.from) return [];
  const sent = g.s.all(
      "SELECT * FROM qa_register_copies WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
    ),
    out = [];
  for (let q = quarterOf(rules.from); q <= quarterOf(g.day); q = nextQuarter(q))
    for (const kind of copyKinds) {
      const row = sent.find((x) => x.quarter === q && x.kind === kind);
      out.push({
        quarter: q,
        kind,
        dueOn: quarterEnd(q),
        sentOn: row?.sent_on ?? null,
        word: row ? "Sent" : quarterEnd(q) < g.day ? "Overdue" : "Due",
      });
    }
  return out.reverse().slice(0, 12);
}
function projectRules(g) {
  const now = inForce(g),
    next = open(g),
    rules = rulesOf(g),
    edits = may(g, contractRulesEdit);
  return {
    projectId: g.projectId,
    rules: !now ? null : { ...version(g, now), ...shownRules(g, JSON.parse(now.rules_json)) },
    change: !next ? null : { ...version(g, next), ...shownRules(g, JSON.parse(next.rules_json)) },
    history: g.s
      .all(
        "SELECT * FROM qa_contract_rules WHERE company_id=? AND project_id=? AND state='REPLACED' AND deleted_at IS NULL ORDER BY revision DESC LIMIT 20",
        g.s.c,
        g.projectId,
      )
      .map((r) => version(g, r)),
    copies: copiesOf(g, rules),
    canEdit: edits && !(next && (next.state === "WAITING" || next.created_by !== g.actor.userId)),
    canDecide: next?.state === "WAITING" && next.created_by !== g.actor.userId && waitingWith(g, contractRulesType, next.id).includes(g.actor.name),
    canCopy: edits && rules.registers.quarterly,
    ...(edits && {
      choices: {
        laboratories: laboratoriesOf(g),
        people: holdersOf(g.s, "CONSULTANT", g.projectId).map((p) => ({ id: p.id, name: p.name })),
        wbs: g.s.all(
          "SELECT code,name FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code LIMIT 300",
          g.s.c,
          g.projectId,
        ),
      },
    }),
  };
}
export function getRules(deps, { actor, query: q = {} }) {
  const projects = qaProjects(deps, actor, q.projectId, externalView, contractFlag);
  return {
    projects,
    templates: Object.entries(contractTemplates).map(([key, t]) => ({ key, ...t })),
    rows: projects.map((p) => projectRules(qaScope(deps, actor, p.code, externalView, contractFlag))),
  };
}
// ---------- a change ----------
// body: { projectId, template, rules, reason, version }. Without rules the template is
// taken as it is. version: of the change that came back, or of the rules in force.
export function putRules(deps, { actor, body: b }, key) {
  const g = qaScope(deps, actor, b?.projectId, contractRulesEdit, contractFlag),
    template = b.template ? oneOf(b.template, contractTemplates, "Choose a template") : null,
    reason = textOf(b.reason, "Give the reason in 10 letters or more", { needed: true, most: 500 });
  onlineOnly(b);
  check(reason.length >= 10, 422, "Give the reason in 10 letters or more");
  check(template || b.rules, 422, "Choose a template or enter the rules");
  const rules = rulesFrom(g, b.rules ?? contractTemplates[template].rules);
  return atomic(deps.db, () => {
    const now = inForce(g),
      old = open(g);
    check(old?.state !== "WAITING", 409, "A change of these rules waits for approval already");
    check(!old || old.created_by === actor.userId, 409, "Another person has a change of these rules open");
    const base = old ?? now;
    if (base) sameVersion(base, b, () => projectRules(g));
    else check(!b.version, 409, "Record changed");
    const fields = {
        template: template ?? now?.template ?? null,
        rules_json: JSON.stringify(rules),
        reason,
        state: "WAITING",
        sent_back: null,
      },
      id = g.s.save(
        rulesTable,
        old
          ? fields
          : {
              project_id: g.projectId,
              reference: nextNumber(g, "CQR", key, { byServer: true }),
              revision: (now?.revision ?? -1) + 1,
              ...fields,
            },
        old,
      ),
      row = g.s.find(rulesTable, id);
    sendForApproval(g, { type: contractRulesType, id, number: row.reference }, key);
    return projectRules(g);
  });
}
export function decideRules(deps, { actor, params, body: b }, key) {
  const { row, ...g } = qaRecord(deps, actor, rulesTable, params?.id, externalView, contractFlag);
  onlineOnly(b);
  oneOf(b?.action, { approve: 1, return: 1 }, "Choose Approve or Return");
  sameVersion(row, b, () => projectRules(g));
  act(g, contractRulesType, row.id, { action: b.action, comment: b.comment }, key);
  return projectRules(g);
}
// The open tests of a lot that the contract asks for stay due without a hold.
function markTests(g, rules) {
  for (const x of rules.outside)
    for (const t of g.s.all(
      "SELECT * FROM qa_tests WHERE company_id=? AND project_id=? AND material=? AND (?='ALL' OR line_key=?) AND contract=0 AND state IN ('PLANNED','SAMPLED','SENT') AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      x.material,
      x.test,
      x.test,
    ))
      g.s.save("qa_tests", { contract: 1 }, t);
}
export const rulesResolver = (deps) =>
  qaPaper(deps, {
    type: contractRulesType,
    table: rulesTable,
    scope: (d, actor, projectId) => qaScope(d, actor, projectId, externalView, contractFlag),
    right: externalView,
    flag: contractFlag,
    waiting: "WAITING",
    link: (x) => contractRulesPath + "?id=" + x.doc_id + "&project=" + x.project_id,
    context(actor, projectId) {
      const is = (code) =>
        actor.roles.some((r) => r.code === code && (!r.projectId || r.projectId === projectId));
      // One of the two always looks at it: nobody approves the own rules.
      return { byManager: is("QCMGR"), byLead: is("PM") && !is("QCMGR") };
    },
    approved(g, row) {
      const now = inForce(g);
      if (now) g.s.save(rulesTable, { state: "REPLACED" }, now);
      g.s.save(
        rulesTable,
        {
          state: "IN_FORCE",
          in_force_on: today(g.deps),
          approved_by: g.actor.userId,
          approved_at: instant(g.deps),
        },
        row,
      );
      markTests(g, JSON.parse(row.rules_json));
    },
    returned: (g, row, words) => g.s.save(rulesTable, { state: "RETURNED", sent_back: words }, row),
    send: () => check(false, 409, "Send the rules again on their page"),
  });
// ---------- the copies of the registers ----------
export function sendCopy(deps, { actor, body: b }) {
  const g = qaScope(deps, actor, b?.projectId, contractRulesEdit, contractFlag),
    due = copiesOf(g, rulesOf(g)).find((x) => x.quarter === b.quarter && x.kind === b.kind);
  check(due, 422, "Choose a register of this quarter");
  check(!due.sentOn, 409, "This copy is sent already");
  const fileId = fileOf(g, b.fileId),
    sentOn = dayOf(b.sentOn, "Check the date", { needed: true, latest: g.day });
  return atomic(deps.db, () => {
    const id = g.s.save(copies, {
      project_id: g.projectId,
      quarter: due.quarter,
      kind: due.kind,
      sent_on: sentOn,
      file_id: fileId,
    });
    linkFile(g, copies, id, fileId, "REPORT");
    return projectRules(g);
  });
}
// For a job of the server: the projects that have rules in force.
export const ruledProjects = (deps) =>
  deps.db
    .prepare("SELECT company_id,project_id FROM qa_contract_rules WHERE state='IN_FORCE' AND deleted_at IS NULL")
    .all()
    .map((p) => {
      const actor = { companyId: p.company_id, userId: "scheduler" };
      return { deps, actor, s: store(deps, actor), projectId: p.project_id, day: today(deps) };
    });
export const routes = [
  ["get", "/qa/contract-rules", externalView, getRules],
  ["put", "/qa/contract-rules", contractRulesEdit, putRules],
  ["post", "/qa/contract-rules/:id/decide", externalView, decideRules],
  ["post", "/qa/register-copies", contractRulesEdit, sendCopy, 201],
];
