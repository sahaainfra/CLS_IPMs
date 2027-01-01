import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { only, state } from "../mdm/common.js";
// A list of limits that change by date, in a table of its own with the columns
// code, amount_paise, effective_from and state. A new date keeps the earlier
// limit for the days before it. A change goes through a finance change request.
export function datedLimits({ table, codes, flag, right }) {
  const rows = (s, code) =>
      s.all(
        "SELECT * FROM " +
          table +
          " WHERE company_id=? AND code=? AND deleted_at IS NULL ORDER BY effective_from DESC",
        s.c,
        code,
      ),
    newest = (s, code) => rows(s, code)[0];
  return {
    /** The limit in force on a day in paise, or null when the master has none. */
    on(s, code, day) {
      const r = rows(s, code).find((x) => x.effective_from <= day);
      return r?.state === "ACTIVE" ? r.amount_paise : null;
    },
    /** Every limit of a code, the newest first. */
    history: (s, code) =>
      rows(s, code).map((r) => ({
        from: r.effective_from,
        amountPaise: r.amount_paise,
        state: r.state,
      })),
    kind: {
      flag,
      right,
      read(s, code) {
        const r = newest(s, code);
        return (
          r && {
            amountPaise: r.amount_paise,
            effectiveFrom: r.effective_from,
            state: r.state,
          }
        );
      },
      write(s, code, v) {
        only(v, ["amountPaise", "effectiveFrom", "state"]);
        check(codes.has(code), 422, "Choose a limit of the list");
        check(
          Number.isSafeInteger(v.amountPaise) &&
            v.amountPaise > 0 &&
            date(v.effectiveFrom),
          422,
          "Check the amount and the first day",
        );
        const old = newest(s, code);
        check(
          !old || v.effectiveFrom >= old.effective_from,
          422,
          "The new limit must start on or after " + old?.effective_from,
        );
        s.save(
          table,
          {
            code,
            amount_paise: v.amountPaise,
            effective_from: v.effectiveFrom,
            state: state(v.state),
          },
          old?.effective_from === v.effectiveFrom ? old : null,
        );
      },
    },
  };
}
