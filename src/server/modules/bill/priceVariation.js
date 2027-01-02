// Price variation by the formula of the contract (ERP-136). The server takes the value of
// the work of the period from the bills, the shares and the base month from the contract,
// and the indices from the one shared table (ctr_pv_indices), which Subcontracts reads too.
// What is missing is named and nothing is estimated: a statement that waits has no line in
// its bill. The bill is an ESCALATION bill and goes the way of every other bill.
import {
  billCheck,
  billPrefix,
  billPrepare,
  billsPath,
  homeView,
  variationFlag as flag,
} from "../../../shared/bill.js";
import { statementWords } from "../../../shared/billPrice.js";
import { can } from "../../platform/authz/index.js";
import { componentPaise } from "../ctr/priceFormula.js";
import { checkIndex, enterIndex, indicesOf } from "../ctr/priceIndices.js";
import { check } from "../eng/validators.js";
import { own } from "../proj/provision.js";
import { moneyView } from "../../../shared/subcontracts.js";
import { atomic, instant } from "../updates/store.js";
import { billNumber, billProjects, billScope, clientPaper, dayOf, linkPaper, may, online } from "./service.js";
import { itemsOf, noteTyped, settle } from "./bills.js";
import { sum } from "./calc.js";
import { registerGate } from "./gates.js";
import { contractRules } from "./options.js";
import { photosShown } from "../qa/testFiles.js";
const table = "bill_escalation_statements",
  bills = "bill_bills",
  parse = JSON.parse,
  open = "NOT IN ('WITHDRAWN','SUPERSEDED')";
const monthsOf = (from, to) => {
    const out = [];
    for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addMonths(m, 1)) out.push(m);
    return out;
  },
  addMonths = (month, n) => {
    const [y, m] = month.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
  },
  lastDay = (month) => {
    const [y, m] = month.split("-").map(Number);
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  };
// The formula as the contract has it. null: the contract has no price variation.
export function formulaOf({ contract, terms, opt }) {
  const clause = parse(contract.terms || "{}")["Price escalation"] ?? {};
  if (!opt("price_variation")) return null;
  return {
    basis: clause.Basis ?? null,
    baseMonth: /^\d{4}-\d{2}$/.test(clause["Base month"] ?? "") ? clause["Base month"] : null,
    cycle: terms.price.cycle,
    value: terms.price.value,
    parts: terms.price.parts,
    components: terms.price.components,
  };
}
// ---------- the statement ----------
// The value of the work in the period: the bills of work whose last day lies in it, without
// any escalation, and without secured advance, which is no work.
function workValue(g, formula, from, to) {
  const waiting = [],
    parts = formula.parts.map((p) => p.partId),
    rows = g.s
      .all(
        `SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND bill_kind_detail<>'ESCALATION' AND period_to BETWEEN ? AND ? AND state ${open} AND deleted_at IS NULL ORDER BY period_to,reference`,
        g.s.c,
        g.projectId,
        from,
        to,
      )
      .map((b) => {
        const certified = formula.value === "CERTIFIED",
          ready = certified ? b.state === "CERTIFIED" : ["SUBMITTED", "CERTIFIED"].includes(b.state);
        if (!ready) waiting.push({ kind: certified ? "BILL" : "NOT_SENT", of: b.reference });
        const paid = certified || b.state === "CERTIFIED";
        let valuePaise = paid ? (b.certified_paise ?? 0) : b.gross_paise;
        if (parts.length) {
          const items = itemsOf(g, b.id).filter((i) => !i.held);
          if (!items.some((i) => i.part_id)) waiting.push({ kind: "PARTS", of: b.reference });
          valuePaise = items.filter((i) => parts.includes(i.part_id)).reduce((n, i) => n + (paid ? (i.certified_paise ?? 0) : i.amount_paise), 0);
        }
        return { id: b.id, reference: b.reference, periodTo: b.period_to, state: b.state, valuePaise: ready ? valuePaise : 0, ready };
      });
  if (!rows.length) waiting.push({ kind: "NO_WORK" });
  return { rows, waiting, valuePaise: sum(rows, "valuePaise") };
}
// Everything that the statement of this period says, worked out now. Nothing is written.
export function workOut(g, rules, from, to) {
  const formula = formulaOf(rules),
    waiting = [],
    named = formula.components.every((c) => c.index);
  if (!formula.components.length || !named || !formula.value || !formula.cycle) waiting.push({ kind: "FORMULA" });
  if (!formula.baseMonth) waiting.push({ kind: "BASE" });
  const work = workValue(g, formula, from, to),
    months = monthsOf(from, to),
    list = indicesOf(g),
    // One line for a month, also when two indices of it are missing.
    lack = new Map(),
    value = (name, month) => {
      const i = list.find((x) => x.name === name && x.month === month);
      if (!i?.checkedAt) {
        const kind = i ? "UNCHECKED" : "INDEX",
          key = month;
        if (lack.get(key)?.kind !== "INDEX") lack.set(key, { kind, of: month, names: [...(lack.get(key)?.names ?? []), name] });
        else lack.get(key).names.push(name);
        return null;
      }
      return i.valueMilli;
    },
    components =
      named && formula.baseMonth
        ? formula.components.map((c) => {
            const baseMilli = value(c.index, formula.baseMonth),
              current = months.map((m) => value(c.index, m)),
              known = baseMilli && current.every(Boolean);
            return {
              name: c.name,
              index: c.index,
              bp: c.bp,
              baseMilli,
              months: months.map((month, i) => ({ month, valueMilli: current[i] })),
              amountPaise: known ? componentPaise(work.valuePaise, c.bp, baseMilli, current) : null,
            };
          })
        : [];
  waiting.push(...[...lack.values()].sort((a, b) => a.of.localeCompare(b.of)), ...work.waiting);
  return {
    valuePaise: work.valuePaise,
    bills: work.rows,
    baseMonth: formula.baseMonth,
    valueFrom: formula.value,
    components,
    waiting,
    amountPaise: waiting.length ? 0 : sum(components),
  };
}
export const statementOf = (g, billId) =>
  g.s.one("SELECT * FROM bill_escalation_statements WHERE company_id=? AND bill_id=? AND deleted_at IS NULL", g.s.c, billId);
// Writes the statement of a draft, and its one line. A statement that waits, or that comes
// to nothing or less, leaves the bill without a line, so that it cannot leave.
export function fillStatement(g, rules, billId) {
  const bill = g.s.find(bills, billId),
    w = workOut(g, rules, bill.period_from, bill.period_to),
    old = statementOf(g, billId),
    ready = !w.waiting.length && w.amountPaise > 0;
  for (const i of itemsOf(g, billId)) g.s.save("bill_client_bill_items", { deleted_at: instant(g.deps) }, i);
  g.s.save(
    table,
    {
      project_id: g.projectId,
      bill_id: billId,
      value_paise: w.valuePaise,
      amount_paise: w.amountPaise,
      working_json: JSON.stringify({ bills: w.bills, baseMonth: w.baseMonth, valueFrom: w.valueFrom, components: w.components }),
      waiting_json: JSON.stringify(w.waiting),
      worked_at: instant(g.deps),
    },
    old,
  );
  if (ready) {
    const code = bill.reference.split("/").at(-1);
    g.s.save("bill_client_bill_items", {
      project_id: g.projectId,
      bill_id: billId,
      position: 1,
      item_kind: "ESCALATION",
      item_code: code,
      description: w.components.map((c) => c.name).join(", ") + " · " + bill.period_from.slice(0, 7) + (bill.period_from.slice(0, 7) === bill.period_to.slice(0, 7) ? "" : " – " + bill.period_to.slice(0, 7)),
      amount_paise: w.amountPaise,
      cumulative_paise: w.amountPaise,
    });
  }
  // From now on the ERP answers for the bill, also where its draft began on paper.
  g.s.save(bills, { source: "ERP", ...(bill.source === "EARLIER" && { note: null }) }, g.s.find(bills, billId));
  return settle(g, rules, billId);
}
const lastOne = (g) =>
  g.s.one(
    `SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND bill_kind_detail='ESCALATION' AND state ${open} AND deleted_at IS NULL ORDER BY period_to DESC,reference DESC LIMIT 1`,
    g.s.c,
    g.projectId,
  );
// The period after the last statement, in the cycle of the contract. Without one it begins
// with the first bill that the ERP knows.
function nextPeriod(g, formula) {
  const last = lastOne(g),
    first = g.s.one(
      `SELECT min(period_from) n FROM bill_bills WHERE company_id=? AND project_id=? AND bill_kind_detail<>'ESCALATION' AND state ${open} AND deleted_at IS NULL`,
      g.s.c,
      g.projectId,
    ).n,
    start = last ? addMonths(last.period_to.slice(0, 7), 1) : (first ?? g.day).slice(0, 7),
    [year, month] = start.split("-").map(Number),
    end = formula.cycle === "MONTHLY" ? start : addMonths(start, 2 - ((month - 1) % 3));
  return { from: `${year}-${String(month).padStart(2, "0")}-01`, to: lastDay(end) };
}
export function saveStatement(deps, r) {
  online(r.body);
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billPrepare, flag),
    rules = contractRules(g),
    formula = formulaOf(rules);
  check(formula, 409, "The contract has no price variation");
  // Without "every month" or "every quarter" nobody knows the next period.
  check(b.billId || formula.cycle, 422, "The terms have no formula with its indices");
  const old = b.billId ? own(g, bills, b.billId) : null;
  if (old) {
    check(old.bill_kind_detail === "ESCALATION", 422, "Choose a price variation bill");
    check(old.state === "DRAFT", 409, "A bill that was sent does not change");
  }
  return atomic(deps.db, () => {
    let id = old?.id;
    if (!old) {
      const next = nextPeriod(g, formula),
        from = b.periodFrom ? dayOf(b.periodFrom, "Check the period", { needed: true }) : next.from,
        to = b.periodTo ? dayOf(b.periodTo, "Check the period", { needed: true }) : next.to;
      // The indices are of whole months.
      check(from.endsWith("-01") && to === lastDay(to.slice(0, 7)) && from <= to, 422, "A statement is for whole months");
      check(from <= g.day, 422, "This period has not begun yet");
      check(
        !g.s.one(
          `SELECT 1 FROM bill_bills WHERE company_id=? AND project_id=? AND bill_kind_detail='ESCALATION' AND state ${open} AND period_from<=? AND period_to>=? AND deleted_at IS NULL`,
          g.s.c,
          g.projectId,
          to,
          from,
        ),
        409,
        "This period has its statement already",
      );
      // The contract goes on with its own numbers: ESC-04, PA-15.
      const prefix = lastOne(g)?.reference.match(/\/([A-Z]+)-\d+$/)?.[1] ?? billPrefix("ESCALATION");
      id = g.s.save(bills, {
        project_id: g.projectId,
        contract_id: rules.contract.id,
        reference: billNumber(g, prefix),
        bill_kind_detail: "ESCALATION",
        period_from: from,
        period_to: to,
      });
    }
    fillStatement(g, rules, id);
    noteTyped(g, id, b);
    return statementView(g, g.s.find(bills, id));
  });
}
// ---------- the indices ----------
export function putIndex(deps, r, key) {
  online(r.body);
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billPrepare, flag),
    file = b.fileId ? clientPaper(g, b.fileId, "Attach the paper of the index") : null;
  return atomic(deps.db, () => {
    const id = enterIndex(g, b, file);
    if (file) linkPaper(g, "ctr_pv_indices", id, file, b.name.trim() + " " + b.month, key);
    return { id };
  });
}
// Another person compares it with its paper. Only then it counts.
export function passIndex(deps, r) {
  online(r.body);
  const { actor, body: b = {}, params } = r,
    g = billScope(deps, actor, b.projectId, billCheck, flag);
  return atomic(deps.db, () => {
    checkIndex(g, params.id);
    return { id: params.id };
  });
}
// ---------- reading ----------
function wordOf(bill, s) {
  if (bill.client_state === "PAID") return "PAID";
  if (bill.state !== "DRAFT") return bill.state;
  if (!s) return bill.gross_paise ? "DRAFT" : "WAITING";
  if (parse(s.waiting_json).length) return "WAITING";
  return s.amount_paise > 0 ? "DRAFT" : "NOT_PAYABLE";
}
// What the subcontractors got for the same months, for people who may see their money.
function passedDown(g, from, to) {
  if (!can(g.actor, "ctr.subbill.view", { projectId: g.projectId }) || !can(g.actor, moneyView, { projectId: g.projectId })) return null;
  return g.s
    .all(
      `SELECT p.working,p.month,o.reference work_order,b.reference bill,f.partner_id,m.name FROM ctr_pv_periods p JOIN ctr_bills b ON b.id=p.bill_id JOIN ctr_work_orders o ON o.id=p.work_order_id
       LEFT JOIN ctr_subcontractors f ON f.id=o.subcontractor_id LEFT JOIN mdm_catalog m ON m.id=f.partner_id
       WHERE p.company_id=? AND p.project_id=? AND p.month BETWEEN ? AND ? AND b.state NOT IN ('CANCELLED','WITHDRAWN') AND b.deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY p.month,o.reference`,
      g.s.c,
      g.projectId,
      from.slice(0, 7),
      to.slice(0, 7),
    )
    .map((p) => ({ month: p.month, workOrder: p.work_order, bill: p.bill, firm: p.name, amountPaise: parse(p.working).amountPaise }));
}
function statementView(g, bill) {
  const s = statementOf(g, bill.id),
    down = passedDown(g, bill.period_from, bill.period_to);
  return {
    billId: bill.id,
    version: bill.version,
    projectId: bill.project_id,
    reference: bill.reference,
    revision: bill.revision,
    periodFrom: bill.period_from,
    periodTo: bill.period_to,
    state: bill.state,
    word: wordOf(bill, s),
    wordText: statementWords[wordOf(bill, s)],
    amountPaise: s ? s.amount_paise : bill.gross_paise,
    valuePaise: s?.value_paise ?? null,
    certifiedPaise: bill.certified_paise,
    netPaise: bill.net_paise,
    certifiedOn: bill.certified_on,
    receivedOn: bill.paid_on,
    note: bill.note,
    madeBy: g.s.person(s?.created_by ?? bill.created_by)?.name ?? null,
    workedAt: s?.worked_at ?? null,
    working: s ? parse(s.working_json) : null,
    waiting: s ? parse(s.waiting_json) : [],
    down,
    downPaise: down && sum(down),
    link: `${billsPath}?project=${bill.project_id}&id=${bill.id}`,
  };
}
export function listStatements(deps, { actor, query: q = {} }) {
  const scopes = billProjects(deps, actor, q.projectId, homeView, flag).map((p) => billScope(deps, actor, p.code, homeView, flag));
  return {
    today: scopes[0].day,
    projects: scopes.map((g) => {
      const rules = contractRules(g),
        formula = formulaOf(rules),
        names = [...new Set((formula?.components ?? []).map((c) => c.index).filter(Boolean))],
        enter = may(g, billPrepare),
        pass = may(g, billCheck),
        next = formula?.cycle ? nextPeriod(g, formula) : null;
      return {
        projectId: g.projectId,
        projectName: g.projects[0].name,
        contractNo: rules.contract.contract_no,
        formula,
        names,
        // The whole table of the project: the names of the contract, and of the subcontracts.
        indices: indicesOf(g).map(({ enteredBy, sourceFileId, ...i }) => ({
          ...i,
          file: sourceFileId ? (photosShown(g, [sourceFileId])[0] ?? null) : null,
          enteredBy: g.s.person(enteredBy)?.name ?? null,
          canCheck: pass && !i.checkedAt && enteredBy !== g.s.me,
        })),
        statements: g.s
          .all(
            `SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND bill_kind_detail='ESCALATION' AND state ${open} AND deleted_at IS NULL ORDER BY period_to DESC,reference DESC LIMIT 60`,
            g.s.c,
            g.projectId,
          )
          .map((b) => statementView(g, b)),
        next,
        can: { enter: enter && !!formula, make: enter && !!next && next.from <= g.day },
      };
    }),
  };
}
// ---------- the line of the checklist ----------
// An escalation bill leaves only when its statement is complete and is still the same. Any
// other bill says where the statement of its days stands; it never waits for it.
registerGate("PRICE_VARIATION", (g, bill) => {
  if (bill.bill_kind_detail === "ESCALATION") {
    const s = statementOf(g, bill.id);
    if (!s) return { reason: "Work out the statement of this bill first" };
    if (["APPROVED", "SUBMITTED", "CERTIFIED"].includes(bill.state)) return { word: "ELIGIBLE", evidence: [["Components", parse(s.working_json).components.length]] };
    const now = workOut(g, contractRules(g), bill.period_from, bill.period_to);
    if (now.waiting.length) return { reason: "The statement waits for an index or a bill", no: now.waiting.map((w) => w.of).filter(Boolean).join(", ") || undefined };
    return now.amountPaise === bill.gross_paise
      ? { word: "ELIGIBLE", evidence: [["Components", now.components.length]] }
      : { reason: "An index or a bill changed. Work out the statement again" };
  }
  const esc = g.s.one(
    `SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND bill_kind_detail='ESCALATION' AND period_from<=? AND period_to>=? AND state ${open} AND deleted_at IS NULL ORDER BY period_to DESC,reference DESC LIMIT 1`,
    g.s.c,
    g.projectId,
    bill.period_to ?? g.day,
    bill.period_from ?? g.day,
  );
  if (!esc) return { word: "NOT_NEEDED" };
  const sent = ["SUBMITTED", "CERTIFIED"].includes(esc.state);
  return { word: sent ? "ELIGIBLE" : "NOT_NEEDED", reason: sent ? undefined : "It goes as its own bill", evidence: [["Bill", esc.reference]] };
});
export const routes = [
  ["get", "/bill/escalation-statements", homeView, listStatements],
  ["post", "/bill/escalation-statements", billPrepare, saveStatement, 201],
  ["post", "/bill/price-indices", billPrepare, putIndex, 201],
  ["post", "/bill/price-indices/:id/check", billCheck, passIndex],
];
