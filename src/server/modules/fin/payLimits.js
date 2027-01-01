import {
  caseKind,
  limitCodes,
  limitKind,
  payCreate,
  paymentsFlag as flag,
} from "../../../shared/payments.js";
import { check } from "../eng/validators.js";
import { only, state, text } from "../mdm/common.js";
import { datedLimits } from "./datedLimits.js";
import { registerTaxFigure } from "./health.js";
// The dated limits of payments: the bands of approval, and the limits of the
// Income-tax Act on cash. They are master data and change by a finance change
// request only. Confirm with the tax adviser what stands in them.
const limits = datedLimits({
  table: "fin_pay_limits",
  codes: new Set(Object.keys(limitCodes)),
  flag,
  right: payCreate,
});
/** The limit in force on a day in paise, or null when the master has none. */
export const limitOn = limits.on;
export const limitHistory = limits.history;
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
  [limitKind]: limits.kind,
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
    history: limitHistory(s, code),
  })),
  cases: s
    .all(
      "SELECT code,name,state FROM fin_cash_cases WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .map((r) => ({ ...r })),
});
