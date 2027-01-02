import {
  blockedFirst,
  costPlaces,
  expenseHeads,
  headOptionKey,
} from "../../../shared/payables.js";
import { check } from "../eng/validators.js";
import { checkWork } from "../inv/grns.js";
import { optionValue } from "./options.js";
// A bill without an order: rent, electricity, telephone, professional fees,
// travel and site expenses. Each line has its cost code, and the work of the
// project or the department of the head office that spends the money.
const headOffice = "HEAD_OFFICE";
export const costCodes = (s) =>
  s.all(
    "SELECT c.code,c.name,coalesce(h.cost_class,p.cost_class,'') class FROM fin_cost_codes c JOIN fin_cost_heads h ON h.id=c.head_id LEFT JOIN fin_cost_heads p ON p.id=h.parent_id WHERE c.company_id=? AND c.state='ACTIVE' AND c.deleted_at IS NULL ORDER BY c.code",
    s.c,
  );
export const placeOfCode = (c) => (c.class === headOffice ? "HO" : "PROJECT");
/** Whether the credit of a head is blocked, by the option of Accounts. */
export const blockedHead = (s, head) =>
  // A value that was saved before a head was there does not name it.
  (optionValue(s, headOptionKey)["itc" + head] ??
    (blockedFirst.includes(head) ? "BLOCKED" : "ELIGIBLE")) === "BLOCKED";
export function readDirect(g, b) {
  const { s } = g,
    { place = "PROJECT", expenseHead: head } = b;
  check(Object.hasOwn(expenseHeads, head ?? ""), 422, "Choose the expense head");
  check(Object.hasOwn(costPlaces, place), 422, "Choose who spends the money");
  const department =
    typeof b.department === "string" ? b.department.trim() : "";
  check(
    place !== "HO" || (department.length >= 2 && department.length <= 80),
    422,
    "Enter the department of the head office",
  );
  const codes = new Map(costCodes(s).map((c) => [c.code, c])),
    blocked = blockedHead(s, head);
  return {
    head,
    place,
    department: place === "HO" ? department : null,
    section: expenseHeads[head].tds,
    lines: b.lines.map((l) => {
      const code = codes.get(l?.costCode),
        description =
          typeof l?.description === "string" ? l.description.trim() : "";
      check(code, 422, "Choose the cost code");
      check(
        placeOfCode(code) === place,
        422,
        place === "HO"
          ? "Choose a cost code of the head office"
          : "Choose a cost code of the project",
      );
      check(
        Number.isSafeInteger(l.amountPaise) && l.amountPaise > 0,
        422,
        "Enter the amount",
      );
      check(description.length <= 200, 422, "Say what was billed");
      const wbs = place === "PROJECT" ? checkWork(g, l.wbsCode) : null;
      check(place === "HO" || wbs, 422, "Choose a work of the approved budget");
      return {
        quantity_milli: 1000,
        unit: "lump sum",
        rate_paise: l.amountPaise,
        description: description || expenseHeads[head].label,
        gst_code: l.gstCode || null,
        hsn: null,
        // By the head. A person may block more, never less.
        itc_blocked: +(blocked || l.itcBlocked === true),
        itc_reason: blocked
          ? "Section 17(5): " + expenseHeads[head].label
          : l.itcBlocked === true
            ? String(l.itcReason ?? "").trim().slice(0, 200) || "Section 17(5)"
            : null,
        wbs_code: wbs,
        cost_code: code.code,
      };
    }),
  };
}
