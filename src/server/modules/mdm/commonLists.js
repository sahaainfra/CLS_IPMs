import { today } from "../updates/store.js";
import { can } from "../../platform/authz/index.js";
import { finScope } from "../fin/access.js";
import { waitingItems } from "../fin/changes.js";
import { withWaiting } from "../fin/service.js";
import { formKinds, termEvents } from "../../../shared/finance.js";
import { commonKinds, contractWords, contractsOn } from "./common.js";
// The lists of the common master pages, with the change that waits on a record.
const rows = (s, table, order = "code") =>
  s.all(
    "SELECT * FROM " +
      table +
      " WHERE company_id=? AND deleted_at IS NULL ORDER BY " +
      order,
    s.c,
  );
const open = (deps, a, kind) =>
  finScope(deps, a, "mdm.record.view", commonKinds[kind].flag);
const canPropose = (a, kind) => can(a, commonKinds[kind].right);
export const tdsSections = (deps, a) => {
  const s = open(deps, a, "TDS_SECTION"),
    day = today(deps),
    all = rows(s, "mdm_tds_sections", "law DESC,code,effective_from DESC").map(
      (r) => ({
        code: r.code,
        section: r.section,
        section2025: r.section_code_2025 ?? "",
        nature: r.nature,
        law: r.law,
        individualMilli: r.individual_milli,
        otherMilli: r.other_milli,
        thresholdPaise: r.threshold_paise,
        effectiveFrom: r.effective_from,
        state: r.state,
      }),
    );
  // A partner is registered once for each project and counts once.
  const vendors = s.all(
    "SELECT DISTINCT code,name,json_extract(details,'$.tds') AS tds FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL ORDER BY code",
    s.c,
  );
  // One row for a section: the rate of today, or the first one still to come.
  const list = [...new Set(all.map((r) => r.code))].map((code) => {
    const history = all.filter((r) => r.code === code);
    return {
      vendors: vendors.filter((v) => v.tds === code),
      ...(history.find((r) => r.effectiveFrom <= day) ?? history.at(-1)),
      history,
    };
  });
  return {
    note: "Check these sections and rates with the company's tax adviser; the Income-tax Act, 2025 applies from 1 Apr 2026 and may number them differently.",
    rows: withWaiting(s, "TDS_SECTION", list, "code", (code, v) => ({
      ...v,
      vendors: [],
      history: [],
    })),
    canPropose: canPropose(a, "TDS_SECTION"),
  };
};
export const tdsForms = (deps, a) => {
  const s = open(deps, a, "TDS_FORM"),
    show = (code, v) => ({ code, ...v, kindName: formKinds[v.kind] });
  return {
    note: "Confirm with the tax adviser",
    rows: withWaiting(
      s,
      "TDS_FORM",
      rows(s, "mdm_tds_forms").map((r) =>
        show(r.code, commonKinds.TDS_FORM.read(s, r.code)),
      ),
      "code",
      show,
    ),
    canPropose: canPropose(a, "TDS_FORM"),
  };
};
export const currencies = (deps, a) => {
  const s = open(deps, a, "CURRENCY"),
    rates = rows(s, "mdm_exchange_rates", "rate_on DESC"),
    waiting = waitingItems(s, "EXCHANGE_RATE");
  // An approved rate is old after seven days.
  const oldest = new Date(Date.parse(today(deps)) - 7 * 86400000)
    .toISOString()
    .slice(0, 10);
  const list = rows(s, "mdm_currencies", "is_base DESC,code DESC").map((c) => ({
    code: c.code,
    name: c.name,
    base: !!c.is_base,
    state: c.state,
    rates: rates
      .filter((r) => r.currency_id === c.id)
      .map((r) => ({
        on: r.rate_on,
        ratePaise: r.rate_paise,
        source: r.source,
      })),
    old:
      !c.is_base &&
      !rates.some((r) => r.currency_id === c.id && r.rate_on >= oldest),
    // A rate is used only after it is approved.
    waitingRates: waiting
      .filter((i) => i.key.startsWith(c.code + " "))
      .map((i) => ({
        on: i.key.split(" ")[1],
        ratePaise: i.after.ratePaise,
        source: i.after.source,
        reference: i.reference,
      })),
  }));
  return {
    rows: withWaiting(s, "CURRENCY", list, "code", (code, v) => ({
      ...v,
      rates: [],
      waitingRates: [],
    })),
    canPropose: canPropose(a, "CURRENCY"),
  };
};
export const banks = (deps, a) => {
  const s = open(deps, a, "BANK");
  return {
    rows: withWaiting(
      s,
      "BANK",
      rows(s, "mdm_banks", "bank,branch").map((r) => ({
        ifsc: r.ifsc,
        ...commonKinds.BANK.read(s, r.ifsc),
      })),
      "ifsc",
      (ifsc, v) => v,
    ),
    canPropose: canPropose(a, "BANK"),
  };
};
export const paymentTerms = (deps, a) => {
  const s = open(deps, a, "PAYMENT_TERM"),
    show = (code, v) => {
      const used = contractsOn(s, code),
        own = used.filter((u) =>
          can(a, "mdm.record.view", { projectId: u.project }),
        );
      return {
        code,
        ...v,
        event: termEvents[v.fromEvent],
        contracts: own,
        usedText: own.length
          ? contractWords(own)
          : used.length
            ? "Used by a contract of another project"
            : "",
      };
    };
  return {
    rows: withWaiting(
      s,
      "PAYMENT_TERM",
      rows(s, "mdm_payment_terms", "created_at,code").map((r) =>
        show(r.code, commonKinds.PAYMENT_TERM.read(s, r.code)),
      ),
      "code",
      show,
    ),
    canPropose: canPropose(a, "PAYMENT_TERM"),
  };
};
