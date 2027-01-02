import {
  challanType,
  gstConfirm,
  gstEdit,
  heads,
  monthType,
} from "../../../../shared/gstLedgers.js";
import { defineEvent, emit } from "../../../platform/events/index.js";
import { check, valid } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { atomic, instant, today } from "../../updates/store.js";
import { chosen, filedUnder, gstScope, lastDay, monthOf } from "./facts.js";
import { nextNumber } from "./moves.js";
import { missingRules } from "./rules.js";
import { none, plus, total } from "./setOff.js";
import { challanRow, openBefore, payment, position } from "./working.js";
// The confirmed month and its challans. Nothing here goes to the portal: a person
// makes the challan there and pays it at the bank, and the numbers are kept here.
const money = ["projectId", "docType", "docId", "docNo", "amountPaise", "postingDate"];
export const confirmedEvent = "fin.gst.month_confirmed",
  paidEvent = "fin.gst.challan_paid";
for (const name of [confirmedEvent, paidEvent])
  defineEvent(name, { module: "fin", money: true, fields: money });
/** POST /fin/gst/confirm: the figures of the month are fixed and the credit pays
 * the output in the books. What comes later goes to the next month. */
export function confirmMonth(deps, a, b) {
  const g = gstScope(deps, a, gstConfirm),
    { s } = g,
    r = chosen(g, b?.gstin),
    month = monthOf(deps, b?.month),
    day = lastDay(month);
  check(day < today(deps), 409, "The month is not over");
  return atomic(deps.db, () => {
    const { rolled, f, pay } = position(s, r, month);
    check(!f.row, 409, "The GST of this month is confirmed");
    check(!missingRules(s, day).length, 409, "A dated rule of GST is missing");
    const [open] = openBefore(rolled, month);
    check(!open, 409, "Confirm the month before first");
    // The person agrees to the figure on the page, not to one that came after it.
    check(b.cashPaise === total(f.pay), 409, "The figures changed. Look at them again");
    const projectId = filedUnder(r),
      { row: _row, month: _month, ...figures } = f,
      id = s.save("fin_gst_months", {
        project_id: projectId,
        gstin: r.gstin,
        month,
        due_on: pay.dueOn,
        figures: JSON.stringify(figures),
        cash_paise: total(f.pay),
        confirmed_by: a.userId,
        confirmed_on: today(deps),
      }),
      moved = monthParts(f);
    if (moved.length)
      emit(deps, a, confirmedEvent, {
        projectId,
        docType: monthType,
        docId: id,
        docNo: "GST " + month + " " + r.gstin,
        amountPaise: moved.reduce((n, p) => n + Math.max(0, p.amountPaise), 0),
        postingDate: day,
        taxSplit: {},
      });
    return { id, month, gstin: r.gstin, cashPaise: total(f.pay) };
  });
}
/** What the confirmation moves in the books, as figures of its posting rule. */
export function monthParts(f) {
  const input = plus(f.live.reverseInput, f.late.reverseInput),
    // The cash ledger pays the tax first and the reverse charge after it.
    toTax = f.fromLedger
      ? Object.fromEntries(heads.map((h) => [h, Math.min(f.fromLedger[h], f.tax[h])]))
      : none(),
    paidFor = f.uses.reduce((n, u) => ({ ...n, [u.to]: n[u.to] + u.paise }), none()),
    out = plus(paidFor, toTax);
  return [
    ...heads.flatMap((h) => [
      // Input of reverse charge joins the credit of its head.
      { figure: "moved_" + h, amountPaise: input[h] },
      { figure: "short_" + h, amountPaise: f.short[h] },
      { figure: "out_" + h, amountPaise: out[h] },
      { figure: "used_" + h, amountPaise: f.used?.[h] ?? 0 },
    ]),
    { figure: "moved", amountPaise: total(input) },
    { figure: "reverse", amountPaise: total(f.fromLedger ?? none()) - total(toTax) },
    { figure: "ledger", amountPaise: total(f.fromLedger ?? none()) },
  ].filter((p) => p.amountPaise);
}
const monthRow = (s, r, month) => {
  const m = s.one(
    "SELECT id FROM fin_gst_months WHERE company_id=? AND gstin=? AND month=? AND deleted_at IS NULL",
    s.c,
    r.gstin,
    month,
  );
  check(m, 409, "Confirm the month first");
  return m.id;
};
/** POST /fin/gst/challans: the challan that is made on the portal, for all that is
 * left of a confirmed month on the day of the payment. */
export function prepareChallan(deps, a, b, key) {
  const g = gstScope(deps, a, gstEdit),
    { s } = g,
    r = chosen(g, b?.gstin),
    month = monthOf(deps, b?.month),
    now = today(deps);
  check(date(b?.payOn) && b.payOn >= now, 422, "Choose today or a later day");
  return atomic(deps.db, () => {
    const monthId = monthRow(s, r, month),
      { f } = position(s, r, month),
      pay = payment(s, f, b.payOn);
    check(!pay.challans.some((c) => c.state === "PREPARED"), 409, "A challan of this month waits already");
    check(pay.leftPaise > 0, 409, "Nothing is left to pay");
    // The ledger paid the tax first, so the rest of the reverse charge comes last.
    const reverse = Object.fromEntries(
        heads.map((h) => [h, Math.min(pay.left[h], Math.max(0, f.reverse[h] - Math.max(0, f.fromLedger[h] - f.tax[h])))]),
      ),
      projectId = filedUnder(r),
      number = nextNumber(deps, a, s, "GC", gstEdit, projectId, new Date(instant(deps)), key),
      id = s.save("fin_gst_challans", {
        project_id: projectId,
        number,
        gstin: r.gstin,
        month_id: monthId,
        heads: JSON.stringify({ tax: plus(pay.left, reverse, -1), reverse }),
        interest_paise: pay.interestLeft,
        total_paise: pay.leftPaise,
        pay_on: b.payOn,
        cpin: numberOf(b.cpin, "Check the CPIN: 14 digits", /^\d{14}$/, false),
      });
    return challanRow(s, s.find("fin_gst_challans", id));
  });
}
const numberOf = (v, word, shape, must = true) => {
  const t = String(v ?? "").replace(/\s/g, "").toUpperCase();
  if (!t && !must) return null;
  check(shape.test(t), 422, word);
  return t;
};
function challanOf(deps, a, id, right) {
  const g = gstScope(deps, a, right),
    c = valid(String(id)) ? g.s.find("fin_gst_challans", String(id)) : null;
  check(c, 404, "Challan not found");
  return { g, s: g.s, c, r: chosen(g, c.gstin) };
}
/** POST /fin/gst/challans/:id/paid: the bank gave the CIN. Who made the challan does
 * not record its payment. */
export function challanPaid(deps, a, id, b) {
  const { s, c } = challanOf(deps, a, id, gstConfirm),
    cin = numberOf(b?.cin, "Check the CIN: 17 or 18 letters and digits", /^[A-Z0-9]{17,18}$/);
  check(c.state === "PREPARED", 409, "This challan does not wait");
  check(c.created_by !== a.userId, 403, "The maker cannot record the payment");
  check(b.version === c.version, 409, "Record changed");
  check(
    date(b.paidOn) && b.paidOn <= today(deps) && b.paidOn >= c.created_at.slice(0, 10),
    422,
    "Check the day of the payment",
  );
  const bank = s.one(
    "SELECT id FROM fin_bank_accounts WHERE company_id=? AND id=? AND state='ACTIVE' AND deleted_at IS NULL",
    s.c,
    String(b.bankAccountId ?? ""),
  );
  check(bank, 422, "Choose our bank account");
  const cpin = c.cpin ?? numberOf(b.cpin, "Check the CPIN: 14 digits", /^\d{14}$/);
  return atomic(deps.db, () => {
    s.save(
      "fin_gst_challans",
      { state: "PAID", cpin, cin, paid_on: b.paidOn, paid_by: a.userId, bank_account_id: bank.id },
      c,
    );
    emit(deps, a, paidEvent, {
      projectId: c.project_id,
      docType: challanType,
      docId: c.id,
      docNo: c.number,
      amountPaise: c.total_paise,
      postingDate: b.paidOn,
      taxSplit: {},
    });
    return challanRow(s, s.find("fin_gst_challans", c.id));
  });
}
export function cancelChallan(deps, a, id, b) {
  const { s, c } = challanOf(deps, a, id, gstEdit);
  check(c.state === "PREPARED", 409, "This challan does not wait");
  check(b?.version === c.version, 409, "Record changed");
  s.save("fin_gst_challans", { state: "CANCELLED" }, c);
  return challanRow(s, s.find("fin_gst_challans", c.id));
}
