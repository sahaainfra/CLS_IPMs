import { can } from "../../platform/authz/index.js";
import { contractsOn } from "../mdm/common.js";
import { itemCategories } from "./itemCategories.js";
import { usageOf } from "./usage.js";
import { readRecordKey } from "../../../shared/finOptionFields.js";
// What the records of a change request touch today, for the Finance check.
const list = (label, rows, name = (r) => r.name, count = rows.length) => ({
  label,
  count,
  names: rows.map(name),
});
const rowsOf = (s, sql, ...values) => s.all(sql, s.c, ...values);
const codeAndName = (r) => r.code + " " + r.name;
const projects = (s, codes) =>
  rowsOf(
    s,
    "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL AND code IN (SELECT value FROM json_each(?)) ORDER BY code",
    JSON.stringify(codes ?? []),
  );
const mappings = (s, column, table, code) =>
  rowsOf(
    s,
    `SELECT m.name FROM fin_category_mappings m JOIN ${table} x ON x.id=m.${column} WHERE m.company_id=? AND x.code=? AND m.deleted_at IS NULL ORDER BY m.name`,
    code,
  );
const account = (s, a, i) => [
  list(
    "Cost codes",
    rowsOf(
      s,
      "SELECT c.code,c.name FROM fin_cost_codes c JOIN fin_accounts x ON x.id=c.account_id WHERE c.company_id=? AND x.code=? AND c.deleted_at IS NULL ORDER BY c.code",
      i.key,
    ),
    codeAndName,
  ),
  list("Item category mappings", [
    ...new Map(
      [
        ...mappings(s, "inventory_account_id", "fin_accounts", i.key),
        ...mappings(s, "expense_account_id", "fin_accounts", i.key),
      ].map((r) => [r.name, r]),
    ).values(),
  ]),
  ...(can(a, "fin.posting_rule.view")
    ? [
        list(
          "Posting rules",
          rowsOf(
            s,
            "SELECT r.name FROM fin_posting_rules r JOIN fin_accounts x ON x.id IN (r.debit_account_id,r.credit_account_id) WHERE r.company_id=? AND x.code=? AND r.deleted_at IS NULL ORDER BY r.name",
            i.key,
          ),
        ),
      ]
    : []),
];
const touches = {
  ACCOUNT: account,
  DIMENSIONS: account,
  COST_HEAD: (s, a, i) => [
    list(
      "Cost codes",
      rowsOf(
        s,
        "SELECT c.code,c.name FROM fin_cost_codes c JOIN fin_cost_heads h ON h.id=c.head_id WHERE c.company_id=? AND h.code=? AND c.deleted_at IS NULL ORDER BY c.code",
        i.key,
      ),
      codeAndName,
    ),
  ],
  COST_CODE(s, a, i) {
    const used = usageOf(s, i.key);
    return [
      list(
        "Budget lines",
        used,
        (u) => u.lines + " · " + u.name,
        used.reduce((n, u) => n + u.lines, 0),
      ),
      list(
        "Item category mappings",
        mappings(s, "cost_code_id", "fin_cost_codes", i.key),
      ),
    ];
  },
  CATEGORY_MAPPING(s, a, i) {
    // Categories that join the mapping and those that leave it.
    const linked = new Set([
        ...(i.before?.itemCategories ?? []),
        ...(i.after.itemCategories ?? []),
      ]),
      categories = itemCategories(s).filter((c) => linked.has(c.code));
    return [
      list(
        "Items",
        categories,
        (c) => c.items + " · " + c.name,
        categories.reduce((n, c) => n + c.items, 0),
      ),
    ];
  },
  TDS_SECTION: (s, a, i) => [
    list(
      "Vendors",
      rowsOf(
        s,
        "SELECT DISTINCT code,name FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL AND json_extract(details,'$.tds')=? ORDER BY code",
        i.key,
      ),
    ),
  ],
  PAYMENT_TERM: (s, a, i) => [list("Contracts", contractsOn(s, i.key))],
  BANK: (s, a, i) =>
    can(a, "fin.bank.view")
      ? [
          list(
            "Company bank accounts",
            rowsOf(
              s,
              "SELECT x.code FROM fin_bank_accounts x JOIN mdm_banks b ON b.id=x.bank_id WHERE x.company_id=? AND b.ifsc=? AND x.deleted_at IS NULL ORDER BY x.code",
              i.key,
            ),
            (r) => r.code,
          ),
        ]
      : [],
  BANK_ACCOUNT: (s, a, i) => [
    list("Projects paid from it", projects(s, i.after.projects)),
  ],
  GST_SETTING: (s, a, i) => [list("Projects", projects(s, i.after.projects))],
  POSTING_REPLAY: (s, a, i) => [
    list("Journals made again", [], undefined, i.after.journals),
  ],
  // The company value reaches every project without a value of its own.
  ACCOUNTS_OPTION: (s, a, i) => [
    list(
      "Projects",
      rowsOf(
        s,
        `SELECT p.code,p.name FROM proj_projects p WHERE p.company_id=?1 AND p.deleted_at IS NULL AND CASE ?2 WHEN '' THEN NOT EXISTS(
   SELECT 1 FROM fin_options o WHERE o.company_id=p.company_id AND o.key=?3 AND o.project_id=p.code AND o.deleted_at IS NULL)
 ELSE p.code=?2 OR EXISTS(SELECT 1 FROM fin_gst_settings g, json_each(g.projects) j WHERE g.company_id=p.company_id AND g.gstin=?2 AND g.deleted_at IS NULL AND j.value=p.code) END ORDER BY p.code`,
        readRecordKey(i.key).place ?? "",
        readRecordKey(i.key).key,
      ),
    ),
  ],
};
export function effectOf(s, a, items) {
  const seen = new Set();
  return items.flatMap((i) =>
    (touches[i.kind]?.(s, a, i) ?? [])
      // The rules of an account touch the same records as the account.
      .filter((x) => !seen.has(i.key + x.label) && seen.add(i.key + x.label))
      .map((x) => ({
        key: i.key,
        ...x,
        names: x.names.slice(0, 6),
        more: Math.max(0, x.names.length - 6),
      })),
  );
}
