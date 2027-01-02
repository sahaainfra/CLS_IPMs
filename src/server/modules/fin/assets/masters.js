import {
  assetsFlag as flag,
  blockKind,
  classKind,
  methods,
  openingKind,
} from "../../../../shared/finAssets.js";
import { settingsRight as right } from "../../../../shared/finOptions.js";
import { check } from "../../eng/validators.js";
import { date } from "../../hr/validators.js";
import { only, state, text } from "../../mdm/common.js";
// The lives and the rates of depreciation: dated masters of the company that
// change by a finance change request only. Nothing of them stands in the code. A
// value that the accountant has not confirmed says so wherever it counts.
const classes = "fin_asset_classes",
  blocks = "fin_tax_blocks",
  openings = "fin_tax_openings";
const rowsOf = (s, table, code) =>
  s.all(
    `SELECT * FROM ${table} WHERE company_id=? AND (? IS NULL OR code=?) AND deleted_at IS NULL ORDER BY code,effective_from DESC`,
    s.c,
    code,
    code,
  );
const onDay = (table) => (s, code, day) => {
  const r = rowsOf(s, table, code).find((x) => x.effective_from <= day);
  return r?.state === "ACTIVE" ? r : null;
};
/** The class or the block in force on a day, or null. */
export const classOn = onDay(classes),
  blockOn = onDay(blocks);
export const openingOf = (s, block) =>
  s.one(
    `SELECT * FROM ${openings} WHERE company_id=? AND block=? AND deleted_at IS NULL`,
    s.c,
    block,
  );
const dated = (table) => (s) => [
  ...Map.groupBy(rowsOf(s, table, null), (r) => r.code).values(),
];
/** Every class with its rows, the newest first. */
export const classRows = dated(classes),
  blockRows = dated(blocks);
const code = (v) =>
  check(
    /^[A-Z0-9][A-Z0-9-]{1,19}$/.test(v),
    422,
    "A code has 2 to 20 capital letters, figures or dashes",
  );
const share = (v, least = 0) =>
  check(
    Number.isInteger(v) && v >= least && v <= 10000,
    422,
    "Enter a percentage from 0 to 100",
  );
function account(s, value, kind) {
  const r = s.one(
    "SELECT * FROM fin_accounts WHERE company_id=? AND code=? AND level='ACCOUNT' AND state='ACTIVE' AND deleted_at IS NULL",
    s.c,
    String(value ?? ""),
  );
  check(r?.kind === kind, 422, "Choose an active account of the right type");
  return r.code;
}
// The same way to keep a dated row: a new first day keeps the earlier row for the
// days before it. A row that a depreciation in the books has used stays as it is.
function keep(s, table, key, v, fields, used) {
  const [old] = rowsOf(s, table, key);
  check(date(v.effectiveFrom), 422, "Check the first day");
  check(
    !old || v.effectiveFrom >= old.effective_from,
    422,
    "The new values must start on or after " + old?.effective_from,
  );
  check(
    used === null || !used || v.effectiveFrom > used || !changes(old, fields, v),
    409,
    "The depreciation up to " + used + " is in the books. Start after that day",
  );
  s.save(
    table,
    {
      code: key,
      name: text(v.name, 120),
      effective_from: v.effectiveFrom,
      ...fields,
      confirmed: v.confirmed === true ? 1 : 0,
      state: state(v.state),
    },
    old?.effective_from === v.effectiveFrom ? old : null,
  );
}
const changes = (old, fields, v) =>
  !old ||
  old.effective_from !== v.effectiveFrom ||
  Object.entries(fields).some(([k, x]) => old[k] !== x);
export const assetKinds = {
  [classKind]: {
    flag,
    right,
    undated: true,
    read(s, key) {
      const [r] = rowsOf(s, classes, key);
      return (
        r && {
          name: r.name,
          effectiveFrom: r.effective_from,
          method: r.method,
          lifeMonths: r.life_months,
          residualBp: r.residual_bp,
          secondShiftBp: r.second_shift_bp,
          assetAccount: r.asset_account,
          wearAccount: r.wear_account,
          costAccount: r.cost_account,
          taxBlock: r.tax_block ?? "",
          confirmed: !!r.confirmed,
          state: r.state,
        }
      );
    },
    write(s, key, v) {
      only(v, ["name", "effectiveFrom", "method", "lifeMonths", "residualBp", "secondShiftBp", "assetAccount", "wearAccount", "costAccount", "taxBlock", "confirmed", "state"]);
      code(key);
      check(Object.hasOwn(methods, v.method ?? ""), 422, "Choose the method");
      check(
        Number.isInteger(v.lifeMonths) && v.lifeMonths > 0 && v.lifeMonths <= 1200,
        422,
        "Enter the life in months",
      );
      share(v.residualBp);
      share(v.secondShiftBp ?? 0);
      // Without a value at the end a rate of the written down value has no figure.
      check(
        v.method !== "WDV" || v.residualBp > 0,
        422,
        "The written down value needs a value at the end of the life",
      );
      check(
        !v.taxBlock || rowsOf(s, blocks, v.taxBlock).length,
        422,
        "Choose the tax block",
      );
      const own = {
          asset_account: account(s, v.assetAccount, "ASSET"),
          wear_account: account(s, v.wearAccount, "ASSET"),
          cost_account: account(s, v.costAccount, "EXPENSE"),
        },
        [old] = rowsOf(s, classes, key);
      // What stands on an account stays there. Other accounts are another class.
      check(
        !old ||
          (old.asset_account === own.asset_account &&
            old.wear_account === own.wear_account) ||
          !s.one(
            "SELECT 1 FROM fin_assets WHERE company_id=? AND class_code=? AND state<>'DROPPED' AND deleted_at IS NULL",
            s.c,
            key,
          ),
        409,
        "Assets stand on the accounts of this class. Make a new class",
      );
      keep(
        s,
        classes,
        key,
        v,
        {
          method: v.method,
          life_months: v.lifeMonths,
          residual_bp: v.residualBp,
          second_shift_bp: v.secondShiftBp ?? 0,
          ...own,
          tax_block: v.taxBlock || null,
        },
        s.one(
          "SELECT max(w.through_on) day FROM fin_asset_wear w JOIN fin_assets a ON a.id=w.asset_id WHERE w.company_id=? AND a.class_code=? AND w.deleted_at IS NULL",
          s.c,
          key,
        ).day,
      );
    },
  },
  [blockKind]: {
    flag,
    right,
    undated: true,
    read(s, key) {
      const [r] = rowsOf(s, blocks, key);
      return (
        r && {
          name: r.name,
          effectiveFrom: r.effective_from,
          rateBp: r.rate_bp,
          additionalBp: r.additional_bp,
          shortDays: r.short_days,
          shortBp: r.short_bp,
          confirmed: !!r.confirmed,
          state: r.state,
        }
      );
    },
    write(s, key, v) {
      only(v, ["name", "effectiveFrom", "rateBp", "additionalBp", "shortDays", "shortBp", "confirmed", "state"]);
      code(key);
      share(v.rateBp, 1);
      share(v.additionalBp ?? 0);
      share(v.shortBp);
      check(
        Number.isInteger(v.shortDays) && v.shortDays >= 0 && v.shortDays <= 366,
        422,
        "Enter the days of the year",
      );
      keep(
        s,
        blocks,
        key,
        v,
        {
          rate_bp: v.rateBp,
          additional_bp: v.additionalBp ?? 0,
          short_days: v.shortDays,
          short_bp: v.shortBp,
        },
        // The tax book is a working, not an entry. It follows its rows.
        null,
      );
    },
  },
  [openingKind]: {
    flag,
    right,
    undated: true,
    read(s, key) {
      const r = openingOf(s, key);
      return r && { year: r.year, amountPaise: r.amount_paise };
    },
    write(s, key, v) {
      only(v, ["year", "amountPaise"]);
      check(rowsOf(s, blocks, key).length, 422, "Choose the tax block");
      check(
        Number.isInteger(v.year) && v.year >= 2000 && v.year <= 2100,
        422,
        "Choose the financial year",
      );
      check(
        Number.isSafeInteger(v.amountPaise) && v.amountPaise >= 0,
        422,
        "Check the amount",
      );
      s.save(
        openings,
        { block: key, year: v.year, amount_paise: v.amountPaise },
        openingOf(s, key),
      );
    },
  },
};
