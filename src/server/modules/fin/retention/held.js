// The money held on both sides, read from the modules that keep it: retention, security
// deposit and withheld milestone money with our clients from Client billing (Step 22), and
// retention and deposit of subcontractors from Subcontracts (Step 17). Nothing is stored
// here. ERP-183 reads `expectedReleases` for the cash flow.
import { guaranteeFlag } from "../../../../shared/bill.js";
import { requestOpen } from "../../../../shared/billGuarantees.js";
import { discountOption, heldAccounts, retentionFlag, retentionView, soonDays } from "../../../../shared/finRetention.js";
import { partyLedgers } from "../../../../shared/finParties.js";
import { can } from "../../../platform/authz/index.js";
import { contractDates, contractRow } from "../../bill/guaranteeWords.js";
import { moneyOf } from "../../bill/moneyWithClient.js";
import { isEnabled } from "../../core/flags.js";
import { days, endOfPeriod, flag as subFlag, portions, terms } from "../../ctr/financeLedger.js";
import { check } from "../../eng/validators.js";
import { projectRows } from "../../proj/index.js";
import { today } from "../../updates/store.js";
import { finScope } from "../access.js";
import { optionValue } from "../options.js";
import { sums } from "../parties/ledgers.js";
const on = (g, flag) => isEnabled(g.deps.db, flag, g.deps.config.mode, g.s.c);
export function heldScope(deps, a, projectId = "all") {
  const s = finScope(deps, a, retentionView, retentionFlag),
    allowed = projectRows(deps.db, s.c, (p) => can(a, retentionView, { projectId: p })),
    asked = projectId && projectId !== "all" ? String(projectId) : null;
  check(!asked || allowed.some((p) => p.code === asked), 403, "Project access denied");
  const projects = asked ? allowed.filter((p) => p.code === asked) : allowed;
  return { deps, a, s, day: today(deps), projects, codes: projects.map((p) => p.code), company: !asked && can(a, retentionView, { projectId: null }) };
}
/** One project in the shape that Client billing and Subcontracts read. */
export const projectOf = (g, code) => ({
  deps: g.deps,
  actor: g.a,
  s: g.s,
  projectId: code,
  projects: g.s.all("SELECT * FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL", g.s.c, code),
  day: g.day,
});
const partner = (s, code) => s.one("SELECT code,name FROM mdm_catalog WHERE company_id=? AND page='partners' AND code=? AND deleted_at IS NULL ORDER BY state='APPROVED' DESC LIMIT 1", s.c, code) ?? { code, name: code };
// The word by the nearest day of what is still held.
function wordOf({ balancePaise, duePaise, on: day, inExchange = false }, today) {
  if (!balancePaise) return { word: "RELEASED", days: null };
  if (duePaise > 0) return { word: inExchange ? "GUARANTEE" : "DUE", days: null };
  if (!day) return { word: "UNKNOWN", days: null };
  const left = days(today, day);
  return left >= 0 && left <= soonDays ? { word: "SOON", days: left } : { word: "NOT_DUE", days: left };
}
const nearest = (parts) =>
  parts
    .filter((p) => p.amountPaise && !p.met && p.on)
    .map((p) => p.on)
    .sort()[0] ?? null;
// ---------- with the clients ----------
function clientRows(g, p) {
  const one = projectOf(g, p.code),
    contract = contractRow(one);
  if (!on(g, guaranteeFlag) || contract?.approval !== "APPROVED") return [];
  const m = moneyOf(one),
    party = partner(g.s, contract.client_code),
    base = { side: "client", projectId: p.code, projectName: p.name, contractNo: contract.contract_no, party },
    asked = new Map(
      g.s
        .all(
          "SELECT id,kind,reference,state FROM bill_security_requests WHERE company_id=? AND project_id=? AND kind IN ('RETENTION','SECURITY') AND state IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL",
          g.s.c,
          p.code,
          JSON.stringify([...requestOpen, "RELEASED"]),
        )
        .map((r) => [r.kind, { id: r.id, reference: r.reference, state: r.state }]),
    ),
    kept = [m.retention, m.security].filter((x) => x?.deductedPaise).map((x) => {
      const due = x.release.parts.filter((q) => q.amountPaise),
        row = {
          ...base,
          id: ["client", p.code, x.kind].join(":"),
          kind: x.kind,
          no: null,
          heldPaise: x.deductedPaise,
          releasedPaise: x.releasedPaise,
          balancePaise: x.heldPaise,
          rule: x.release.text,
          inExchange: x.release.inExchange,
          parts: due.map(({ part, bp, on, met, amountPaise }) => ({ part, bp, on, met, amountPaise })),
          on: nearest(due),
          planned: !m.dates.completedOn,
          duePaise: x.release.duePaise,
          request: asked.get(x.kind) ?? null,
        };
      return { ...row, ...wordOf(row, g.day) };
    }),
    withheld = g.s
      .all(
        `SELECT w.id,w.reference,r.reference code,w.amount_paise amount,w.refund_rule rule,w.state FROM bill_withheld w JOIN proj_records r ON r.id=w.milestone_id
         WHERE w.company_id=? AND w.project_id=? AND w.deleted_at IS NULL ORDER BY w.reference`,
        g.s.c,
        p.code,
      )
      .map((w) => {
        const open = m.withheld.find((x) => x.id === w.id),
          back = w.state === "REFUNDED",
          lost = w.state === "LOST" || !!open?.lost;
        return {
          ...base,
          id: ["client", p.code, "WITHHELD", w.id].join(":"),
          kind: "WITHHELD",
          no: w.reference + " " + w.code,
          heldPaise: w.amount,
          releasedPaise: back ? w.amount : 0,
          balancePaise: back ? 0 : w.amount,
          rule: w.rule,
          inExchange: false,
          parts: back ? [] : [{ part: open?.byCompletion ? "COMPLETION" : null, bp: null, on: open?.on ?? null, met: !!open?.met, amountPaise: w.amount }],
          on: open?.on ?? null,
          planned: true,
          duePaise: 0,
          request: null,
          word: back ? "RELEASED" : lost ? "LOST" : open?.byCompletion || w.state === "REFUND_ASKED" ? "REFUNDABLE" : "NOT_DUE",
          days: null,
        };
      });
  return [...kept, ...withheld];
}
// ---------- with us ----------
// The day on which a part of a work order is due. Until the work is certified it is planned:
// from the last day of the order and its own defects months, or for an order of before the
// ERP, which has no terms here, with the end of the defects period of the client's contract.
function dayOf(o, x, dates) {
  if (x.end) return { on: x.end, half: x.start, planned: false };
  const start = x.start ?? o.ends_on ?? dates.completionOn,
    months = x.months || terms(o).defectsMonths || 0;
  return { on: months ? endOfPeriod(start, months) : (dates.defectsEndOn ?? start), half: start, planned: true };
}
function orderRows(g, p, dates) {
  const one = projectOf(g, p.code);
  return g.s
    .all(
      `SELECT o.*,c.code party_code,c.name party_name FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE o.company_id=? AND o.project_id=? AND o.state IN ('APPROVED','ISSUED','CLOSED') AND o.deleted_at IS NULL ORDER BY o.reference`,
      g.s.c,
      p.code,
    )
    .flatMap((o) =>
      ["RETENTION", "SECURITY"].flatMap((kind) =>
        portions({ ...one, o }, kind)
          .filter((x) => x.held > 0)
          .map((x) => {
            const when = dayOf(o, x, dates),
              half = x.rule.startsWith("Half") ? Math.max(0, Math.floor(x.held / 2) - x.released) : 0,
              parts = [
                { part: "COMPLETION", bp: 5000, on: when.half, met: !!x.start && x.start <= g.day, amountPaise: half },
                { part: "DEFECTS", bp: half ? 5000 : 10000, on: when.on, met: !!x.end && x.end <= g.day, amountPaise: x.balance - half },
              ].filter((q) => q.amountPaise > 0),
              asked = g.s.one(
                `SELECT id,reference,state,guarantee_id FROM ctr_retention_releases WHERE company_id=? AND work_order_id=? AND kind=? AND part_id IS ? AND state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL ORDER BY reference DESC LIMIT 1`,
                g.s.c,
                o.id,
                kind,
                x.partId,
              ),
              row = {
                side: "ours",
                id: ["ours", o.id, kind, x.partId ?? ""].join(":"),
                projectId: p.code,
                projectName: p.name,
                contractNo: o.reference,
                orderId: o.id,
                party: { code: o.party_code, name: o.party_name },
                kind,
                no: x.part === "Work order" ? null : x.part,
                heldPaise: x.held,
                releasedPaise: x.released,
                balancePaise: x.balance,
                rule: x.rule,
                inExchange: !!asked?.guarantee_id,
                parts,
                on: nearest(parts),
                planned: when.planned,
                duePaise: Math.max(0, x.dueAmount - x.reserved),
                availablePaise: x.available,
                partId: x.partId,
                request: asked ? { id: asked.id, reference: asked.reference, state: asked.state } : null,
              };
            return { ...row, ...(asked?.guarantee_id ? { word: "GUARANTEE", days: null } : wordOf({ ...row, duePaise: x.dueAmount }, g.day)) };
          }),
      ),
    );
}
const ourRows = (g, p) => {
  if (!on(g, subFlag)) return [];
  const one = projectOf(g, p.code);
  return orderRows(g, p, contractDates(one));
};
export const heldRows = (g, side) => g.projects.flatMap((p) => (side === "client" ? clientRows(g, p) : ourRows(g, p)));
// ---------- the same in the books ----------
// Each balance beside its ledger account, by party and project. What the books hold of a
// party that no paper names is a row too, so that nothing stays unseen.
export function bookMatch(g, side, rows) {
  const ledger = partyLedgers[side === "client" ? "clients" : "subcontractors"],
    accounts = heldAccounts[side],
    sign = side === "client" ? 1 : -1,
    found = new Map(),
    place = (projectId, code, kind, more) => {
      const key = [projectId, code, kind].join("|");
      if (!found.has(key)) found.set(key, { projectId, party: { code, name: code }, kind, account: accounts[kind], papersPaise: 0, booksPaise: 0, ...more });
      return found.get(key);
    };
  for (const r of rows) {
    const x = place(r.projectId, r.party.code, r.kind, { party: r.party, projectName: r.projectName });
    x.papersPaise += r.word === "LOST" ? 0 : r.balancePaise;
  }
  const kinds = Object.fromEntries(Object.entries(accounts).map(([k, code]) => [code, k]));
  for (const b of sums(g, ledger, Object.values(accounts), { to: g.day })) {
    const x = place(b.project, b.party, kinds[b.account], { party: partner(g.s, b.party), projectName: g.projects.find((p) => p.code === b.project)?.name ?? b.project });
    x.booksPaise += sign * b.net;
  }
  return [...found.values()]
    .filter((x) => x.papersPaise || x.booksPaise)
    .map((x) => ({ ...x, differencePaise: x.booksPaise - x.papersPaise, word: x.booksPaise === x.papersPaise ? "EQUAL" : "DIFFERENCE" }));
}
// ---------- the days of the money ----------
/** Every part that is still held, with its day: in from the clients, out to the
 * subcontractors. A part whose day has come and was not released is due today. */
export const expectedReleases = (g, rows) =>
  rows
    .filter((r) => r.word !== "LOST")
    .flatMap((r) => r.parts.map((p) => ({ side: r.side, way: r.side === "client" ? "IN" : "OUT", projectId: r.projectId, party: r.party.name, kind: r.kind, no: r.no ?? r.contractNo, on: p.on && p.on < g.day ? g.day : p.on, planned: r.planned, amountPaise: p.amountPaise })))
    .sort((a, b) => (a.on ?? "9999").localeCompare(b.on ?? "9999") || a.projectId.localeCompare(b.projectId));
export function byMonth(list) {
  const months = new Map();
  for (const x of list) {
    const month = x.on?.slice(0, 7) ?? null;
    if (!months.has(month)) months.set(month, { month, inPaise: 0, outPaise: 0 });
    months.get(month)[x.way === "IN" ? "inPaise" : "outPaise"] += x.amountPaise;
  }
  return [...months.values()].sort((a, b) => (a.month ?? "9999").localeCompare(b.month ?? "9999"));
}
/** The value today of money that comes on a day, at a rate a year. Only with the option of
 * the company, and only to show: the books keep the face value. */
export const presentValue = (amountPaise, bp, from, to) => (to && to > from ? Math.round(amountPaise / (1 + bp / 10000) ** (days(from, to) / 365)) : amountPaise);
export function discounted(g, rows) {
  const option = optionValue(g.s, discountOption),
    shown = option.on === true && option.discountBp > 0;
  return {
    on: option.on === true,
    bp: option.discountBp ?? 0,
    of: (r) => (shown ? r.parts.reduce((n, p) => n + presentValue(p.amountPaise, option.discountBp, g.day, p.on), 0) : null),
    totalPaise: shown ? rows.reduce((n, r) => n + r.parts.reduce((m, p) => m + presentValue(p.amountPaise, option.discountBp, g.day, p.on), 0), 0) : null,
  };
}
