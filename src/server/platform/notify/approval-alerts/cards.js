import { departments } from "../../../../shared/approvalAlerts.js";
import { documentOf } from "../../../modules/fin/documents.js";
import { salaryFree } from "../../../modules/fin/salary.js";
import { store } from "../../../modules/updates/store.js";
import { can } from "../../authz/index.js";
import { workflow } from "../../workflow/service.js";
import { aboutPaper } from "./links.js";
// The face of an approval card. The chat keeps only which paper, which alert and
// which cycle; number, party, amount and names are read here for the person who
// looks, with that person's own rights, every time.
//
// Who may see the money of a paper, by the first word of its kind. A kind that is
// not named here shows no amount to anybody.
const moneyRights = {
  PROC: "proc.order.view",
  INV: "inv.ledger.view",
  SHUT: "inv.ledger.view",
  CTR: "ctr.statement.view",
  BILL: "bill.control_tower.view",
  CLIENT: "bill.control_tower.view",
  PROJ: "bill.control_tower.view",
  BUD: "bud.ledger.view",
  PLANT: "plant.fleet.costs",
  RMC: "rmc.cost.view",
  EST: "est.estimate.cost",
  BD: "bd.emd.view",
  TDR: "bd.emd.view",
  TENDER: "est.estimate.cost",
  SITE: "fin.posting.view",
  QA: "qa.ncr.cost.view",
  HSE: "hse.penalty.view",
  HR: "pay.salary.view",
  PAY: "pay.salary.view",
  WAGE: "pay.salary.view",
  FIN_AP_BILL: "fin.ap.view",
  FIN_AP_DIRECT: "fin.ap.view",
  FIN_AP_DEBIT_NOTE: "fin.ap.view",
  FIN_PAYMENT: "fin.payrun.view",
  FIN_PAYMENT_LINE: "fin.payrun.view",
  FIN_CASH_EXCEPTION: "fin.cashpay.view",
  FIN_VOUCHER: "fin.journal.view",
  FIN_GST_ITC: "fin.gst.view",
  FIN_JOURNAL: "fin.posting.view",
  FIN_CENTRE_TRANSFER: "fin.posting.view",
  FIN_GUARANTEE_MONEY: "fin.guarantee.view",
  RECEIPT: "fin.receipt.view",
  PAYMENT: "fin.payment.view",
};
const headOf = (docType) => docType.split(/[_.]/)[0].toUpperCase();
/** May this person see the amount of this kind of paper in this project? */
export function mayPrice(a, docType, projectId) {
  const right = moneyRights[docType] ?? moneyRights[headOf(docType)],
    spec = documentOf(docType),
    at = { projectId: projectId ?? null };
  return (
    !!right &&
    can(a, right, at) &&
    (!spec?.money || can(a, spec.money, at)) &&
    salaryFree(a, spec?.module, projectId ?? null)
  );
}
const ofCompany = (s, projectId) =>
  !s.one(
    "SELECT 1 FROM proj_projects WHERE company_id=? AND code=?",
    s.c,
    projectId ?? "",
  );
/** Reads the rows of the catalogue once for a list of cards. */
export function alertReader(deps, a) {
  const s = store(deps, a),
    flow = workflow(deps),
    events = new Map(
      s
        .all(
          "SELECT * FROM ntf_approval_events WHERE company_id=? AND deleted_at IS NULL",
          s.c,
        )
        .map((e) => [e.doc_type, e]),
    ),
    names = new Map(),
    allowed = new Map();
  const title = (docType) =>
    events.get(docType)?.title ?? documentOf(docType)?.label ?? docType;
  function projectOf(code) {
    if (!names.has(code))
      names.set(
        code,
        s.one(
          "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
          s.c,
          code ?? "",
        )?.name ?? null,
      );
    return names.get(code);
  }
  /** The paper, or null to a person who may not open it. */
  function open(instanceId) {
    if (!allowed.has(instanceId)) {
      const d = s.find("wf_instances", instanceId);
      let yes = false;
      try {
        yes = !!d && flow.canRead(a, d) === true;
      } catch (e) {
        if (![403, 404, 409].includes(e.status)) throw e;
      }
      allowed.set(instanceId, yes ? d : null);
    }
    return allowed.get(instanceId);
  }
  /** What everybody of the group may read: the kind of paper, and the project to a
   * person who has a place in it. */
  function closed(p) {
    const mine =
      ofCompany(s, p.project_id) ||
      can(a, "ui.home.view", { projectId: p.project_id });
    return {
      id: p.id,
      act: p.act,
      noAccess: true,
      title: title(p.doc_type),
      project: mine ? projectOf(p.project_id) : null,
    };
  }
  function face(p) {
    const d = open(p.instance_id);
    if (!d) return closed(p);
    const spec = documentOf(p.doc_type),
      paper = spec && s.find(spec.table, p.doc_id),
      levels = s.all(
        "SELECT actor_name name,role,created_at at FROM wf_history WHERE company_id=? AND instance_id=? AND cycle=? AND action='approve' ORDER BY ordinal,created_at",
        s.c,
        p.instance_id,
        p.cycle,
      ),
      last = s.one(
        "SELECT name,designation FROM iam_users WHERE company_id=? AND id=?",
        s.c,
        p.acted_by,
      ),
      priced = mayPrice(a, p.doc_type, p.project_id);
    return {
      id: p.id,
      act: p.act,
      noAccess: false,
      docType: p.doc_type,
      docId: p.doc_id,
      docNo: d.doc_no,
      cycle: p.cycle,
      title: title(p.doc_type),
      project: projectOf(p.project_id),
      party: (paper && spec.party?.(s, paper)) || null,
      about: aboutPaper(s, p.doc_type, p.doc_id),
      amountPaise:
        p.amount_paise && p.show_amount && priced ? p.amount_paise : null,
      // The word "No amount" stands where a figure is kept back.
      hidesAmount: !!p.amount_paise && !(p.show_amount && priced),
      levels: levels.map((l) => l.name),
      finalBy: last
        ? { name: last.name, designation: last.designation ?? null }
        : { name: levels.at(-1)?.name ?? "", designation: null },
      at: p.acted_at,
      ...terms(s, p),
      // The paper was opened again, or taken back, after this approval.
      now:
        p.act !== "REJECTED" && (d.status !== "APPROVED" || d.cycle !== p.cycle)
          ? d.status
          : null,
    };
  }
  return { s, flow, events, title, projectOf, open, face };
}
/** The conditions of an approval and the lines that were held back. */
export function terms(s, p) {
  return {
    conditions: s
      .all(
        "SELECT c.body,c.due,u.name owner FROM wf_conditions c LEFT JOIN iam_users u ON u.id=c.owner_id WHERE c.company_id=? AND c.instance_id=? AND c.cycle=? AND c.deleted_at IS NULL ORDER BY c.created_at,c.id",
        s.c,
        p.instance_id,
        p.cycle,
      )
      .map((c) => ({ text: c.body, due: c.due, owner: c.owner })),
    held: s
      .all(
        "SELECT lines FROM wf_held_drafts WHERE company_id=? AND instance_id=? AND cycle=? AND deleted_at IS NULL ORDER BY created_at,id",
        s.c,
        p.instance_id,
        p.cycle,
      )
      .flatMap((h) => JSON.parse(h.lines))
      .map((l) => String(l.description ?? l.name ?? l.item ?? l.label ?? l.id)),
  };
}
const holds = (a, codes, projectId) =>
  a.roles.some(
    (r) =>
      codes.includes(r.code) &&
      (projectId === undefined || !r.projectId || r.projectId === projectId),
  );
/** The head of a group: the Project Manager, or the head of the department. */
export const headsGroup = (a, c) =>
  c.kind === "PROJECT"
    ? holds(a, ["PM"], c.project_id)
    : c.kind === "DEPARTMENT" && holds(a, departments[c.department].heads);
/** Is this alert kept from the person by the person's own choice? An amount that
 * the person may not see never decides, because the answer would tell it. */
export function isMuted(a, mute, p, c, event, headsKeep) {
  if (!mute || mute.mode === "ON") return false;
  if (headsKeep && event?.sensitivity === "CONFIDENTIAL" && headsGroup(a, c))
    return false;
  if (mute.mode === "OFF") return true;
  return (
    !!p.amount_paise &&
    !!p.show_amount &&
    p.amount_paise < mute.below_paise &&
    mayPrice(a, p.doc_type, p.project_id)
  );
}
/** One line for the notification of a phone. Papers on a person and papers of the
 * owners carry no amount there, whoever reads. */
export function shortLine(deps, a, p) {
  const r = alertReader(deps, a),
    f = r.face(p);
  if (f.noAccess) return null;
  return {
    act: f.act,
    title: f.title,
    docNo: f.docNo,
    project: f.project,
    amountPaise:
      r.events.get(p.doc_type)?.sensitivity === "NORMAL" ? f.amountPaise : null,
    finalBy: f.finalBy,
    at: f.at,
  };
}
