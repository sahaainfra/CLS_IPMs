// The method statement of an activity: how it is done, with its checklists, machines,
// makes, people, tests and safety. It counts for the steps of one ITP. The Quality
// Manager approves it, and the Engineer-in-Charge where the contract asks for it: in the
// portal, or on paper with the signed page. Without it no request for inspection goes out.
import { consultantWitness, contractFlag, itpCreate, itpView, portalFlag } from "../../../shared/qa.js";
import { clientLevels, methodLists, methodParts, methodStates, methodsPath, methodType } from "../../../shared/qaContract.js";
import { lotApprove } from "../../../shared/qaTests.js";
import { check } from "../eng/validators.js";
import { listOf, textOf } from "../engg/service.js";
import { may, nameOf, sameVersion, wbsOf } from "../site/service.js";
import { atomic, instant, store } from "../updates/store.js";
import { atPart, rulesOf } from "./contractRules.js";
import { checkSafety, safetyClause, safetyForm, safetyOf } from "../hse/methodSafety.js";
import { act, qaPaper, sendForApproval, waitingWith } from "./papers.js";
import { momentOf, nextNumber, oneOf, onlineOnly, qaProjects, qaRecord, qaScope } from "./service.js";
import { fileOf, filesOf, linkFile } from "./testFiles.js";
import { levelOf } from "./witness.js";
export const methods = "qa_method_statements";
// ---------- what it stops ----------
// Why no request may go out for this point, or null.
export function methodStop(g, point) {
  const { methods: rule } = rulesOf(g);
  if (!rule.needed) return null;
  const itp = g.s.find("qa_itps", point.itp_id),
    rows = g.s
      .all(
        "SELECT title,wbs_code,state FROM qa_method_statements WHERE company_id=? AND project_id=? AND itp_reference=? AND state<>'REPLACED' AND deleted_at IS NULL ORDER BY reference,revision DESC",
        g.s.c,
        g.projectId,
        itp.reference,
      )
      .filter((m) => atPart(m.wbs_code, point.wbs_code));
  if (rows.some((m) => m.state === "APPROVED")) return null;
  return `Method statement for ${rows[0]?.title ?? itp.title} is not approved by the ${rule.client ? "EIC" : "Quality Manager"}`;
}
// ---------- reading ----------
const view = (g, m) => ({
  id: m.id,
  version: m.version,
  projectId: m.project_id,
  reference: m.reference,
  revision: m.revision,
  title: m.title,
  itpReference: m.itp_reference,
  wbsCode: m.wbs_code,
  state: m.state,
  stateWord: methodStates[m.state],
  by: nameOf(g.s, m.maker_id),
  sentBack: m.sent_back,
  approvedBy: nameOf(g.s, m.approved_by),
  approvedAt: m.approved_at,
  waitingWith: m.state === "SUBMITTED" ? waitingWith(g, methodType, m.id) : [],
  client: m.client_at
    ? {
        approved: m.client_state === "APPROVED",
        person: m.client_person,
        level: clientLevels[m.client_level] ?? null,
        at: m.client_at,
        note: m.client_note,
      }
    : null,
});
const bodyOf = (g, m) => {
  const body = JSON.parse(m.body_json);
  return {
    ...body,
    lists: Object.fromEntries(
      Object.keys(methodLists).map((k) => [k, (body.lists?.[k] ?? []).map((ref) => listFor(g, ref)).filter(Boolean)]),
    ),
  };
};
const listFor = (g, reference) => {
  const c = g.s.one(
    "SELECT reference,title,lines_json FROM qa_checklists WHERE company_id=? AND reference=? AND (project_id=? OR project_id IS NULL) AND state='APPROVED' AND deleted_at IS NULL ORDER BY project_id IS NULL LIMIT 1",
    g.s.c,
    reference,
    g.projectId,
  );
  return c && { reference: c.reference, title: c.title, lines: JSON.parse(c.lines_json).filter((l) => l.on !== false).map((l) => l.text) };
};
const page = (g, m) => {
  const own = m.maker_id === g.actor.userId && may(g, itpCreate);
  return {
    ...view(g, m),
    body: bodyOf(g, m),
    safety: JSON.parse(m.safety_json ?? "null"),
    ...filesOf(g, methods, m.id, m.client_file_id, "clientPage"),
    canEdit: own && m.state === "DRAFT",
    canDecide: m.state === "SUBMITTED" && waitingWith(g, methodType, m.id).includes(g.actor.name),
    canRecordClient: m.state === "WITH_CLIENT" && may(g, lotApprove),
    canRevise: m.state === "APPROVED" && may(g, itpCreate),
  };
};
export function listMethods(deps, { actor, query: q = {} }) {
  const projects = qaProjects(deps, actor, q.projectId, itpView, contractFlag);
  return {
    projects: projects.map((p) => {
      const g = qaScope(deps, actor, p.code, itpView, contractFlag),
        { methods: rule } = rulesOf(g),
        makes = may(g, itpCreate);
      return {
        ...p,
        rule,
        canMake: makes,
        ...(makes && {
          safety: safetyForm(g),
          safetyAsked: rule.client && !!safetyClause(g),
          itps: g.s
            .all("SELECT reference,title FROM qa_itps WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY reference", g.s.c, p.code)
            .map((x) => ({ ...x })),
          checklists: g.s
            .all("SELECT reference,title FROM qa_checklists WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY reference", g.s.c, p.code)
            .map((x) => ({ ...x })),
        }),
      };
    }),
    rows: projects.flatMap((p) => {
      const g = qaScope(deps, actor, p.code, itpView, contractFlag);
      return g.s
        .all(
          "SELECT * FROM qa_method_statements WHERE company_id=? AND project_id=? AND state<>'REPLACED' AND deleted_at IS NULL ORDER BY reference DESC,revision DESC LIMIT 200",
          g.s.c,
          p.code,
        )
        .map((m) => view(g, m));
    }),
  };
}
export function getMethod(deps, { actor, params }) {
  const { row, ...g } = qaRecord(deps, actor, methods, params?.id, itpView, contractFlag);
  return page(g, row);
}
// ---------- writing ----------
function fieldsOf(g, b, old = null) {
  const itp = g.s.one(
      "SELECT reference FROM qa_itps WHERE company_id=? AND project_id=? AND reference=? AND state='APPROVED' AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      String(b.itpReference ?? ""),
    ),
    lists = Object.fromEntries(
      Object.keys(methodLists).map((k) => {
        const refs = listOf(b.body?.lists?.[k], "Choose a checklist of this project", 20).map(String);
        check(refs.every((r) => listFor(g, r)), 422, "Choose a checklist of this project");
        return [k, [...new Set(refs)]];
      }),
    );
  check(itp, 422, "Choose the inspection and test plan");
  return {
    title: textOf(b.title, "Write the activity", { needed: true, most: 120 }),
    itp_reference: itp.reference,
    wbs_code: wbsOf(g, b.wbsCode),
    body_json: JSON.stringify({
      ...Object.fromEntries(
        Object.keys(methodParts).map((k) => [k, textOf(b.body?.[k], "The text is too long", { most: 5000 })]),
      ),
      lists,
    }),
    // A call that does not speak of safety leaves what is there.
    safety_json: b.safety === undefined ? (old?.safety_json ?? null) : safetyOf(g, b.safety),
  };
}
export function saveMethod(deps, { actor, params, body: b }, key) {
  if (params?.id) {
    const { row, ...g } = qaRecord(deps, actor, methods, params.id, itpCreate, contractFlag);
    sameVersion(row, b, () => page(g, row));
    check(row.maker_id === actor.userId, 403, "Only the maker can do this");
    check(row.state === "DRAFT", 409, "Only a draft can be changed");
    return atomic(deps.db, () => {
      g.s.save(methods, fieldsOf(g, b, row), row);
      return page(g, g.s.find(methods, row.id));
    });
  }
  const g = qaScope(deps, actor, b?.projectId, itpCreate, contractFlag);
  return atomic(deps.db, () => {
    const old = b.revisionOfId ? g.s.find(methods, String(b.revisionOfId)) : null;
    check(!b.revisionOfId || (old?.project_id === g.projectId && old.state === "APPROVED"), 409, "Only an approved method statement gets a revision");
    check(
      !old ||
        !g.s.one(
          "SELECT 1 FROM qa_method_statements WHERE company_id=? AND reference=? AND revision>? AND deleted_at IS NULL",
          g.s.c,
          old.reference,
          old.revision,
        ),
      409,
      "A revision of this method statement is open already",
    );
    const id = g.s.save(methods, {
      project_id: g.projectId,
      reference: old?.reference ?? nextNumber(g, "MS", key),
      revision: old ? old.revision + 1 : 0,
      maker_id: actor.userId,
      ...fieldsOf(g, b, old),
    });
    return page(g, g.s.find(methods, id));
  });
}
// Only where the statement goes on to the client does the clause of the contract count.
const safeToSend = (g, row) => (row.safety_json || rulesOf(g).methods.client) && checkSafety(g, row);
export function sendMethod(deps, { actor, params, body: b }, key) {
  const { row, ...g } = qaRecord(deps, actor, methods, params?.id, itpCreate, contractFlag);
  onlineOnly(b);
  check(row.maker_id === actor.userId, 403, "Only the maker can do this");
  check(row.state === "DRAFT", 409, "Only a draft can be sent");
  const body = JSON.parse(row.body_json),
    empty = Object.keys(methodParts).find((k) => !body[k]);
  check(!empty, 422, "Fill in every part first: " + methodParts[empty]);
  safeToSend(g, row);
  return atomic(deps.db, () => {
    g.s.save(methods, { state: "SUBMITTED", sent_back: null }, row);
    sendForApproval(g, { type: methodType, id: row.id, number: row.reference }, key);
    return page(g, g.s.find(methods, row.id));
  });
}
export function decideMethod(deps, { actor, params, body: b }, key) {
  const { row, ...g } = qaRecord(deps, actor, methods, params?.id, itpView, contractFlag);
  onlineOnly(b);
  oneOf(b?.action, { approve: 1, return: 1 }, "Choose Approve or Return");
  sameVersion(row, b, () => page(g, row));
  act(g, methodType, row.id, { action: b.action, comment: b.comment }, key);
  return page(g, g.s.find(methods, row.id));
}
// From this moment the work may start, and the revision before it ends.
function inForce(g, row, fields = {}) {
  const before = g.s.one(
    "SELECT * FROM qa_method_statements WHERE company_id=? AND reference=? AND state='APPROVED' AND id<>? AND deleted_at IS NULL",
    g.s.c,
    row.reference,
    row.id,
  );
  if (before) g.s.save(methods, { state: "REPLACED" }, before);
  g.s.save(methods, { ...fields, state: "APPROVED" }, row);
}
export const methodResolver = (deps) =>
  qaPaper(deps, {
    type: methodType,
    table: methods,
    scope: (d, actor, projectId) => qaScope(d, actor, projectId, itpView, contractFlag),
    right: itpView,
    flag: contractFlag,
    waiting: "SUBMITTED",
    link: (x) => methodsPath + "?id=" + x.doc_id + "&project=" + x.project_id,
    context: (actor, projectId, id) => ({
      byManager: may({ actor, projectId }, lotApprove),
      safety: !!store(deps, actor).find(methods, id)?.safety_json,
    }),
    // The clause may be entered while the statement is on its way.
    before: (g, row, { action }) => action === "approve" && safeToSend(g, row),
    approved(g, row) {
      const ours = { approved_by: g.actor.userId, approved_at: instant(g.deps) };
      if (rulesOf(g).methods.client)
        g.s.save(methods, { ...ours, state: "WITH_CLIENT", client_state: "WAITING" }, row);
      else inForce(g, row, ours);
    },
    returned: (g, row, words) => g.s.save(methods, { state: "DRAFT", sent_back: words }, row),
    send: sendMethod,
  });
// ---------- the word of the client ----------
// Approved: the work may start. Sent back: this revision ends with the words of the
// client, and its maker goes on with the next one, which needs our approval again.
function clientSaid(g, row, { ok, note, ...who }) {
  const fields = {
    client_state: ok ? "APPROVED" : "RETURNED",
    client_note: textOf(note, "Write what has to change, in 10 letters or more", { needed: !ok, most: 500 }),
    ...who,
  };
  check(ok || fields.client_note.length >= 10, 422, "Write what has to change, in 10 letters or more");
  if (ok) inForce(g, row, fields);
  else {
    g.s.save(methods, { ...fields, state: "REPLACED" }, row);
    g.s.save(methods, {
      project_id: row.project_id,
      reference: row.reference,
      revision: row.revision + 1,
      maker_id: row.maker_id,
      title: row.title,
      itp_reference: row.itp_reference,
      wbs_code: row.wbs_code,
      body_json: row.body_json,
      safety_json: row.safety_json,
      sent_back: fields.client_note,
    });
  }
}
const waits = (row, b) => {
  onlineOnly(b);
  check(typeof b?.ok === "boolean", 422, "Choose Approve or Send back");
  check(row.state === "WITH_CLIENT", 409, "This method statement is not with the client");
};
export function recordClient(deps, { actor, params, body: b }) {
  const { row, ...g } = qaRecord(deps, actor, methods, params?.id, lotApprove, contractFlag);
  sameVersion(row, b ?? {}, () => page(g, row));
  waits(row, b);
  const file = fileOf(g, b.fileId),
    at = momentOf(b.at, "Check the date and the time");
  check(at <= instant(deps) && at >= row.approved_at.slice(0, 10), 422, "Check the date and the time");
  return atomic(deps.db, () => {
    clientSaid(g, row, {
      ok: b.ok,
      note: b.note,
      client_by: actor.userId,
      client_person: textOf(b.person, "Write the name", { needed: true, most: 100 }),
      client_level: oneOf(b.level, clientLevels, "Choose the designation"),
      client_at: at,
      client_file_id: file,
    });
    linkFile(g, methods, row.id, file, "CERTIFICATE");
    return page(g, g.s.find(methods, row.id));
  });
}
// Only these fields leave for the client.
const forClient = (g, m) => ({
  id: m.id,
  version: m.version,
  projectId: m.project_id,
  reference: m.reference,
  revision: m.revision,
  title: m.title,
  state: m.state,
  stateWord: methodStates[m.state],
  body: bodyOf(g, m),
  safety: JSON.parse(m.safety_json ?? "null"),
  client: view(g, m).client,
  canDecide: m.state === "WITH_CLIENT" && !!levelOf(g),
});
export function listClientMethods(deps, { actor, query: q = {} }) {
  const projects = qaProjects(deps, actor, q.projectId, consultantWitness, portalFlag),
    s = store(deps, actor);
  return {
    projects,
    rows: projects.flatMap((p) => {
      const g = { ...qaScope(deps, actor, p.code, consultantWitness, contractFlag), s };
      return s
        .all(
          "SELECT * FROM qa_method_statements WHERE company_id=? AND project_id=? AND (state='WITH_CLIENT' OR (state='APPROVED' AND client_at IS NOT NULL)) AND deleted_at IS NULL ORDER BY state<>'WITH_CLIENT',reference LIMIT 100",
          s.c,
          p.code,
        )
        .map((m) => forClient(g, m));
    }),
  };
}
export function decideClientMethod(deps, { actor, params, body: b }) {
  const { row, ...g } = qaRecord(deps, actor, methods, params?.id, consultantWitness, contractFlag),
    level = levelOf(g);
  check(["WITH_CLIENT", "APPROVED"].includes(row.state), 404, "Record not found");
  check(level, 403, "Your designation is not in the contract rules of this project");
  sameVersion(row, b ?? {}, () => forClient(g, row));
  waits(row, b);
  return atomic(deps.db, () => {
    clientSaid(g, row, {
      ok: b.ok,
      note: b.note,
      client_by: actor.userId,
      client_person: actor.name,
      client_level: level,
      client_at: instant(deps),
    });
    return forClient(g, g.s.find(methods, row.id));
  });
}
export const routes = [
  ["get", "/qa/method-statements", itpView, listMethods],
  ["get", "/qa/method-statements/:id", itpView, getMethod],
  ["post", "/qa/method-statements", itpCreate, saveMethod, 201],
  ["put", "/qa/method-statements/:id", itpCreate, saveMethod],
  ["post", "/qa/method-statements/:id/send", itpCreate, sendMethod],
  ["post", "/qa/method-statements/:id/decide", itpView, decideMethod],
  ["post", "/qa/method-statements/:id/client", lotApprove, recordClient],
  ["get", "/portal/qa/method-statements", consultantWitness, listClientMethods],
  ["post", "/portal/qa/method-statements/:id/decide", consultantWitness, decideClientMethod],
];
