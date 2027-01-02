import { createHash, randomUUID } from "node:crypto";
import {
  bankColumns,
  leftWords,
  lineStates,
  lineType,
  payCreate,
  payModes,
  payRelease,
  payView,
  paymentsPath,
  releasedEvent,
  returnedEvent,
  runStates,
  runType,
  subAdvanceEvent,
  supplierAdvanceEvent,
} from "../../../shared/payments.js";
import { can } from "../../platform/authz/index.js";
import { authenticatorPasses } from "../../platform/auth/authenticator.js";
import {
  defineEvent,
  emit,
  queuePosting,
  registerFinalAct,
} from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { payableAccount, readNumber } from "../mdm/partnerMaster.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { advanceTds, tdsOf } from "./apTax.js";
import { csvCell, decimal } from "./cashLimit.js";
import { bandsOf, limitOn } from "./payLimits.js";
import {
  advanceLeft,
  advanceOf,
  criticalMark,
  overRecovered,
  owed,
  payProjects,
  payScope,
  publicRow,
  readOne,
} from "./payments.js";
import { givesBack } from "./paySources.js";
// Payment runs: proposed in the order of priority within the cash of the day,
// approved by the bands of the master, released by a third person with a bank
// file or cheques, and posted at the release. This application pays nobody: the
// bank file is a file that a person takes to the bank.
export const runs = "fin_pay_runs",
  lines = "fin_pay_lines";
const fields = ["projectId", "docType", "docId", "docNo", "postingDate"];
for (const name of [releasedEvent, returnedEvent, supplierAdvanceEvent])
  defineEvent(name, { module: name.split(".")[0], fields });
// The last act of a run is its release: the alert of the run is told then.
const runReleased = "fin.payment_run.released";
defineEvent(runReleased, { module: "fin", fields: ["projectId", "docType", "docId", "docNo"] });
registerFinalAct(runType, runReleased);
let forecast = null;
/** The 13-week cash flow (ERP-183) gives the cash limit of a day here. */
export const registerCashForecast = (read) => {
  forecast = read;
  return () => (forecast = null);
};
const sum = (list, k) => list.reduce((n, r) => n + r[k], 0);
export const linesOfRun = (s, id, all = false) =>
  s.all(
    `SELECT * FROM fin_pay_lines WHERE company_id=? AND run_id=? AND deleted_at IS NULL ${all ? "" : "AND state<>'DROPPED'"} ORDER BY position`,
    s.c,
    id,
  );
export const instanceOf = (s, id) =>
  s.one(
    "SELECT * FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    s.c,
    runType,
    id,
  ) ?? null;
/** One run. A person sees it with the right in every project that it pays for. */
export function runOf(deps, a, id, right = payView) {
  const g = payScope(deps, a, right),
    // A paper of the chain opens its run by the id of its line.
    r =
      g.s.find(runs, String(id)) ??
      g.s.find(runs, g.s.find(lines, String(id))?.run_id ?? "");
  check(r, 404, "Payment run not found");
  check(
    JSON.parse(r.projects).every((p) => g.codes.includes(p)),
    403,
    "Payments access denied",
  );
  return { g, s: g.s, r };
}
// ---------- our own account ----------
export const accountsOf = (s) =>
  s
    .all(
      "SELECT f.*,b.bank,b.branch FROM fin_bank_accounts f JOIN mdm_banks b ON b.id=f.bank_id WHERE f.company_id=? AND f.state='ACTIVE' AND f.account_type<>'DEPOSIT' AND f.deleted_at IS NULL ORDER BY f.is_main DESC,f.code",
      s.c,
    )
    .map((r) => ({ ...r, projects: JSON.parse(r.projects) }));
const serves = (account, project) =>
  !account.projects.length || account.projects.includes(project);
const accountShow = (r) => ({
  id: r.id,
  code: r.code,
  bank: r.bank,
  branch: r.branch,
  last4: r.number_last4,
  projects: r.projects,
  main: !!r.is_main,
});
// ---------- the proposal ----------
const kept = (r, kind, key, words = "") => ({
  kind,
  key,
  words,
  source: r.source,
  sourceId: r.id,
  no: r.no,
  about: r.about,
  project: r.project,
  partnerName: r.partner.name,
  priority: r.priority,
  dueOn: r.dueOn,
  amountPaise: r.leftPaise,
});
function account(s, code, day) {
  const bank = payableAccount(s, code, day);
  return { partner_bank_id: bank.bankId, ifsc: bank.ifsc, last4: bank.last4 };
}
const lineFrom = (s, r, settled, recovered, day) => ({
  project_id: r.project,
  source: r.source,
  source_id: r.id,
  source_no: r.no,
  partner_code: r.partner.code,
  partner_name: r.partner.name,
  about: r.about,
  priority: r.priority,
  due_on: r.dueOn ?? null,
  settled_paise: settled,
  recovered_paise: recovered,
  paid_paise: settled - recovered,
  ...account(s, r.partner.code, day),
});
/** Puts what is owed into lines, in order, until the cash of the day is used.
 * It writes nothing. */
function choose(g, rows, { day, dueTo, limitPaise, bank }) {
  const { s } = g,
    taken = [],
    rest = [],
    used = new Map();
  let total = 0;
  for (const r of rows) {
    if (r.holds.length) {
      const [h] = r.holds;
      // A bill that the approvers still have is not held, it is not there yet.
      rest.push(
        h.key === "APPROVAL"
          ? kept(r, "LEFT", "APPROVAL")
          : kept(r, "HELD", h.key, r.holds.map((x) => x.words).filter(Boolean).join(" · ")),
      );
      continue;
    }
    if (!r.readyPaise) {
      rest.push(kept(r, "LEFT", "GST"));
      continue;
    }
    if (r.priority === "DUE" && r.dueOn > dueTo) {
      rest.push(kept(r, "LEFT", "LATER"));
      continue;
    }
    if (!serves(bank, r.project)) {
      rest.push(kept(r, "LEFT", "ACCOUNT"));
      continue;
    }
    const key = r.partner.code + "|" + r.project,
      pool = used.get(key) ?? advanceLeft(s, r.partner.code, r.project),
      back = givesBack(r.source) ? Math.min(pool, r.readyPaise) : 0,
      out = r.readyPaise - back;
    if (total + out > limitPaise) {
      rest.push(kept(r, "LEFT", "LIMIT"));
      continue;
    }
    used.set(key, pool - back);
    total += out;
    taken.push(lineFrom(s, r, r.readyPaise, back, day));
  }
  return { taken, rest, total };
}
const putLine = (s, r, l, position) =>
  s.save(lines, { ...l, run_id: r.id, position, number: r.number + "-" + position });
const numberOf = (g, key, project) => {
  ensureSeries(g.deps.db, {
    companyId: g.s.c,
    series: "PRP",
    format: "{PREFIX}/{YY}/{SEQ:4}",
    reset: "YEARLY",
    createPermission: payCreate,
  });
  return issueNumber(g.deps.db, {
    companyId: g.s.c,
    series: "PRP",
    projectId: project,
    actor: g.actor,
    requestKey: key,
    at: new Date(instant(g.deps)),
  });
};
export function propose(deps, a, b, key) {
  const g = payScope(deps, a, payCreate),
    { s } = g,
    codes = payProjects(g, b?.projectId),
    now = today(deps),
    day = b?.payOn ?? now;
  check(
    date(day) && day >= now && day <= offset(now, 31),
    422,
    "Choose a day of payment in the next 31 days",
  );
  const dueTo = b.dueTo || day;
  check(date(dueTo) && dueTo >= day && dueTo <= offset(day, 366), 422, "Check the last due date");
  const fromForecast = forecast?.(s, day) ?? null,
    limitPaise = b.limitPaise ?? fromForecast;
  check(
    Number.isSafeInteger(limitPaise) && limitPaise > 0,
    422,
    "Enter the cash limit of the day",
  );
  check(Object.hasOwn(payModes, b.mode ?? "BANK"), 422, "Choose how it is paid");
  const all = accountsOf(s),
    bank = b.bankAccountId
      ? all.find((r) => r.id === b.bankAccountId)
      : codes.length === 1
        ? (all.find((r) => r.projects.includes(codes[0])) ?? all.find((r) => serves(r, codes[0])))
        : all.find((r) => !r.projects.length);
  check(bank, 422, "Choose a bank account of the company");
  return atomic(deps.db, () => {
    const { taken, rest } = choose(g, owed(g, codes, day), {
      day,
      dueTo,
      limitPaise,
      bank,
    });
    check(taken.length || b.empty === true, 409, "Nothing can be paid on that day. Look at To pay for the reasons");
    const id = randomUUID();
    s.save(
      runs,
      {
        project_id: taken[0]?.project_id ?? codes[0],
        number: numberOf(g, key, codes[0]),
        projects: JSON.stringify(codes),
        pay_on: day,
        due_to: dueTo,
        limit_paise: limitPaise,
        limit_from: b.limitPaise == null ? "FORECAST" : "HAND",
        bank_account_id: bank.id,
        mode: b.mode ?? "BANK",
        held_json: JSON.stringify(rest),
        proposed_at: instant(deps),
      },
      null,
      id,
    );
    taken.forEach((l, i) => putLine(s, s.find(runs, id), l, i + 1));
    return readRun(deps, a, id);
  });
}
const mine = (deps, a, id) => {
  const x = runOf(deps, a, id, payCreate);
  check(x.r.created_by === a.userId, 403, "Only the maker can change the run");
  check(["DRAFT", "RETURNED"].includes(x.r.state), 409, "The run is with the approvers");
  return x;
};
function within(s, r, more) {
  const now = sum(linesOfRun(s, r.id), "paid_paise");
  check(now + more <= r.limit_paise, 409, "Above the cash limit of the run");
}
const placeFor = (s, id) =>
  s.one("SELECT coalesce(max(position),0)+1 n FROM fin_pay_lines WHERE run_id=?", id).n;
const inBank = (s, r, project) => {
  check(
    JSON.parse(r.projects).includes(project),
    422,
    "The run is for other projects",
  );
  check(
    serves(accountsOf(s).find((x) => x.id === r.bank_account_id) ?? { projects: ["-"] }, project),
    409,
    leftWords.ACCOUNT,
  );
};
const holdWord = (h) => h.words || h.key;
/** Adds a paper that came after the proposal, or an advance on an order. */
export function addLine(deps, a, id, b) {
  const { g, s, r } = mine(deps, a, id);
  return atomic(deps.db, () => {
    let row;
    if (b?.source === "PO_ADVANCE") {
      const x = advanceOf(g, b, r.pay_on),
        out = x.amountPaise - x.tds.tdsPaise;
      check(!x.hold, 409, x.hold?.words);
      row = {
        project_id: x.project,
        source: "PO_ADVANCE",
        source_id: x.order.id,
        source_no: x.order.reference,
        order_id: x.order.id,
        partner_code: x.partner.code,
        partner_name: x.partner.name,
        about: "Advance",
        priority: "DUE",
        due_on: r.pay_on,
        settled_paise: x.amountPaise,
        recovered_paise: 0,
        tds_paise: x.tds.tdsPaise,
        tds_code: x.tds.code,
        paid_paise: out,
        ...account(s, x.partner.code, r.pay_on),
      };
    } else {
      const x = readOne(g, String(b?.source ?? ""), b.sourceId, r.pay_on);
      check(!x.holds.length, 409, x.holds.map(holdWord).join(" · "));
      check(x.leftPaise > 0, 409, "This paper is paid, or stands in another proposal");
      check(x.readyPaise > 0, 409, leftWords.GST);
      const settled = b.amountPaise ?? x.readyPaise;
      check(
        Number.isSafeInteger(settled) && settled > 0 && settled <= x.readyPaise,
        422,
        "The amount is more than what is left",
      );
      const back =
        givesBack(x.source)
          ? Math.min(advanceLeft(s, x.partner.code, x.project), settled)
          : 0;
      row = lineFrom(s, x, settled, back, r.pay_on);
    }
    inBank(s, r, row.project_id);
    within(s, r, row.paid_paise);
    putLine(s, r, row, placeFor(s, r.id));
    const rest = JSON.parse(r.held_json).filter(
      (x) => !(x.source === row.source && x.sourceId === row.source_id),
    );
    s.save(runs, { held_json: JSON.stringify(rest) }, r);
    return readRun(deps, a, r.id);
  });
}
const lineOf = (s, r, lineId) => {
  const l = s.find(lines, String(lineId));
  check(l?.run_id === r.id && l.state === "OPEN", 404, "Line not found");
  return l;
};
/** Pays a part only, such as the steel of the next slab. */
export function changeLine(deps, a, id, lineId, b) {
  const { g, s, r } = mine(deps, a, id),
    l = lineOf(s, r, lineId),
    settled = b?.amountPaise;
  check(l.source !== "PO_ADVANCE", 409, "Take the advance out and add it again");
  return atomic(deps.db, () => {
    const x = readOne(g, l.source, l.source_id, r.pay_on, { own: l.settled_paise });
    check(
      Number.isSafeInteger(settled) && settled > 0 && settled <= x.readyPaise,
      422,
      "The amount is more than what is left",
    );
    const back =
      givesBack(l.source)
        ? Math.min(advanceLeft(s, l.partner_code, l.project_id) + l.recovered_paise, settled)
        : 0;
    within(s, r, settled - back - l.paid_paise);
    s.save(
      lines,
      {
        settled_paise: settled,
        recovered_paise: back,
        paid_paise: settled - back,
        ...(b.about && { about: String(b.about).trim().slice(0, 200) }),
      },
      l,
    );
    return readRun(deps, a, r.id);
  });
}
/** Takes a line out: the maker from a draft, the releaser from an approved run,
 * when something came up since. Less money goes out, never more. */
export function dropLine(deps, a, id, lineId, b) {
  const { s, r } = runOf(deps, a, id),
    own = r.created_by === a.userId && ["DRAFT", "RETURNED"].includes(r.state),
    l = lineOf(s, r, lineId);
  if (!own) {
    check(r.state === "APPROVED", 409, "The run is with the approvers");
    mayRelease(s, a, r);
  }
  const reason = String(b?.reason ?? "").trim();
  check(own || reason.length >= 10, 422, "Give the reason in 10 letters or more");
  return atomic(deps.db, () => {
    s.save(lines, { state: "DROPPED", drop_reason: reason.slice(0, 500) || null }, l);
    return readRun(deps, a, r.id);
  });
}
// ---------- checked again at every step ----------
/** Every line once more, on a day: what came up since the proposal. */
export function problems(g, r, list, day) {
  const { s } = g,
    found = [],
    say = (l, words) => found.push({ lineId: l.id, no: l.source_no, name: l.partner_name, words });
  for (const l of list) {
    const bank = payableAccount(s, l.partner_code, day);
    if (!bank.ready) say(l, bank.why);
    else if (bank.bankId !== l.partner_bank_id) say(l, "The bank account of the payee changed");
    if (l.source === "PO_ADVANCE") {
      const o = s.find("proc_orders", l.order_id);
      if (!["APPROVED", "ISSUED"].includes(o?.state)) say(l, "The order is not approved");
      const t = tdsOf(s, {
        projectId: l.project_id,
        partnerCode: l.partner_code,
        code: l.tds_code,
        day,
        amountPaise: l.settled_paise,
        orderId: l.order_id,
        bill: false,
      });
      if (t.missing || t.tdsPaise !== l.tds_paise)
        say(l, "The TDS changed. Take the advance out and add it again");
      continue;
    }
    const x = readOne(g, l.source, l.source_id, day, { own: l.settled_paise }),
      holds = x.holds.filter((h) => !["BANK", "ACCOUNT"].includes(h.key));
    if (holds.length) say(l, holds.map(holdWord).join(" · "));
    if (l.settled_paise > x.readyPaise) say(l, "More than what is left to pay");
    if (l.recovered_paise && overRecovered(s, l.partner_code, l.project_id))
      say(l, "The advance that this bill takes back changed");
  }
  return found;
}
const problemText = (list) =>
  list.map((p) => p.no + " " + p.name + ": " + p.words).join("; ");
export function submitRun(deps, a, id, key) {
  const { g, s, r } = mine(deps, a, id),
    list = linesOfRun(s, r.id),
    total = sum(list, "paid_paise");
  check(list.length && total > 0, 409, "Add a line first");
  return atomic(deps.db, () => {
    const bad = problems(g, r, list, r.pay_on);
    check(!bad.length, 409, problemText(bad));
    const flow = workflow(deps),
      row = instanceOf(s, r.id);
    s.save(runs, { state: "SUBMITTED" }, r);
    if (row) flow.transition(a, row.id, "resubmit", {}, key);
    else
      flow.submit(
        a,
        {
          projectId: r.project_id,
          docType: runType,
          docNo: r.number,
          docId: r.id,
          amount: total,
        },
        key,
      );
    return readRun(deps, a, r.id);
  });
}
/** Takes a draft away, so that its papers are free for the next run. */
export function discardRun(deps, a, id) {
  const { s, r } = mine(deps, a, id);
  check(!instanceOf(s, r.id), 409, "This run was sent already. Reject it or send it again");
  return atomic(deps.db, () => {
    for (const l of linesOfRun(s, r.id)) s.save(lines, { state: "DROPPED" }, l);
    s.save(runs, { state: "WITHDRAWN" }, r);
    return readRun(deps, a, r.id);
  });
}
// ---------- the one-time code ----------
/** The code of the person's own authenticator, for the release. The approval
 * asks for it in the approval engine. A wrong try is counted and kept. */
export function confirmCode(deps, a, code, what) {
  const s = store(deps, a),
    user = s.find("iam_users", a.userId),
    at = instant(deps);
  check(user.totp, 409, "Set up your authenticator in Account first");
  const wrong = s.one(
    "SELECT COUNT(*) n FROM wf_factor_checks WHERE company_id=? AND created_by=? AND created_at>=? AND passed=0",
    s.c,
    s.me,
    new Date(Date.parse(at) - 300000).toISOString(),
  ).n;
  check(wrong < 5, 429, "Try again later");
  const passed = authenticatorPasses(deps, user, String(code ?? ""), at);
  s.save("wf_factor_checks", { task_id: what, passed: +passed, used: 1 });
  check(passed, 422, "The code is not right");
}
/** Before an approval: the code goes to the approval engine, which refuses the
 * step without it on every route. Called outside the transaction of the step. */
export function approvalCode(deps, a, id, body, session) {
  const { s, r } = runOf(deps, a, id);
  if ((body?.action ?? "approve") !== "approve") return;
  const row = instanceOf(s, r.id),
    p = row && workflow(deps).describe(a, row.id);
  // A repeated request of a step that is done is answered from its first answer.
  if (!p?.canAct.includes("approve") || !p.review?.stepUp) return;
  check(s.find("iam_users", a.userId).totp, 409, "Set up your authenticator in Account first");
  const { passed } = workflow(deps).interact(a, p.taskId, "factor", { code: String(body.code ?? "") }, undefined, session);
  check(passed, 422, "The code is not right");
}
export function decideRun(deps, a, id, body, key, session) {
  const { s, r } = runOf(deps, a, id),
    row = instanceOf(s, r.id),
    action = body?.action ?? "approve";
  check(["approve", "return", "reject"].includes(action), 422, "Choose a decision");
  check(row, 409, "The run is not with the approvers");
  const { taskId } = workflow(deps).describe(a, row.id);
  check(taskId, 409, "The run is not with the approvers");
  workflow(deps).transition(
    a,
    taskId,
    "act",
    { action, comment: String(body?.comment ?? "") },
    key,
    session,
  );
  return readRun(deps, a, r.id);
}
// ---------- the release ----------
const approversOf = (s, id) => {
  const row = instanceOf(s, id);
  return row
    ? s.all(
        "SELECT seq,role,created_by FROM wf_history WHERE instance_id=? AND cycle=? AND action='approve' ORDER BY seq",
        row.id,
        row.cycle,
      )
    : [];
};
/** Who may not release: the maker, and who approved. The first step only
 * checks when a higher one approved after it. */
const shutOut = (s, r) => {
  const done = approversOf(s, r.id),
    approved = done.length > 1 ? done.filter((h) => h.role !== "ACCMGR") : done;
  return new Set([r.created_by, ...approved.map((h) => h.created_by)]);
};
function mayRelease(s, a, r) {
  check(
    JSON.parse(r.projects).every((p) => can(a, payRelease, { projectId: p })),
    403,
    "Payments access denied",
  );
  check(!shutOut(s, r).has(a.userId), 403, "A third person releases: not the maker and not who approved");
}
function cheques(g, r, n) {
  const { s } = g,
    numbers = [],
    series = s.all(
      "SELECT * FROM fin_cheque_books WHERE company_id=? AND bank_account_id=? AND next_no<=last_no AND deleted_at IS NULL ORDER BY created_at,rowid",
      s.c,
      r.bank_account_id,
    );
  check(
    series.reduce((t, x) => t + x.last_no - x.next_no + 1, 0) >= n,
    409,
    "Not enough cheques in the series of this account",
  );
  for (const book of series) {
    const take = Math.min(n - numbers.length, book.last_no - book.next_no + 1);
    if (!take) break;
    for (let i = 0; i < take; i++) numbers.push(String(book.next_no + i).padStart(6, "0"));
    s.save("fin_cheque_books", { next_no: book.next_no + take }, book);
  }
  return numbers;
}
const eventOf = (l) =>
  ({ PO_ADVANCE: supplierAdvanceEvent, CTR_ADVANCE: subAdvanceEvent })[l.source] ?? releasedEvent;
const ofHeadOffice = (s, l) =>
  l.source === "FIN_AP_BILL" && s.find("fin_ap_bills", l.source_id).place === "HO";
const post = (g, name, l, no, day) => {
  const payload = {
      projectId: l.project_id,
      docType: lineType,
      docId: l.id,
      docNo: no,
      postingDate: day,
      amountPaise: l.settled_paise,
      party: l.partner_code,
    },
    eventId = emit(g.deps, g.actor, name, payload);
  queuePosting(g.deps, g.actor, { ...payload, module: "fin", eventId, eventName: name });
};
// What the module of the paper keeps of its payment.
function settle(g, l, sign, day) {
  const { s } = g;
  if (l.source === "CTR_SUB_BILL") {
    const b = s.find("ctr_bills", l.source_id),
      paid = b.paid_paise + sign * l.settled_paise;
    s.save("ctr_bills", { paid_paise: paid, paid_on: paid ? day : null }, b);
  }
  if (l.source === "CTR_ADVANCE") {
    const x = s.find("ctr_advances", l.source_id);
    s.save("ctr_advances", { paid_on: sign > 0 ? day : null }, x);
  }
}
export function releaseRun(deps, a, id) {
  const { g, s, r } = runOf(deps, a, id);
  check(r.state === "APPROVED", 409, r.state === "RELEASED" ? "The run is released already" : "The run is not approved");
  mayRelease(s, a, r);
  return atomic(deps.db, () => {
    const day = today(deps),
      list = linesOfRun(s, r.id),
      out = list.filter((l) => l.paid_paise);
    check(out.length, 409, "No line is left to pay");
    const bad = problems(g, r, list, day);
    check(!bad.length, 409, problemText(bad));
    check(
      accountsOf(s).some((x) => x.id === r.bank_account_id),
      409,
      "The bank account of ours is blocked",
    );
    const numbers = r.mode === "CHEQUE" ? cheques(g, r, out.length) : [];
    for (const l of list) {
      const no = l.number;
      if (l.source === "PO_ADVANCE") {
        const t = advanceTds(s, {
          projectId: l.project_id,
          partnerCode: l.partner_code,
          code: l.tds_code,
          id: l.id,
          no,
          day,
          amountPaise: l.settled_paise,
          orderId: l.order_id,
        });
        check(t.tdsPaise === l.tds_paise, 409, "The TDS changed. Take the advance out and add it again");
      }
      s.save(
        lines,
        { state: "PAID", cheque_no: l.paid_paise ? (numbers.shift() ?? null) : null },
        l,
      );
      settle(g, l, 1, day);
      // The ledger of the project shows the money that went out for it. A bill of
      // the head office is no cost of the project that it is filed under.
      if (l.paid_paise && !ofHeadOffice(s, l))
        s.save("fin_payments", {
          project_id: l.project_id,
          reference: no,
          posted_on: day,
          account_head: l.partner_name,
          account_group: l.source.startsWith("CTR") ? "Subcontractors" : "Suppliers",
          amount_paise: l.paid_paise,
        });
      post(g, eventOf(l), l, no, day);
    }
    s.save(
      runs,
      { state: "RELEASED", released_by: a.userId, released_on: day },
      s.find(runs, r.id),
    );
    emit(deps, a, runReleased, {
      projectId: r.project_id,
      docType: runType,
      docId: r.id,
      docNo: r.number,
    });
    return readRun(deps, a, r.id);
  });
}
/** The file for the bank, only after the release and only for who may release.
 * Each reading of an account number stands in the audit trail. */
export function bankFile(deps, a, id) {
  const { s, r } = runOf(deps, a, id, payRelease);
  check(r.state === "RELEASED", 409, "The run is not released");
  check(r.mode === "BANK", 409, "This run is paid by cheques");
  return atomic(deps.db, () => {
    const rows = linesOfRun(s, r.id)
        .filter((l) => l.paid_paise && l.state !== "RETURNED")
        .map((l) => {
          const bank = s.find("mdm_partner_banks", l.partner_bank_id);
          return [
            l.number,
            bank.holder,
            bank.ifsc,
            readNumber(deps, a, "mdm_partner_banks", bank, bank.number_sealed, "Bank file " + r.number),
            decimal(l.paid_paise),
            r.released_on > r.pay_on ? r.released_on : r.pay_on,
            l.source_no,
          ];
        }),
      text = [bankColumns, ...rows].map((x) => x.map(csvCell).join(",")).join("\r\n") + "\r\n",
      sha = createHash("sha256").update(text).digest("hex");
    if (!r.file_sha256) s.save(runs, { file_sha256: sha }, r);
    return { name: r.number.replaceAll("/", "-") + ".csv", text, sha256: sha };
  });
}
// ---------- after the bank ----------
function paidLine(deps, a, lineId, right) {
  const l = payScope(deps, a, right).s.find(lines, String(lineId));
  check(l, 404, "Line not found");
  const { g, s, r } = runOf(deps, a, l.run_id, right);
  check(l.state === "PAID" && l.paid_paise, 409, "This line is not paid");
  return { g, s, r, l };
}
/** The UTR of a transfer, or the day a cheque was cleared. The match of the
 * bank statement (ERP-172) calls it too. */
export function clearLine(deps, a, lineId, b) {
  const { s, r, l } = paidLine(deps, a, lineId, payCreate);
  check(!l.cleared_on, 409, "This line is cleared already");
  const day = b?.day ?? today(deps),
    reference = String(b?.reference ?? l.cheque_no ?? "").trim().toUpperCase();
  check(date(day) && day >= r.released_on && day <= today(deps), 422, "Check the date");
  check(/^[A-Z0-9/-]{6,40}$/.test(reference), 422, "Enter the UTR or the number of the cheque");
  check(
    !s.one(
      "SELECT 1 FROM fin_pay_lines WHERE company_id=? AND bank_reference=? AND deleted_at IS NULL",
      s.c,
      reference,
    ),
    409,
    "This reference stands on another payment",
  );
  s.save(lines, { bank_reference: reference, cleared_on: day }, l);
  return readRun(deps, a, r.id);
}
/** The bank sent the money back: the payment is reversed with its reason, and
 * the paper is owed again. */
export function returnLine(deps, a, lineId, b) {
  const { g, s, r, l } = paidLine(deps, a, lineId, payRelease),
    reason = String(b?.reason ?? "").trim(),
    day = b?.day ?? today(deps);
  check(reason.length >= 10 && reason.length <= 500, 422, "Give the reason in 10 letters or more");
  check(date(day) && day >= r.released_on && day <= today(deps), 422, "Check the date");
  return atomic(deps.db, () => {
    s.save(lines, { state: "RETURNED", returned_on: day, return_reason: reason }, l);
    check(
      l.source !== "PO_ADVANCE" || !overRecovered(s, l.partner_code, l.project_id),
      409,
      "A bill took this advance back already",
    );
    settle(g, l, -1, r.released_on);
    const paid = s.one(
        "SELECT * FROM fin_payments WHERE company_id=? AND project_id=? AND reference=? AND deleted_at IS NULL",
        s.c,
        l.project_id,
        l.number,
      ),
      tds = s.one(
        "SELECT * FROM fin_ap_tds WHERE company_id=? AND source='ADVANCE' AND source_id=? AND deleted_at IS NULL",
        s.c,
        l.id,
      );
    if (paid) s.save("fin_payments", { deleted_at: instant(deps) }, paid);
    if (tds) s.save("fin_ap_tds", { deleted_at: instant(deps) }, tds);
    post(g, returnedEvent, l, l.number, day);
    return readRun(deps, a, r.id);
  });
}
// ---------- cheque books ----------
export function addChequeBook(deps, a, b) {
  const { s } = payScope(deps, a, payRelease),
    bank = accountsOf(s).find((r) => r.id === b?.bankAccountId),
    first = b?.firstNo,
    last = b?.lastNo;
  check(bank, 422, "Choose a bank account of the company");
  check(
    [first, last].every((n) => Number.isSafeInteger(n) && n > 0 && n <= 999999) && last >= first && last - first < 1000,
    422,
    "Check the numbers of the cheques",
  );
  check(
    !s.one(
      "SELECT 1 FROM fin_cheque_books WHERE company_id=? AND bank_account_id=? AND first_no<=? AND last_no>=? AND deleted_at IS NULL",
      s.c,
      bank.id,
      last,
      first,
    ),
    409,
    "These cheques are entered already",
  );
  s.save("fin_cheque_books", {
    bank_account_id: bank.id,
    first_no: first,
    last_no: last,
    next_no: first,
  });
  return books(s, bank.id);
}
/** Our accounts with what is left of their cheques, for who releases. */
export const chequeAccounts = (deps, a) =>
  can(a, payRelease)
    ? accountsOf(store(deps, a)).map((r) => ({
        ...accountShow(r),
        cheques: books(store(deps, a), r.id),
      }))
    : [];
const books = (s, bankId) => {
  const r = s.one(
    "SELECT coalesce(sum(last_no-next_no+1),0) n,min(CASE WHEN next_no<=last_no THEN next_no END) next FROM fin_cheque_books WHERE company_id=? AND bank_account_id=? AND deleted_at IS NULL",
    s.c,
    bankId,
  );
  return { left: r.n, next: r.next === null ? null : String(r.next).padStart(6, "0") };
};
// ---------- reading ----------
const nameOf = (s, id) => (id && s.find("iam_users", id)?.name) || null;
const lineShow = (s, r) => (l) => ({
  // Who marked it as critical says why. The approvers read it on the run.
  why:
    l.priority === "CRITICAL"
      ? (criticalMark(s, l.partner_code, l.project_id, r.pay_on)?.reason ?? null)
      : null,
  id: l.id,
  position: l.position,
  number: l.number,
  source: l.source,
  sourceId: l.source_id,
  no: l.source_no,
  about: l.about,
  project: l.project_id,
  partnerCode: l.partner_code,
  partnerName: l.partner_name,
  priority: l.priority,
  dueOn: l.due_on,
  settledPaise: l.settled_paise,
  recoveredPaise: l.recovered_paise,
  tdsPaise: l.tds_paise,
  paidPaise: l.paid_paise,
  ifsc: l.ifsc,
  last4: l.last4,
  state: l.state,
  stateWord: lineStates[l.state],
  dropReason: l.drop_reason,
  chequeNo: l.cheque_no,
  reference: l.bank_reference,
  clearedOn: l.cleared_on,
  returnedOn: l.returned_on,
  returnReason: l.return_reason,
});
export function readRun(deps, a, id) {
  const { g, s, r } = runOf(deps, a, id),
    all = linesOfRun(s, r.id, true),
    list = all.filter((l) => l.state !== "DROPPED"),
    total = sum(list, "paid_paise"),
    codes = JSON.parse(r.projects),
    rest = JSON.parse(r.held_json),
    row = instanceOf(s, r.id),
    open = ["DRAFT", "RETURNED", "SUBMITTED", "APPROVED"].includes(r.state),
    own = r.created_by === a.userId,
    draft = own && ["DRAFT", "RETURNED"].includes(r.state) && codes.every((p) => can(a, payCreate, { projectId: p })),
    bank = accountsOf(s).find((x) => x.id === r.bank_account_id),
    // What may be paid and was not there when the run was proposed.
    late = open
      ? owed(g, codes, r.pay_on)
          .filter((x) => !x.holds.length && x.readyPaise > 0)
          .filter((x) => !rest.some((k) => k.source === x.source && k.sourceId === x.id) && !list.some((l) => l.source === x.source && l.source_id === x.id))
      : [],
    canPay =
      codes.every((p) => can(a, payRelease, { projectId: p })) && !shutOut(s, r).has(a.userId),
    bands = bandsOf(s, total, today(deps)),
    p = row && workflow(deps).describe(a, row.id);
  return {
    id: r.id,
    number: r.number,
    version: r.version,
    docType: runType,
    state: r.state,
    stateWord: runStates[r.state],
    project: r.project_id,
    projects: codes,
    payOn: r.pay_on,
    dueTo: r.due_to,
    limitPaise: r.limit_paise,
    limitFrom: r.limit_from,
    mode: r.mode,
    bank: bank ? accountShow(bank) : null,
    cheques: r.mode === "CHEQUE" ? books(s, r.bank_account_id) : null,
    maker: nameOf(s, r.created_by),
    proposedAt: r.proposed_at,
    releasedBy: nameOf(s, r.released_by),
    releasedOn: r.released_on,
    totalPaise: total,
    withinLimit: total <= r.limit_paise,
    lines: list.map(lineShow(s, r)),
    dropped: all.filter((l) => l.state === "DROPPED").map(lineShow(s, r)),
    held: rest.filter((x) => x.kind === "HELD"),
    left: rest.filter((x) => x.kind === "LEFT"),
    late: late.map(publicRow),
    problems: open && list.length ? problems(g, r, list, r.state === "APPROVED" ? today(deps) : r.pay_on) : [],
    bands: {
      ...bands,
      cfoPaise: limitOn(s, "BAND_CFO", today(deps)),
      directorPaise: limitOn(s, "BAND_DIR", today(deps)),
    },
    sent: !!row,
    approval: p
      ? {
          taskId: p.canAct.length ? p.taskId : null,
          approve: p.canAct.includes("approve"),
          code: !!p.review?.stepUp,
          instanceId: p.canWithdraw ? row.id : null,
          waitingWith: p.waitingWith?.names ?? [],
        }
      : { taskId: null, approve: false, code: false, instanceId: null, waitingWith: [] },
    can: {
      edit: draft,
      submit: draft && list.length > 0,
      discard: draft && !row,
      release: r.state === "APPROVED" && canPay,
      file: r.state === "RELEASED" && r.mode === "BANK" && codes.every((c) => can(a, payRelease, { projectId: c })),
      clear: r.state === "RELEASED" && codes.every((c) => can(a, payCreate, { projectId: c })),
      returned: r.state === "RELEASED" && codes.every((c) => can(a, payRelease, { projectId: c })),
      drop: r.state === "APPROVED" && canPay,
    },
  };
}
export function listRuns(deps, a, q = {}) {
  const g = payScope(deps, a),
    { s } = g,
    codes = payProjects(g, q.projectId),
    page = Number(q.page ?? 1),
    size = 50;
  check(Number.isSafeInteger(page) && page > 0, 422, "Invalid filter");
  const found = s
      .all(
        `SELECT r.*,(SELECT coalesce(sum(l.paid_paise),0) FROM fin_pay_lines l WHERE l.run_id=r.id AND l.state<>'DROPPED' AND l.deleted_at IS NULL) total,
          (SELECT count(*) FROM fin_pay_lines l WHERE l.run_id=r.id AND l.state<>'DROPPED' AND l.deleted_at IS NULL) n,u.name maker
         FROM fin_pay_runs r LEFT JOIN iam_users u ON u.id=r.created_by WHERE r.company_id=? AND r.deleted_at IS NULL ORDER BY r.created_at DESC,r.number DESC`,
        s.c,
      )
      .filter((r) => {
        const own = JSON.parse(r.projects);
        return own.every((p) => g.codes.includes(p)) && own.some((p) => codes.includes(p));
      }),
    count = (state) => found.filter((r) => r.state === state);
  return {
    projects: g.projects,
    day: today(deps),
    total: found.length,
    page,
    size,
    totals: {
      waiting: count("SUBMITTED").length,
      waitingPaise: sum(count("SUBMITTED"), "total"),
      approved: count("APPROVED").length,
      approvedPaise: sum(count("APPROVED"), "total"),
      releasedPaise: sum(
        count("RELEASED").filter((r) => r.released_on.slice(0, 7) === today(deps).slice(0, 7)),
        "total",
      ),
    },
    rows: found.slice((page - 1) * size, page * size).map((r) => ({
      id: r.id,
      number: r.number,
      state: r.state,
      payOn: r.pay_on,
      projects: JSON.parse(r.projects),
      lines: r.n,
      held: JSON.parse(r.held_json).filter((x) => x.kind === "HELD").length,
      totalPaise: r.total,
      limitPaise: r.limit_paise,
      mode: r.mode,
      maker: r.maker,
      releasedOn: r.released_on,
    })),
    accounts: accountsOf(s).map((r) => ({ ...accountShow(r), cheques: books(s, r.id) })),
    forecastPaise: forecast?.(s, today(deps)) ?? null,
    canCreate: codes.some((c) => can(a, payCreate, { projectId: c })),
    canRelease: codes.some((c) => can(a, payRelease, { projectId: c })),
  };
}
/** The orders that an advance may be paid on, for the form. */
export function advanceChoices(deps, a, q = {}) {
  const g = payScope(deps, a, payCreate),
    codes = payProjects(g, q.projectId);
  return {
    orders: g.s
      .all(
        `SELECT o.id,o.reference,o.project_id project,c.name supplier,(SELECT coalesce(sum(l.taxable_paise),0) FROM proc_order_lines l WHERE l.order_id=o.id AND l.deleted_at IS NULL) worthPaise
         FROM proc_orders o JOIN mdm_catalog c ON c.id=o.vendor_id WHERE o.company_id=? AND o.project_id IN (SELECT value FROM json_each(?)) AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL ORDER BY o.reference`,
        g.s.c,
        JSON.stringify(codes),
      )
      .map((r) => ({ ...r })),
  };
}
// ---------- the approval engine ----------
export const paymentResolver = (deps) => ({
  chain: runType,
  // One run may pay several projects, so its approvers hold their role in all.
  companyWide: true,
  // Every approval needs the code of the person's own authenticator.
  stepUp: true,
  canView(a, id) {
    try {
      runOf(deps, a, id);
      return true;
    } catch {
      return false;
    }
  },
  submitContext(a, _project, id) {
    const s = store(deps, a);
    return bandsOf(s, sum(linesOfRun(s, id), "paid_paise"), today(deps));
  },
  resubmitContext(a, d) {
    const s = store(deps, a);
    return bandsOf(s, sum(linesOfRun(s, d.doc_id), "paid_paise"), today(deps));
  },
  resubmitAmount: (a, d) => sum(linesOfRun(store(deps, a), d.doc_id), "paid_paise"),
  beforeAction(a, d, _task, action) {
    if (action !== "approve") return;
    const { g, s, r } = runOf(deps, a, d.doc_id),
      list = linesOfRun(s, r.id);
    check(r.created_by !== a.userId, 403, "The maker cannot approve");
    check(sum(list, "paid_paise") === d.amount, 409, "The amount of the run changed");
    const bad = problems(g, r, list, r.pay_on > today(deps) ? r.pay_on : today(deps));
    check(!bad.length, 409, problemText(bad));
  },
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      r = s.find(runs, d.doc_id);
    return {
      run: [
        r.pay_on,
        r.limit_paise,
        ...linesOfRun(s, r.id).map((l) => [l.partner_name, l.source_no, l.paid_paise, l.last4].join(" · ")),
      ],
    };
  },
  card(d) {
    const s = store(deps, { companyId: d.company_id }),
      r = s.find(runs, d.doc_id),
      list = linesOfRun(s, r.id);
    return {
      vendor: [...new Set(list.map((l) => l.partner_name))].slice(0, 3).join(", "),
      note: r.pay_on,
      link: runLink(r),
    };
  },
  onDecision(a, d) {
    const s = store(deps, a),
      r = s.find(runs, d.doc_id);
    if (r.state !== d.status) s.save(runs, { state: d.status }, r);
    if (["REJECTED", "WITHDRAWN"].includes(d.status))
      for (const l of linesOfRun(s, r.id)) s.save(lines, { state: "DROPPED" }, l);
  },
});
export const runLink = (r) =>
  paymentsPath + "?" + new URLSearchParams({ id: r.id });
registerMyDaySection("fin-payments", (deps, a, projectId) => {
  let g;
  try {
    g = payScope(deps, a, payRelease);
  } catch {
    return null;
  }
  const rows = g.s
    .all(
      "SELECT * FROM fin_pay_runs WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY pay_on,number",
      g.s.c,
      projectId,
    )
    .filter(
      (r) =>
        JSON.parse(r.projects).every((p) => g.codes.includes(p)) && !shutOut(g.s, r).has(a.userId),
    );
  return {
    permission: payRelease,
    title: "Payment runs to release",
    count: rows.length,
    link: paymentsPath,
    rows: rows.slice(0, 20).map((r) => ({
      id: "payrun:" + r.id,
      title: r.number,
      detail: r.pay_on,
      project: r.project_id,
      link: runLink(r),
    })),
  };
});
