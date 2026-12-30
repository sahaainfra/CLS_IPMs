import {
  ageBands,
  lettersSend,
  partyLedgers,
  tdsAccounts,
} from "../../../../shared/finParties.js";
import { can } from "../../../platform/authz/index.js";
import { check } from "../../eng/validators.js";
import { today } from "../../updates/store.js";
import {
  linked,
  payableAccount,
  statutoryOf,
} from "../../mdm/partnerMaster.js";
import {
  ledgerOf,
  lines,
  partiesOf,
  partners,
  partyScope,
  standingLines,
  sums,
} from "./ledgers.js";
import { lettersOf } from "./letters.js";
import { factsOf, keepsBills } from "./registers.js";
// Party ledgers: one row for each party, and one page with everything we owe it,
// it owes us and what is held. Debit is above zero.
const none = {
  bills: [],
  waiting: [],
  notes: [],
  orders: [],
  guarantees: [],
  retention: 0,
  security: 0,
  withheld: 0,
  advance: 0,
};
/** The first day of the financial year of a day. */
export const yearStart = (day) => {
  const [y, m] = day.split("-").map(Number);
  return (m > 3 ? y : y - 1) + "-04-01";
};
const daysBetween = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
/** What a party has in the books, by the role of the account. One salary that
 * the person may not see hides every figure. */
export function roleSums(ledger, rows) {
  const free = rows.every((r) => r.free),
    of = {};
  for (const r of rows) {
    const role = ledger.accounts[r.account];
    of[role] = (of[role] ?? 0) + r.net;
  }
  return {
    free,
    of,
    // What a machine earned and cost is its balance.
    balance:
      ledger.key === "machine"
        ? (of.EARNED ?? 0) + (of.COST ?? 0)
        : (of.BALANCE ?? 0),
  };
}
const words = (s, code, day) => {
  const pay = payableAccount(s, code, day);
  return pay.ready ? "" : pay.why;
};
/** Partners with the same PAN or GSTIN, unless Accounts linked the two. Nobody
 * joins them here: that is a change request on the partner master. */
export function sameNumbers(s, all) {
  const by = new Map(),
    found = new Map();
  for (const p of all.values()) {
    const v = statutoryOf(p.row);
    for (const key of new Set([
      v.pan && "PAN|" + v.pan,
      ...v.gstins.map((x) => x.gstin && "GSTIN|" + x.gstin),
    ]))
      if (key) by.set(key, [...(by.get(key) ?? []), p]);
  }
  for (const [key, group] of by)
    for (const a of group)
      for (const b of group)
        if (a !== b && !linked(s, a.code, b.code)) {
          const list = found.get(a.code) ?? [];
          if (!list.some((x) => x.code === b.code))
            list.push({ code: b.code, name: b.name, by: key.split("|")[0] });
          found.set(a.code, list);
        }
  return found;
}
const size = 50;
/** GET /fin/parties */
export function listParties(deps, a, q = {}) {
  const type = q.type || "clients",
    ledger = ledgerOf(type),
    g = partyScope(deps, a, q.projectId),
    { s } = g,
    day = today(deps),
    known = partiesOf(s, type),
    booked = Map.groupBy(
      sums(g, ledger, Object.keys(ledger.accounts), { to: day }).filter((r) =>
        known.has(r.party),
      ),
      (r) => r.party,
    ),
    facts = factsOf(g, type, day),
    kept = keepsBills(type),
    partner = ledger.key === "partner",
    twice = partner ? sameNumbers(s, partners(s)) : new Map(),
    msme = partner && s.option("mdm.opt.msme_flag"),
    text = String(q.search ?? "")
      .trim()
      .toLowerCase();
  check(text.length <= 100, 422, "Check the filter");
  const every = q.all === "true" || ledger.key === "bank";
  const rows = [...known]
    .filter(
      ([key, p]) =>
        (every || booked.has(key) || facts.has(key)) &&
        (!text ||
          p.name.toLowerCase().includes(text) ||
          p.code.toLowerCase().includes(text)),
    )
    .map(([key, p]) => {
      const { free, of, balance } = roleSums(ledger, booked.get(key) ?? []),
        f = kept ? facts.get(key) : null,
        late = f?.bills.filter((b) => b.due && b.due < day) ?? [],
        // The module knows the money held of earlier years too.
        held = f
          ? f.retention + f.security + f.withheld
          : Math.abs(
              (of.RETENTION ?? 0) + (of.SECURITY ?? 0) + (of.WITHHELD ?? 0),
            );
      return {
        type,
        id: ledger.key === "machine" ? key : p.code,
        code: p.code,
        name: p.name,
        project: p.project ?? null,
        balancePaise: free ? balance : null,
        unbilledPaise: free ? (of.UNBILLED ?? 0) : null,
        earnedPaise: free ? -(of.EARNED ?? 0) : null,
        costPaise: free ? (of.COST ?? 0) : null,
        advancePaise: f ? f.advance : free ? Math.abs(of.ADVANCE ?? 0) : null,
        heldPaise: held,
        overduePaise: f ? late.reduce((n, b) => n + b.openPaise, 0) : null,
        msme: msme ? (statutoryOf(p.row).msme?.category ?? "") : "",
        owed: balance < 0,
        twice: twice.get(key) ?? [],
      };
    })
    .sort(
      (x, y) =>
        Math.abs(y.balancePaise ?? 0) - Math.abs(x.balancePaise ?? 0) ||
        Math.abs(y.unbilledPaise ?? 0) - Math.abs(x.unbilledPaise ?? 0) ||
        x.name.localeCompare(y.name),
    );
  const page = Math.max(1, Number.parseInt(q.page, 10) || 1);
  return {
    type,
    key: ledger.key,
    day,
    total: rows.length,
    page,
    more: rows.length > page * size,
    rows: rows.slice((page - 1) * size, page * size).map(({ owed, ...r }) => ({
      ...r,
      // Why we may not pay it now, when we owe it something.
      hold: owed && partner && type !== "clients" ? words(s, r.code, day) : "",
    })),
  };
}
/** The papers that make a balance when nobody wrote which payment is for which
 * paper: the oldest ones are settled first, so the newest stand open. Their sum
 * is the balance to the paisa. */
export function openItems(rows, balance) {
  let left = Math.abs(balance);
  const items = [];
  for (const l of rows.toReversed()) {
    if (!left) break;
    const net = l.debit - l.credit;
    if (Math.sign(net) !== Math.sign(balance)) continue;
    const openPaise = Math.min(left, Math.abs(net));
    items.push({
      no: l.sourceNo,
      kind: "Paper in the books",
      project: l.project,
      day: l.day,
      due: null,
      amountPaise: Math.abs(net),
      openPaise,
      hold: "",
      link: null,
    });
    left -= openPaise;
  }
  return items.reverse();
}
const bandOf = (days) => ageBands.find(([, most]) => days <= most)[0];
function ageing(bills, day) {
  const sum = Object.fromEntries(ageBands.map(([key]) => [key, 0]));
  for (const b of bills)
    sum[bandOf(b.day ? daysBetween(b.day, day) : 0)] += b.openPaise;
  return ageBands.map(([key, , label]) => ({ key, label, paise: sum[key] }));
}
/** One party that the person may read, by the id of its page. */
export function partyAt(deps, a, type, id, projectId) {
  const g = partyScope(deps, a, projectId),
    ledger = ledgerOf(type),
    party = partiesOf(g.s, type).get(String(id));
  check(party, 404, "Party not found");
  return { ...g, type, ledger, party, key: String(id) };
}
// A payment or a receipt is a journal of the party that moves cash or bank.
function moneyOf(g, day) {
  if (g.ledger.key !== "partner") return [];
  const places = JSON.stringify(g.codes);
  return g.s
    .all(
      `SELECT j.id,j.number,j.posting_date day,j.source_no paper,j.project_id project,sum(l.debit_paise-l.credit_paise) net
       FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts c ON c.id=l.account_id
       WHERE l.company_id=?1 AND l.partner_code=?2 AND j.posting_date<=?3 AND (c.code LIKE '1500%' OR c.code='220001')
         AND (l.project_id IN (SELECT value FROM json_each(?4)) OR (l.project_id IS NULL AND ?5))
         AND EXISTS(SELECT 1 FROM fin_journal_lines o JOIN fin_accounts k ON k.id=o.account_id WHERE o.journal_id=j.id AND o.partner_code=?2 AND k.code IN (SELECT value FROM json_each(?6)))
       GROUP BY j.id ORDER BY j.posting_date DESC,j.number DESC LIMIT 100`,
      g.s.c,
      g.key,
      day,
      places,
      Number(g.company),
      JSON.stringify(Object.keys(g.ledger.accounts)),
    )
    .map((r) => ({
      journal: { id: r.id, number: r.number },
      day: r.day,
      paper: r.paper,
      project: r.project,
      paidPaise: r.net < 0 ? -r.net : 0,
      receivedPaise: r.net > 0 ? r.net : 0,
    }));
}
function taxOf(g, day) {
  if (g.ledger.key !== "partner") return null;
  const v = statutoryOf(g.party.row),
    from = yearStart(day),
    cut = (codes, side) =>
      g.s.one(
        `SELECT coalesce(sum(l.debit_paise-l.credit_paise),0) n FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts c ON c.id=l.account_id
         WHERE l.company_id=? AND l.partner_code=? AND c.code IN (SELECT value FROM json_each(?)) AND j.posting_date BETWEEN ? AND ?
         AND (l.project_id IN (SELECT value FROM json_each(?)) OR (l.project_id IS NULL AND ?))`,
        g.s.c,
        g.key,
        JSON.stringify(codes),
        from,
        day,
        JSON.stringify(g.codes),
        Number(g.company),
      ).n * side;
  return {
    year: from.slice(0, 4) + "-" + String(+from.slice(0, 4) + 1).slice(2),
    from,
    gstins: v.gstins.map((x) => ({
      gstin: x.gstin,
      state: x.stateCode,
      status: x.status,
      checkedOn: x.checkedOn || null,
    })),
    section: g.party.details.tds ?? "",
    lower:
      v.ldc && g.s.option("mdm.opt.ldc_tracking")
        ? { rateBp: v.ldc.rateBp ?? null, to: v.ldc.to }
        : null,
    // What we cut and pay to the government, and what the party cut from us.
    tdsByUsPaise: cut(tdsAccounts.ours, -1),
    tdsByThemPaise: cut(tdsAccounts.theirs, 1),
  };
}
/** GET /fin/parties/:type/:id */
export function oneParty(deps, a, type, id, q = {}) {
  const g = partyAt(deps, a, type, id, q.projectId),
    { s, ledger, party, key } = g,
    day = today(deps),
    partner = ledger.key === "partner",
    rows = sums(g, ledger, Object.keys(ledger.accounts), { to: day }).filter(
      (r) => r.party === key,
    ),
    { free, of, balance } = roleSums(ledger, rows),
    facts = factsOf(g, type, day).get(key),
    f = facts ?? none,
    // The bills come from the module that keeps them. Where none does, the
    // papers of the books stand for them.
    kept = !!facts && keepsBills(type),
    due = Object.keys(ledger.accounts).filter((c) =>
      ["BALANCE", "UNBILLED"].includes(ledger.accounts[c]),
    );
  const booked = free
      ? openItems(
          standingLines(lines(g, ledger, due, { to: day }, key)),
          balance + (of.UNBILLED ?? 0),
        )
      : [],
    bills = (kept ? f.bills : booked)
      .map((b) => ({
        ...b,
        ageDays: b.day ? Math.max(0, daysBetween(b.day, day)) : null,
        lateDays: b.due ? Math.max(0, daysBetween(b.due, day)) : null,
      }))
      .sort((x, y) => (x.day ?? "").localeCompare(y.day ?? "")),
    openPaise = bills.reduce((n, b) => n + b.openPaise, 0),
    money = moneyOf(g, day),
    v = partner ? statutoryOf(party.row) : null,
    register = (role, own) => ({
      role,
      books: free ? Math.abs(of[role] ?? 0) : null,
      paise: kept ? own : free ? Math.abs(of[role] ?? 0) : null,
    });
  return {
    day,
    party: {
      type,
      id: key,
      code: party.code,
      name: party.name,
      one: ledger.one,
      kind: party.kind ?? "",
      city: party.details?.city ?? "",
      project: party.project ?? null,
      last4: party.last4 ?? "",
      pan: v?.pan ? "••••••" + v.pan.slice(-4) : "",
      gstStatus: v?.gstins[0]?.status ?? "",
      msme:
        (partner && s.option("mdm.opt.msme_flag") && v.msme?.category) || "",
      hold: partner && type !== "clients" ? words(s, key, day) : "",
      twice: partner ? (sameNumbers(s, partners(s)).get(key) ?? []) : [],
    },
    balancePaise: free ? balance : null,
    overduePaise: kept
      ? bills.filter((b) => b.lateDays > 0).reduce((n, b) => n + b.openPaise, 0)
      : null,
    // The accounts of the books that make the ledger of this party.
    accounts: [...Map.groupBy(rows, (r) => r.account).values()].map((own) => ({
      account: own[0].account,
      name: own[0].accountName,
      role: ledger.accounts[own[0].account],
      netPaise: free ? own.reduce((n, r) => n + r.net, 0) : null,
    })),
    holds: [
      ["RETENTION", f.retention],
      ["SECURITY", f.security],
      ["WITHHELD", f.withheld],
      ["ADVANCE", f.advance],
    ]
      .filter(([role]) => Object.values(ledger.accounts).includes(role))
      .map(([role, own]) => register(role, own)),
    guarantees: f.guarantees.toSorted((x, y) =>
      (x.validTo ?? "9999").localeCompare(y.validTo ?? "9999"),
    ),
    notes: f.notes,
    bills: {
      from: kept ? "MODULE" : "BOOKS",
      rows: bills,
      waiting: f.waiting,
      openPaise,
      // What the same papers are in the books.
      booksPaise: free
        ? Math.abs(balance + (kept ? 0 : (of.UNBILLED ?? 0)))
        : null,
      ageing: ageing(bills, day),
    },
    money: {
      rows: money,
      lastPaid: money.find((r) => r.paidPaise) ?? null,
      lastReceived: money.find((r) => r.receivedPaise) ?? null,
    },
    tax: taxOf(g, day),
    orders: f.orders,
    letters: partner && g.company ? lettersOf(s, type, key) : [],
    can: {
      letter: partner && g.company && can(a, lettersSend, { projectId: null }),
    },
  };
}
export const typeNames = Object.keys(partyLedgers);
