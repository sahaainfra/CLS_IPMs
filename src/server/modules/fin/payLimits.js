import {
  caseKind,
  limitCodes,
  limitKind,
  payCreate,
  paymentsFlag as flag,
} from "../../../shared/payments.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { only, state, text } from "../mdm/common.js";
import { registerTaxFigure } from "./health.js";
// The dated limits of payments: the bands of approval, and the limits of the
// Income-tax Act on cash. They are master data and change by a finance change
// request only. Confirm with the tax adviser what stands in them.
const newest = (s, code) =>
  s.one(
    "SELECT * FROM fin_pay_limits WHERE company_id=? AND code=? AND deleted_at IS NULL ORDER BY effective_from DESC LIMIT 1",
    s.c,
    code,
  );
/** The limit in force on a day in paise, or null when the master has none. */
export const limitOn = (s, code, day) => {
  const r = s.one(
    "SELECT * FROM fin_pay_limits WHERE company_id=? AND code=? AND effective_from<=? AND deleted_at IS NULL ORDER BY effective_from DESC LIMIT 1",
    s.c,
    code,
    day,
  );
  return r?.state === "ACTIVE" ? r.amount_paise : null;
};
/** Who approves a run of this amount. A band that is not in the master asks
 * for everybody: nobody is left out because a figure is missing. */
export const bandsOf = (s, amountPaise, day) => {
  const above = (code) => {
    const limit = limitOn(s, code, day);
    return limit === null || amountPaise > limit;
  };
  return { cfo: above("BAND_CFO"), director: above("BAND_DIR") };
};
export const caseOf = (s, code) =>
  s.one(
    "SELECT * FROM fin_cash_cases WHERE company_id=? AND code=? AND deleted_at IS NULL",
    s.c,
    String(code ?? ""),
  );
export const limitKinds = {
  [limitKind]: {
    flag,
    right: payCreate,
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
      check(Object.hasOwn(limitCodes, code), 422, "Choose a limit of the list");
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
      // A new date keeps the earlier limit for the days before it.
      s.save(
        "fin_pay_limits",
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
  [caseKind]: {
    flag,
    right: payCreate,
    read(s, code) {
      const r = caseOf(s, code);
      return r && { name: r.name, state: r.state };
    },
    write(s, code, v) {
      only(v, ["name", "state"]);
      check(/^[A-Z][A-Z0-9_]{1,19}$/.test(code), 422, "Check the code");
      s.save(
        "fin_cash_cases",
        { code, name: text(v.name, 200), state: state(v.state) },
        caseOf(s, code) ?? null,
      );
    },
  },
};
for (const [code, { figure }] of Object.entries(limitCodes))
  if (figure)
    registerTaxFigure(figure, (s, day) => limitOn(s, code, day) !== null);
export const limitsPage = (s, day) => ({
  limits: Object.keys(limitCodes).map((code) => ({
    code,
    amountPaise: limitOn(s, code, day),
    history: s
      .all(
        "SELECT effective_from,amount_paise,state FROM fin_pay_limits WHERE company_id=? AND code=? AND deleted_at IS NULL ORDER BY effective_from DESC",
        s.c,
        code,
      )
      .map((r) => ({
        from: r.effective_from,
        amountPaise: r.amount_paise,
        state: r.state,
      })),
  })),
  cases: s
    .all(
      "SELECT code,name,state FROM fin_cash_cases WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .map((r) => ({ ...r })),
});
