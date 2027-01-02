// The page Guarantees and EMD: the list with its words, the limits of the banks, one
// guarantee with its money, letters and history, and what a person enters by hand.
import {
  actionWords,
  alertDays,
  commissionShares,
  directions,
  forms,
  guaranteesCreate,
  isDeposit,
  kinds,
  limitsEdit,
  overWords,
  views,
} from "../../../../shared/finGuarantees.js";
import { guaranteeManage, requestKinds } from "../../../../shared/billGuarantees.js";
import { can } from "../../../platform/authz/index.js";
import { filedUnder } from "../../../platform/workflow/companyPapers.js";
import { sum } from "../../bill/calc.js";
import { recordGuarantee } from "../../bill/guarantees.js";
import { clientPaper, dayOf, linkPaper, online, textOf, whole } from "../../bill/service.js";
import { advance as advanceRight } from "../../ctr/financeLedger.js";
import { receive } from "../../ctr/guarantees.js";
import { check, valid } from "../../eng/validators.js";
import { photosShown } from "../../qa/testFiles.js";
import { atomic } from "../../updates/store.js";
import { accountsOf } from "../paymentRuns.js";
import { partnerOf } from "../posting/parts.js";
import { lettersNow } from "./letters.js";
import { emdLeft, holdHome, keepMoney, kindsNow, takenMonths } from "./money.js";
import { guaranteeScope, letterTable, limitRows, limitsOn, liveOn, numberOf, oneRow, registerRows, table } from "./register.js";
// ---------- the list ----------
const inView = {
  GIVEN: (x) => x.direction === "GIVEN" && x.kind !== "EMD",
  RECEIVED: (x) => x.direction === "RECEIVED",
  EMD: (x) => x.kind === "EMD",
  EXPIRING: (x) => !x.over && x.daysLeft !== null && x.daysLeft >= 0 && x.daysLeft <= alertDays[0],
  ACTION: (x) => actionWords.includes(x.word),
};
const weight = (x) => (actionWords.includes(x.word) ? 0 : x.word === "EXPIRING" ? 1 : 2);
const shape = (g, x) => ({
  id: x.id,
  number: x.number,
  direction: x.direction,
  kind: x.kind,
  form: x.form,
  party: x.party,
  about: x.about,
  projectId: x.place === "HO" ? null : x.projectId,
  project: x.place === "HO" ? null : g.projects.find((p) => p.code === x.projectId)?.name,
  bank: x.bank,
  branch: x.branch,
  instrument: x.instrument,
  amountPaise: x.amountPaise,
  issuedOn: x.issuedOn,
  validTo: x.validTo,
  claimUntil: x.claimUntil,
  daysLeft: x.daysLeft,
  word: x.word,
  endedOn: x.endedOn,
  marginPaise: x.marginPaise,
  copyMissing: !x.fileId && !x.end,
  letters: lettersNow(x),
});
const size = 50;
export function listGuarantees(deps, a, q = {}) {
  const g = guaranteeScope(deps, a),
    asked = q.projectId && q.projectId !== "all" ? q.projectId : null,
    view = Object.hasOwn(views, q.view ?? "") ? q.view : "GIVEN",
    page = Math.max(1, Math.min(1000, Number.parseInt(q.page ?? "1", 10) || 1)),
    words = typeof q.search === "string" ? q.search.trim().toLowerCase().slice(0, 80) : "";
  check(!asked || g.projects.some((p) => p.code === asked), 403, "Project access denied");
  const all = registerRows(g, { projects: asked ? g.projects.filter((p) => p.code === asked) : g.projects }),
    open = all.filter((x) => !x.end),
    found = (q.ended === "true" ? all.filter((x) => x.end) : open)
      .filter(inView[view])
      .filter((x) => !words || [x.number, x.party, x.bank, x.instrument, x.about].some((v) => v?.toLowerCase().includes(words)))
      .sort((x, y) => weight(x) - weight(y) || (x.validTo ?? "9").localeCompare(y.validTo ?? "9") || x.number.localeCompare(y.number));
  return {
    today: g.day,
    view,
    page,
    pages: Math.max(1, Math.ceil(found.length / size)),
    count: found.length,
    totalPaise: sum(found),
    counts: Object.fromEntries(Object.keys(views).map((v) => [v, open.filter(inView[v]).length])),
    rows: found.slice((page - 1) * size, page * size).map((x) => shape(g, x)),
    marginPaise: sum(all, "marginPaise"),
    emdPaise: sum(open.filter((x) => isDeposit(x.form) && !x.paying)),
    // The memo of these projects. The note of the company is in the limits.
    contingentPaise: sum(all.filter((x) => liveOn(x, g.day))),
    limits: g.whole && !asked ? limitsOn(g, all) : null,
    can: { create: g.projects.some((p) => can(a, guaranteesCreate, { projectId: p.code })), limit: can(a, limitsEdit) },
  };
}
/** The whole company, so only for a person who sees every project of it. */
export function listLimits(deps, a, q = {}) {
  const g = guaranteeScope(deps, a);
  check(g.whole, 403, "The limits of the banks are for the whole company");
  const on = dayOf(q.on, "Check the day") ?? g.day;
  return {
    ...limitsOn(g, registerRows(g), on),
    history: limitRows(g.s).map((r) => ({ id: r.id, bank: r.bank, limitPaise: r.limit_paise, from: r.valid_from, sanction: r.sanction_ref, by: g.s.find("iam_users", r.created_by)?.name ?? null })),
    filedUnder: filedUnder(g.s),
    can: { limit: can(a, limitsEdit) },
  };
}
/** The limit that a bank sanctioned, from its day. An earlier one stays. */
export function enterLimit(deps, a, b = {}, key) {
  online(b);
  const { s, whole: company } = guaranteeScope(deps, a, limitsEdit),
    g = { deps, actor: a, s, projectId: filedUnder(s) },
    bank = textOf(b.bank, "Enter the bank", { needed: true, most: 120 }),
    from = dayOf(b.from, "Enter from when the limit counts", { needed: true }),
    names = Array.isArray(b.names) ? b.names : [];
  check(company, 403, "The limits of the banks are for the whole company");
  check(whole(b.limitPaise, 0), 422, "Enter the amount");
  check(names.length <= 10 && names.every((n) => typeof n === "string" && n.trim().length > 1 && n.length <= 120), 422, "Check the other names of the bank");
  check(
    !s.one("SELECT 1 FROM fin_guarantee_limits WHERE company_id=? AND bank=? AND valid_from=? AND deleted_at IS NULL", s.c, bank, from),
    409,
    "This bank has a limit from this day already",
  );
  const file = b.fileId ? clientPaper(g, b.fileId, "Attach the sanction letter of the bank") : null,
    earlier = limitRows(s).find((r) => r.bank === bank);
  return atomic(deps.db, () => {
    const id = s.save("fin_guarantee_limits", {
      bank,
      // The names by which the guarantees write this bank go on.
      names: JSON.stringify([...new Set([...names.map((n) => n.trim()), ...(earlier ? JSON.parse(s.find("fin_guarantee_limits", earlier.id).names) : [])])]),
      limit_paise: b.limitPaise,
      valid_from: from,
      sanction_ref: textOf(b.sanction, "Enter the number of the sanction letter", { needed: true, most: 120 }),
      file_id: file,
    });
    if (file) linkPaper(g, "fin_guarantee_limits", id, file, bank, key);
    return { id };
  });
}
// ---------- one guarantee ----------
const parse = (json) => {
  const { note, ...text } = JSON.parse(json);
  return { text, note: note ?? null };
};
export function readGuarantee(deps, a, id) {
  const { g, kept, row, money } = oneRow(deps, a, id),
    { s } = g,
    name = (userId) => s.find("iam_users", userId)?.name ?? null,
    file = (fileId) => (fileId ? (photosShown(g, [fileId])[0] ?? null) : null),
    at = { projectId: kept.project_id },
    create = can(a, guaranteesCreate, at),
    accounts = new Map(accountsOf(s).map((x) => [x.id, x.code + " · " + x.bank + " " + x.number_last4])),
    journal = (type, docId) =>
      s.one("SELECT j.number FROM fin_journals j WHERE j.company_id=? AND j.source_type=? AND j.source_id=? AND j.kind<>'REVERSAL' ORDER BY j.number DESC LIMIT 1", s.c, type, docId)?.number ?? null,
    letters = s
      .all(`SELECT * FROM ${letterTable} WHERE company_id=? AND guarantee_id=? AND deleted_at IS NULL ORDER BY reference DESC`, s.c, kept.id)
      .map((l) => ({
        id: l.id,
        version: l.version,
        reference: l.reference,
        kind: l.kind,
        until: l.until_on,
        ...parse(l.letter_json),
        state: l.state,
        sentBack: l.sent_back,
        madeBy: name(l.created_by),
        madeOn: l.created_at.slice(0, 10),
        sentOn: l.sent_on,
        sentRef: l.sent_ref,
        answeredOn: l.answered_on,
        answerRef: l.answer_ref,
        answerFile: file(l.answer_file_id),
      })),
    client = row.source === "PROJ",
    // The letters and the charges of a client contract stay with Client billing.
    requests = client
      ? s.all("SELECT id,reference,kind,state,created_at,sent_on,answered_on FROM bill_security_requests WHERE company_id=? AND guarantee_id=? AND deleted_at IS NULL ORDER BY created_at DESC", s.c, row.sourceId).map((r) => ({
          id: r.id,
          reference: r.reference,
          label: requestKinds[r.kind],
          state: r.state,
          madeOn: r.created_at.slice(0, 10),
          sentOn: r.sent_on,
          answeredOn: r.answered_on,
        }))
      : [],
    charges = client
      ? s
          .all(
            "SELECT c.* FROM bill_guarantee_charges c WHERE c.company_id=? AND c.guarantee_id=? AND c.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM fin_guarantee_money m WHERE m.charge_id=c.id AND m.state<>'WITHDRAWN' AND m.deleted_at IS NULL) ORDER BY c.charged_on",
            s.c,
            row.sourceId,
          )
          .map((c) => ({ id: c.id, on: c.charged_on, amountPaise: c.amount_paise, bankRef: c.bank_ref }))
      : [],
    entries = money.map((m) => {
      const taken = m.kind === "COMMISSION" ? takenMonths(s, m.id) : [];
      return {
        id: m.id,
        version: m.version,
        reference: m.reference,
        kind: m.kind,
        amountPaise: m.amount_paise,
        on: m.on_day,
        bankAccountId: m.bank_account_id,
        account: accounts.get(m.bank_account_id) ?? null,
        bankRef: m.bank_ref,
        rateBp: m.rate_bp,
        firstDay: m.first_day,
        lastDay: m.last_day,
        note: m.note,
        fromCharge: !!m.charge_id,
        state: m.state,
        sentBack: m.sent_back,
        madeBy: name(m.created_by),
        mine: m.created_by === a.userId,
        file: file(m.file_id),
        journal: journal("FIN_GUARANTEE_MONEY", m.id),
        ...(m.kind === "COMMISSION" && {
          months: commissionShares(m.amount_paise, m.first_day, m.last_day),
          takenPaise: sum(taken, "paise"),
          prepaidPaise: m.state === "APPROVED" ? m.amount_paise - sum(taken, "paise") : 0,
        }),
      };
    }),
    own = row.source === "OWN";
  return {
    ...shape(g, row),
    version: row.version,
    source: row.source,
    sourceId: row.sourceId,
    filedUnder: kept.project_id,
    neededUntil: row.neededUntil,
    before: row.before,
    purpose: row.purpose,
    coverPaise: row.coverPaise,
    reduceToPaise: row.reduceToPaise,
    commissionPaise: row.commissionPaise,
    emdLeftPaise: isDeposit(row.form) && !row.paying ? emdLeft(row, money.filter((m) => m.state === "APPROVED")) : null,
    file: file(row.fileId),
    over: row.over,
    overReason: kept.over_reason,
    claim: kept.claim_on
      ? { on: kept.claim_on, amountPaise: kept.claim_paise, note: kept.claim_note, file: file(kept.claim_file_id), endedOn: kept.claim_ended_on, endNote: kept.claim_end_note }
      : null,
    entries,
    letters,
    requests,
    charges,
    history: historyOf(row, kept, entries, letters, requests),
    can: {
      money: create ? kindsNow(row, money) : [],
      letters: !create || letters.some((l) => !["CLOSED", "WITHDRAWN"].includes(l.state)) || (client && !can(a, guaranteeManage, at)) ? [] : lettersNow(row),
      act: create,
      claim: create && !row.end && !isDeposit(row.form),
      over: create && own && !row.end && !row.over && !row.paying,
      copy: create && !row.end && !(client && !can(a, guaranteeManage, at)),
    },
  };
}
// What happened, from the papers themselves.
function historyOf(row, kept, entries, letters, requests) {
  return [
    row.issuedOn && { on: row.issuedOn, what: isDeposit(row.form) ? "Paid" : "Issued", no: row.instrument },
    ...entries.filter((m) => m.state === "APPROVED").map((m) => ({ on: m.on, money: m.kind, no: m.reference, amountPaise: m.amountPaise })),
    ...[...letters, ...requests].flatMap((l) => [
      l.sentOn && { on: l.sentOn, what: "Letter sent", no: l.reference },
      l.answeredOn && { on: l.answeredOn, what: "Answer received", no: l.reference },
    ]),
    kept.claim_on && { on: kept.claim_on, what: "Claim lodged", amountPaise: kept.claim_paise },
    kept.claim_ended_on && { on: kept.claim_ended_on, what: "Claim closed" },
    kept.over_on && { on: kept.over_on, what: "Purpose over" },
    row.end && { on: row.endedOn, word: row.word },
  ]
    .filter((x) => x?.on)
    .sort((x, y) => y.on.localeCompare(x.on));
}
// ---------- entering ----------
/** What the form offers, for the projects where the person may enter. */
export function guaranteeChoices(deps, a) {
  const g = guaranteeScope(deps, a, guaranteesCreate),
    { s } = g,
    client = new Map(s.all("SELECT project_id id,contract_no,client_code FROM proj_contracts WHERE company_id=? AND approval='APPROVED' AND deleted_at IS NULL", s.c).map((c) => [c.id, c]));
  return {
    projects: g.projects.map((p) => {
      const c = client.get(p.code);
      return {
        code: p.code,
        name: p.name,
        // Entered into the register of Client billing, with its right.
        client: c && can(a, guaranteeManage, { projectId: p.code }) ? (partnerOf(s, c.client_code)?.name ?? c.client_code) : null,
        orders: can(a, advanceRight, { projectId: p.code })
          ? s
              .all(
                `SELECT o.id,o.reference,c.name FROM ctr_work_orders o JOIN ctr_subcontractors x ON x.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=x.partner_id
                 WHERE o.company_id=? AND o.project_id=? AND o.state IN ('ISSUED','APPROVED','CLOSED') AND o.deleted_at IS NULL ORDER BY o.reference`,
                s.c,
                p.code,
              )
              .map((o) => ({ id: o.id, name: o.reference + " · " + o.name }))
          : [],
      };
    }),
    partners: s
      .all("SELECT code,name FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL ORDER BY name LIMIT 2000", s.c)
      .map(({ code, name }) => ({ code, name })),
    accounts: accountsOf(s).map((x) => ({ id: x.id, name: x.code + " · " + x.bank + " " + x.number_last4 })),
  };
}
const byNumber = (g, source, sourceId) => g.s.one(`SELECT id FROM ${table} WHERE company_id=? AND source_type=? AND source_id=? AND deleted_at IS NULL`, g.s.c, source, sourceId).id;
/** POST /fin/guarantees. `holder` says whose it is: the client of the project, a
 * subcontractor with its work order, or somebody else. The first two go to their own
 * register, by its rules and its right; only the third stands here. */
export function enterGuarantee(deps, a, b = {}, key) {
  online(b);
  const g = guaranteeScope(deps, a, guaranteesCreate),
    office = !b.projectId,
    projectId = office ? filedUnder(g.s) : b.projectId;
  check(
    g.projects.some((p) => p.code === projectId),
    403,
    "Project access denied",
  );
  const own = { ...g, projectId };
  if (b.holder === "CLIENT") {
    check(b.direction === "GIVEN" && !office, 422, "Choose the project of the client");
    return atomic(deps.db, () => {
      const x = recordGuarantee(deps, { actor: a, body: b }, key);
      return { id: byNumber(g, "PROJ", x.id) };
    });
  }
  const file = clientPaper(own, b.fileId, b.kind === "EMD" ? "Attach the copy of the payment or the guarantee" : "Attach the guarantee of the bank");
  if (b.holder === "SUBCONTRACTOR") {
    check(b.direction === "RECEIVED" && !office, 422, "Choose the work order of the subcontractor");
    return atomic(deps.db, () => {
      const x = receive(deps, { actor: a, body: { projectId, direction: b.direction, workOrderId: b.workOrderId, purpose: b.kind, bank: b.bank, number: b.number, validTo: b.validTo, amountPaise: b.amountPaise } }),
        id = byNumber(g, "SUB", x.id);
      check(g.s.find("ctr_work_orders", String(b.workOrderId ?? ""))?.project_id === projectId, 403, "Wrong project");
      g.s.save(table, { file_id: file }, g.s.find(table, id));
      linkPaper(own, table, id, file, x.number, key);
      return { id };
    });
  }
  check(b.holder === "OTHER", 422, "Choose whose guarantee it is");
  const values = ownFields(own, b);
  return atomic(deps.db, () => {
    const id = g.s.save(table, {
      ...values,
      project_id: projectId,
      place: office ? "HO" : "PROJECT",
      number: numberOf(g.s, values.kind === "EMD" ? "EMD" : "GTE", g.day),
      source_type: "OWN",
      file_id: file,
    });
    linkPaper(own, table, id, file, values.instrument_no ?? values.party_name, key);
    if (isDeposit(values.form)) {
      const { g: at, row, money } = oneRow(deps, a, id, guaranteesCreate);
      keepMoney(at, row, money, { kind: "EMD_PAID", amountPaise: values.amount_paise, on: values.issued_on, bankAccountId: b.bankAccountId, bankRef: b.bankRef ?? values.instrument_no, kept: file }, key + ":paid");
    }
    return { id };
  });
}
function ownFields(g, b) {
  const { s, day } = g;
  check(Object.hasOwn(directions, b.direction ?? ""), 422, "Say who gave the guarantee");
  check(Object.hasOwn(kinds, b.kind ?? ""), 422, "Choose what the guarantee is for");
  check(Object.hasOwn(forms, b.form ?? ""), 422, "Choose the form");
  const deposit = isDeposit(b.form);
  check(!deposit || (b.kind === "EMD" && b.direction === "GIVEN"), 422, "Only earnest money that we give is paid. Anything else is a guarantee");
  check((b.kind === "LC") === (b.form === "LC"), 422, "A letter of credit is its own kind");
  check(whole(b.amountPaise, 1), 422, "Enter the amount");
  const partner = b.partyCode ? partnerOf(s, b.partyCode) : null,
    name = partner?.name ?? textOf(b.party, "Enter the party", { needed: true, most: 160 }),
    about = textOf(b.about, "Say what it is for", { needed: true, most: 200 }),
    issued = dayOf(b.issuedOn, "Check the day of the guarantee", { needed: true, latest: day }),
    validTo = dayOf(b.validTo, "Enter the last day of the guarantee", { needed: !deposit }),
    claim = dayOf(b.claimUntil, "Check the last day for a claim"),
    needed = dayOf(b.neededUntil, "Check until when it is needed"),
    number = textOf(b.number, "Enter the number of the guarantee", { needed: true, most: 80 });
  check(!b.partyCode || partner?.code, 422, "Choose the party");
  check(!validTo || validTo > issued, 422, "The last day of the guarantee is after its first day");
  check(!claim || (validTo && claim >= validTo), 422, "The last day for a claim is not before the last day of the guarantee");
  check(b.coverPaise == null || whole(b.coverPaise, 1), 422, "Check the amount that it has to cover");
  // The earnest money of a bid in Tenders is entered there, and comes here by itself.
  check(
    b.kind !== "EMD" || b.direction !== "GIVEN" || !s.one("SELECT 1 FROM tdr_tenders WHERE company_id=? AND nit_no=? AND deleted_at IS NULL", s.c, String(b.nitNo ?? "").trim() || about),
    409,
    "This bid is in Tenders. Its earnest money is entered there",
  );
  const bank = textOf(b.bank, "Enter the bank", { needed: !deposit, most: 120 });
  check(
    !s.one(`SELECT 1 FROM ${table} WHERE company_id=? AND source_type='OWN' AND instrument_no=? AND bank IS ? AND deleted_at IS NULL`, s.c, number, bank),
    409,
    "A guarantee with this number is recorded already",
  );
  return {
    direction: b.direction,
    kind: b.kind,
    form: b.form,
    party_code: partner?.code ?? null,
    party_name: name,
    about,
    bank,
    branch: textOf(b.branch, "Check the branch", { most: 120 }),
    instrument_no: number,
    amount_paise: b.amountPaise,
    cover_paise: b.coverPaise ?? null,
    issued_on: issued,
    valid_to: validTo,
    claim_until: claim,
    needed_until: needed,
    ...overFields(b.overReason ? { on: day, reason: b.overReason } : null, day),
  };
}
const overFields = (b, day) =>
  b
    ? { over_on: dayOf(b.on, "Check the day", { needed: true, latest: day }), over_reason: textOf(b.reason, "Say why it is not needed any more", { needed: true, most: 200 }) }
    : {};
/** POST /fin/guarantees/:id/:act for what is not money and no letter. */
export function actOnGuarantee(deps, a, id, act, b = {}, key) {
  online(b);
  const { g, kept, row } = oneRow(deps, a, id, guaranteesCreate),
    { s, day } = g;
  check(b.version === kept.version, 409, "Record changed");
  check(!overWords.includes(row.word), 409, "The guarantee was returned");
  const acts = {
    // The bid was not won, or the work behind it is done.
    over() {
      check(row.source === "OWN", 422, "The module of this guarantee knows when its purpose is over");
      check(!kept.over_on && !row.paying, 409, "This is recorded already");
      return overFields(b, day);
    },
    claim() {
      check(!isDeposit(row.form), 422, "A claim is lodged under a guarantee and not under a payment");
      check(!row.claimOpen, 409, "A claim is open already");
      check(whole(b.amountPaise, 1, row.amountPaise), 422, "Enter the amount, not more than the guarantee");
      return {
        claim_on: dayOf(b.on, "Check the day", { needed: true, latest: day }),
        claim_paise: b.amountPaise,
        claim_note: textOf(b.reason, "Give the reason", { needed: true, most: 300 }),
        claim_file_id: clientPaper(g, b.fileId, "Attach the letter of the claim"),
        claim_ended_on: null,
        claim_end_note: null,
      };
    },
    "claim-end"() {
      check(kept.claim_on && !kept.claim_ended_on, 409, "No claim is open");
      const on = dayOf(b.on, "Check the day", { needed: true, latest: day });
      check(on >= kept.claim_on, 422, "The end is not before the claim");
      return { claim_ended_on: on, claim_end_note: textOf(b.reason, "Say how it ended", { needed: true, most: 300 }) };
    },
    // The scanned copy of a guarantee that another module keeps without one.
    copy: () => ({ file_id: clientPaper(g, b.fileId, "Attach the guarantee of the bank") }),
  };
  check(Object.hasOwn(acts, act) && valid(act), 404, "Choose an action");
  return atomic(deps.db, () => {
    const values = acts[act]();
    if (act === "copy" && row.source === "PROJ") {
      check(can(a, guaranteeManage, { projectId: g.projectId }), 403, "Client billing access denied");
      s.save("proj_guarantees", { ...values, source: "REGISTER" }, s.find("proj_guarantees", row.sourceId));
      linkPaper(g, "proj_guarantees", row.sourceId, values.file_id, row.number, key);
    } else {
      s.save(table, values, kept);
      if (act === "claim") holdHome(g, row);
      const file = values.file_id ?? values.claim_file_id;
      if (file) linkPaper(g, table, kept.id, file, kept.number, key);
    }
    return { id: kept.id };
  });
}
