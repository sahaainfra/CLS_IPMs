import {
  accountTypes,
  dimensions,
  recordStates,
  rules,
} from "../../../shared/finance";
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
    detail: (r, t) =>
      [t(kindWords[r.kind]), ...ruleWords(r, t)].filter(Boolean).join(" · "),
    cells: (r, t) => [t(kindWords[r.kind]), ruleWords(r, t).join(", ") || "—"],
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
    columns: ["Cost code", "Cost head", "Expense account", "Status"],
    groups(data, t, match) {
      const top = data.heads.filter((h) => !h.parent);
      return top.map((h) => ({
        id: h.code,
        label: pair(h.code, t(h.name)),
        items: data.rows
          .filter((r) => r.head.split(".")[0] === h.code)
          .filter(match),
      }));
    },
    title: (r) => pair(r.code, r.name),
    detail: (r, t, refs) => headName(r, refs) + " · " + r.account,
    cells: (r, t, refs) => [headName(r, refs), accountName(r.account, refs)],
    facts: (r, t, refs) => [
      ["Cost head", headName(r, refs)],
      ["Expense account", accountName(r.account, refs)],
      ["Description", r.description || "—"],
    ],
    forms: [
      {
        key: "new",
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
      },
      {
        key: "change",
        label: "Change cost code",
        values: ({ name, head, account, description, state }) => ({
          name,
          head,
          account,
          description,
          state,
        }),
        fields: [...codeFields(), state],
        items: (values, r) => [{ kind: "COST_CODE", key: r.code, values }],
      },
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
      "Status",
    ],
    title: (r) => r.name,
    detail: (r) => [r.expenseAccount, r.costCode].join(" · "),
    cells: (r, t, refs) => [
      accountName(r.inventoryAccount, refs),
      accountName(r.expenseAccount, refs),
      codeName(r.costCode, refs),
    ],
    facts: (r, t, refs) => [
      ["Category", r.category],
      ["Stock account", accountName(r.inventoryAccount, refs)],
      ["Expense account", accountName(r.expenseAccount, refs)],
      ["Cost code", codeName(r.costCode, refs)],
      ["Words to match", r.words || "—"],
    ],
    forms: [
      {
        key: "new",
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
          costCode,
          words,
        }) => ({
          name,
          inventoryAccount,
          expenseAccount,
          costCode,
          words,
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
    ],
    forms: [
      {
        key: "new",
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
    note: "The rules are used when postings start in Step 23. Nothing posts today.",
    columns: [
      "Approved document",
      "Debit",
      "Credit",
      "Waiting to post",
      "Status",
    ],
    title: (r, t) => t(r.name),
    detail: (r, t) =>
      t("Debit") + " " + r.debit + " · " + t("Credit") + " " + r.credit,
    cells: (r) => [
      pair(r.debit, r.debitName),
      pair(r.credit, r.creditName),
      r.queued,
    ],
    facts: (r) => [
      ["Event", r.event],
      ["Debit", pair(r.debit, r.debitName)],
      ["Credit", pair(r.credit, r.creditName)],
      ["Waiting to post", r.queued],
    ],
    forms: [
      {
        key: "new",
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
        values: ({ name, debit, credit, state }) => ({
          name,
          debit,
          credit,
          state,
        }),
        fields: [...ruleFields(), state],
        items: (values, r) => [{ kind: "POSTING_RULE", key: r.event, values }],
      },
    ],
  },
};
export const pageOf = (path) =>
  financePages.find(
    (p) => p.path === (path === accountPath ? financePages[0].path : path),
  );
export function ruleWords(r, t) {
  const word = Object.fromEntries(dimensions);
  return Object.entries(r.dimensions).map(
    ([key, rule]) => t(word[key]) + " " + t(rules[rule]).toLowerCase(),
  );
}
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
          .filter((h) => h.parent)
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
      name: "costCode",
      label: "Cost code",
      type: "select",
      options: (refs) =>
        (refs.codes?.rows ?? [])
          .filter((r) => r.state === "ACTIVE")
          .map((r) => [r.code, pair(r.code, r.name)]),
    },
    { name: "words", label: "Words to match", optional: true, wide: true },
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
function ruleFields() {
  return [
    { name: "name", label: "Name" },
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
