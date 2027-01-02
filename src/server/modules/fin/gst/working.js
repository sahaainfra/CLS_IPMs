import {
  challanStates,
  gstAccounts,
  gstConfirm,
  gstEdit,
  heads,
  monthAfter,
  moveType,
} from "../../../../shared/gstLedgers.js";
import { can } from "../../../platform/authz/index.js";
import { today } from "../../updates/store.js";
import {
  blockedLines,
  booksCredit,
  chosen,
  empty,
  gstFacts,
  gstScope,
  join,
  lastDay,
  monthOf,
  withoutRegistration,
} from "./facts.js";
import { missingRules, ruleOn } from "./rules.js";
import { interestOf, none, plus, setOff, total } from "./setOff.js";
// The working of a month: output less credit in the order of the rule is the tax
// to pay in cash, with the tax under reverse charge beside it. The credit ledger
// and the cash ledger run from the first month of the books to the month asked.
const clamp = (x) => Object.fromEntries(heads.map((h) => [h, Math.max(0, x[h])])),
  under = (x) => Object.fromEntries(heads.map((h) => [h, Math.min(0, x[h])])),
  least = (a, b) => Object.fromEntries(heads.map((h) => [h, Math.min(a[h], b[h])]));
const dayCount = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
/** The day by which the GST of a month is paid, or null without the rule. */
export function dueOn(s, month) {
  const day = ruleOn(s, "DUE_DAY", lastDay(month));
  return day && monthAfter(month) + "-" + String(day).padStart(2, "0");
}
/** One month. `before` is what the month before leaves. */
function work(live, late, before, order) {
  const all = join(live, late),
    pot = [
      [all.claimed, 1],
      [all.reverseInput, 1],
      [all.reclaimed, 1],
      [all.reversed, -1],
      [all.common, -1],
    ].reduce((n, [x, sign]) => plus(n, x, sign), before.credit),
    // Credit that went back and was not there any more is tax to pay.
    short = clamp(plus(none(), pot, -1)),
    wanted = plus(plus(all.output, before.carry), short),
    reverse = plus(all.reverse, before.carryReverse),
    set = order && setOff(clamp(wanted), clamp(pot), order),
    cash = plus(before.cash, all.tds),
    need = set && { tax: set.owed, reverse: clamp(reverse) },
    fromLedger = need && least(clamp(cash), plus(need.tax, need.reverse));
  return {
    live,
    late,
    opening: before.credit,
    short,
    wanted,
    carryIn: before.carry,
    // A month with more notes than invoices takes the rest to the next month.
    carry: under(wanted),
    reverse,
    carryReverse: under(reverse),
    uses: set?.uses ?? [],
    used: set?.used ?? null,
    credit: set ? set.left : clamp(pot),
    cashOpening: before.cash,
    fromLedger,
    cash: fromLedger ? plus(cash, fromLedger, -1) : cash,
    tax: need?.tax ?? null,
    need: need && plus(need.tax, need.reverse),
    pay: need && plus(plus(need.tax, need.reverse), fromLedger, -1),
  };
}
const start = {
  credit: none(),
  cash: none(),
  carry: none(),
  carryReverse: none(),
};
/** Every month from the first one of the books to the one asked. A confirmed
 * month answers with what was confirmed; what was entered into it later stands in
 * the next open month as `late`. */
export function roll(s, r, to) {
  const facts = gstFacts(s, r, to),
    confirmed = new Map(
      s
        .all(
          "SELECT * FROM fin_gst_months WHERE company_id=? AND gstin=? AND deleted_at IS NULL",
          s.c,
          r.gstin,
        )
        .map((m) => [m.month, m]),
    ),
    out = new Map();
  let late = empty(),
    before = start;
  const first = [...facts.months.keys(), ...confirmed.keys()].sort()[0] ?? to;
  for (let m = first < to ? first : to; m <= to; m = monthAfter(m)) {
    const live = facts.months.get(m) ?? empty(),
      row = confirmed.get(m);
    let f;
    if (row) {
      f = JSON.parse(row.figures);
      late = join(join(late, f.late, -1), join(live, f.live, -1));
    } else {
      f = work(live, late, before, ruleOn(s, "SETOFF_ORDER", lastDay(m)));
      late = empty();
    }
    out.set(m, { ...f, month: m, row });
    before = f;
  }
  return { ...facts, rolled: out, late };
}
const headsOf = (c) => JSON.parse(c.heads);
/** What is paid and what is left of a month on a day: the tax by its challans, and
 * the interest by days on each part from the due day to the day it was paid. */
export function payment(s, f, day) {
  const due = dueOn(s, f.month),
    bp = ruleOn(s, "INTEREST_BP", day),
    challans = f.row
      ? s.all(
          "SELECT * FROM fin_gst_challans WHERE company_id=? AND month_id=? AND deleted_at IS NULL ORDER BY number",
          s.c,
          f.row.id,
        )
      : [],
    paid = challans.filter((c) => c.state === "PAID"),
    lateBy = (on) => (due ? Math.max(0, dayCount(due, on)) : 0),
    interest = (x, on) =>
      bp === null || !due
        ? 0
        : heads.reduce((n, h) => n + interestOf(x[h], bp, lateBy(on)), 0),
    taxOf = (c) => plus(headsOf(c).tax, headsOf(c).reverse),
    done = paid.reduce((n, c) => plus(n, taxOf(c)), none()),
    left = f.pay && clamp(plus(f.pay, done, -1)),
    interestPaise =
      paid.reduce((n, c) => n + interest(taxOf(c), c.paid_on), 0) +
      (left ? interest(left, day) : 0),
    interestPaid = paid.reduce((n, c) => n + c.interest_paise, 0),
    interestLeft = Math.max(0, interestPaise - interestPaid);
  return {
    dueOn: f.row?.due_on ?? due,
    daysLeft: due ? dayCount(day, f.row?.due_on ?? due) : null,
    lateDays: lateBy(day),
    challans,
    left,
    paidPaise: total(done) + interestPaid,
    interestPaise,
    interestLeft,
    leftPaise: left && total(left) + interestLeft,
  };
}
const sum = (x) => x && { ...x, total: total(x) };
/** The papers of the output by rate, where the module of the paper tells it. A tax
 * invoice registers its reader here (ERP-139, 175): rows of {rateBp,taxablePaise,cgst,sgst,igst}.
 * @type {Map<string,(s:any,id:string)=>{rateBp:number,taxablePaise:number,cgst:number,sgst:number,igst:number}[]>} */
const rateReaders = new Map();
export const registerOutputRates = (type, read) => {
  rateReaders.set(type, read);
  return () => rateReaders.delete(type);
};
function byRate(s, papers, month) {
  const rows = new Map();
  for (const p of papers) {
    const own = p.parts
      .filter((x) => x.role === "output" && x.month === month)
      .reduce((n, x) => plus(n, x.heads), none());
    if (!total(own) && !p.parts.some((x) => x.role === "output" && x.month === month))
      continue;
    const told = rateReaders.get(p.type)?.(s, p.id) ?? [],
      // A reader that does not add up to the books is not believed.
      fits = heads.every((h) => told.reduce((n, t) => n + t[h], 0) === own[h]);
    for (const t of fits && told.length
      ? told
      : [{ rateBp: null, taxablePaise: null, ...own }]) {
      const old = rows.get(t.rateBp) ?? {
        rateBp: t.rateBp,
        taxablePaise: t.rateBp === null ? null : 0,
        ...none(),
        papers: [],
      };
      rows.set(t.rateBp, {
        ...old,
        ...plus(old, t),
        taxablePaise: old.taxablePaise === null ? null : old.taxablePaise + t.taxablePaise,
        papers: old.papers.includes(p.no) ? old.papers : [...old.papers, p.no],
      });
    }
  }
  return [...rows.values()]
    .sort((a, b) => (b.rateBp ?? -1) - (a.rateBp ?? -1))
    .map((x) => ({ ...x, totalPaise: total(x), count: x.papers.length, papers: x.papers.slice(0, 3) }));
}
const heldAt = (papers, month) =>
  papers.reduce(
    (n, p) =>
      p.parts
        .filter(
          (x) => x.role === "input" && (x.claimed === null || x.claimed > month),
        )
        .reduce((k, x) => plus(k, x.heads), n),
    none(),
  );
/** The position of one registration, for its page and for the sum of all. */
export function position(s, r, month) {
  const rolled = roll(s, r, month),
    f = rolled.rolled.get(month),
    day = today(s.deps),
    pay = payment(s, f, day),
    eligible = plus(f.live.claimed, f.live.reverseInput),
    outputs = new Set(
      rolled.papers
        .filter((p) => p.parts.some((x) => x.role === "output" && x.month === month))
        .map((p) => p.no),
    );
  return {
    rolled,
    f,
    pay,
    brief: {
      gstin: r.gstin,
      stateName: r.stateName,
      outputPaise: total(f.live.output),
      outputPapers: [...outputs].slice(0, 2),
      eligiblePaise: total(eligible),
      reversePaise: total(f.live.reverse),
      cashPaise: f.pay && total(f.pay),
      leftPaise: pay.leftPaise,
      dueOn: pay.dueOn,
      confirmed: !!f.row,
    },
  };
}
/** The months before this one that have GST and nobody confirmed. */
export const openBefore = (rolled, month) =>
  [...rolled.rolled.values()]
    .filter(
      (f) =>
        f.month < month &&
        !f.row &&
        Object.values(f.live).some((x) => heads.some((h) => x[h])),
    )
    .map((f) => f.month);
/** GET /fin/gst/working */
export function working(deps, a, q = {}) {
  const g = gstScope(deps, a),
    { s } = g,
    r = chosen(g, q.gstin),
    month = monthOf(deps, q.month),
    day = today(deps),
    { rolled, f, pay, brief } = position(s, r, month),
    held = heldAt(rolled.papers, month),
    blocked = blockedLines(s, r, month),
    heldPapers = rolled.papers.filter((p) =>
      p.parts.some((x) => x.role === "input" && (x.claimed === null || x.claimed > month)),
    ),
    before = openBefore(rolled, month),
    over = lastDay(month) < day,
    may = (right) =>
      (r.projects.length ? r.projects : [undefined]).every((projectId) =>
        can(a, right, { projectId }),
      ),
    missing = missingRules(s, lastDay(month));
  return {
    gstin: r.gstin,
    stateName: r.stateName,
    registrations: g.registrations.map(({ gstin, stateName }) => ({ gstin, stateName })),
    month,
    day,
    confirmed: f.row
      ? {
          on: f.row.confirmed_on,
          by: s.find("iam_users", f.row.confirmed_by)?.name ?? null,
        }
      : null,
    missing,
    due: { on: pay.dueOn, daysLeft: pay.daysLeft, lateDays: pay.lateDays },
    tiles: {
      outputPaise: brief.outputPaise,
      eligiblePaise: brief.eligiblePaise,
      heldPaise: total(held),
      heldPapers: heldPapers.slice(0, 2).map((p) => p.invoiceNo),
      heldCount: heldPapers.length,
      blockedPaise: blocked.reduce((n, l) => n + total(l.heads), 0),
      blockedHeads: [...new Set(blocked.map((l) => l.expense_head).filter(Boolean))],
      reversePaise: brief.reversePaise,
      cashPaise: brief.cashPaise,
    },
    rows: [
      ["output", f.live.output],
      ["late", plus(f.late.output, f.carryIn)],
      ["short", f.short],
      ["creditUsed", f.uses.reduce((n, u) => ({ ...n, [u.to]: n[u.to] + u.paise }), none())],
      ["tax", f.tax],
      ["reverse", f.reverse],
      ["fromLedger", f.fromLedger],
      ["pay", f.pay],
    ].map(([key, x]) => ({ key, ...(x ? sum(x) : { total: null }) })),
    uses: f.uses,
    rates: byRate(s, rolled.papers, month),
    payment: {
      paidPaise: pay.paidPaise,
      interestPaise: pay.interestPaise,
      interestLeftPaise: pay.interestLeft,
      leftPaise: pay.leftPaise,
    },
    challans: pay.challans.map((c) => challanRow(s, c)),
    all: g.registrations.map((x) =>
      x.gstin === r.gstin ? brief : position(s, x, month).brief,
    ),
    openBefore: before,
    unplacedPaise: withoutRegistration(s, month),
    banks:
      may(gstConfirm) && f.row
        ? s
            .all(
              "SELECT b.id,b.code FROM fin_bank_accounts b WHERE b.company_id=? AND b.state='ACTIVE' AND b.deleted_at IS NULL ORDER BY b.code",
              s.c,
            )
            .map((b) => ({ ...b }))
        : [],
    can: {
      confirm:
        may(gstConfirm) && !f.row && over && !before.length && !missing.length,
      challan:
        may(gstEdit) &&
        !!f.row &&
        pay.leftPaise > 0 &&
        !pay.challans.some((c) => c.state === "PREPARED"),
      pay: may(gstConfirm),
    },
  };
}
export const challanRow = (s, c) => ({
  id: c.id,
  version: c.version,
  number: c.number,
  state: c.state,
  stateWord: challanStates[c.state],
  payOn: c.pay_on,
  ...headsOf(c),
  interestPaise: c.interest_paise,
  totalPaise: c.total_paise,
  cpin: c.cpin,
  cin: c.cin,
  paidOn: c.paid_on,
  mine: c.created_by === s.me,
  maker: s.find("iam_users", c.created_by)?.name ?? null,
});
/** GET /fin/gst/ledgers: the credit ledger and the cash ledger of the month with
 * their months before, as our mirror of the portal, and the GST that clients cut. */
export function ledgers(deps, a, q = {}) {
  const g = gstScope(deps, a),
    { s } = g,
    r = chosen(g, q.gstin),
    month = monthOf(deps, q.month),
    rolled = roll(s, r, month),
    f = rolled.rolled.get(month),
    held = heldAt(rolled.papers, month),
    books = booksCredit(s, r, month),
    // The books take the used credit away when the month is confirmed.
    open = [...rolled.rolled.values()].filter((x) => !x.row),
    booksPaise = total(books) + books.reverse,
    creditPaise =
      total(f.credit) +
      total(held) +
      open.reduce((n, x) => n + (x.used ? total(x.used) : 0) - total(x.short), 0) +
      // What came into a confirmed month after it waits for the next one.
      total(rolled.late.claimed) +
      total(rolled.late.reverseInput) +
      total(rolled.late.reclaimed) -
      total(rolled.late.reversed) -
      total(rolled.late.common),
    deposits = payment(s, f, today(deps)).challans.filter((c) => c.state === "PAID"),
    deposited = deposits.reduce(
      (n, c) => plus(n, plus(headsOf(c).tax, headsOf(c).reverse)),
      none(),
    );
  return {
    gstin: r.gstin,
    stateName: r.stateName,
    registrations: g.registrations.map(({ gstin, stateName }) => ({ gstin, stateName })),
    month,
    confirmed: !!f.row,
    credit: [
      ["opening", f.opening],
      ["claimed", plus(f.live.claimed, f.late.claimed)],
      ["reverseInput", plus(f.live.reverseInput, f.late.reverseInput)],
      ["reclaimed", plus(f.live.reclaimed, f.late.reclaimed)],
      ["reversed", plus(none(), plus(f.live.reversed, f.late.reversed), -1)],
      ["common", plus(none(), plus(f.live.common, f.late.common), -1)],
      ["short", f.short],
      ["used", f.used && plus(none(), f.used, -1)],
      ["closing", f.credit],
    ].map(([key, x]) => ({ key, ...(x ? sum(x) : { total: null }) })),
    cash: [
      ["opening", f.cashOpening],
      ["tds", plus(f.live.tds, f.late.tds)],
      ["deposited", deposited],
      ["used", plus(none(), plus(f.fromLedger ?? none(), deposited), -1)],
      ["closing", f.cash],
    ].map(([key, x]) => ({ key, ...sum(x) })),
    books: { booksPaise, creditPaise, equal: booksPaise === creditPaise },
    clientTds: clientTds(s, r, month),
    months: [...rolled.rolled.values()]
      .slice(-12)
      .reverse()
      .map((x) => ({
        month: x.month,
        confirmed: !!x.row,
        outputPaise: total(x.live.output),
        creditPaise: total(x.credit),
        usedPaise: x.used && total(x.used),
        cashPaise: x.pay && total(x.pay),
      })),
    can: {
      accept: (r.projects.length ? r.projects : [undefined]).every((projectId) =>
        can(a, gstEdit, { projectId }),
      ),
    },
  };
}
/** GST that clients cut at the payment (GSTR-7), by client: what the books have
 * and what has reached the cash ledger of the portal. */
export const clientTds = (s, { gstin }, month) => {
  const taken = new Map(
    s
      .all(
        "SELECT partner_code code,sum(cgst_paise+sgst_paise+igst_paise) n FROM fin_gst_moves WHERE company_id=? AND gstin=? AND kind='TDS_CREDIT' AND month<=? AND deleted_at IS NULL GROUP BY partner_code",
        s.c,
        gstin,
        month,
      )
      .map((r) => [r.code, r.n]),
  );
  return s
    .all(
      `SELECT l.partner_code code,max(l.partner_name) name,sum(l.debit_paise-l.credit_paise) cut FROM fin_journal_lines l
       JOIN fin_accounts a ON a.id=l.account_id JOIN fin_journals j ON j.id=l.journal_id
       WHERE l.company_id=? AND l.gstin=? AND a.code=? AND l.partner_code IS NOT NULL AND j.posting_date<=? AND j.source_type<>? GROUP BY l.partner_code ORDER BY name`,
      s.c,
      gstin,
      gstAccounts.tdsCredit,
      lastDay(month),
      moveType,
    )
    .map((r) => ({
      partnerCode: r.code,
      partnerName: r.name,
      cutPaise: r.cut,
      acceptedPaise: taken.get(r.code) ?? 0,
      waitingPaise: r.cut - (taken.get(r.code) ?? 0),
    }));
};
