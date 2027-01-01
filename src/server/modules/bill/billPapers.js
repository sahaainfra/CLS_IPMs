// What goes with a bill (ERP-134): the registers, the covering letter and the evidence of
// an own line of the checklist. And the lines of the checklist of a contract: the Billing
// Manager proposes to switch one off or to add one, the Project Manager approves, and the
// next bill follows it.
import {
  billCheck,
  billFlag as flag,
  billPrepare,
  billsPath,
  homeView,
} from "../../../shared/bill.js";
import {
  billPapers,
  changeActions,
  checkLine,
  checkLines,
  checklistType,
  lineOwners,
} from "../../../shared/billRa.js";
import { check } from "../eng/validators.js";
import { paperResolver, sendForApproval } from "../engg/papers.js";
import { photosShown } from "../qa/testFiles.js";
import { atomic, instant } from "../updates/store.js";
import { changesFor, checklist, papersOf } from "./checklist.js";
import { contractRules } from "./options.js";
import { billScope, clientPaper, linkPaper, may, nextNumber, online, recordScope, textOf } from "./service.js";
const table = "bill_papers",
  changes = "bill_checklist_changes";
// One paper of a kind for a bill. A newer one takes the place of the one before.
export function keepPaper(g, bill, { kind, lineKey = "", fileId, number, note }, key) {
  const old = papersOf(g, bill.id).find((p) => p.kind === kind && p.line_key === lineKey),
    file = fileId ? clientPaper(g, fileId, "Attach the paper") : null,
    words = textOf(note, "The note is too long", { most: 300 });
  check(file || (kind === "LINE" && words), 422, kind === "LINE" ? "Say what proves this line, or attach it" : "Attach the paper");
  if (old) g.s.save(table, { deleted_at: instant(g.deps) }, old);
  const id = g.s.save(table, {
    project_id: g.projectId,
    bill_id: bill.id,
    kind,
    line_key: lineKey,
    number: textOf(number, "Check the number", { most: 80 }),
    note: words,
    file_id: file,
  });
  if (file) linkPaper(g, table, id, file, bill.reference, key);
  return id;
}
// The same file with the next revision of its bill.
export function copyPaper(g, p, billId) {
  const id = g.s.save(table, {
    project_id: g.projectId,
    bill_id: billId,
    kind: p.kind,
    line_key: p.line_key,
    number: p.number,
    note: p.note,
    file_id: p.file_id,
  });
  if (p.file_id) linkPaper(g, table, id, p.file_id, null, "bill-paper-" + id);
}
export const papersShown = (g, billId) => {
  const list = papersOf(g, billId);
  return list.map((p) => ({
    id: p.id,
    version: p.version,
    kind: p.kind,
    lineKey: p.line_key || null,
    number: p.number,
    note: p.note,
    by: g.s.person(p.created_by)?.name ?? null,
    at: p.created_at,
    file: p.file_id ? (photosShown(g, [p.file_id])[0] ?? null) : null,
  }));
};
// The registers while the bill is a draft, the covering letter until it is sent.
export function attachPaper(deps, r, key) {
  const { actor, body: b = {} } = r,
    { row: bill, ...g } = recordScope(deps, actor, "bill_bills", r.params.id, billPrepare, flag),
    kind = String(b.kind ?? "");
  check(Object.hasOwn(billPapers, kind), 422, "Choose the paper");
  check(
    bill.source === "ERP" && (bill.state === "DRAFT" || (kind === "COVERING_LETTER" && ["IN_APPROVAL", "APPROVED"].includes(bill.state))),
    409,
    "A bill that was sent does not change",
  );
  if (kind === "LINE")
    check(
      checklist(g, contractRules(g), bill).some((l) => l.own && l.key === b.lineKey),
      422,
      "Choose a line of the checklist",
    );
  return atomic(deps.db, () => {
    keepPaper(g, bill, { ...b, kind, lineKey: kind === "LINE" ? b.lineKey : "" }, key);
    return { id: bill.id, papers: papersShown(g, bill.id) };
  });
}
export function removePaper(deps, r) {
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, billPrepare, flag),
    bill = g.s.find("bill_bills", row.bill_id);
  check(bill.state === "DRAFT", 409, "A bill that was sent does not change");
  check(r.body?.version === row.version, 409, "Record changed");
  return atomic(deps.db, () => {
    g.s.save(table, { deleted_at: instant(deps) }, row);
    return { id: bill.id, papers: papersShown(g, bill.id) };
  });
}
// ---------- the lines of the checklist of a contract ----------
export function proposeChange(deps, r, key) {
  const { actor, body: b = {} } = r;
  online(b);
  const g = billScope(deps, actor, b.projectId, billCheck, flag),
    { contract, opt } = contractRules(g),
    { off, own } = changesFor(g, contract.id),
    add = b.action === "ADD",
    line = add ? null : (checkLine(b.lineKey) ?? own.get(b.lineKey));
  check(opt("checklist_custom"), 409, "Own checklist lines are switched off for this contract");
  check(Object.hasOwn(changeActions, b.action ?? ""), 422, "Choose the change");
  check(add || line, 422, "Choose a line of the checklist");
  check(add || !line.locked, 422, "A locked line stays");
  check(
    {
      ADD: true,
      REMOVE: own.has(b.lineKey),
      OFF: !own.has(b.lineKey) && !off.has(b.lineKey),
      ON: off.has(b.lineKey),
    }[b.action],
    409,
    "The line is that way already",
  );
  check(!add || Object.hasOwn(lineOwners, b.owner ?? "QS"), 422, "Choose who answers for the line");
  const label = add ? textOf(b.label, "Name the line", { needed: true, most: 120 }) : null,
    reason = textOf(b.reason, "Give a reason", { needed: true, most: 300 });
  check(
    !add || ![...own.values()].some((c) => c.label.toLowerCase() === label.toLowerCase()),
    409,
    "This line is there already",
  );
  return atomic(deps.db, () => {
    const reference = nextNumber(g, "BILL_BCL", key);
    check(
      add ||
        !g.s.one(
          "SELECT 1 FROM bill_checklist_changes WHERE company_id=? AND contract_id=? AND line_key=? AND state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL",
          g.s.c,
          contract.id,
          b.lineKey,
        ),
      409,
      "A change of this line waits for approval already",
    );
    const id = g.s.save(changes, {
      project_id: g.projectId,
      contract_id: contract.id,
      reference,
      line_key: add ? "OWN-" + reference : b.lineKey,
      label,
      owner_role: add ? (b.owner ?? "QS") : null,
      action: b.action,
      reason,
      state: "SUBMITTED",
    });
    sendForApproval(g, { type: checklistType, id, number: reference }, key);
    return { id, reference, state: "SUBMITTED" };
  });
}
// The maker drops a change that came back, so that another one can be proposed.
export function withdrawChange(deps, r) {
  const { row, ...g } = recordScope(deps, r.actor, changes, r.params.id, billCheck, flag);
  check(row.state === "RETURNED" && row.created_by === r.actor.userId, 409, "Only its maker takes back a change that came back");
  check(r.body?.version === row.version, 409, "Record changed");
  g.s.save(changes, { state: "WITHDRAWN" }, row);
  return { id: row.id, state: "WITHDRAWN" };
}
export const checklistResolver = (deps) =>
  paperResolver(deps, {
    type: checklistType,
    table: changes,
    right: homeView,
    flag,
    waiting: "SUBMITTED",
    link(x) {
      return billsPath + "?" + new URLSearchParams({ project: x.project_id, q: "checklist" });
    },
    approved: (g, row) =>
      g.s.save(changes, { state: "APPROVED", sent_back: null, in_force_from: instant(g.deps) }, row),
    returned: (g, row, remark) =>
      g.s.save(changes, { state: remark ? "RETURNED" : "WITHDRAWN", sent_back: remark }, row),
    send(_, r, key) {
      const { row, ...g } = recordScope(deps, r.actor, changes, r.params.id, billCheck, flag);
      check(row.state === "RETURNED", 409, "Only a change that came back is sent again");
      g.s.save(changes, { state: "SUBMITTED", sent_back: null }, row);
      sendForApproval(g, { type: checklistType, id: row.id, number: row.reference }, key);
    },
  });
export function getLines(deps, { actor, query: q = {} }) {
  const g = billScope(deps, actor, q.projectId, homeView, flag),
    { contract, opt } = contractRules(g),
    { off, own } = changesFor(g, contract.id);
  return {
    projectId: g.projectId,
    contractNo: contract.contract_no,
    on: opt("checklist_custom") === true,
    lines: [
      ...checkLines.map((l) => ({ key: l.key, label: l.label, owner: l.owner, locked: !!l.locked, off: off.has(l.key) })),
      ...[...own.values()].map((c) => ({ key: c.line_key, label: c.label, owner: c.owner_role, own: true, locked: false, off: false })),
    ],
    changes: g.s
      .all(
        "SELECT * FROM bill_checklist_changes WHERE company_id=? AND contract_id=? AND deleted_at IS NULL ORDER BY created_at DESC,reference DESC LIMIT 50",
        g.s.c,
        contract.id,
      )
      .map((c) => ({
        id: c.id,
        version: c.version,
        reference: c.reference,
        lineKey: c.line_key,
        label: c.label ?? checkLine(c.line_key)?.label ?? own.get(c.line_key)?.label ?? c.line_key,
        action: c.action,
        reason: c.reason,
        state: c.state,
        sentBack: c.sent_back,
        inForceFrom: c.in_force_from,
        by: g.s.person(c.created_by)?.name ?? null,
        mine: c.created_by === actor.userId,
      })),
    docType: checklistType,
    can: { propose: opt("checklist_custom") === true && may(g, billCheck) },
  };
}
export const routes = [
  ["get", "/bill/checklist-lines", homeView, getLines],
  ["post", "/bill/checklist-changes", billCheck, proposeChange, 201],
  ["post", "/bill/checklist-changes/:id/withdraw", billCheck, withdrawChange],
  ["post", "/bill/client-bills/:id/papers", billPrepare, attachPaper, 201],
  ["post", "/bill/bill-papers/:id/remove", billPrepare, removePaper],
];
