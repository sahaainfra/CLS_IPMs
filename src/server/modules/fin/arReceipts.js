// The receipt of a client from its payment advice (ERP-168). Accounts enters it once: the
// server lays the certificate beside the advice, head by head, and what nobody explains is a
// short payment. Client billing keeps the receipt (bill_receipts), so its tracker and the
// books read the same row.
import { clientDeductionKinds, deductionKinds, receiptRecord } from "../../../shared/bill.js";
import { adviceKinds } from "../../../shared/billCert.js";
import { lastFour } from "../../../shared/payments.js";
import { arCreate, arFlag } from "../../../shared/receivables.js";
import { sum } from "../bill/calc.js";
import { openBills, recordReceipt } from "../bill/receipts.js";
import { billScope, listOf, may, whole } from "../bill/service.js";
import { certificateOf } from "../bill/taxInvoices.js";
import { check } from "../eng/validators.js";
import { arScopes } from "./receivables.js";
const parse = JSON.parse;
// What the certificate of a bill says, head by head, to its net. The kinds that stand on it
// more than once are one head. `cut` heads are the ones that an advice can name.
export function headsOf(g, billId) {
  const c = certificateOf(g, billId);
  if (!c) return [];
  const heads = new Map(),
    add = (key, label, paise) => heads.set(key, { key, label, paise: (heads.get(key)?.paise ?? 0) + paise });
  for (const l of parse(c.deductions_json)) add(l.kind, deductionKinds[l.kind], l.sign * l.amountPaise);
  // The client took another figure than the contract says: its own stands on the certificate.
  for (const d of parse(c.deduction_differences_json)) add(d.kind, deductionKinds[d.kind], d.sign * (d.clientPaise - d.workedPaise));
  for (const p of parse(c.penalties_json).filter((x) => x.amountPaise)) add("PENALTY:" + p.kind, clientDeductionKinds[p.kind], -p.amountPaise);
  const rest = c.net_paise - c.certified_paise - sum([...heads.values()], "paise");
  if (rest) add("DIFFERENCE", "Other difference on the certificate", rest);
  return [{ key: "GROSS", label: "Certified gross", paise: c.certified_paise, cut: false }, ...[...heads.values()].filter((h) => h.paise).map((h) => ({ ...h, cut: h.paise < 0 }))];
}
// Our bank accounts that take the money of a project: its own first, then the main one.
export const accountsFor = (g) =>
  g.s
    .all(
      `SELECT f.id,f.number_last4,f.is_main,b.bank,a.code FROM fin_bank_accounts f JOIN mdm_banks b ON b.id=f.bank_id LEFT JOIN fin_accounts a ON a.id=f.account_id WHERE f.company_id=?1 AND f.state='ACTIVE' AND f.account_type<>'DEPOSIT' AND f.deleted_at IS NULL
       AND (f.is_main=1 OR EXISTS(SELECT 1 FROM json_each(f.projects) j WHERE j.value=?2)) ORDER BY EXISTS(SELECT 1 FROM json_each(f.projects) j WHERE j.value=?2) DESC,f.code`,
      g.s.c,
      g.projectId,
    )
    .map((r) => ({ id: r.id, name: r.bank + " " + lastFour(r.number_last4), account: r.code }));
// GET /fin/ar/receipts/form: every open bill with its heads, for the entry.
export function receiptForm(deps, actor, q = {}) {
  const scopes = arScopes(deps, actor, q.scope ?? q.projectId, arCreate).filter((g) => may(g, receiptRecord));
  return {
    today: scopes[0]?.day ?? null,
    projects: scopes
      .map((g) => ({
        projectId: g.projectId,
        projectName: g.projects[0].name,
        client: g.client.name,
        accounts: accountsFor(g).map(({ id, name }) => ({ id, name })),
        bills: openBills(g).map((b) => {
          const before = explained(g, b.id);
          return {
            ...{ id: b.id, reference: b.reference, netPaise: b.netPaise, receivedPaise: b.receivedPaise, advicePaise: b.advicePaise, openPaise: b.openPaise, dueOn: b.dueOn },
            heads: headsOf(g, b.id).map((h) => ({ ...h, explainedPaise: before.get(h.key) ?? 0 })),
          };
        }),
      }))
      .filter((p) => p.bills.length),
  };
}
// What the advices of earlier receipts explained on a bill already, head by head.
function explained(g, billId) {
  const by = new Map();
  for (const r of g.s.all("SELECT heads_json FROM bill_receipts WHERE company_id=? AND project_id=? AND state IN ('SUBMITTED','APPROVED') AND heads_json<>'[]' AND deleted_at IS NULL", g.s.c, g.projectId))
    for (const x of parse(r.heads_json).filter((x) => x.billId === billId))
      for (const h of x.heads) by.set(h.key, (by.get(h.key) ?? 0) + h.morePaise);
  return by;
}
// What the advice took off a bill beyond its certificate, by the kinds that the books know.
// A smaller figure than the certificate explains nothing and is only kept.
function beyond(g, bill, given) {
  const heads = new Map(headsOf(g, bill.id).filter((h) => h.cut).map((h) => [h.key, h])),
    said = listOf(given, "Check the advice", 30).map((d) => {
      const h = heads.get(d?.key);
      check(h || d?.key === "OTHER", 422, "Check the advice");
      check(whole(d.advicePaise), 422, "Check the advice");
      heads.delete(d.key);
      return { key: d.key, label: h?.label ?? String(d.words ?? "").trim().slice(0, 60), certifiedPaise: h ? -h.paise : 0, advicePaise: d.advicePaise };
    });
  check(new Set(said.map((h) => h.key)).size === said.length, 422, "Check the advice");
  check(said.every((h) => h.label), 422, "Say what the advice names");
  // An earlier receipt of the bill may have brought the same advice: it counts once.
  const before = explained(g, bill.id);
  return said.map((h) => ({ ...h, morePaise: Math.max(0, h.advicePaise - h.certifiedPaise - (h.key === "OTHER" ? 0 : (before.get(h.key) ?? 0))) }));
}
// POST /fin/ar/receipts
export function enterReceipt(deps, actor, b = {}, key) {
  const g = billScope(deps, actor, b.projectId, arCreate, arFlag),
    accounts = accountsFor(g),
    account = accounts.find((x) => x.id === b.bankAccountId),
    open = new Map(openBills(g).map((x) => [x.id, x]));
  check(account || !accounts.length, 422, "Choose the bank account of this project");
  const bills = listOf(b.bills, "Check the bills", 50).map((x) => {
      const bill = open.get(x?.billId);
      check(bill, 422, "Check the amount for each bill");
      return { bill, amountPaise: x.amountPaise, heads: beyond(g, bill, x.heads) };
    }),
    more = bills.flatMap((x) => x.heads).filter((h) => h.morePaise);
  return recordReceipt(
    deps,
    {
      actor,
      body: {
        projectId: g.projectId,
        receivedOn: b.receivedOn,
        amountPaise: b.amountPaise,
        bankRef: b.bankRef,
        adviceFileId: b.adviceFileId,
        note: b.note,
        adviceDeductions: [...Map.groupBy(more, (h) => h.label)].map(([label, rows]) => ({
          ...(adviceKinds[rows[0].key] && rows[0].key !== "OTHER" ? { kind: rows[0].key } : { kind: "OTHER", words: label }),
          amountPaise: sum(rows, "morePaise"),
        })),
        ...(bills.length && { allocations: bills.map((x) => ({ billId: x.bill.id, amountPaise: x.amountPaise, advicePaise: sum(x.heads, "morePaise") })) }),
      },
    },
    key,
    {
      bank_account_id: account?.id ?? null,
      heads_json: JSON.stringify(bills.filter((x) => x.heads.length).map((x) => ({ billId: x.bill.id, heads: x.heads }))),
    },
  );
}
