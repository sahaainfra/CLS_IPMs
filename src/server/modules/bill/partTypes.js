// The billing type of each part of a client contract (ERP-146). Step 11 holds it
// (proj_payment_parts.basis). A change is a paper of its own: the client's agreement is
// attached, the Project Manager and the Project Director approve, and then it is written
// into the terms of Step 11. A part that has a bill keeps its type.
import { homeView } from "../../../shared/bill.js";
import { typeChangeType, typesFlag as flag, typesPath } from "../../../shared/billTypes.js";
import { termsEdit } from "../../../shared/billTerms.js";
import { check, valid } from "../eng/validators.js";
import { dropPaper, paperResolver, sendForApproval } from "../engg/papers.js";
import { setPartBasis, termsWithBasis } from "../proj/partBasis.js";
import { photosShown } from "../qa/testFiles.js";
import { atomic, instant, store } from "../updates/store.js";
import { tell } from "./events.js";
import { partHasBills, partsOf, partWays } from "./billLines.js";
import {
  billProjects,
  billScope,
  clientPaper,
  flagOn,
  linkPaper,
  listOf,
  may,
  nextNumber,
  online,
  recordScope,
  textOf,
} from "./service.js";
import { billingTypes, typeOf, typeOfBasis } from "./types/index.js";
const table = "bill_type_changes",
  parse = JSON.parse;
// The word of a contract: the type of all its parts, or Mixed.
const wordOf = (parts) => {
  const words = [...new Set(parts.map((p) => p.word))];
  return words.length > 1 ? "Mixed" : (words[0] ?? null);
};
const changesOf = (g, contractId) =>
  g.s.all(
    "SELECT * FROM bill_type_changes WHERE company_id=? AND contract_id=? AND deleted_at IS NULL ORDER BY created_at DESC,reference DESC LIMIT 50",
    g.s.c,
    contractId,
  );
const changeView = (g, c) => ({
  id: c.id,
  reference: c.reference,
  state: c.state,
  reason: c.reason,
  sentBack: c.sent_back,
  inForceFrom: c.in_force_from,
  at: c.created_at,
  by: g.s.person(c.created_by)?.name ?? null,
  mine: c.created_by === g.actor.userId,
  file: photosShown(g, [c.file_id])[0] ?? null,
  parts: parse(c.changes_json).map((x) => ({ name: x.name, before: typeOf(x.before)?.label ?? x.before, after: typeOf(x.after)?.label ?? x.after })),
});
// One contract with its parts: the type, what it is paid from, and its changes.
function contractView(g, contract) {
  const ways = partWays(g),
    parts = partsOf(g)
      .sort((a, b) => a.ordinal - b.ordinal)
      .map((p) => {
        const type = typeOfBasis(p.basis),
          master = type?.masterOf(g, p),
          billed = partHasBills(g, p),
          // The stages of a part that is paid another way only plan its progress.
          stages = type?.key === "STAGE" ? null : typeOf("STAGE").masterOf(g, p);
        return {
          id: p.id,
          name: p.name,
          type: type?.key ?? null,
          label: type?.label ?? p.basis,
          word: type?.word ?? p.basis,
          valuePaise: p.amount_paise,
          master: master ? { kind: master.kind, name: master.name, count: master.count } : null,
          planStages: stages?.count || 0,
          billed,
          // The bills so far followed another type than the contract names now.
          billedAs: billed && ways.get(p.id) !== type?.key ? (typeOf(ways.get(p.id))?.label ?? null) : null,
        };
      }),
    changes = changesOf(g, contract.id).map((c) => changeView(g, c)),
    open = changes.some((c) => ["SUBMITTED", "RETURNED"].includes(c.state));
  return {
    id: contract.id,
    contractNo: contract.contract_no,
    client: g.projects[0].client,
    projectId: g.projectId,
    project: g.projects[0].name,
    word: wordOf(parts),
    parts,
    changes,
    docType: typeChangeType,
    can: { change: may(g, termsEdit) && !open && parts.some((p) => !p.billed) },
  };
}
const contractIn = (g) =>
  g.s.one(
    "SELECT * FROM proj_contracts WHERE company_id=? AND project_id=? AND approval='APPROVED' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
const typesShown = (deps, actor) =>
  billingTypes().map((t) => ({
    key: t.key,
    label: t.label,
    flag: t.flag,
    on: flagOn(deps, actor, t.flag),
    version: t.version,
    prompts: t.prompts,
  }));
export function getTypes(deps, { actor, query: q = {} }) {
  const projects = billProjects(deps, actor, q.projectId, homeView, flag),
    contracts = projects.flatMap((p) => {
      const g = billScope(deps, actor, p.code, homeView, flag),
        contract = contractIn(g);
      return contract ? [contractView(g, contract)] : [];
    });
  return { types: typesShown(deps, actor), guide: "docs/erp/BILLING_TYPES.md", contracts };
}
// A contract of another project answers the same as one that is not there.
function contractScope(deps, actor, id, right) {
  const seen = billProjects(deps, actor, null, right, flag),
    row = valid(id) ? store(deps, actor).find("proj_contracts", id) : null;
  check(row && !row.deleted_at && seen.some((p) => p.code === row.project_id), 403, "Client billing access denied");
  check(row.approval === "APPROVED", 422, "Approve the contract first");
  return { g: billScope(deps, actor, row.project_id, right, flag), contract: row };
}
export function getPartTypes(deps, { actor, params }) {
  const { g, contract } = contractScope(deps, actor, params.id, homeView);
  return contractView(g, contract);
}
const billed = "Bills exist on this part; start a new part from the next period";
// What the request asks for, checked against the contract as it stands.
function wanted(g, list) {
  const parts = partsOf(g),
    changes = listOf(list, "Choose the part and its type", 40).map((c) => {
      const part = parts.find((p) => p.id === c?.partId),
        type = typeOf(String(c?.type ?? ""));
      check(part, 422, "Choose a part of this contract");
      check(type && flagOn(g.deps, g.actor, type.flag), 422, "Choose a billing type");
      check(type.basis !== part.basis, 422, "The part has this type already");
      check(!partHasBills(g, part), 422, billed);
      return { partId: part.id, name: part.name, before: typeOfBasis(part.basis)?.key ?? part.basis, after: type.key };
    });
  check(changes.length, 422, "Choose the part and its type");
  check(new Set(changes.map((c) => c.partId)).size === changes.length, 422, "Choose each part once");
  return changes;
}
const asBasis = (changes) => changes.map((c) => ({ name: c.name, basis: typeOf(c.after).basis }));
export function putPartTypes(deps, r, key) {
  const { actor, params, body: b = {} } = r;
  online(b);
  const { g, contract } = contractScope(deps, actor, params.id, termsEdit),
    changes = wanted(g, b.changes),
    reason = textOf(b.reason, "Give a reason", { needed: true, most: 300 });
  check(reason.length >= 5, 422, "Give a reason");
  const fileId = clientPaper(g, b.fileId, "Attach the client's agreement");
  return atomic(deps.db, () => {
    check(
      !changesOf(g, contract.id).some((c) => ["SUBMITTED", "RETURNED"].includes(c.state)),
      409,
      "A change of the billing type waits for approval already",
    );
    // What Step 11 would refuse is said now, and not to the last person who approves.
    termsWithBasis(g, asBasis(changes));
    const reference = nextNumber(g, "BILL_BTC", key),
      id = g.s.save(table, {
        project_id: g.projectId,
        contract_id: contract.id,
        reference,
        changes_json: JSON.stringify(changes),
        reason,
        file_id: fileId,
        state: "SUBMITTED",
      });
    linkPaper(g, table, id, fileId, reference, key);
    sendForApproval(g, { type: typeChangeType, id, number: reference }, key);
    return contractView(g, contract);
  });
}
export const typeChangeResolver = (deps) =>
  paperResolver(deps, {
    type: typeChangeType,
    table,
    right: homeView,
    flag,
    waiting: "SUBMITTED",
    // The maker may drop a change that came back, so that another one can be asked for.
    withdrawReturned: true,
    link: (x) => typesPath + "?" + new URLSearchParams({ project: x.project_id, id: x.doc_id }),
    approved(g, row) {
      const full = billScope(deps, g.actor, g.projectId, homeView, flag),
        changes = parse(row.changes_json),
        parts = partsOf(full);
      for (const c of changes) {
        const part = parts.find((p) => p.id === c.partId);
        check(part && (typeOfBasis(part.basis)?.key ?? part.basis) === c.before, 409, "The part changed after this request");
        check(!partHasBills(full, part), 409, billed);
      }
      const pack = setPartBasis(full, asBasis(changes), row);
      g.s.save(table, { state: "APPROVED", sent_back: null, in_force_from: instant(deps), pack_id: pack }, row);
      tell(full, "part_type.changed", { docId: row.id, docNo: row.reference, parts: changes.map((c) => c.name) });
    },
    returned: (g, row, remark) =>
      g.s.save(table, { state: remark ? "RETURNED" : "WITHDRAWN", sent_back: remark }, row),
    send(_, r, key) {
      const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, termsEdit, flag);
      check(["RETURNED", "WITHDRAWN"].includes(row.state), 409, "Only a change that came back is sent again");
      check(
        !changesOf(g, row.contract_id).some((c) => c.id !== row.id && ["SUBMITTED", "RETURNED"].includes(c.state)),
        409,
        "A change of the billing type waits for approval already",
      );
      g.s.save(table, { state: "SUBMITTED", sent_back: null }, row);
      sendForApproval(g, { type: typeChangeType, id: row.id, number: row.reference }, key);
    },
  });
// The maker drops a change that came back, so that another one can be asked for.
export function dropChange(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, termsEdit, flag);
  check(row.state === "RETURNED" && row.created_by === r.actor.userId, 409, "Only its maker takes back a change that came back");
  return atomic(deps.db, () => {
    dropPaper(g, typeChangeType, row.id, key + "-paper");
    g.s.save(table, { state: "WITHDRAWN" }, row);
    return contractView(g, g.s.find("proj_contracts", row.contract_id));
  });
}
export const routes = [
  ["get", "/bill/types", homeView, getTypes],
  ["get", "/bill/contracts/:id/part-types", homeView, getPartTypes],
  ["put", "/bill/contracts/:id/part-types", termsEdit, putPartTypes],
  ["post", "/bill/part-type-changes/:id/withdraw", termsEdit, dropChange],
];
