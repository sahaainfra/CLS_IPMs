import { randomUUID } from "node:crypto";
import {
  bankActions,
  bankCheck,
  bankChecks,
  bankDifferences,
  bankEdit,
  changeStates,
  changesPath,
  fullNumber,
  partnerChange,
  partnerPapers,
  partnerView,
  statutoryDifferences,
  statutoryEdit,
} from "../../../shared/partners.js";
import { cash } from "../../../shared/rupees.js";
import { audit } from "../../platform/audit/index.js";
import { can } from "../../platform/authz/index.js";
import { emit } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { files } from "../core/files/service.js";
import { ensureSeries, issueNumber } from "../core/numbering/service.js";
import { check, valid } from "../eng/validators.js";
import { openNumber } from "../fin/kinds.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { active } from "./access.js";
import { partnerProjects, partnerScope } from "./partnerAccess.js";
import { bankChange, shown, statutory } from "./partnerFields.js";
import {
  bankAccounts,
  conflict,
  nameOf,
  openChange,
  readNumber,
  sameAccount,
  saveBank,
  saveStatutory,
  statutoryOf,
} from "./partnerMaster.js";
// A change of the tax numbers or of the bank account. It holds the old and the
// new values and reaches the master when its last approver agrees.
const table = "mdm_partner_changes",
  papers = "mdm_partner_papers",
  proof = "mdm_partner_proof";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const open = (json) => JSON.parse(json);
// The closed number stays in its own column values and is written nowhere else.
const withoutSeal = (v) => {
  if (!v.bank) return v;
  const { sealed, ...bank } = v.bank;
  return { ...v, bank };
};
const facts = (r) =>
  r && { ...r, new_values: JSON.stringify(withoutSeal(open(r.new_values))) };
function save(g, values, old = null) {
  const { s, deps, actor } = g,
    id = s.save(table, values, old, undefined, false);
  audit(deps.db)(actor, {
    entity: table,
    entityId: id,
    action: old ? "update" : "create",
    before: facts(old),
    after: facts(s.find(table, id)),
  });
  return id;
}
// The accounts as they were when the change was made.
const stamp = (rows) => rows.map((r) => [r.id, r.is_primary, r.state]);
function proposal(g, b, old = null) {
  const { deps, s, row, code } = g,
    prior = statutoryOf(row),
    accounts = bankAccounts(s, code),
    held = old && open(old.new_values),
    main = accounts.find((r) => r.is_primary),
    allowed = (right) => can(g.actor, right, { projectId: g.projectId });
  check(b && (b.statutory || b.bank), 422, "Enter the change");
  const after = {};
  if (b.statutory) {
    check(allowed(statutoryEdit), 403, "You cannot change the tax details");
    after.statutory = statutory(deps, s, b.statutory, prior);
    check(
      statutoryDifferences(prior, after.statutory).length ||
        !same(prior.documents, after.statutory.documents),
      422,
      "Nothing changes",
    );
  }
  if (b.bank) {
    check(allowed(bankEdit), 403, "You cannot change the bank account");
    after.bank = bankChange(deps, s, b.bank, accounts, held?.bank);
    if (after.bank.action === "ADD")
      check(
        !accounts.some(
          (r) =>
            r.state === "ACTIVE" && sameAccount(deps, r, account(deps, after)),
        ),
        422,
        "This bank account is on the partner already",
      );
  }
  const clash = clashOf(g, after);
  check(!clash, 422, clash);
  return {
    before: {
      ...(b.statutory && { statutory: prior }),
      ...(b.bank && {
        bank: main ? { id: main.id, ...shown(main) } : null,
        accounts: stamp(accounts),
      }),
    },
    after,
  };
}
const account = (deps, after) => ({
  ifsc: after.bank.ifsc,
  last4: after.bank.last4,
  number: openNumber(deps, after.bank.sealed),
});
const clashOf = ({ deps, s, code }, after) =>
  conflict(deps, s, code, {
    pan: after.statutory?.pan,
    gstins: after.statutory?.gstins.map((x) => x.gstin),
    account: after.bank?.action === "ADD" ? account(deps, after) : null,
  });
// A registration that is being changed holds the same numbers.
const openRegistration = (s, code) =>
  s.one(
    `SELECT r.reference FROM ctr_subcontractor_requests q JOIN ctr_subcontractors r ON r.id=q.subcontractor_id JOIN mdm_catalog p ON p.id=r.partner_id
 WHERE q.company_id=? AND p.code=? AND q.kind IN ('INITIAL','CHANGE','RENEWAL') AND (q.state IN ('SUBMITTED','RETURNED') OR (q.state='DRAFT' AND q.kind<>'RENEWAL')) AND q.deleted_at IS NULL`,
    s.c,
    code,
  )?.reference;
// A paper that the partner has already is not attached a second time.
function attach(g, id, before, after) {
  const { deps, s, actor, projectId } = g,
    had = new Set(
      Object.values(before.statutory?.documents ?? {}).map((d) => d.fileId),
    );
  for (const [kind, file, entityType] of [
    ...Object.entries(after.statutory?.documents ?? {}).map(([k, d]) => [
      k,
      d,
      papers,
    ]),
    ...(after.bank?.proof ? [["cheque", after.bank.proof, proof]] : []),
  ]) {
    if (had.has(file.fileId)) continue;
    const row = s.find("core_files", file.fileId);
    check(
      row?.project_id === projectId &&
        /^(image\/|application\/pdf$)/.test(row.mime),
      422,
      "Choose a photo or a PDF for " +
        (partnerPapers[kind] ?? "Cancelled cheque"),
    );
    file.name = row.name;
    if (
      !s.one(
        "SELECT 1 FROM core_record_files WHERE company_id=? AND entity_type=? AND entity_id=? AND file_id=? AND kind=? AND deleted_at IS NULL",
        s.c,
        entityType,
        id,
        file.fileId,
        kind,
      )
    )
      files(deps).attach(
        actor,
        { entityType, entityId: id, kind, fileId: file.fileId },
        randomUUID(),
      );
  }
}
export function createChange(deps, a, ref, b, key) {
  return atomic(deps.db, () => {
    const right = b?.bank ? bankEdit : statutoryEdit,
      g = partnerScope(deps, a, ref, right, b?.projectId || "all"),
      { s, code, row, projectId } = g;
    check(
      valid(b?.reason) && b.reason.trim().length >= 5,
      422,
      "Give the reason of the change",
    );
    const waiting = openChange(s, code)?.reference,
      form = openRegistration(s, code);
    check(!waiting, 409, "A change of this partner waits already: " + waiting);
    check(
      !form,
      409,
      "The registration of this subcontractor is being changed: " + form,
    );
    const { before, after } = proposal(g, b);
    ensureSeries(deps.db, {
      companyId: s.c,
      series: "PCR",
      createPermission: "mdm.vendor.create",
      userId: a.userId,
    });
    const id = save(g, {
      project_id: projectId,
      reference: issueNumber(deps.db, {
        companyId: s.c,
        projectId,
        series: "PCR",
        requestKey: key,
        at: new Date(instant(deps)),
      }),
      partner_id: row.id,
      partner_code: code,
      statutory: Number(!!after.statutory),
      bank: Number(!!after.bank),
      old_values: JSON.stringify(before),
      new_values: JSON.stringify(after),
      reason: b.reason.trim(),
    });
    attach(g, id, before, after);
    const made = s.find(table, id);
    // The names of the papers are those of their files.
    if (made.new_values !== JSON.stringify(after))
      save(g, { new_values: JSON.stringify(after) }, made);
    workflow(deps).submit(
      a,
      {
        docType: partnerChange,
        docId: id,
        docNo: made.reference,
        projectId,
        amount: 0,
      },
      key + ":submit",
    );
    return readChange(deps, a, id);
  });
}
function find(deps, a, id) {
  partnerProjects(deps, a);
  const s = store(deps, a),
    r = valid(id) && s.find(table, id);
  check(r, 404, "Change not found");
  check(
    can(a, partnerView, { projectId: r.project_id }),
    403,
    "Project access denied",
  );
  return {
    deps,
    actor: a,
    s,
    r,
    code: r.partner_code,
    projectId: r.project_id,
  };
}
const instanceOf = (deps, a, id) =>
  workflow(deps).protocol(a, { docType: partnerChange, docId: id }).instanceId;
// The maker corrects a change that came back and sends it again.
export function resendChange(deps, a, id, b, key) {
  return atomic(deps.db, () => {
    const g = find(deps, a, id),
      { r } = g;
    check(r.created_by === a.userId, 403, "Only the maker can do this");
    check(r.state === "RETURNED", 409, "Only a change sent back can be sent");
    check(b?.version === r.version, 409, "Record changed");
    check(
      valid(b.reason) && b.reason.trim().length >= 5,
      422,
      "Give the reason of the change",
    );
    const scope = partnerScope(deps, a, g.code, undefined, g.projectId),
      { before, after } = proposal(scope, b, r);
    attach(scope, id, before, after);
    save(
      g,
      {
        statutory: Number(!!after.statutory),
        bank: Number(!!after.bank),
        old_values: JSON.stringify(before),
        new_values: JSON.stringify(after),
        reason: b.reason.trim(),
        check_state: "NOT_CHECKED",
        checked_name: null,
        checked_by: null,
        checked_on: null,
      },
      r,
    );
    workflow(deps).transition(
      a,
      instanceOf(deps, a, id),
      "resubmit",
      {},
      key + ":resubmit",
    );
    return readChange(deps, a, id);
  });
}
export function withdrawChange(deps, a, id, b, key) {
  return atomic(deps.db, () => {
    const g = find(deps, a, id);
    check(g.r.created_by === a.userId, 403, "Only the maker can do this");
    check(
      valid(b?.reason) && b.reason.trim().length >= 5,
      422,
      "Give the reason",
    );
    save(g, { withdraw_reason: b.reason.trim() }, g.r);
    workflow(deps).transition(
      a,
      instanceOf(deps, a, id),
      "withdraw",
      {},
      key + ":withdraw",
    );
    return readChange(deps, a, id);
  });
}
// The name that the bank has for the account, as on the cheque or in the answer
// of the bank, beside the name that was given. Nothing goes to a bank from here.
const letters = (x) => x.toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
export function checkResult(deps, a, b, holder) {
  check(
    b?.failed === true || valid(b?.name),
    422,
    "Enter the name that the bank has for this account",
  );
  return {
    check_state: b.failed
      ? "FAILED"
      : letters(b.name) === letters(holder)
        ? "NAME_MATCHES"
        : "NAME_DIFFERS",
    checked_name: b.failed ? null : b.name.trim(),
    checked_by: a.userId,
    checked_on: today(deps),
  };
}
export function checkChange(deps, a, id, b) {
  return atomic(deps.db, () => {
    const g = find(deps, a, id),
      { r } = g,
      { bank } = open(r.new_values);
    check(
      can(a, bankCheck, { projectId: r.project_id }),
      403,
      "Finance checks the bank account",
    );
    check(
      r.created_by !== a.userId,
      403,
      "The maker does not check or approve their own paper",
    );
    check(
      r.state === "SUBMITTED" && bank?.action === "ADD",
      409,
      "No bank account waits for a check",
    );
    save(g, checkResult(deps, a, b, bank.holder), r);
    return readChange(deps, a, id);
  });
}
export function changeNumber(deps, a, id) {
  const { r } = find(deps, a, id);
  check(
    can(a, fullNumber, { projectId: r.project_id }),
    403,
    "Only the Finance Head sees the full number",
  );
  const { sealed } = open(r.new_values).bank ?? {};
  check(sealed, 404, "No new bank account in this change");
  return atomic(deps.db, () => ({
    number: readNumber(
      deps,
      a,
      table,
      r,
      sealed,
      "Viewed the full account number",
    ),
  }));
}
export const urlOf = (deps, a, fileId) => {
  try {
    return files(deps).get(a, fileId).downloadUrl;
  } catch (e) {
    if ([403, 404].includes(e.status)) return null;
    throw e;
  }
};
export const checkOf = (s, r) => ({
  state: r.check_state,
  label: bankChecks[r.check_state],
  name: r.checked_name,
  by: s.find("iam_users", r.checked_by ?? "")?.name ?? null,
  on: r.checked_on,
});
const kindsOf = (r) =>
  [r.statutory && "Tax details", r.bank && "Bank account"].filter(Boolean);
export const summary = (s, r) => ({
  id: r.id,
  reference: r.reference,
  project: r.project_id,
  code: r.partner_code,
  name: nameOf(s, r.partner_code),
  kinds: kindsOf(r),
  last4: r.bank ? open(r.new_values).bank.last4 : "",
  check: r.bank ? bankChecks[r.check_state] : "",
  reason: r.reason,
  state: r.state,
  label: changeStates[r.state],
  maker: s.find("iam_users", r.created_by)?.name ?? "",
  madeOn: r.created_at,
  approvedOn: r.approved_on,
});
export function readChange(deps, a, id) {
  const { s, r, projectId } = find(deps, a, id),
    before = open(r.old_values),
    after = open(r.new_values),
    { bank } = after,
    own = r.created_by === a.userId,
    protocol = workflow(deps).protocol(a, {
      docType: partnerChange,
      docId: id,
    });
  return {
    ...summary(s, r),
    version: r.version,
    withdrawReason: r.withdraw_reason,
    statutory: after.statutory
      ? statutoryDifferences(before.statutory, after.statutory)
      : [],
    bank: bank && {
      action: bank.action,
      label: bankActions[bank.action],
      primary: bank.action === "PRIMARY" || !!bank.primary,
      rows:
        bank.action === "STOP"
          ? bankDifferences(bank, null)
          : bankDifferences(before.bank, bank),
      check: checkOf(s, r),
      checks: bank.action === "ADD",
    },
    documents: [
      ...Object.entries(after.statutory?.documents ?? {}).map(([key, d]) => ({
        label: partnerPapers[key],
        name: d.name,
        url: urlOf(deps, a, d.fileId),
      })),
      ...(bank?.proof
        ? [
            {
              label: "Cancelled cheque or bank letter",
              name: bank.proof.name,
              url: urlOf(deps, a, bank.proof.fileId),
            },
          ]
        : []),
    ],
    // The maker fills the form again with what was sent.
    ...(own &&
      r.state === "RETURNED" && {
        form: withoutSeal(after),
      }),
    can: {
      resend: own && r.state === "RETURNED",
      withdraw: protocol.canWithdraw || (own && r.state === "RETURNED"),
      check:
        !own &&
        r.state === "SUBMITTED" &&
        bank?.action === "ADD" &&
        can(a, bankCheck, { projectId }),
      number: !!bank?.sealed && can(a, fullNumber, { projectId }),
    },
    request: { docType: partnerChange, docId: id },
    protocol,
  };
}
export function listChanges(deps, a, q = {}) {
  const { all, projects } = partnerProjects(deps, a, q.projectId),
    s = store(deps, a),
    { state = "", partner = "", page = "1" } = q;
  check(
    (!state || Object.hasOwn(changeStates, state)) &&
      typeof partner === "string" &&
      partner.length <= 60 &&
      /^[1-9]\d{0,4}$/.test(page),
    422,
    "Check the filter",
  );
  const where = `company_id=? AND deleted_at IS NULL AND project_id IN (SELECT value FROM json_each(?)) AND (?='' OR state=?) AND (?='' OR partner_code=?)`,
    args = [
      s.c,
      JSON.stringify(projects.map((p) => p.code)),
      state,
      state,
      partner,
      partner,
    ],
    size = 50;
  return {
    projects: all,
    rows: s
      .all(
        "SELECT * FROM " +
          table +
          " WHERE " +
          where +
          " ORDER BY created_at DESC,reference DESC LIMIT ? OFFSET ?",
        ...args,
        size,
        (page - 1) * size,
      )
      .map((r) => summary(s, r)),
    total: s.one("SELECT count(*) n FROM " + table + " WHERE " + where, ...args)
      .n,
    page: Number(page),
    size,
  };
}
// Writes the approved change on the master. What it was made from must still
// stand there.
function apply(g, r) {
  const { s, deps, code } = g,
    before = open(r.old_values),
    after = open(r.new_values),
    [row] = g.rows,
    day = today(deps);
  check(row, 409, "The partner is not on the master any more");
  check(
    (!after.statutory || same(statutoryOf(row), before.statutory)) &&
      (!after.bank || same(stamp(bankAccounts(s, code)), before.accounts)),
    409,
    "The partner changed after this change was made. Send it back",
  );
  const clash = clashOf(g, after);
  check(!clash, 422, clash);
  if (after.statutory) {
    saveStatutory(g, code, after.statutory, r.reference);
    emit(deps, g.actor, "mdm.partner.statutory_changed", {
      projectId: r.project_id,
      docNo: r.reference,
      partnerCode: code,
      partnerName: row.name,
    });
  }
  if (after.bank)
    saveBank(
      g,
      code,
      {
        ...after.bank,
        check: {
          state: r.check_state,
          name: r.checked_name,
          by: r.checked_by,
          on: r.checked_on,
        },
      },
      {
        reference: r.reference,
        day,
        projectId: r.project_id,
        source: partnerChange,
      },
    );
}
// A value in the words of the approval.
const plain = ({ type }, v) =>
  v === ""
    ? "—"
    : type === "money"
      ? cash(v)
      : type === "rate"
        ? (v / 100).toFixed(2) + " %"
        : String(v).split("|")[0];
export const partnerResolver = (deps) => ({
  chain: partnerChange,
  withdrawReturned: true,
  // Who changes where money goes gives the code of the own authenticator.
  stepUp: (d) => !!JSON.parse(d.context).bank,
  submitContext: (a, _project, id) => ({
    bank: !!store(deps, a).find(table, id)?.bank,
  }),
  resubmitContext: (a, d) => ({
    bank: !!store(deps, a).find(table, d.doc_id).bank,
  }),
  canView(a, id, projectId) {
    const r = store(deps, a).find(table, id);
    return (
      active(deps, a) &&
      r?.project_id === projectId &&
      can(a, partnerView, { projectId })
    );
  },
  card(d) {
    const s = store(deps, { companyId: d.company_id }),
      r = s.find(table, d.doc_id);
    return {
      vendor: nameOf(s, r.partner_code),
      link: changesPath + "?project=" + r.project_id + "&id=" + r.id,
    };
  },
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      r = s.find(table, d.doc_id),
      before = open(r.old_values),
      after = open(r.new_values);
    return {
      partner: [nameOf(s, r.partner_code), r.reason],
      change: [
        ...(after.statutory
          ? statutoryDifferences(before.statutory, after.statutory)
          : []),
        ...(after.bank
          ? bankDifferences(before.bank, after.bank).filter(
              (x) => x.old !== x.new,
            )
          : []),
      ].map((x) => [x.label, plain(x, x.old), plain(x, x.new)].join(" · ")),
    };
  },
  beforeAction(a, d, _task, action) {
    const s = store(deps, a),
      r = s.find(table, d.doc_id);
    if (
      action !== "approve" ||
      !r.bank ||
      !can(a, bankCheck, { projectId: r.project_id }) ||
      !s.option("mdm.opt.bank_check") ||
      open(r.new_values).bank.action !== "ADD"
    )
      return;
    check(
      r.check_state !== "NOT_CHECKED",
      422,
      "Record the check of the bank account first",
    );
  },
  onDecision(a, d) {
    const s = store(deps, a),
      r = s.find(table, d.doc_id),
      g = {
        deps,
        actor: a,
        s,
        code: r.partner_code,
        rows: s.all(
          "SELECT * FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND code=? AND deleted_at IS NULL ORDER BY project_id=? DESC,project_id",
          s.c,
          r.partner_code,
          r.project_id,
        ),
      };
    check(
      d.status !== "WITHDRAWN" || r.withdraw_reason,
      422,
      "Give the reason",
    );
    if (r.state === d.status) return;
    save(
      g,
      {
        state: d.status,
        ...(d.status === "APPROVED" && { approved_on: today(deps) }),
      },
      r,
    );
    if (d.status === "APPROVED") apply(g, r);
    if (d.status === "RETURNED")
      s.assign(
        r.id + ":" + d.cycle,
        r.created_by,
        r.project_id,
        "mdm",
        r.reference + " · " + nameOf(s, r.partner_code),
        "Sent back",
        today(deps),
        changesPath + "?project=" + r.project_id + "&id=" + r.id,
        partnerView,
      );
    else
      for (const item of s.all(
        "SELECT id FROM ui_work_items WHERE company_id=? AND id LIKE ? AND completed_at IS NULL",
        s.c,
        r.id + ":%",
      ))
        s.finish(item.id);
  },
});
// The papers of the tax details open for everybody who opens the partner. The
// cheque shows the whole number: only its maker and Finance open it.
export const partnerFiles = (deps) =>
  Object.fromEntries(
    [papers, proof].map((entity) => [
      entity,
      (a, id) => {
        const s = store(deps, a),
          r = s.find(table, id);
        if (!r) return null;
        const seen = (right) => can(a, right, { projectId: r.project_id });
        return {
          projectId: r.project_id,
          canView:
            active(deps, a) &&
            seen(partnerView) &&
            (entity === papers ||
              r.created_by === a.userId ||
              seen(bankCheck) ||
              seen(fullNumber)),
          canAttach:
            r.created_by === a.userId &&
            ["DRAFT", "RETURNED"].includes(r.state),
          canRemove: false,
        };
      },
    ]),
  );
