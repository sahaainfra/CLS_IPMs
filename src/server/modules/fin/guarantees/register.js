// The register of guarantees and earnest money (ERP-171). Nothing is entered twice: a
// guarantee of a client contract stands in Client billing, one of a subcontractor in
// Subcontracts, the earnest money of a tender in Tenders. Each takes its number here the
// moment it is saved there, and every figure and word is read from its home.
import { guaranteesFlag, guaranteesView, isDeposit, markOf, wordOf } from "../../../../shared/finGuarantees.js";
import { can } from "../../../platform/authz/index.js";
import { onSaved } from "../../../platform/audit/index.js";
import { shareOf, sum } from "../../bill/calc.js";
import { contractRow, guaranteeFacts } from "../../bill/guaranteeWords.js";
import { daysAfter } from "../../bill/followups.js";
import { ensureSeries, issueNumber } from "../../core/numbering/index.js";
import { accounts as orderAccounts, portions } from "../../ctr/financeLedger.js";
import { check } from "../../eng/validators.js";
import { store, today } from "../../updates/store.js";
import { finScope } from "../access.js";
import { partnerOf, subcontractor } from "../posting/parts.js";
export const table = "fin_guarantees",
  moneyTable = "fin_guarantee_money",
  letterTable = "fin_guarantee_letters";
// ---------- numbers ----------
/** The clock has no person, so a number names nobody. */
export function numberOf(s, series, day) {
  // The earnest money outside Tenders goes on in the series of Tenders, as it defined it.
  ensureSeries(s.deps.db, { companyId: s.c, series, createPermission: series === "EMD" ? "bd.emd.create" : "fin.guarantee.create", ...(series !== "EMD" && { format: "{PREFIX}-{SEQ:4}", reset: "NEVER" }) });
  return issueNumber(s.deps.db, { companyId: s.c, series, at: new Date(day + "T06:30:00Z") });
}
// ---------- the homes ----------
const homes = {
  PROJ: { table: "proj_guarantees", direction: "GIVEN", place: (s, r) => r.project_id },
  SUB: { table: "ctr_sub_guarantees", direction: "RECEIVED", place: (s, r) => r.project_id },
  // The earnest money of a tender keeps the number that Tenders gave it. It is here from
  // the day on which it was paid or the bank gave its guarantee.
  TENDER: {
    table: "tdr_emd",
    direction: "GIVEN",
    ready: (r) => r.kind === "EMD" && !!r.issued_on && r.form !== "EXEMPT",
    place: (s, r) => s.find("tdr_tenders", r.tender_id)?.filed_under,
    number: (r) => r.reference,
  },
};
function take(s, type, row) {
  const home = homes[type],
    project = home.place(s, row);
  if (!project || row.deleted_at || (home.ready && !home.ready(row))) return 0;
  if (s.one(`SELECT 1 FROM ${table} WHERE source_type=? AND source_id=? AND deleted_at IS NULL`, type, row.id)) return 0;
  const day = (row.issued_on ?? row.created_at).slice(0, 10);
  s.save(table, {
    project_id: project,
    number: home.number?.(row) ?? numberOf(s, "GTE", day),
    direction: home.direction,
    source_type: type,
    source_id: row.id,
    place: type === "TENDER" ? "HO" : "PROJECT",
  });
  return 1;
}
for (const [type, home] of Object.entries(homes))
  onSaved(home.table, (db, actor, id) => {
    // It never stops the save of a module: the next start of the server takes what is missing.
    db.exec("SAVEPOINT guarantee_number");
    try {
      const s = store({ db }, { companyId: actor.companyId, userId: "system" }),
        row = s.find(home.table, id);
      if (row) take(s, type, row);
      db.exec("RELEASE guarantee_number");
    } catch (error) {
      db.exec("ROLLBACK TO guarantee_number; RELEASE guarantee_number");
      console.error("Number of a guarantee failed", home.table, id, error.message);
    }
  });
/** What was saved before the register was there takes its number once. */
export function completeGuarantees(deps) {
  let taken = 0;
  for (const { id: companyId } of deps.db.prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL").all()) {
    const s = store(deps, { companyId, userId: "system" });
    for (const [type, home] of Object.entries(homes))
      for (const row of s.all(
        `SELECT x.* FROM ${home.table} x WHERE x.company_id=? AND x.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM ${table} g WHERE g.source_type=? AND g.source_id=x.id AND g.deleted_at IS NULL) ORDER BY x.created_at,x.id`,
        companyId,
        type,
      ))
        taken += take(s, type, row);
  }
  return taken;
}
// ---------- who sees what ----------
const projectsIn = (s) => s.all("SELECT * FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code", s.c);
/** `right` in each project that is shown. `whole` is true for a person who sees every
 * project of the company; only that person sees the limits of the banks. */
export function guaranteeScope(deps, a, right = guaranteesView) {
  const s = finScope(deps, a, right, guaranteesFlag),
    all = projectsIn(s),
    projects = all.filter((p) => can(a, right, { projectId: p.code }));
  check(projects.length, 403, "Finance access denied");
  return { deps, actor: a, s, projects, day: today(deps), whole: projects.length === all.length };
}
/** The scope of the clock: every project, and nobody who asks. */
export function companyScope(deps, companyId) {
  const s = store(deps, { companyId, userId: "system" });
  return { deps, actor: { companyId, userId: "system", roles: [] }, s, projects: projectsIn(s), day: today(deps), whole: true };
}
// ---------- the facts, from each home ----------
const percentIn = (text) => {
  const share = Number(String(text ?? "").match(/([\d.]+)\s*%/)?.[1]);
  return share > 0 ? Math.round(share * 100) : null;
};
// The guarantees of one client contract, with the words that Client billing works out.
function ofClient(g, p, rows) {
  const own = { ...g, projectId: p.code, projects: [p] },
    contract = contractRow(own),
    { facts, cover } = guaranteeFacts(own, contract),
    known = new Map(facts.map((f) => [f.id, f])),
    client = contract && partnerOf(g.s, contract.client_code),
    advances = facts.filter((f) => f.row.kind === "ADVANCE" && !(f.daysLeft < 0)).sort((a, b) => (a.row.valid_to ?? "").localeCompare(b.row.valid_to ?? "")),
    need = cover.over ? 0 : shareOf(cover.outstandingPaise, cover.bp ?? 10000),
    missing = Math.max(0, need - sum(advances.map((f) => f.row), "amount_paise")),
    share = percentIn(JSON.parse(contract?.terms || "{}")["Performance guarantee"]?.Rule),
    released = new Map(
      g.s
        .all(
          "SELECT guarantee_id id,sum(coalesce(released_paise,0)) n FROM bill_security_requests WHERE company_id=? AND project_id=? AND kind IN ('RETENTION','SECURITY') AND state IN ('RELEASED','CLOSED') AND deleted_at IS NULL GROUP BY guarantee_id",
          g.s.c,
          p.code,
        )
        .map((r) => [r.id, r.n]),
    );
  return rows.map((r) => {
    const f = known.get(r.source_id),
      x = f?.row ?? g.s.one("SELECT * FROM proj_guarantees WHERE company_id=? AND id=?", g.s.c, r.source_id),
      purpose =
        x.kind === "ADVANCE"
          ? { label: "Advance left", paise: cover.outstandingPaise }
          : x.kind === "PERFORMANCE"
            ? share && { label: "Asked by the contract", paise: shareOf(p.value_paise, share) }
            : { label: "Released against it", paise: released.get(x.id) ?? 0 };
    return {
      kind: x.kind,
      form: "GUARANTEE",
      partyCode: client?.code ?? null,
      party: client?.name ?? contract?.client_code ?? null,
      about: contract?.contract_no ?? null,
      bank: x.bank,
      instrument: x.number,
      amountPaise: x.amount_paise,
      issuedOn: x.issued_on,
      validTo: x.valid_to,
      claimUntil: x.claim_until,
      fileId: x.file_id,
      gone: !f && !x.returned_on,
      end: x.returned_on ? "RETURNED" : null,
      endedOn: x.returned_on,
      over: f?.word === "CAN_RETURN",
      neededUntil: f?.neededUntil ?? null,
      before: f?.before ?? null,
      purpose: purpose || null,
      coverPaise: x.kind === "ADVANCE" ? (missing && f === advances.at(-1) ? x.amount_paise + missing : null) : purpose?.paise || null,
      reduceToPaise: f?.reduceToPaise ?? null,
    };
  });
}
// A guarantee of a subcontractor, with the advance or the retention that it stands for.
function ofSubcontractor(g, r) {
  const { s, day } = g,
    x = s.find("ctr_sub_guarantees", r.source_id);
  if (!x) return { gone: true };
  const o = s.find("ctr_work_orders", x.work_order_id),
    own = { ...g, projectId: x.project_id, o, day },
    party = subcontractor(s, o.subcontractor_id),
    advance = x.purpose === "ADVANCE";
  let over, purpose;
  if (advance) {
    const { given, left } = orderAccounts(own);
    over = given > 0 && left <= 0;
    purpose = { label: "Advance left", paise: left };
  } else {
    const parts = portions(own, x.purpose),
      released = s.one(
        "SELECT coalesce(sum(amount_paise),0) n FROM ctr_retention_releases WHERE company_id=? AND guarantee_id=? AND state='APPROVED' AND deleted_at IS NULL",
        s.c,
        x.id,
      ).n;
    over = released > 0 && parts.every((p) => p.balance <= 0);
    purpose = { label: "Released against it", paise: released };
  }
  return {
    kind: x.purpose,
    form: "GUARANTEE",
    partyCode: party?.code ?? null,
    party: party?.name ?? null,
    about: o.reference,
    bank: x.bank,
    instrument: "•••• " + x.last_four,
    amountPaise: x.amount_paise,
    issuedOn: null,
    validTo: x.valid_to,
    claimUntil: null,
    end: x.returned_on ? "RETURNED" : null,
    endedOn: x.returned_on,
    claimOpen: x.decision === "Invoke approved",
    over,
    purpose,
    coverPaise: over ? null : purpose.paise || null,
  };
}
const tenderForms = { BANK_GUARANTEE: "GUARANTEE" },
  outcomes = { REFUNDED: "RETURNED", FORFEITED: "FORFEITED", TO_SECURITY: "TO_SECURITY" };
function ofTender(g, r) {
  const x = g.s.find("tdr_emd", r.source_id);
  if (!x) return { gone: true };
  const t = g.s.find("tdr_tenders", x.tender_id),
    party = partnerOf(g.s, x.payee);
  return {
    kind: "EMD",
    form: tenderForms[x.form] ?? x.form,
    partyCode: party?.code ?? null,
    party: x.payee,
    about: [t.reference, t.name_of_work].filter(Boolean).join(" · "),
    bank: x.bank,
    instrument: x.instrument_no,
    amountPaise: x.amount_paise,
    issuedOn: x.issued_on,
    validTo: x.valid_to,
    claimUntil: null,
    fileId: x.file_id,
    end: outcomes[x.outcome] ?? null,
    endedOn: x.outcome_on,
    // Won, lost or cancelled: the client has no more need of it.
    over: !!x.refund_due_on || ["WON", "LOST", "CANCELLED"].includes(t.stage),
  };
}
const ofOwn = (r, money) => ({
  kind: r.kind,
  form: r.form,
  partyCode: r.party_code,
  party: r.party_name,
  about: r.about,
  bank: r.bank,
  branch: r.branch,
  instrument: r.instrument_no,
  amountPaise: r.amount_paise,
  issuedOn: r.issued_on,
  validTo: r.valid_to,
  claimUntil: r.claim_until,
  fileId: r.file_id,
  end: r.end_word,
  endedOn: r.ended_on,
  over: !!r.over_on,
  neededUntil: r.needed_until,
  purpose: r.cover_paise ? { label: "Amount to cover", paise: r.cover_paise } : null,
  coverPaise: r.cover_paise,
  paying: isDeposit(r.form) && !money.some((m) => m.kind === "EMD_PAID" && m.state === "APPROVED"),
});
const totalOf = (money, kind) => sum(money.filter((m) => m.kind === kind && m.state === "APPROVED"), "amount_paise");
function finish(g, r, x, money) {
  const daysLeft = x.validTo && !isDeposit(x.form) ? daysAfter(x.validTo, g.day) : null,
    claimOpen = x.claimOpen || (!!r.claim_on && !r.claim_ended_on),
    facts = { neededUntil: null, reduceToPaise: null, purpose: null, before: null, branch: null, ...x, claimOpen };
  return {
    ...facts,
    id: r.id,
    version: r.version,
    number: r.number,
    projectId: r.project_id,
    place: r.place,
    direction: r.direction,
    source: r.source_type,
    sourceId: r.source_id,
    fileId: x.fileId ?? r.file_id,
    daysLeft,
    word: wordOf(facts, daysLeft),
    marginPaise: totalOf(money, "MARGIN") - totalOf(money, "MARGIN_BACK"),
    commissionPaise: totalOf(money, "COMMISSION"),
  };
}
const moneyRows = (g, codes) =>
  Map.groupBy(
    g.s.all(
      `SELECT * FROM ${moneyTable} WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND state<>'WITHDRAWN' AND deleted_at IS NULL ORDER BY on_day,reference`,
      g.s.c,
      codes,
    ),
    (m) => m.guarantee_id,
  );
/** Every guarantee and deposit of the projects of `g`, also the ones that came back.
 * `id` reads one of them. */
export function registerRows(g, { projects = g.projects, id = null } = {}) {
  const codes = JSON.stringify(projects.map((p) => p.code)),
    kept = g.s.all(
      `SELECT * FROM ${table} WHERE company_id=?1 AND project_id IN (SELECT value FROM json_each(?2)) AND (?3 IS NULL OR id=?3) AND deleted_at IS NULL ORDER BY number`,
      g.s.c,
      codes,
      id,
    ),
    money = moneyRows(g, codes),
    clients = Map.groupBy(
      kept.filter((r) => r.source_type === "PROJ"),
      (r) => r.project_id,
    ),
    out = [];
  for (const p of projects) {
    const rows = clients.get(p.code) ?? [];
    if (rows.length) ofClient(g, p, rows).forEach((x, i) => out.push([rows[i], x]));
  }
  for (const r of kept)
    if (r.source_type !== "PROJ") out.push([r, { SUB: ofSubcontractor, TENDER: ofTender }[r.source_type]?.(g, r) ?? ofOwn(r, money.get(r.id) ?? [])]);
  // A guarantee that its module took away without a return is no guarantee any more.
  return out.filter(([, x]) => !x.gone).map(([r, x]) => finish(g, r, x, money.get(r.id) ?? []));
}
/** One guarantee for a person with this right in its project. */
export function oneRow(deps, a, id, right = guaranteesView) {
  const g = guaranteeScope(deps, a, right),
    kept = g.s.find(table, String(id ?? ""));
  check(kept, 404, "Guarantee not found");
  check(
    g.projects.some((p) => p.code === kept.project_id),
    403,
    "Project access denied",
  );
  const [row] = registerRows(g, { projects: g.projects.filter((p) => p.code === kept.project_id), id: kept.id });
  check(row, 404, "Guarantee not found");
  return { g: { ...g, projectId: kept.project_id }, kept, row, money: moneyRows(g, JSON.stringify([kept.project_id])).get(kept.id) ?? [] };
}
// ---------- the limits of the banks ----------
/** Given by us and still a promise of the bank on this day: not returned, and its last day
 * or its last day for a claim is not over. This is also the memo of contingent liabilities. */
export const liveOn = (x, day) =>
  x.direction === "GIVEN" &&
  !isDeposit(x.form) &&
  (!x.issuedOn || x.issuedOn <= day) &&
  !(x.endedOn && x.endedOn <= day) &&
  (!x.validTo || [x.validTo, x.claimUntil ?? ""].sort().at(-1) >= day);
const plain = (name) =>
  String(name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9 ,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** "HDFC Bank, Kurnool" is a branch of "HDFC Bank". */
const isBank = (limit, bank) => {
  const name = plain(bank);
  return !!name && limit.names.some((n) => name === n || name.startsWith(n + ","));
};
export const limitRows = (s) =>
  s
    .all("SELECT * FROM fin_guarantee_limits WHERE company_id=? AND deleted_at IS NULL ORDER BY bank,valid_from DESC", s.c)
    .map((r) => ({ ...r, names: [r.bank, ...JSON.parse(r.names)].map(plain).filter(Boolean) }));
export function limitsOn(g, rows, day = g.day) {
  const live = rows.filter((x) => liveOn(x, day)),
    inForce = new Map();
  for (const r of limitRows(g.s)) if (r.valid_from <= day && !inForce.has(r.bank)) inForce.set(r.bank, r);
  const limits = [...inForce.values()],
    // The next guarantee of a new contract is measured by the largest performance guarantee that is out.
    largestPaise = Math.max(0, ...live.filter((x) => x.kind === "PERFORMANCE").map((x) => x.amountPaise)),
    banks = limits.map((l) => {
      const mine = live.filter((x) => isBank(l, x.bank)),
        usedPaise = sum(mine),
        freePaise = l.limit_paise - usedPaise;
      return {
        bank: l.bank,
        limitPaise: l.limit_paise,
        usedPaise,
        freePaise,
        count: mine.length,
        from: l.valid_from,
        sanction: l.sanction_ref,
        word: freePaise < 0 ? "OVER" : freePaise < largestPaise ? "TIGHT" : "FREE",
      };
    }),
    others = Map.groupBy(
      live.filter((x) => !limits.some((l) => isBank(l, x.bank))),
      (x) => x.bank ?? "",
    );
  return {
    on: day,
    banks,
    others: [...others].map(([bank, list]) => ({ bank: bank || null, usedPaise: sum(list), count: list.length })),
    largestPaise,
    // The memo of the note on contingent liabilities (ERP-187 reads it).
    contingent: {
      totalPaise: sum(live),
      count: live.length,
      byKind: [...Map.groupBy(live, (x) => x.kind)].map(([kind, list]) => ({ kind, paise: sum(list), count: list.length })),
    },
  };
}
/** The guarantees that we gave and that count on this day, for the note of the statements
 * and for the treasury (ERP-184, ERP-187). */
export const contingentOn = (deps, companyId, day) => {
  const g = companyScope(deps, companyId);
  return limitsOn(g, registerRows(g), day);
};
export const markFor = (x) => (x.end || x.over || x.paying ? null : markOf(x.daysLeft));
