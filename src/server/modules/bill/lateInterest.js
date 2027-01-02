// Interest on what the client pays late (ERP-138), two options and both only shown:
//  - the interest of the contract, at the rate that its billing terms have;
//  - the statement under the MSMED Act, where our company is registered: 45 days after the
//    acceptance, three times the bank rate, compounded every month.
// Nothing is posted and no rate stands in the code: both stand in the billing terms, and
// without one the statement says that it is missing.
import { interestFor, mulDiv } from "./calc.js";
import { daysAfter } from "./followups.js";
import { openBills } from "./receipts.js";
import { offset } from "../updates/store.js";
export const msmeDays = 45;
// Three times the bank rate with monthly rests: whole months first, then the days.
export function monthlyRests(paise, bankBp, days) {
  const rate = bankBp * 3;
  let amount = paise;
  for (let m = 0; m < Math.floor(days / 30); m++) amount += mulDiv(amount, rate, 120000);
  return amount + interestFor(amount, rate, days % 30) - paise;
}
export function interestOf(g, rules) {
  if (!rules) return null;
  const { terms, opt } = rules,
    contract = opt("late_payment_interest"),
    msme = opt("msme_interest");
  if (!contract && !msme) return null;
  const { bankRateBp } = terms;
  const rows = openBills(g).map((b) => {
    const late = Math.max(0, daysAfter(g.day, b.dueOn)),
      limit = b.certifiedOn && offset(b.certifiedOn, msmeDays),
      over = limit ? Math.max(0, daysAfter(g.day, limit)) : 0;
    return {
      billId: b.id,
      reference: b.reference,
      openPaise: b.openPaise,
      dueOn: b.dueOn,
      daysLate: late,
      contractPaise: contract && terms.lateInterestBp ? interestFor(b.openPaise, terms.lateInterestBp, late) : null,
      msmeFrom: limit,
      msmeDays: over,
      msmePaise: msme && bankRateBp ? monthlyRests(b.openPaise, bankRateBp, over) : null,
    };
  });
  return {
    projectId: g.projectId,
    projectName: g.projects[0].name,
    contract,
    contractBp: terms.lateInterestBp,
    msme,
    bankRateBp,
    rows: rows.filter((r) => (contract && r.daysLate) || (msme && r.msmeDays)),
  };
}
