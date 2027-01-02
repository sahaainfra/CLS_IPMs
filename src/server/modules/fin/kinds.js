import { box } from "../../platform/auth/crypto.js";
import { authKey } from "../../platform/auth/index.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { commonKinds, only, state, text } from "../mdm/common.js";
import { ageingSetting } from "../inv/ageingSettings.js";
import { ageingKind } from "../../../shared/stores.js";
import { usageOf, usageText } from "./usage.js";
import { accountsOption } from "./options.js";
import { limitKinds } from "./payLimits.js";
import { protocolKinds } from "./protocolLimits.js";
import { assetKinds } from "./assets/masters.js";
import { gstRuleKinds } from "./gst/rules.js";
import { readReplay, writeReplay } from "./replay.js";
import { optionKind } from "../../../shared/finOptions.js";
import {
  accountSources,
  figureLabels,
  postingsFlag,
  postingsRun,
  replayKind,
  sides,
} from "../../../shared/finPostings.js";
import {
  accountTypes,
  costClasses,
  dimensions,
  rules,
} from "../../../shared/finance.js";
// Every finance master that a change request can create or change. `read` gives
// the values people see, `write` checks them and saves the record.
const coa = "ff.mdm.p0605";
export const row = (s, table, code, column = "code") =>
  s.one(
    "SELECT * FROM " +
      table +
      " WHERE company_id=? AND " +
      column +
      "=? AND deleted_at IS NULL",
    s.c,
    code ?? "",
  );
const codeOf = (s, table, id) => (id ? s.find(table, id)?.code : "") ?? "";
function posting(s, code, what, expense = false) {
  const r = row(s, "fin_accounts", code);
  check(
    r?.level === "ACCOUNT" &&
      r.state === "ACTIVE" &&
      (!expense || r.kind === "EXPENSE"),
    422,
    "Choose an active " + (expense ? "expense account" : "account") + what,
  );
  return r.id;
}
function projectList(s, value) {
  check(
    Array.isArray(value) &&
      new Set(value).size === value.length &&
      value.every((p) => row(s, "proj_projects", p)),
    422,
    "Choose the projects",
  );
  return JSON.stringify(value);
}
// The lines of a posting rule, each checked and in one order of its fields.
function ruleLines(s, lines) {
  check(
    Array.isArray(lines) && lines.length <= 40 && ["DR", "CR"].every((x) => lines.some((l) => l?.side === x)),
    422,
    "A rule has a debit and a credit",
  );
  return lines.map((l) => {
    only(l, ["side", "account", "figure", "by", "party"]);
    check(Object.hasOwn(sides, l.side ?? ""), 422, "A rule has a debit and a credit");
    check(Object.hasOwn(figureLabels, l.figure ?? ""), 422, "Choose the figure of the line");
    check(!l.by || Object.hasOwn(accountSources, l.by), 422, "Choose where the account comes from");
    posting(s, l.account, l.side === "DR" ? " for the debit" : " for the credit");
    return {
      side: l.side,
      account: l.account,
      figure: l.figure,
      ...(l.by && { by: l.by }),
      ...(l.party === true && { party: true }),
    };
  });
}
const crypto = (deps) => box(deps.authKey ?? authKey(deps.config));
// A test server has a new key each time, so an older number may stay closed.
export function openNumber(deps, sealed) {
  try {
    return crypto(deps).open(sealed);
  } catch {
    return null;
  }
}
// One way to close an account number, for the company and for its partners.
export const sealNumber = (deps, number) => crypto(deps).seal(number);
export const kinds = {
  ...commonKinds,
  ...limitKinds,
  ...protocolKinds,
  ...assetKinds,
  ...gstRuleKinds,
  ACCOUNT: {
    flag: coa,
    right: "fin.coa.edit",
    read(s, code) {
      const r = row(s, "fin_accounts", code);
      return (
        r?.level === "ACCOUNT" && {
          name: r.name,
          group: codeOf(s, "fin_accounts", r.parent_id),
          state: r.state,
        }
      );
    },
    write(s, code, v) {
      only(v, ["name", "group", "state"]);
      const parent = row(s, "fin_accounts", v.group);
      check(parent?.level === "SCHEDULE", 422, "Choose the account group");
      check(
        /^\d{6}$/.test(code) && code.startsWith(parent.code),
        422,
        "The account code has six digits and starts with " + parent.code,
      );
      const old = row(s, "fin_accounts", code);
      s.save(
        "fin_accounts",
        {
          code,
          name: text(v.name, 120),
          level: "ACCOUNT",
          parent_id: parent.id,
          kind: parent.kind,
          state: state(v.state),
        },
        old,
      );
    },
  },
  DIMENSIONS: {
    flag: coa,
    right: "fin.coa.edit",
    read(s, code) {
      const r = row(s, "fin_accounts", code);
      if (r?.level !== "ACCOUNT") return null;
      const set = new Map(
        s
          .all(
            "SELECT dimension,rule FROM fin_dimension_rules WHERE company_id=? AND account_id=? AND deleted_at IS NULL",
            s.c,
            r.id,
          )
          .map((x) => [x.dimension, x.rule]),
      );
      return Object.fromEntries(
        dimensions.map(([key]) => [key, set.get(key) ?? "OPTIONAL"]),
      );
    },
    write(s, code, v) {
      only(
        v,
        dimensions.map(([key]) => key),
      );
      const id = posting(s, code, " for the dimension rules");
      const before = this.read(s, code);
      for (const [key] of dimensions) {
        const rule = v[key] ?? "OPTIONAL";
        check(Object.hasOwn(rules, rule), 422, "Choose the dimension rule");
        if (rule === before[key]) continue;
        s.save(
          "fin_dimension_rules",
          { account_id: id, dimension: key, rule },
          s.one(
            "SELECT * FROM fin_dimension_rules WHERE company_id=? AND account_id=? AND dimension=? AND deleted_at IS NULL",
            s.c,
            id,
            key,
          ),
        );
      }
    },
  },
  COST_HEAD: {
    flag: coa,
    right: "fin.costcode.edit",
    read(s, code) {
      const r = row(s, "fin_cost_heads", code);
      return (
        r && {
          name: r.name,
          parent: codeOf(s, "fin_cost_heads", r.parent_id),
          costClass: r.cost_class,
        }
      );
    },
    write(s, code, v) {
      only(v, ["name", "parent", "costClass"]);
      const parent = v.parent ? row(s, "fin_cost_heads", v.parent) : null;
      check(
        /^\d{1,2}(\.\d{1,2})?$/.test(code) &&
          (code.includes(".")
            ? parent && !parent.parent_id && code.startsWith(parent.code + ".")
            : !v.parent),
        422,
        "Check the number of the head and the head above it",
      );
      check(
        Object.hasOwn(costClasses, v.costClass ?? ""),
        422,
        "Choose the cost class of the head",
      );
      const old = row(s, "fin_cost_heads", code);
      check(
        !parent || parent.cost_class === v.costClass,
        422,
        "The class must be the class of the head above it",
      );
      check(
        !old ||
          old.cost_class === v.costClass ||
          !s.one(
            "SELECT 1 FROM fin_cost_heads WHERE company_id=? AND parent_id=? AND deleted_at IS NULL",
            s.c,
            old.id,
          ),
        422,
        "The heads below this one keep its class",
      );
      s.save(
        "fin_cost_heads",
        {
          code,
          name: text(v.name, 120),
          parent_id: parent?.id ?? null,
          cost_class: v.costClass,
        },
        old,
      );
    },
  },
  COST_CODE: {
    flag: coa,
    right: "fin.costcode.edit",
    read(s, code) {
      const r = row(s, "fin_cost_codes", code);
      return (
        r && {
          name: r.name,
          head: codeOf(s, "fin_cost_heads", r.head_id),
          account: codeOf(s, "fin_accounts", r.account_id),
          description: r.description ?? "",
          state: r.state,
        }
      );
    },
    write(s, code, v) {
      only(v, ["name", "head", "account", "description", "state"]);
      const head = row(s, "fin_cost_heads", v.head);
      check(/^[A-Z]{3}-[A-Z0-9]{2,10}$/.test(code), 422, "Check the cost code");
      check(head?.parent_id, 422, "Choose the cost head");
      const old = row(s, "fin_cost_codes", code);
      if (old?.state === "ACTIVE" && v.state === "BLOCKED") {
        const used = usageOf(s, code);
        check(!used.length, 409, usageText(used));
      }
      s.save(
        "fin_cost_codes",
        {
          code,
          name: text(v.name, 120),
          head_id: head.id,
          account_id: posting(s, v.account, " for the cost code", true),
          description: v.description ? text(v.description, 500) : null,
          state: state(v.state),
        },
        old,
      );
    },
  },
  CATEGORY_MAPPING: {
    flag: coa,
    right: "fin.coa.edit",
    read(s, category) {
      const r = row(s, "fin_category_mappings", category, "category");
      return (
        r && {
          name: r.name,
          inventoryAccount: codeOf(s, "fin_accounts", r.inventory_account_id),
          expenseAccount: codeOf(s, "fin_accounts", r.expense_account_id),
          costCode: codeOf(s, "fin_cost_codes", r.cost_code_id),
          words: r.match_words,
          itemCategories: JSON.parse(r.item_categories),
          ...(r.provision_account_id && {
            provisionAccount: codeOf(s, "fin_accounts", r.provision_account_id),
          }),
        }
      );
    },
    write(s, category, v) {
      only(v, [
        "name",
        "inventoryAccount",
        "expenseAccount",
        "costCode",
        "words",
        "itemCategories",
        "provisionAccount",
      ]);
      const linked = v.itemCategories ?? [];
      check(
        Array.isArray(linked) &&
          linked.length <= 100 &&
          new Set(linked).size === linked.length &&
          linked.every(
            (c) =>
              typeof c === "string" &&
              s.one(
                "SELECT 1 FROM mdm_catalog WHERE company_id=? AND page='categories' AND code=? AND deleted_at IS NULL",
                s.c,
                c,
              ),
          ),
        422,
        "Choose categories of the Item Master",
      );
      for (const c of linked) {
        const other = s.one(
          "SELECT m.name FROM fin_category_mappings m, json_each(m.item_categories) j WHERE m.company_id=? AND m.category<>? AND j.value=? AND m.deleted_at IS NULL",
          s.c,
          category,
          c,
        );
        check(!other, 422, c + " is already mapped by " + other?.name);
      }
      check(/^[A-Z][A-Z0-9_]{1,29}$/.test(category), 422, "Check the category");
      const code = row(s, "fin_cost_codes", v.costCode);
      check(code?.state === "ACTIVE", 422, "Choose an active cost code");
      const stock =
        v.inventoryAccount && posting(s, v.inventoryAccount, " for the stock");
      check(
        !stock || s.find("fin_accounts", stock).kind === "ASSET",
        422,
        "The stock account must be an asset",
      );
      const provision =
        v.provisionAccount &&
        posting(s, v.provisionAccount, " for the value reduction");
      check(
        !provision || s.find("fin_accounts", provision).kind === "ASSET",
        422,
        "The provision account stands with the stock accounts",
      );
      s.save(
        "fin_category_mappings",
        {
          category,
          name: text(v.name, 120),
          inventory_account_id: stock || null,
          provision_account_id: provision || null,
          expense_account_id: posting(s, v.expenseAccount, "", true),
          cost_code_id: code.id,
          match_words: v.words ? text(v.words, 200).toLowerCase() : "",
          item_categories: JSON.stringify(linked),
        },
        row(s, "fin_category_mappings", category, "category"),
      );
    },
  },
  [ageingKind]: ageingSetting,
  [optionKind]: accountsOption,
  [replayKind]: {
    flag: postingsFlag,
    right: postingsRun,
    undated: true,
    hidden: ["print", "amountPaise"],
    read: (s, key) => readReplay(s, key),
    write: (s, key, v) => writeReplay(s, key, v),
  },
  BANK_ACCOUNT: {
    flag: "ff.fin.p2304",
    right: "fin.bank.manage",
    hidden: ["sealed"],
    // The number is closed before it is stored anywhere, also in the request.
    prepare({ number, ...v }, deps) {
      if (number === undefined) return v;
      check(/^\d{9,18}$/.test(number), 422, "Check the account number");
      return {
        ...v,
        last4: number.slice(-4),
        sealed: sealNumber(deps, number),
      };
    },
    read(s, code) {
      const r = row(s, "fin_bank_accounts", code);
      return (
        r && {
          ifsc: s.find("mdm_banks", r.bank_id).ifsc,
          type: r.account_type,
          last4: r.number_last4,
          sealed: r.number_sealed,
          account: codeOf(s, "fin_accounts", r.account_id),
          main: !!r.is_main,
          projects: JSON.parse(r.projects),
          state: r.state,
        }
      );
    },
    write(s, code, v) {
      only(v, [
        "ifsc",
        "type",
        "last4",
        "sealed",
        "account",
        "main",
        "projects",
        "state",
      ]);
      const bank = row(s, "mdm_banks", v.ifsc, "ifsc");
      check(/^[A-Z][A-Z0-9-]{1,19}$/.test(code), 422, "Check the code");
      check(
        bank?.state === "ACTIVE" && Object.hasOwn(accountTypes, v.type),
        422,
        "Choose the bank and the type of account",
      );
      check(v.sealed && /^\d{4}$/.test(v.last4), 422, "Enter the number");
      if (v.main)
        check(
          !s.one(
            "SELECT 1 FROM fin_bank_accounts WHERE company_id=? AND is_main=1 AND code<>? AND deleted_at IS NULL",
            s.c,
            code,
          ),
          409,
          "The company already has a main account",
        );
      s.save(
        "fin_bank_accounts",
        {
          code,
          bank_id: bank.id,
          account_type: v.type,
          number_sealed: v.sealed,
          number_last4: v.last4,
          account_id: posting(s, v.account, " for the bank"),
          is_main: Number(!!v.main),
          projects: projectList(s, v.projects ?? []),
          state: state(v.state),
        },
        row(s, "fin_bank_accounts", code),
      );
    },
  },
  GST_SETTING: {
    flag: "ff.fin.p2307",
    right: "fin.gst_setting.edit",
    read(s, gstin) {
      const r = row(s, "fin_gst_settings", gstin, "gstin");
      return (
        r && {
          stateName: r.state_name,
          address: r.address,
          projects: JSON.parse(r.projects),
          worksGstCode: r.works_gst_code,
          clientTdsProjects: JSON.parse(r.client_tds_projects),
          effectiveFrom: r.effective_from,
          state: r.state,
        }
      );
    },
    write(s, gstin, v) {
      only(v, [
        "stateName",
        "address",
        "projects",
        "worksGstCode",
        "clientTdsProjects",
        "effectiveFrom",
        "state",
      ]);
      check(
        /^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(gstin),
        422,
        "Check the GSTIN",
      );
      const projects = v.projects ?? [],
        deducted = v.clientTdsProjects ?? [];
      check(
        date(v.effectiveFrom) && deducted.every((p) => projects.includes(p)),
        422,
        "Check the date and the projects",
      );
      // The rate itself stays in the dated GST codes.
      check(
        s.one(
          "SELECT 1 FROM mdm_gst_codes WHERE company_id=? AND code=?",
          s.c,
          v.worksGstCode ?? "",
        ),
        422,
        "Choose the GST code of the works contract",
      );
      s.save(
        "fin_gst_settings",
        {
          gstin,
          state_name: text(v.stateName, 60),
          address: text(v.address, 300),
          projects: projectList(s, projects),
          works_gst_code: v.worksGstCode,
          client_tds_projects: projectList(s, deducted),
          effective_from: v.effectiveFrom,
          state: state(v.state),
        },
        row(s, "fin_gst_settings", gstin, "gstin"),
      );
    },
  },
  POSTING_RULE: {
    flag: "ff.fin.p2302",
    right: "fin.coa.edit",
    // The key is the event of the approved document, for example pay.run.approved.
    // A rule has its own first day and, when a debit and a credit of the whole
    // amount are not enough, its lines: side, account, figure, the source of the
    // account (by) and whether the party must be known.
    read(s, event) {
      const r = row(s, "fin_posting_rules", event, "event_name");
      return (
        r && {
          name: r.name,
          debit: codeOf(s, "fin_accounts", r.debit_account_id),
          credit: codeOf(s, "fin_accounts", r.credit_account_id),
          state: r.state,
          ...(r.effective_from && { effectiveFrom: r.effective_from }),
          ...(r.lines && { lines: JSON.parse(r.lines) }),
        }
      );
    },
    write(s, event, v) {
      only(v, ["name", "debit", "credit", "state", "effectiveFrom", "lines"]);
      check(
        /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2}$/.test(event),
        422,
        "Choose the approved document",
      );
      check(!v.effectiveFrom || date(v.effectiveFrom), 422, "Check the date");
      const lines = v.lines?.length ? ruleLines(s, v.lines) : null,
        first = (side) => lines.find((l) => l.side === side).account,
        debit = lines ? first("DR") : v.debit,
        credit = lines ? first("CR") : v.credit;
      check(debit !== credit, 422, "Choose two different accounts");
      s.save(
        "fin_posting_rules",
        {
          event_name: event,
          name: text(v.name, 120),
          debit_account_id: posting(s, debit, " for the debit"),
          credit_account_id: posting(s, credit, " for the credit"),
          state: state(v.state),
          effective_from: v.effectiveFrom || null,
          lines: lines && JSON.stringify(lines),
        },
        row(s, "fin_posting_rules", event, "event_name"),
      );
    },
  },
};
