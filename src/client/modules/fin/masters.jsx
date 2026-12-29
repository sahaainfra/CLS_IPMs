import {
  accountTypes,
  costClasses,
  dimensions,
  formKinds,
  laws,
  recordStates,
  rules,
  termEvents,
} from "../../../shared/finance";
import { AccountExtras, RuleChips } from "./Account";
import { RuleLines } from "./RuleLines";
import { ImportAccounts } from "./ImportAccounts";
import {
  CodeExtras,
  DefaultCodes,
  SimilarCodes,
  usageWords,
} from "./CostCodes";
import { MappingExtras, NotMapped, warningWords } from "./CategoryMapping";
import { RateChart, Vendors } from "./RateChart";
import { cash } from "../../../shared/rupees";
import { fullDate } from "./words";
import { accountPath, financePages } from "../../../shared/financePages";
// One entry for each master page: what the list shows, what the record shows
// and what a change request asks for. The pages themselves are shared.
const pair = (code, name) => [code, name].filter(Boolean).join(" · ");
const states = Object.entries(recordStates);
export const percent = (milli) =>
  milli == null ? "—" : (milli / 1000).toFixed(2) + " %";
const kindWords = {
  ASSET: "Asset",
  LIABILITY: "Liability",
  EQUITY: "Equity",
  INCOME: "Income",
  EXPENSE: "Expense",
};
export const accountsOf = (refs, only = undefined) =>
  (refs.accounts?.rows ?? [])
    .filter(
      (r) =>
        r.level === "ACCOUNT" &&
        r.state === "ACTIVE" &&
        (!only || r.kind === only),
    )
    .map((r) => [r.code, pair(r.code, r.name)]);
const state = {
  name: "state",
  label: "Status",
  type: "select",
  options: () => states,
};
const projectsOf = (refs) => refs.projects.map((p) => [p.code, p.name]);
const dimensionFields = dimensions.map(([name, label]) => ({
  name,
  label,
  type: "select",
  options: () => Object.entries(rules),
  initial: "OPTIONAL",
}));
const split = (values, names) => {
  const a = {},
    b = {};
  for (const [k, v] of Object.entries(values))
    (names.includes(k) ? a : b)[k] = v;
  return [a, b];
};
const keys = dimensions.map(([key]) => key);
// Block and open a record. A record in use stays open; the server refuses the
// block too.
const blockForms = (kind, name) => [
  {
    key: "block",
    label: "Block " + name,
    when: (r) => r.state === "ACTIVE",
    blocked: (r) => r.usedText,
    fields: [],
    items: (values, r) => [{ kind, key: r.code, values: { state: "BLOCKED" } }],
  },
  {
    key: "open",
    label: "Open " + name,
    when: (r) => r.state === "BLOCKED",
    fields: [],
    items: (values, r) => [{ kind, key: r.code, values: { state: "ACTIVE" } }],
  },
];
export const masters = {
  accounts: {
    api: "fin/accounts",
    kinds: ["ACCOUNT", "DIMENSIONS"],
    idKey: "code",
    recordPath: accountPath,
    columns: ["Account", "Type", "Dimension rules", "Status"],
    // Groups 1 to 5, then the Schedule III groups, then the accounts.
    groups(data, t, match) {
      const top = data.rows.filter((r) => r.level === "GROUP");
      return data.rows
        .filter((r) => r.level === "SCHEDULE")
        .map((g) => ({
          id: g.code,
          heading: pair(
            g.parent,
            t(top.find((x) => x.code === g.parent)?.name),
          ),
          label: pair(g.code, g.name),
          items: data.rows
            .filter((r) => r.level === "ACCOUNT" && r.parent === g.code)
            .filter(match),
        }));
    },
    title: (r) => pair(r.code, r.name),
    detail: (r, t) => (
      <>
        {t(kindWords[r.kind])} <RuleChips row={r} t={t} />
      </>
    ),
    cells: (r, t) => [
      t(kindWords[r.kind]),
      <RuleChips key="rules" row={r} t={t} />,
    ],
    Extras: AccountExtras,
    Import: ImportAccounts,
    facts: (r, t, refs) => [
      ["Type", t(kindWords[r.kind])],
      [
        "Account group",
        pair(r.parent, refs.list.rows.find((g) => g.code === r.parent)?.name),
      ],
    ],
    forms: [
      {
        key: "new",
        alone: true,
        label: "Propose account",
        fields: [
          {
            name: "code",
            label: "Account code",
            pattern: "[0-9]{6}",
            key: true,
          },
          { name: "name", label: "Name" },
          {
            name: "group",
            label: "Account group",
            type: "select",
            options: (refs) =>
              (refs.list?.rows ?? [])
                .filter((r) => r.level === "SCHEDULE")
                .map((r) => [r.code, pair(r.code, r.name)]),
          },
          ...dimensionFields,
        ],
        items({ code, ...values }) {
          const [rulesOf, account] = split(values, keys);
          return [
            { kind: "ACCOUNT", key: code, values: account },
            ...(Object.values(rulesOf).some((r) => r !== "OPTIONAL")
              ? [{ kind: "DIMENSIONS", key: code, values: rulesOf }]
              : []),
          ];
        },
      },
      {
        key: "change",
        label: "Change account",
        values: (r) => ({ name: r.name, group: r.parent, state: r.state }),
        fields: [
          { name: "name", label: "Name" },
          {
            name: "group",
            label: "Account group",
            type: "select",
            options: (refs, r) =>
              (refs.list?.rows ?? [])
                .filter(
                  (g) => g.level === "SCHEDULE" && r.code.startsWith(g.code),
                )
                .map((g) => [g.code, pair(g.code, g.name)]),
          },
          state,
        ],
        items: (values, r) => [{ kind: "ACCOUNT", key: r.code, values }],
      },
      {
        key: "rules",
        label: "Change dimension rules",
        values: (r) =>
          Object.fromEntries(
            keys.map((k) => [k, r.dimensions[k] ?? "OPTIONAL"]),
          ),
        fields: dimensionFields,
        items: (values, r) => [{ kind: "DIMENSIONS", key: r.code, values }],
      },
    ],
  },
  codes: {
    api: "fin/cost-codes",
    kinds: ["COST_CODE"],
    idKey: "code",
    refs: ["accounts"],
    query: { withUsage: true },
    columns: ["Cost code", "Expense account", "Budget lines", "Status"],
    // Head with its class, then the sub-heads, then the codes.
    groups(data, t, match) {
      const top = data.heads.filter((h) => !h.parent);
      return top.flatMap((h) =>
        data.heads
          .filter((x) => x.parent === h.code)
          .map((x) => {
            const own = data.rows.filter((r) => r.head === x.code);
            return {
              id: x.code,
              heading: [
                pair(h.code, t(h.name)),
                t(h.classLabel),
                h.costClass === "SITE_OVERHEAD" && t("Overhead heads"),
              ]
                .filter(Boolean)
                .join(" · "),
              label: [
                pair(x.code, t(x.name)),
                x.waiting && t("Waiting for approval"),
                !own.length && t("No code yet"),
              ]
                .filter(Boolean)
                .join(" · "),
              items: own.filter(match),
              keep: !own.length,
            };
          }),
      );
    },
    Extras: CodeExtras,
    After: DefaultCodes,
    title: (r) => pair(r.code, r.name),
    detail: (r, t) => r.account + " · " + usageWords(r, t),
    cells: (r, t, refs) => [accountName(r.account, refs), usageWords(r, t)],
    facts: (r, t, refs) => [
      ["Cost head", headName(r, refs)],
      ["Cost class", t(costClasses[r.costClass] ?? "—")],
      ["Expense account", accountName(r.account, refs)],
      ["Description", r.description || "—"],
    ],
    forms: [
      {
        key: "new",
        alone: true,
        label: "Propose cost code",
        fields: [
          {
            name: "code",
            label: "Cost code",
            pattern: "[A-Z]{3}-[A-Z0-9]{2,10}",
            key: true,
          },
          ...codeFields(),
        ],
        items: ({ code, ...values }) => [
          { kind: "COST_CODE", key: code, values },
        ],
        Hint: SimilarCodes,
      },
      {
        key: "head",
        alone: true,
        label: "Propose cost head",
        fields: [
          {
            name: "code",
            label: "Number of the head",
            pattern: "[0-9]{1,2}(\\.[0-9]{1,2})?",
            key: true,
          },
          { name: "name", label: "Name" },
          {
            name: "parent",
            label: "Head above",
            type: "select",
            optional: true,
            options: (refs) =>
              (refs.list?.heads ?? [])
                .filter((h) => !h.parent && !h.waiting)
                .map((h) => [h.code, pair(h.code, h.name)]),
          },
          {
            name: "costClass",
            label: "Cost class",
            type: "select",
            options: () => Object.entries(costClasses),
          },
        ],
        items: ({ code, ...values }) => [
          { kind: "COST_HEAD", key: code, values },
        ],
        Hint: SimilarCodes,
      },
      {
        key: "change",
        label: "Change cost code",
        values: ({ name, head, account, description }) => ({
          name,
          head,
          account,
          description,
        }),
        fields: codeFields(),
        items: (values, r) => [{ kind: "COST_CODE", key: r.code, values }],
      },
      ...blockForms("COST_CODE", "cost code"),
    ],
  },
  mapping: {
    api: "fin/category-mappings",
    kinds: ["CATEGORY_MAPPING"],
    idKey: "category",
    refs: ["accounts", "codes"],
    wide: true,
    columns: [
      "Item category",
      "Stock account",
      "Expense account",
      "Cost code",
      "Items",
      "Status",
    ],
    title: (r) => r.name,
    detail: (r, t) =>
      r.warning
        ? t(r.warning.text)
        : [r.expenseAccount, r.costCode, r.items + " " + t("Items")].join(
            " · ",
          ),
    Before: NotMapped,
    Extras: MappingExtras,
    cells: (r, t, refs) => [
      accountName(r.inventoryAccount, refs),
      accountName(r.expenseAccount, refs),
      <>
        {codeName(r.costCode, refs)}
        {r.warning && <span className="finWarning">{warningWords(r, t)}</span>}
      </>,
      r.items.toLocaleString("en-IN"),
    ],
    facts: (r, t, refs) => [
      ["Category", r.category],
      ["Stock account", accountName(r.inventoryAccount, refs)],
      ["Expense account", accountName(r.expenseAccount, refs)],
      ["Value reduction account", accountName(r.provisionAccount, refs)],
      ["Cost code", codeName(r.costCode, refs)],
      [
        "Item Master categories",
        r.itemNames.map((n) => t(n)).join(", ") || "—",
      ],
      ["Items", r.items.toLocaleString("en-IN")],
      ["Words to match", r.words || "—"],
    ],
    forms: [
      {
        key: "map",
        label: "Map item category",
        alone: true,
        start: (id) => ({ itemCategory: id }),
        fields: [
          {
            name: "itemCategory",
            label: "Item category",
            type: "select",
            options: (refs) =>
              (refs.list?.unmapped ?? []).map((c) => [
                c.code,
                pair(c.code, c.name),
              ]),
          },
          {
            name: "mapping",
            label: "Goes with",
            type: "select",
            options: (refs) =>
              (refs.list?.rows ?? [])
                .filter((r) => r.state === "ACTIVE")
                .map((r) => [
                  r.category,
                  [r.name, r.expenseAccount, r.costCode].join(" · "),
                ]),
          },
        ],
        items: ({ itemCategory, mapping }, row, refs) => [
          {
            kind: "CATEGORY_MAPPING",
            key: mapping,
            values: {
              itemCategories: [
                ...refs.list.rows.find((r) => r.category === mapping)
                  .itemCategories,
                itemCategory,
              ],
            },
          },
        ],
      },
      {
        key: "new",
        alone: true,
        label: "Propose category mapping",
        fields: [
          {
            name: "category",
            label: "Category",
            pattern: "[A-Z][A-Z0-9_]{1,29}",
            key: true,
          },
          ...mappingFields(),
        ],
        items: ({ category, ...values }) => [
          { kind: "CATEGORY_MAPPING", key: category, values },
        ],
      },
      {
        key: "change",
        label: "Change category mapping",
        values: ({
          name,
          inventoryAccount,
          expenseAccount,
          provisionAccount,
          costCode,
          words,
          itemCategories,
        }) => ({
          name,
          inventoryAccount,
          expenseAccount,
          provisionAccount,
          costCode,
          words,
          itemCategories,
        }),
        fields: mappingFields(),
        items: (values, r) => [
          { kind: "CATEGORY_MAPPING", key: r.category, values },
        ],
      },
    ],
  },
  bankAccounts: {
    api: "fin/bank-accounts",
    kinds: ["BANK_ACCOUNT"],
    idKey: "code",
    cards: true,
    refs: ["accounts"],
    // The full number is read on this page only, by people who manage it.
    record: "fin/bank-accounts/",
    columns: ["Bank", "Branch", "Type", "Ledger account", "Projects", "Status"],
    title: (r, t) =>
      r.bank +
      " · " +
      t("ending") +
      " " +
      r.ending +
      (r.main ? " · " + t("Main") : ""),
    detail: (r, t) => [r.branch, t(r.type)].join(" · "),
    cells: (r, t, refs) => [
      pair(r.branch, r.ifsc),
      t(r.type),
      accountName(r.account, refs),
      projectNames(r.projects, t, refs),
    ],
    facts: (r, t, refs) => [
      ["Account number", r.number ?? t("ending") + " " + r.ending],
      ["Branch", pair(r.branch, r.ifsc)],
      ["Type", t(r.type)],
      ["Ledger account", accountName(r.account, refs)],
      ["Projects", projectNames(r.projects, t, refs)],
      ["Main", t(r.main ? "Yes" : "No")],
      [
        "Last change",
        r.lastChange
          ? r.lastChange.reference + " · " + fullDate(r.lastChange.day)
          : "—",
      ],
    ],
    forms: [
      {
        key: "new",
        alone: true,
        label: "Propose bank account",
        fields: [
          {
            name: "code",
            label: "Short code",
            pattern: "[A-Z][A-Z0-9\\-]{1,19}",
            key: true,
          },
          { name: "number", label: "Account number", pattern: "[0-9]{9,18}" },
          ...bankFields(),
        ],
        items: ({ code, ...values }) => [
          { kind: "BANK_ACCOUNT", key: code, values },
        ],
      },
      {
        key: "change",
        label: "Change bank account",
        values: ({ ifsc, typeCode, account, main, projects, state }) => ({
          ifsc,
          type: typeCode,
          account,
          main,
          projects,
          state,
        }),
        fields: [
          {
            name: "number",
            label: "New account number, only if it changes",
            pattern: "[0-9]{9,18}",
            optional: true,
            omit: true,
          },
          ...bankFields(),
          state,
        ],
        items: (values, r) => [{ kind: "BANK_ACCOUNT", key: r.code, values }],
      },
    ],
  },
  gst: {
    api: "fin/gst-settings",
    kinds: ["GST_SETTING"],
    idKey: "gstin",
    cards: true,
    columns: [
      "State",
      "GSTIN",
      "Projects",
      "Works contract",
      "Client GST TDS",
      "Status",
    ],
    title: (r) => r.stateName,
    detail: (r) => r.gstin,
    cells: (r, t, refs) => [
      r.gstin,
      projectNames(r.projects, t, refs),
      worksRate(r),
      clientTds(r, t, refs),
    ],
    facts: (r, t, refs) => [
      ["GSTIN", r.gstin],
      ["Address", r.address],
      ["Projects", projectNames(r.projects, t, refs)],
      ["Works contract", worksRate(r)],
      ["Client GST TDS", clientTds(r, t, refs)],
      ["From", r.effectiveFrom, "date"],
    ],
    forms: [
      {
        key: "new",
        alone: true,
        label: "Propose GST registration",
        fields: [
          { name: "gstin", label: "GSTIN", maxLength: 15, key: true },
          ...gstFields(),
        ],
        items: ({ gstin, ...values }) => [
          { kind: "GST_SETTING", key: gstin, values },
        ],
      },
      {
        key: "change",
        label: "Change GST registration",
        values: ({
          stateName,
          address,
          projects,
          worksGstCode,
          clientTdsProjects,
          effectiveFrom,
          state,
        }) => ({
          stateName,
          address,
          projects,
          worksGstCode,
          clientTdsProjects,
          effectiveFrom,
          state,
        }),
        fields: [...gstFields(), state],
        items: (values, r) => [{ kind: "GST_SETTING", key: r.gstin, values }],
      },
    ],
  },
  rules: {
    api: "fin/posting-rules",
    kinds: ["POSTING_RULE"],
    idKey: "event",
    refs: ["accounts"],
    note: "Every approved paper enters the books by these rules.",
    columns: [
      "Approved document",
      "Debit",
      "Credit",
      "Waiting to post",
      "Status",
    ],
    title: (r, t) => t(r.name),
    detail: (r, t) =>
      r.lines
        ? r.lines.length + " " + t("lines")
        : t("Debit") + " " + r.debit + " · " + t("Credit") + " " + r.credit,
    cells: (r) => [
      pair(r.debit, r.debitName),
      pair(r.credit, r.creditName),
      r.queued,
    ],
    facts: (r) => [
      ["Event", r.event],
      ...(r.effectiveFrom ? [["First day", r.effectiveFrom, "date"]] : []),
      ...(r.lines
        ? []
        : [
            ["Debit", pair(r.debit, r.debitName)],
            ["Credit", pair(r.credit, r.creditName)],
          ]),
      ["Waiting to post", r.queued],
      ["Failed", r.failed],
    ],
    Extras: RuleLines,
    forms: [
      {
        key: "new",
        alone: true,
        label: "Propose posting rule",
        ready: (data) => data.without.length > 0,
        // Only a document that waits without a rule can get a new one.
        fields: [
          {
            name: "event",
            label: "Approved document",
            type: "select",
            options: (refs) =>
              (refs.list?.without ?? []).map((r) => [r.event, r.event]),
            key: true,
          },
          ...ruleFields(),
        ],
        items: ({ event, ...values }) => [
          { kind: "POSTING_RULE", key: event, values },
        ],
      },
      {
        key: "change",
        label: "Change posting rule",
        when: (r) => !r.lines,
        values: ({ name, debit, credit, effectiveFrom, state }) => ({
          name,
          debit,
          credit,
          effectiveFrom,
          state,
        }),
        fields: [...ruleFields(), state],
        items: (values, r) => [{ kind: "POSTING_RULE", key: r.event, values }],
      },
      {
        key: "lines",
        label: "Change posting rule",
        when: (r) => !!r.lines,
        values: ({ name, effectiveFrom, lines, state }) => ({
          name,
          effectiveFrom,
          lines,
          state,
        }),
        fields: [
          { name: "name", label: "Name" },
          firstDay(),
          state,
          { name: "lines", label: "Lines", type: "lines", options: (refs) => accountsOf(refs) },
        ],
        items: (values, r) => [{ kind: "POSTING_RULE", key: r.event, values }],
      },
    ],
  },
  tdsSections: {
    api: "mdm/common/tds-sections",
    kinds: ["TDS_SECTION"],
    idKey: "code",
    columns: [
      "Section",
      "Section, Act of 2025",
      "Nature of payment",
      "Individual or HUF",
      "Others",
      "Threshold",
      "From",
      "Used by",
      "Status",
    ],
    title: (r) => r.code,
    Extras: Vendors,
    detail: (r, t) =>
      [
        r.section2025 && t("Act of 2025") + " " + r.section2025,
        t(r.nature),
        percent(r.individualMilli) + " / " + percent(r.otherMilli),
      ]
        .filter(Boolean)
        .join(" · "),
    cells: (r, t) => [
      r.section2025 || "—",
      t(r.nature),
      percent(r.individualMilli),
      percent(r.otherMilli),
      money(r.thresholdPaise),
      fullDate(r.effectiveFrom),
      r.vendors.length,
    ],
    facts: (r, t) => [
      ["Section", r.section],
      ["Section, Act of 2025", r.section2025 || "—"],
      ["Nature of payment", t(r.nature)],
      ["Law", t(laws[r.law])],
      ["Individual or HUF", percent(r.individualMilli)],
      ["Others", percent(r.otherMilli)],
      ["Threshold", money(r.thresholdPaise)],
      ["From", r.effectiveFrom, "date"],
    ],
    history: {
      title: "Rates",
      columns: ["From", "Individual or HUF", "Others"],
      rows: (r) =>
        r.history.map((h) => [
          fullDate(h.effectiveFrom),
          percent(h.individualMilli),
          percent(h.otherMilli),
        ]),
    },
    forms: [
      {
        key: "new",
        alone: true,
        label: "Propose TDS section",
        fields: [
          {
            name: "code",
            label: "Short code",
            pattern: "[A-Z0-9][A-Z0-9\\-]{2,19}",
            key: true,
          },
          ...sectionFields(),
        ],
        items: ({ code, ...values }) => [
          { kind: "TDS_SECTION", key: code, values },
        ],
      },
      {
        key: "change",
        label: "Change rate",
        values: ({ history, code, label, waiting, ...values }) => values,
        fields: [...sectionFields(), state],
        items: (values, r) => [{ kind: "TDS_SECTION", key: r.code, values }],
      },
    ],
  },
  tdsForms: {
    api: "mdm/common/tds-forms",
    kinds: ["TDS_FORM"],
    idKey: "code",
    columns: ["Form", "Replaces form", "Type", "Used for", "From", "Status"],
    title: (r, t) => t("Form") + " " + r.code,
    detail: (r, t) =>
      [t(r.name), r.oldCode && t("Replaces form") + " " + r.oldCode]
        .filter(Boolean)
        .join(" · "),
    cells: (r, t) => [
      r.oldCode || "—",
      t(r.kindName),
      t(r.name),
      fullDate(r.effectiveFrom),
    ],
    facts: (r, t) => [
      ["Used for", t(r.name)],
      ["Type", t(r.kindName)],
      ["Replaces form", r.oldCode || "—"],
      ["From", r.effectiveFrom, "date"],
    ],
    forms: [
      {
        key: "new",
        alone: true,
        label: "Propose TDS form",
        fields: [
          {
            name: "code",
            label: "Form number",
            pattern: "[A-Z0-9][A-Z0-9\\-]{1,19}",
            key: true,
          },
          ...formFields(),
        ],
        items: ({ code, ...values }) => [
          { kind: "TDS_FORM", key: code, values },
        ],
      },
      {
        key: "change",
        label: "Change TDS form",
        values: ({ name, kind, oldCode, effectiveFrom, state }) => ({
          name,
          kind,
          oldCode,
          effectiveFrom,
          state,
        }),
        fields: [...formFields(), state],
        items: (values, r) => [{ kind: "TDS_FORM", key: r.code, values }],
      },
    ],
  },
  currencies: {
    api: "mdm/common/currencies",
    kinds: ["CURRENCY", "EXCHANGE_RATE"],
    idKey: "code",
    columns: ["Currency", "Name", "Rate", "Rate of", "Status"],
    title: (r) => r.code,
    Extras: RateChart,
    detail: (r, t) =>
      r.base
        ? t(r.name) + " · " + t("Base currency")
        : [t(r.name), ...rateWords(r), r.old && t("Rate older than 7 days")]
            .filter(Boolean)
            .join(" · "),
    cells: (r, t) => [
      t(r.name),
      ...(r.base
        ? [t("Base currency"), "—"]
        : r.rates.length
          ? [
              rateWords(r)[0],
              <>
                {rateWords(r)[1]}
                {r.old && (
                  <span className="finWarning">
                    {t("Rate older than 7 days")}
                  </span>
                )}
              </>,
            ]
          : ["—", "—"]),
    ],
    facts: (r, t) => [
      ["Name", t(r.name)],
      ["Base currency", t(r.base ? "Yes" : "No")],
      ...(r.base
        ? []
        : [
            ["Rate", rateWords(r)[0] ?? "—"],
            ["Rate of", rateWords(r)[1] ?? "—"],
            ...(r.old && r.rates.length
              ? [["Check", t("Rate older than 7 days")]]
              : []),
          ]),
    ],
    history: {
      title: "Rate history",
      columns: ["Date", "Rate", "Source", "Status"],
      rows: (r, t) => [
        ...r.waitingRates.map((x) => [
          fullDate(x.on),
          cash(x.ratePaise),
          x.source,
          t("Waiting for approval") + " · " + x.reference,
        ]),
        ...r.rates.map((x) => [
          fullDate(x.on),
          cash(x.ratePaise),
          x.source,
          t("Approved"),
        ]),
      ],
    },
    forms: [
      {
        key: "new",
        alone: true,
        label: "Propose currency",
        fields: [
          {
            name: "code",
            label: "Currency",
            pattern: "[A-Z]{3}",
            maxLength: 3,
            key: true,
          },
          { name: "name", label: "Name" },
        ],
        items: ({ code, ...values }) => [
          { kind: "CURRENCY", key: code, values },
        ],
      },
      {
        key: "rate",
        label: "Enter rate",
        when: (r) => !r.base,
        fields: [
          { name: "on", label: "Date", type: "date" },
          { name: "ratePaise", label: "Rate in rupees", type: "money" },
          { name: "source", label: "Source" },
        ],
        items: ({ on, ...values }, r) => [
          { kind: "EXCHANGE_RATE", key: r.code + " " + on, values },
        ],
      },
      {
        key: "change",
        label: "Change currency",
        values: ({ name, state }) => ({ name, state }),
        fields: [{ name: "name", label: "Name" }, state],
        items: (values, r) => [{ kind: "CURRENCY", key: r.code, values }],
      },
    ],
  },
  banks: {
    api: "mdm/common/banks",
    kinds: ["BANK"],
    idKey: "ifsc",
    search: "Search by IFSC or bank",
    columns: ["Bank", "IFSC", "Branch", "City", "Status"],
    title: (r) => r.bank,
    detail: (r) => [r.ifsc, r.branch].join(" · "),
    cells: (r) => [r.ifsc, r.branch, r.city],
    facts: (r) => [
      ["IFSC", r.ifsc],
      ["Branch", r.branch],
      ["City", r.city],
    ],
    forms: [
      {
        key: "new",
        alone: true,
        label: "Propose bank",
        fields: [
          {
            name: "ifsc",
            label: "IFSC",
            pattern: "[A-Z]{4}0[A-Z0-9]{6}",
            maxLength: 11,
            key: true,
          },
          ...branchFields(),
        ],
        items: ({ ifsc, ...values }) => [{ kind: "BANK", key: ifsc, values }],
      },
      {
        key: "change",
        label: "Change bank",
        values: ({ bank, branch, city, state }) => ({
          bank,
          branch,
          city,
          state,
        }),
        fields: [...branchFields(), state],
        items: (values, r) => [{ kind: "BANK", key: r.ifsc, values }],
      },
    ],
  },
  terms: {
    api: "mdm/common/payment-terms",
    kinds: ["PAYMENT_TERM"],
    idKey: "code",
    columns: [
      "Payment term",
      "Days",
      "Counted from",
      "Advance",
      "Retention",
      "Used by",
      "Status",
    ],
    title: (r, t) => t(r.name),
    detail: (r, t) =>
      [r.code, r.days != null && r.days + " " + t("days"), t(r.event)]
        .filter(Boolean)
        .join(" · "),
    cells: (r, t) => [
      r.days ?? "—",
      t(r.event),
      percent(r.advanceMilli),
      percent(r.retentionMilli),
      contractsOf(r, t),
    ],
    facts: (r, t) => [
      ["Short code", r.code],
      ["Days", r.days ?? "—"],
      ["Counted from", t(r.event)],
      ["Advance", percent(r.advanceMilli)],
      ["Retention", percent(r.retentionMilli)],
      ["Used by", contractsOf(r, t)],
    ],
    forms: [
      {
        key: "new",
        alone: true,
        label: "Propose payment term",
        fields: [
          {
            name: "code",
            label: "Short code",
            pattern: "[A-Z][A-Z0-9\\-]{1,19}",
            key: true,
          },
          ...termFields(),
        ],
        items: ({ code, ...values }) => [
          { kind: "PAYMENT_TERM", key: code, values },
        ],
      },
      {
        key: "change",
        label: "Change payment term",
        values: ({ name, days, fromEvent, advanceMilli, retentionMilli }) => ({
          name,
          days,
          fromEvent,
          advanceMilli,
          retentionMilli,
        }),
        fields: termFields(),
        items: (values, r) => [{ kind: "PAYMENT_TERM", key: r.code, values }],
      },
      ...blockForms("PAYMENT_TERM", "payment term"),
    ],
  },
};
export const pageOf = (path) =>
  financePages.find(
    (p) => p.path === (path === accountPath ? financePages[0].path : path),
  );
function headName(r, refs) {
  return pair(r.head, refs.list?.heads?.find((h) => h.code === r.head)?.name);
}
function accountName(code, refs) {
  return code
    ? pair(code, refs.accounts?.rows.find((r) => r.code === code)?.name)
    : "—";
}
function codeName(code, refs) {
  return pair(code, refs.codes?.rows.find((r) => r.code === code)?.name);
}
function projectNames(codes, t, refs) {
  return (
    codes
      .map((c) => refs.projects.find((p) => p.code === c)?.name ?? c)
      .join(", ") || t("All projects")
  );
}
const worksRate = (r) => pair(r.worksGstCode, percent(r.worksRateMilli));
const clientTds = (r, t, refs) =>
  r.clientTdsProjects.length
    ? projectNames(r.clientTdsProjects, t, refs)
    : t("No");
function codeFields() {
  return [
    { name: "name", label: "Name" },
    {
      name: "head",
      label: "Cost head",
      type: "select",
      options: (refs) =>
        (refs.list?.heads ?? [])
          .filter((h) => h.parent && !h.waiting)
          .map((h) => [h.code, pair(h.code, h.name)]),
    },
    {
      name: "account",
      label: "Expense account",
      type: "select",
      options: (refs) => accountsOf(refs, "EXPENSE"),
    },
    { name: "description", label: "Description", optional: true, wide: true },
  ];
}
function mappingFields() {
  return [
    { name: "name", label: "Name" },
    {
      name: "inventoryAccount",
      label: "Stock account",
      type: "select",
      optional: true,
      options: (refs) => accountsOf(refs, "ASSET"),
    },
    {
      name: "expenseAccount",
      label: "Expense account",
      type: "select",
      options: (refs) => accountsOf(refs, "EXPENSE"),
    },
    {
      name: "provisionAccount",
      label: "Value reduction account",
      type: "select",
      optional: true,
      options: (refs) => accountsOf(refs, "ASSET"),
    },
    {
      name: "costCode",
      label: "Cost code",
      type: "select",
      options: (refs) =>
        (refs.codes?.rows ?? [])
          .filter((r) => r.state === "ACTIVE")
          .map((r) => [r.code, pair(r.code, r.name)]),
    },
    { name: "words", label: "Words to match", optional: true, wide: true },
    {
      name: "itemCategories",
      label: "Item Master categories",
      type: "many",
      options: (refs) =>
        (refs.list?.itemCategories ?? []).map((c) => [
          c.code,
          pair(c.code, c.name),
        ]),
    },
  ];
}
function bankFields() {
  return [
    {
      name: "ifsc",
      label: "Bank",
      type: "select",
      options: (refs) =>
        (refs.list?.banks ?? []).map((b) => [
          b.ifsc,
          [b.bank, b.branch, b.ifsc].join(" · "),
        ]),
    },
    {
      name: "type",
      label: "Type",
      type: "select",
      options: () => Object.entries(accountTypes),
    },
    {
      name: "account",
      label: "Ledger account",
      type: "select",
      options: (refs) => accountsOf(refs, "ASSET"),
    },
    {
      name: "projects",
      label: "Projects",
      type: "many",
      options: projectsOf,
    },
    { name: "main", label: "Main", type: "check" },
  ];
}
function gstFields() {
  return [
    { name: "stateName", label: "State" },
    { name: "effectiveFrom", label: "From", type: "date" },
    { name: "address", label: "Address", wide: true },
    {
      name: "worksGstCode",
      label: "Works contract",
      type: "select",
      options: (refs) => (refs.list?.gstCodes ?? []).map((c) => [c, c]),
    },
    { name: "projects", label: "Projects", type: "many", options: projectsOf },
    {
      name: "clientTdsProjects",
      label: "Client GST TDS",
      type: "many",
      options: projectsOf,
    },
  ];
}
function firstDay() {
  return {
    name: "effectiveFrom",
    label: "First day",
    type: "date",
    optional: true,
    omit: true,
  };
}
function ruleFields() {
  return [
    { name: "name", label: "Name" },
    firstDay(),
    {
      name: "debit",
      label: "Debit",
      type: "select",
      options: (refs) => accountsOf(refs),
    },
    {
      name: "credit",
      label: "Credit",
      type: "select",
      options: (refs) => accountsOf(refs),
    },
  ];
}
const money = (paise) => (paise == null ? "—" : cash(paise));
// The latest approved rate of a currency and its day.
function rateWords(r) {
  const last = r.rates[0];
  return last ? [cash(last.ratePaise), fullDate(last.on)] : [];
}
const contractsOf = (r, t) =>
  r.contracts.map((c) => c.name).join(", ") || t(r.usedText || "Not used");
function sectionFields() {
  return [
    { name: "section", label: "Section", maxLength: 20 },
    {
      name: "section2025",
      label: "Section, Act of 2025",
      maxLength: 40,
      optional: true,
    },
    { name: "nature", label: "Nature of payment" },
    {
      name: "law",
      label: "Law",
      type: "select",
      options: () => Object.entries(laws),
      initial: "INCOME_TAX",
    },
    { name: "individualMilli", label: "Individual or HUF", type: "percent" },
    { name: "otherMilli", label: "Others", type: "percent" },
    {
      name: "thresholdPaise",
      label: "Threshold",
      type: "money",
      optional: true,
    },
    { name: "effectiveFrom", label: "From", type: "date" },
  ];
}
function formFields() {
  return [
    { name: "name", label: "Used for" },
    {
      name: "kind",
      label: "Type",
      type: "select",
      options: () => Object.entries(formKinds),
    },
    { name: "oldCode", label: "Replaces form", optional: true, maxLength: 60 },
    { name: "effectiveFrom", label: "From", type: "date" },
  ];
}
function branchFields() {
  return [
    { name: "bank", label: "Bank", maxLength: 100 },
    { name: "branch", label: "Branch", maxLength: 100 },
    { name: "city", label: "City", maxLength: 100 },
  ];
}
function termFields() {
  return [
    { name: "name", label: "Name" },
    { name: "days", label: "Days", type: "number", optional: true },
    {
      name: "fromEvent",
      label: "Counted from",
      type: "select",
      options: () => Object.entries(termEvents),
    },
    { name: "advanceMilli", label: "Advance", type: "percent" },
    { name: "retentionMilli", label: "Retention", type: "percent" },
  ];
}
