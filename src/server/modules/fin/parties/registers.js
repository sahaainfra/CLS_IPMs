import { billFlag } from "../../../../shared/bill.js";
import { statementFlag } from "../../../../shared/subStatements.js";
import { can } from "../../../platform/authz/index.js";
import { billingFigures } from "../../bill/figures.js";
import { openReleases } from "../../bill/guaranteeWords.js";
import { openBills } from "../../bill/receipts.js";
import { isEnabled } from "../../core/flags.js";
import { book, heldOf } from "../../ctr/statements.js";
// What the modules know of a party and the books do not hold: its open bills
// with their day, the money held, guarantees, orders and what is to recover. The
// figures are part of the party ledger; a paper opens only for a person with the
// right to it in its project.
const first = "2000-01-01";
const on = (g, flag) =>
  isEnabled(g.deps.db, flag, g.deps.config.mode, g.a.companyId);
const link = (g, right, path, id, project) =>
  can(g.a, right, { projectId: project }) ? { path, id, project } : null;
const none = () => ({
  bills: [],
  waiting: [],
  notes: [],
  orders: [],
  guarantees: [],
  retention: 0,
  security: 0,
  withheld: 0,
  advance: 0,
});
const of = (map, code) => {
  if (!map.has(code)) map.set(code, none());
  return map.get(code);
};
const live = ["APPROVED", "ISSUED"];
// ---------- subcontractors: the papers of Subcontracts ----------
function subcontractors(g, day) {
  const found = new Map();
  if (!on(g, statementFlag)) return found;
  for (const p of g.codes) {
    const x = book(g.deps, g.a, p, { from: first, to: day }),
      firms = new Set([...x.orders, ...x.bills].map((d) => d.code));
    for (const code of firms) {
      const mine = (rows) => rows.filter((d) => d.code === code),
        own = {
          ...x,
          orders: mine(x.orders),
          bills: mine(x.bills),
          releases: mine(x.releases),
          advances: mine(x.advances),
          notes: mine(x.notes),
        },
        held = heldOf(own),
        r = of(found, code);
      r.retention += held.retention;
      r.security += held.security;
      r.advance += held.advance;
      for (const b of own.bills) {
        const row = {
          no: b.reference,
          kind: "Bill",
          project: p,
          day: b.billed_on,
          due: b.due_on,
          amountPaise: b.net_paise,
          link: link(g, "ctr.subbill.view", "/ctr/sub-bills", b.id, p),
        };
        if (b.state === "APPROVED" && b.approved_on <= day) {
          const open = b.net_paise - (b.paid_paise ?? 0);
          if (open > 0)
            r.bills.push({ ...row, openPaise: open, hold: b.hold || "" });
        } else if (["SUBMITTED", "RETURNED"].includes(b.state))
          r.waiting.push(row);
      }
      for (const n of own.notes)
        if (n.state === "APPROVED" && !x.onBills.has(n.id))
          r.notes.push({
            no: n.reference,
            words: n.words,
            project: p,
            day: n.day,
            amountPaise: n.amount_paise,
            link: link(g, "ctr.debitnote.view", "/ctr/debit-notes", n.id, p),
          });
      for (const o of own.orders) {
        r.orders.push({
          no: o.reference,
          title: o.title ?? "",
          project: p,
          state: o.state,
          valuePaise: o.value || o.amount_paise,
          billedPaise: o.billed,
          retentionPaise: o.retention,
          advancePaise: o.advance,
          link: link(
            g,
            "ctr.workorder.view",
            o.source === "OPENING"
              ? "/ctr/opening-work-orders"
              : "/ctr/work-orders",
            o.id,
            p,
          ),
        });
        const kept = g.s.all(
          "SELECT bank,last_four,amount_paise,valid_to FROM ctr_sub_guarantees WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL AND returned_on IS NULL ORDER BY valid_to",
          g.s.c,
          o.id,
        );
        for (const b of kept)
          r.guarantees.push({
            side: "THEIRS",
            bank: b.bank,
            number: b.last_four ? "•••• " + b.last_four : "",
            amountPaise: b.amount_paise,
            validTo: b.valid_to,
            order: o.reference,
          });
        // An order that began before the ERP names only the day of its guarantee.
        if (!kept.length && o.guarantee_to)
          r.guarantees.push({
            side: "THEIRS",
            bank: "",
            number: o.guarantee_no ?? "",
            amountPaise: null,
            validTo: o.guarantee_to,
            order: o.reference,
          });
      }
    }
  }
  return found;
}
// ---------- clients: the papers of Client billing ----------
function clients(g, day) {
  const found = new Map();
  if (!on(g, billFlag)) return found;
  for (const c of g.s.all(
    "SELECT project_id project,client_code code,contract_no,original_paise FROM proj_contracts WHERE company_id=? AND deleted_at IS NULL AND client_code IS NOT NULL AND project_id IN (SELECT value FROM json_each(?)) ORDER BY project_id",
    g.s.c,
    JSON.stringify(g.codes),
  )) {
    const one = {
        deps: g.deps,
        actor: g.a,
        s: g.s,
        projectId: c.project,
        projects: g.s.all(
          "SELECT * FROM proj_projects WHERE company_id=? AND code=?",
          g.s.c,
          c.project,
        ),
        day,
      },
      f = billingFigures(one),
      r = of(found, c.code);
    r.retention += f.retentionPaise;
    r.security += f.securityPaise;
    r.withheld += f.withheldPaise;
    r.advance += f.advanceOutstandingPaise;
    const papers = g.s.all(
        "SELECT id,reference,state,submitted_on,gross_paise,certified_paise,certified_net_paise FROM bill_bills WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
        g.s.c,
        c.project,
      ),
      by = new Map(papers.map((b) => [b.id, b])),
      open = (id) =>
        link(g, "bill.home.view", "/bill/client-bills", id, c.project);
    for (const b of openBills(one))
      r.bills.push({
        no: b.reference,
        kind: "Certified bill",
        project: c.project,
        day: by.get(b.id)?.submitted_on ?? null,
        due: b.dueOn,
        amountPaise: b.netPaise,
        openPaise: b.openPaise,
        hold: "",
        link: open(b.id),
      });
    // Retention and deposit that the client released and did not pay yet (ERP-140).
    for (const x of openReleases(one).filter((x) => x.openPaise > 0))
      r.bills.push({
        no: x.reference,
        kind: "Released money",
        project: c.project,
        day: x.on_day,
        due: x.on_day,
        amountPaise: x.amountPaise,
        openPaise: x.openPaise,
        hold: "",
        link: link(g, "bill.home.view", "/bill/guarantees", x.id, c.project),
      });
    for (const b of papers.filter((x) => x.state === "SUBMITTED"))
      r.waiting.push({
        no: b.reference,
        kind: "Sent to the client",
        project: c.project,
        day: b.submitted_on,
        due: null,
        amountPaise: b.gross_paise,
        link: open(b.id),
      });
    r.orders.push({
      no: c.contract_no,
      title: "",
      project: c.project,
      state: "",
      valuePaise: c.original_paise,
      billedPaise: f.billedPaise,
      certifiedPaise: f.certifiedPaise,
      receivedPaise: f.receivedPaise,
      deductionsPaise: f.retentionPaise + f.securityPaise + f.withheldPaise,
      link: null,
    });
    for (const x of g.s.all(
      "SELECT number,bank,amount_paise,valid_to FROM proj_guarantees WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY valid_to",
      g.s.c,
      c.project,
    ))
      r.guarantees.push({
        side: "OURS",
        bank: x.bank ?? "",
        number: x.number,
        amountPaise: x.amount_paise,
        validTo: x.valid_to,
        order: c.project,
      });
  }
  return found;
}
// ---------- suppliers: the orders of Procurement ----------
function suppliers(g) {
  const found = new Map();
  for (const o of g.s.all(
    `SELECT o.id,o.reference,o.type,o.project_id project,o.state,o.amount_paise amount,p.code FROM proc_orders o JOIN mdm_catalog p ON p.id=o.vendor_id
     WHERE o.company_id=? AND o.deleted_at IS NULL AND o.project_id IN (SELECT value FROM json_each(?)) AND o.state IN (SELECT value FROM json_each(?)) ORDER BY o.reference`,
    g.s.c,
    JSON.stringify(g.codes),
    JSON.stringify(live),
  ))
    of(found, o.code).orders.push({
      no: o.reference,
      title: "",
      project: o.project,
      state: o.state,
      valuePaise: o.amount,
      billedPaise: null,
      link: link(g, "proc.order.view", "/proc/orders", o.id, o.project),
    });
  return found;
}
/** @type {Record<string,(g:any,day:string)=>Map<string,any>>} */
const readers = { subcontractors, clients, suppliers },
  // The kinds whose module keeps the bills and the money held.
  keepers = new Set(["subcontractors", "clients"]);
/** The open bills of a kind of party come from the module that keeps them. A
 * module of a later step puts its own reader here. */
export function registerPartyFacts(type, read) {
  const old = [readers[type], keepers.has(type)];
  readers[type] = read;
  keepers.add(type);
  return () => {
    readers[type] = old[0];
    if (!old[1]) keepers.delete(type);
  };
}
export const factsOf = (g, type, day) => readers[type]?.(g, day) ?? new Map();
/** Whether the facts of a kind of party hold its bills. Without them the page
 * shows what the books say, and no due day. */
export const keepsBills = (type) => keepers.has(type);
