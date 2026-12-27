import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { emit } from "../../platform/events/index.js";
import { check, valid } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { store, instant } from "../updates/store.js";
import {
  chooseProject,
  ctrScope,
  nextNumber,
  chainContext,
} from "./service.js";
import { role } from "./financeLedger.js";
import {
  accounts,
  lines,
  view,
  make,
  flag,
  materialScope,
  period,
  issueRows,
} from "./materialIssues.js";
import { account, terms, noDues } from "./materialLedger.js";
import { materialType as type } from "../../../shared/subcontracts.js";
const docKey = (id) => ({ docId: id, docType: type });
const instance = (g) =>
  g.s.one(
    "SELECT id FROM wf_instances WHERE company_id=? AND doc_id=? AND doc_type=? AND deleted_at IS NULL",
    g.s.c,
    g.doc.id,
    type,
  );
const read = (d, r, right = view) =>
  materialScope(d, r.actor, r.params.id, right, true);
const saved = (g) =>
  g.s.all(
    "SELECT * FROM ctr_material_account_lines WHERE account_id=? AND deleted_at IS NULL ORDER BY free_issue_id",
    g.doc.id,
  );
const dates = (g) => ({ from: g.doc.period_from, to: g.doc.period_to });
const owns = (g) =>
  g.doc.created_by === g.s.me && can(g.actor, make, { projectId: g.projectId });
const header = (doc) => ({
  id: doc.id,
  reference: doc.reference,
  state: doc.state,
  from: doc.period_from,
  to: doc.period_to,
  amount: doc.recovery_paise,
  approved: doc.approved_on,
  version: doc.version,
  final: !!doc.final,
  remark: doc.remark || "",
});
export function register(d, r) {
  const { projects, project } = chooseProject(
      d,
      r.actor,
      r.query.projectId,
      view,
    ),
    g = ctrScope(d, r.actor, project, view, flag),
    { s } = g;
  const orders = s
    .all(
      "SELECT id,reference,subcontractor_id firmId,state FROM ctr_work_orders WHERE company_id=? AND project_id=? AND state IN ('APPROVED','ISSUED','CLOSED') AND deleted_at IS NULL ORDER BY reference",
      s.c,
      project,
    )
    .map((o) => {
      const f = s.find("ctr_subcontractors", o.firmId);
      return {
        ...o,
        partnerId: f.partner_id,
        firm: s.find("mdm_catalog", f.partner_id).name,
        items: terms({ ...g, o }).map((x) => ({ id: x.item_id, name: x.name })),
      };
    });
  const offset = Number(r.query.offset ?? 0);
  check(Number.isSafeInteger(offset) && offset >= 0, 422, "Check the page");
  const total = s.one(
    "SELECT count(*) n FROM ctr_material_accounts WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    s.c,
    project,
  ).n;
  const rows = s
    .all(
      "SELECT * FROM ctr_material_accounts WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY reference DESC LIMIT 50 OFFSET ?",
      s.c,
      project,
      offset,
    )
    .map((x) => ({
      ...header(x),
      order: orders.find((o) => o.id === x.work_order_id),
    }));
  return {
    project,
    projects,
    orders,
    offset,
    total,
    rows,
    canCreate: can(r.actor, make, { projectId: project }),
  };
}
export function live(d, r) {
  const g = materialScope(d, r.actor, r.params.id);
  return { ...account(g, r.query), noDues: noDues(g), canAsk: role(g, "SE") };
}
export function detail(g) {
  const { s, doc, o } = g;
  const rows = saved(g)
    .map((l) => JSON.parse(l.snapshot || "null"))
    .filter(Boolean);
  const issues = issueRows(g, dates(g)).filter((x) =>
    rows.some((l) => l.itemId === x.itemId),
  );
  return {
    ...header(doc),
    order: o.reference,
    workOrderId: o.id,
    firm: g.firm.name,
    projectId: g.projectId,
    rows,
    issues,
    canEdit: owns(g) && doc.state === "DRAFT",
    canSee: role(g, "SE") && doc.state === "DRAFT",
    protocol: instance(g)
      ? workflow(g.deps).protocol(g.actor, docKey(doc.id))
      : null,
  };
}
export const get = (d, r) => detail(read(d, r));
function calculate(g, inputs) {
  const result = account(g, dates(g), inputs);
  const rows = result.rows.filter((l) =>
    inputs.some((x) => x.freeId === l.freeId),
  );
  check(
    rows.length && rows.length === inputs.length,
    422,
    "Choose free issue items",
  );
  for (const l of rows) {
    const clash = g.s.one(
      `SELECT a.id FROM ctr_material_accounts a JOIN ctr_material_account_lines b ON b.account_id=a.id WHERE a.work_order_id=? AND a.id<>? AND b.free_issue_id=? AND a.state IN ('APPROVED','SUBMITTED') AND a.period_to>=? AND a.deleted_at IS NULL AND b.deleted_at IS NULL`,
      g.o.id,
      g.doc.id,
      l.freeId,
      g.doc.period_from,
    );
    check(!clash, 409, "Period already reconciled or awaiting approval");
  }
  return {
    rows,
    issues: result.issues.filter((x) =>
      rows.some((l) => l.itemId === x.itemId),
    ),
  };
}
function write(g, inputs, remark) {
  const { s, doc } = g,
    old = saved(g),
    { rows } = calculate(g, inputs);
  for (const l of rows)
    s.save(
      lines,
      {
        project_id: g.projectId,
        account_id: doc.id,
        free_issue_id: l.freeId,
        opening_milli: l.opening,
        issued_milli: l.issued,
        returned_milli: l.returned,
        due_milli: l.pending,
        in_hand_milli: l.inHand,
        excess_milli: l.excess,
        rate_paise: l.rate,
        recovery_paise: l.recovery,
        snapshot: JSON.stringify(l),
        photo_id: l.photoId,
        seen_by: l.seenBy,
      },
      old.find((x) => x.free_issue_id === l.freeId),
    );
  s.save(
    accounts,
    {
      recovery_paise: rows.reduce((n, l) => n + l.recovery, 0),
      remark: remark ?? doc.remark,
    },
    doc,
  );
  g.doc = s.find(accounts, doc.id);
}
export function create(d, r, key) {
  const b = r.body || {},
    g = materialScope(d, r.actor, b.workOrderId, make),
    { s, o } = g;
  check(
    ["APPROVED", "ISSUED"].includes(o.state) &&
      b.from &&
      b.to &&
      Array.isArray(b.itemIds) &&
      b.itemIds.length,
    422,
    "Choose the period, work order and items",
  );
  const { from, to } = period(b);
  const selection = terms(g).filter(
    (f) => b.itemIds.includes(f.item_id) || b.itemIds.includes(f.id),
  );
  check(selection.length === b.itemIds.length, 422, "Check the items");
  let reference,
    i = 0;
  do {
    reference = nextNumber(g, "SMR", key + "-" + i++);
  } while (
    s.one(
      "SELECT id FROM ctr_material_accounts WHERE company_id=? AND reference=?",
      s.c,
      reference,
    )
  );
  const id = s.save(accounts, {
    project_id: g.projectId,
    work_order_id: o.id,
    reference,
    period_from: from,
    period_to: to,
    final: b.final === true ? 1 : 0,
    state: "DRAFT",
    recovery_paise: 0,
  });
  g.doc = s.find(accounts, id);
  write(
    g,
    selection.map((f) => ({ freeId: f.id })),
  );
  return detail(g);
}
export function update(d, r, key, refresh = false) {
  const g = read(d, r),
    { s, doc } = g,
    b = r.body || {};
  check(
    owns(g) || (!refresh && role(g, "SE")),
    403,
    "Only the maker or Site Engineer can do this",
  );
  check(
    doc.state === "DRAFT" && (!b.version || b.version === doc.version),
    409,
    "Draft changed or submitted",
  );
  const rows = saved(g).map((l) => JSON.parse(l.snapshot));
  if (!refresh) {
    check(!b.remark || typeof b.remark === "string", 422, "Check remarks");
    check(b.rows === undefined || Array.isArray(b.rows), 422, "Check items");
    for (const patch of b.rows || []) {
      const l = rows.find(
        (x) => x.itemId === patch?.itemId || x.freeId === patch?.freeId,
      );
      check(
        l && Number.isSafeInteger(patch.inHand) && patch.inHand >= 0,
        422,
        "Check the in-hand quantity",
      );
      check(role(g, "SE"), 403, "Site Engineer only");
      check(valid(patch.photoId), 422, "Attach the in-hand photo");
      files(d).attach(
        r.actor,
        {
          entityType: accounts,
          entityId: doc.id,
          fileId: patch.photoId,
          kind: "PHOTO",
          caption: l.name,
        },
        key + "-" + l.freeId,
      );
      Object.assign(l, {
        inHand: patch.inHand,
        photoId: patch.photoId,
        seenBy: s.me,
      });
      if (patch.moveReturnId) {
        const request = s.one(
          "SELECT * FROM ctr_return_requests WHERE issue_line_id=? AND moved_at IS NULL AND company_id=? AND deleted_at IS NULL",
          patch.moveReturnId,
          s.c,
        );
        const line = issueRows(g).find(
          (i) => i.id === patch.moveReturnId && i.itemId === l.itemId,
        );
        check(
          request && line?.pending && line.pending <= l.inHand,
          422,
          "Check the pending return",
        );
        s.save("ctr_return_requests", { moved_at: instant(d) }, request);
      }
    }
  }
  write(g, rows, refresh ? undefined : b.remark);
  return detail(g);
}
export function checkCurrent(g) {
  const inputs = saved(g).map((l) => JSON.parse(l.snapshot)),
    { rows, issues } = calculate(g, inputs);
  check(
    issues.every((l) => l.signedAt),
    409,
    "Receipt not signed",
  );
  for (const l of rows) {
    check(
      l.perUnit && (!l.excess || (l.rate && l.unitRate)),
      409,
      "Check the norm and cost",
    );
    check(
      !l.inHand || (l.photoId && l.seenBy),
      409,
      "Site Engineer photo required",
    );
    check(
      !g.doc.final || (!l.inHand && (!l.pending || l.replacement > 0)),
      409,
      "Clear in-hand stock and set the replacement rate for outstanding returns",
    );
    check(
      !issues.some((i) => l.issueIds.includes(i.id) && i.claimedBy),
      409,
      "Recovery already claimed",
    );
    const before = inputs.find((x) => x.freeId === l.freeId);
    const stable = ({ mrc, ...rest }) => JSON.stringify(rest);
    check(
      stable(before) === stable(l),
      409,
      "Material changed. Refresh the draft",
    );
  }
  return rows;
}
export function submit(d, r, key) {
  const g = read(d, r, make),
    { doc, s } = g;
  check(owns(g), 403, "Only the maker can submit");
  check(
    doc.state === "DRAFT" &&
      (!r.body?.version || r.body.version === doc.version),
    409,
    "Draft changed or submitted",
  );
  checkCurrent(g);
  const flow = workflow(d),
    old = instance(g);
  s.save(accounts, { state: "SUBMITTED" }, doc);
  if (old) flow.transition(r.actor, old.id, "resubmit", {}, key);
  else
    flow.submit(
      r.actor,
      {
        ...docKey(doc.id),
        docNo: doc.reference,
        amount: doc.recovery_paise,
        projectId: g.projectId,
      },
      key,
    );
  return get(d, r);
}
export const materialFiles = (d) => (a, id) => {
  const s = store(d, a),
    b = s.find(accounts, id);
  if (!b) return null;
  const projectId = b.project_id,
    canView =
      can(a, view, { projectId }) && isEnabled(d.db, flag, d.config.mode, s.c);
  return {
    projectId,
    canView,
    canAttach:
      canView && b.state === "DRAFT" && role({ actor: a, projectId }, "SE"),
  };
};
export function resolver(d) {
  const ctx = (a, p, id) => {
    const g = materialScope(d, a, id, make, true);
    check(
      owns(g) && p === g.projectId && g.doc.state === "SUBMITTED",
      403,
      "Submit your draft",
    );
    return chainContext(g.s, p, type, {
      amountPaise: g.doc.recovery_paise,
      recovery: g.doc.recovery_paise > 0,
    });
  };
  return {
    chain: type,
    lateHours: 24,
    submitContext: ctx,
    resubmitContext: (a, x) => ctx(a, x.project_id, x.doc_id),
    canView: (a, id, p) =>
      materialFiles(d)(a, id)?.canView &&
      store(d, a).find(accounts, id)?.project_id === p,
    card: (x) => ({
      link: "/ctr/material-recons?id=" + x.doc_id + "&project=" + x.project_id,
    }),
    enrich(a, x, result) {
      result.canAct = result.canAct.filter((v) => v !== "reject");
    },
    beforeAction(a, x, task, action, b) {
      const g = materialScope(d, a, x.doc_id, view, true);
      check(
        g.doc.state === "SUBMITTED" && ["approve", "return"].includes(action),
        409,
        "Check the decision",
      );
      if (action === "return") {
        check(valid(b.comment), 422, "Give a reason");
        g.s.save(accounts, { remark: b.comment }, g.doc);
      } else checkCurrent(g);
    },
    onDecision(a, x) {
      const g = materialScope(d, a, x.doc_id, view, true),
        { s, doc } = g;
      if (["WITHDRAWN", "RETURNED"].includes(x.status))
        s.save(accounts, { state: "DRAFT" }, doc);
      if (x.status !== "APPROVED" || doc.state === "APPROVED") return;
      for (const l of checkCurrent(g))
        for (const id of l.issueIds)
          s.save("ctr_material_claims", {
            project_id: g.projectId,
            work_order_id: g.o.id,
            issue_line_id: id,
            source_id: doc.id,
            source_ref: doc.reference,
            kind: "SMR",
          });
      s.save(accounts, { state: "APPROVED", approved_on: g.day }, doc);
      emit(d, a, "ctr.matrecon.approved", {
        projectId: g.projectId,
        docNo: doc.reference,
        docId: doc.id,
        workOrderId: g.o.id,
        amountPaise: doc.recovery_paise,
      });
    },
  };
}
