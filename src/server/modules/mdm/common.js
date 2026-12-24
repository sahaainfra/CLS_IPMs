import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { formKinds, termEvents } from "../../../shared/finance.js";
// Common masters: TDS sections, currencies with their rates, banks and payment
// terms. Each kind says how a record is read, checked and written. Only an
// approved change request, or the first set-up of a company, writes one.
const flag = "ff.mdm.p0602",
  right = "mdm.common.edit";
export const text = (v, max = 200) => {
  check(valid(v) && v.trim().length <= max, 422, "Check the text fields");
  return v.trim();
};
export const share = (v) => {
  check(
    Number.isInteger(v) && v >= 0 && v <= 100000,
    422,
    "Enter a percentage from 0 to 100",
  );
  return v;
};
export const state = (v = "ACTIVE") => {
  check(["ACTIVE", "BLOCKED"].includes(v), 422, "Choose Active or Blocked");
  return v;
};
export const only = (values, allowed) => {
  const extra = Object.keys(values).filter((k) => !allowed.includes(k));
  check(!extra.length, 422, "Unknown field " + extra[0]);
};
const byCode = (s, table, code, column = "code") =>
  s.one(
    "SELECT * FROM " +
      table +
      " WHERE company_id=? AND " +
      column +
      "=? AND deleted_at IS NULL",
    s.c,
    code,
  );
const sectionRow = (s, code) =>
  s.one(
    "SELECT * FROM mdm_tds_sections WHERE company_id=? AND code=? AND deleted_at IS NULL ORDER BY effective_from DESC LIMIT 1",
    s.c,
    code,
  );
// The projects whose contract follows a payment term. Purchase and work orders
// and bills join this list when they carry a payment term.
export const contractsOn = (s, code) =>
  s.all(
    "SELECT c.project_id AS project,p.name FROM proj_contracts c JOIN proj_projects p ON p.company_id=c.company_id AND p.code=c.project_id WHERE c.company_id=? AND c.payment_term=? AND c.deleted_at IS NULL ORDER BY c.project_id",
    s.c,
    code,
  );
export const contractWords = (used) =>
  "Used by the contract of " + used.map((u) => u.name).join(" and ");
export const commonKinds = {
  TDS_SECTION: {
    flag,
    right,
    table: "mdm_tds_sections",
    read(s, code) {
      const r = sectionRow(s, code);
      return (
        r && {
          section: r.section,
          section2025: r.section_code_2025 ?? "",
          nature: r.nature,
          law: r.law,
          individualMilli: r.individual_milli,
          otherMilli: r.other_milli,
          thresholdPaise: r.threshold_paise,
          effectiveFrom: r.effective_from,
          state: r.state,
        }
      );
    },
    write(s, code, v) {
      only(v, [
        "section",
        "section2025",
        "nature",
        "law",
        "individualMilli",
        "otherMilli",
        "thresholdPaise",
        "effectiveFrom",
        "state",
      ]);
      check(/^[A-Z0-9][A-Z0-9-]{2,19}$/.test(code), 422, "Check the code");
      check(
        ["INCOME_TAX", "GST"].includes(v.law ?? "INCOME_TAX") &&
          date(v.effectiveFrom) &&
          (v.thresholdPaise == null ||
            (Number.isSafeInteger(v.thresholdPaise) && v.thresholdPaise > 0)),
        422,
        "Check the law, date and threshold",
      );
      const old = sectionRow(s, code);
      check(
        !old || v.effectiveFrom >= old.effective_from,
        422,
        "The new rate must start on or after " + old?.effective_from,
      );
      // A new date keeps the earlier rate for earlier bills.
      s.save(
        "mdm_tds_sections",
        {
          code,
          section: text(v.section, 20),
          section_code_2025: v.section2025 ? text(v.section2025, 40) : null,
          nature: text(v.nature),
          law: v.law ?? "INCOME_TAX",
          individual_milli: share(v.individualMilli),
          other_milli: share(v.otherMilli),
          threshold_paise: v.thresholdPaise ?? null,
          effective_from: v.effectiveFrom,
          state: state(v.state),
        },
        old?.effective_from === v.effectiveFrom ? old : null,
      );
    },
  },
  CURRENCY: {
    flag,
    right,
    table: "mdm_currencies",
    read(s, code) {
      const r = byCode(s, "mdm_currencies", code);
      return r && { name: r.name, base: !!r.is_base, state: r.state };
    },
    write(s, code, v) {
      only(v, ["name", "base", "state"]);
      check(/^[A-Z]{3}$/.test(code), 422, "Use the three-letter code");
      const old = byCode(s, "mdm_currencies", code);
      if (v.base)
        check(
          !s.one(
            "SELECT 1 FROM mdm_currencies WHERE company_id=? AND is_base=1 AND code<>? AND deleted_at IS NULL",
            s.c,
            code,
          ),
          409,
          "The company already has a base currency",
        );
      s.save(
        "mdm_currencies",
        {
          code,
          name: text(v.name, 60),
          is_base: Number(!!v.base),
          state: state(v.state),
        },
        old,
      );
    },
  },
  EXCHANGE_RATE: {
    flag,
    right,
    table: "mdm_exchange_rates",
    // The key is the currency and the day, for example USD 2026-12-18.
    read(s, key) {
      const [code, day] = key.split(" "),
        c = byCode(s, "mdm_currencies", code);
      const r =
        c &&
        s.one(
          "SELECT * FROM mdm_exchange_rates WHERE company_id=? AND currency_id=? AND rate_on=? AND deleted_at IS NULL",
          s.c,
          c.id,
          day ?? "",
        );
      return r && { ratePaise: r.rate_paise, source: r.source };
    },
    write(s, key, v) {
      only(v, ["ratePaise", "source"]);
      const [code, day] = key.split(" "),
        c = byCode(s, "mdm_currencies", code);
      check(
        c && !c.is_base && c.state === "ACTIVE" && date(day),
        422,
        "Choose a currency other than the base currency, and the day",
      );
      check(
        Number.isSafeInteger(v.ratePaise) && v.ratePaise > 0,
        422,
        "Enter the rate",
      );
      s.save(
        "mdm_exchange_rates",
        {
          currency_id: c.id,
          rate_on: day,
          rate_paise: v.ratePaise,
          source: text(v.source),
        },
        s.one(
          "SELECT * FROM mdm_exchange_rates WHERE company_id=? AND currency_id=? AND rate_on=? AND deleted_at IS NULL",
          s.c,
          c.id,
          day,
        ),
      );
    },
  },
  BANK: {
    flag,
    right,
    table: "mdm_banks",
    read(s, ifsc) {
      const r = byCode(s, "mdm_banks", ifsc, "ifsc");
      return (
        r && { bank: r.bank, branch: r.branch, city: r.city, state: r.state }
      );
    },
    write(s, ifsc, v) {
      only(v, ["bank", "branch", "city", "state"]);
      check(/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc), 422, "Check the IFSC");
      s.save(
        "mdm_banks",
        {
          ifsc,
          bank: text(v.bank, 100),
          branch: text(v.branch, 100),
          city: text(v.city, 100),
          state: state(v.state),
        },
        byCode(s, "mdm_banks", ifsc, "ifsc"),
      );
    },
  },
  PAYMENT_TERM: {
    flag,
    right,
    table: "mdm_payment_terms",
    read(s, code) {
      const r = byCode(s, "mdm_payment_terms", code);
      return (
        r && {
          name: r.name,
          days: r.days,
          fromEvent: r.from_event,
          advanceMilli: r.advance_milli,
          retentionMilli: r.retention_milli,
          state: r.state,
        }
      );
    },
    write(s, code, v) {
      only(v, [
        "name",
        "days",
        "fromEvent",
        "advanceMilli",
        "retentionMilli",
        "state",
      ]);
      check(/^[A-Z][A-Z0-9-]{1,19}$/.test(code), 422, "Check the code");
      const old = byCode(s, "mdm_payment_terms", code);
      if (old?.state === "ACTIVE" && v.state === "BLOCKED") {
        const used = contractsOn(s, code);
        check(!used.length, 409, contractWords(used));
      }
      check(
        (v.days == null ||
          (Number.isInteger(v.days) && v.days >= 0 && v.days <= 3650)) &&
          Object.hasOwn(termEvents, v.fromEvent),
        422,
        "Check the days and the event they run from",
      );
      s.save(
        "mdm_payment_terms",
        {
          code,
          name: text(v.name),
          days: v.days ?? null,
          from_event: v.fromEvent,
          advance_milli: share(v.advanceMilli ?? 0),
          retention_milli: share(v.retentionMilli ?? 0),
          state: state(v.state),
        },
        old,
      );
    },
  },
  TDS_FORM: {
    flag: "ff.mdm.p16608",
    right,
    table: "mdm_tds_forms",
    read(s, code) {
      const r = byCode(s, "mdm_tds_forms", code);
      return (
        r && {
          name: r.name,
          kind: r.kind,
          oldCode: r.old_code,
          effectiveFrom: r.effective_from,
          state: r.state,
        }
      );
    },
    write(s, code, v) {
      only(v, ["name", "kind", "oldCode", "effectiveFrom", "state"]);
      check(/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(code), 422, "Check the code");
      check(
        Object.hasOwn(formKinds, v.kind) && date(v.effectiveFrom),
        422,
        "Check the type of form and the date",
      );
      s.save(
        "mdm_tds_forms",
        {
          code,
          name: text(v.name),
          kind: v.kind,
          old_code: v.oldCode ? text(v.oldCode, 60) : "",
          effective_from: v.effectiveFrom,
          state: state(v.state),
        },
        byCode(s, "mdm_tds_forms", code),
      );
    },
  },
};
