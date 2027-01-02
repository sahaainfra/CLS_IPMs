import {
  gstEdit,
  gstFlag as flag,
  gstRules,
  readOrder,
  ruleKind,
} from "../../../../shared/gstLedgers.js";
import { expenseHeads } from "../../../../shared/payables.js";
import { check } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { only, state } from "../../mdm/common.js";
// The dated rules of GST. A new date keeps the earlier value for the days before
// it. A change goes through a finance change request: the Accounts Manager checks
// it and the CFO approves it. Confirm every value with the tax adviser.
const table = "fin_gst_rules",
  whole = (v, least, most) =>
    /^\d{1,5}$/.test(v) && Number(v) >= least && Number(v) <= most
      ? Number(v)
      : null;
const readers = {
  DAY: (v) => whole(v, 1, 28),
  DAYS: (v) => whole(v, 1, 3650),
  SHARE: (v) => whole(v, 0, 10000),
  ORDER: readOrder,
  HEADS: (v) => {
    const list = v ? v.split(",").map((h) => h.trim()) : [];
    return list.every((h) => Object.hasOwn(expenseHeads, h)) ? list : null;
  },
  SWITCH: (v) => (v === "ON" ? true : v === "OFF" ? false : null),
};
const rows = (s, code) =>
  s.all(
    `SELECT * FROM ${table} WHERE company_id=? AND code=? AND deleted_at IS NULL ORDER BY effective_from DESC`,
    s.c,
    code,
  );
/** The value of a rule on a day, or null when the master has none. */
export function ruleOn(s, code, day) {
  const r = rows(s, code).find((x) => x.effective_from <= day);
  return r?.state === "ACTIVE" ? readers[gstRules[code].type](r.value) : null;
}
/** The rules that the working needs and the master does not have. */
export const missingRules = (s, day) =>
  Object.keys(gstRules).filter(
    (code) => gstRules[code].need && ruleOn(s, code, day) === null,
  );
export const rulesPage = (s, day) =>
  Object.keys(gstRules).map((code) => {
    const list = rows(s, code),
      now = list.find((x) => x.effective_from <= day);
    return {
      code,
      value: now?.state === "ACTIVE" ? now.value : null,
      from: now?.effective_from ?? null,
      history: list.map((r) => ({
        from: r.effective_from,
        value: r.value,
        state: r.state,
      })),
    };
  });
export const gstRuleKinds = {
  [ruleKind]: {
    flag,
    right: gstEdit,
    read(s, code) {
      const [r] = rows(s, code);
      return (
        r && { value: r.value, effectiveFrom: r.effective_from, state: r.state }
      );
    },
    write(s, code, v) {
      only(v, ["value", "effectiveFrom", "state"]);
      check(Object.hasOwn(gstRules, code), 422, "Choose a rule of the list");
      const value = typeof v.value === "string" ? v.value.trim() : "";
      check(
        value.length <= 200 && readers[gstRules[code].type](value) !== null,
        422,
        "Check the value of the rule",
      );
      check(date(v.effectiveFrom), 422, "Check the first day");
      const [old] = rows(s, code);
      check(
        !old || v.effectiveFrom >= old.effective_from,
        422,
        "The new rule must start on or after " + old?.effective_from,
      );
      s.save(
        table,
        {
          code,
          value,
          effective_from: v.effectiveFrom,
          state: state(v.state),
        },
        old?.effective_from === v.effectiveFrom ? old : null,
      );
    },
  },
};
