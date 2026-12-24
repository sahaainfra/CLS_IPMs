// The categories of the Item Master and the finance mapping that covers each.
// A category has one record per project; its code is the same in all of them.
export function itemCategories(s, projects) {
  const all = s.all(
    "SELECT code,name,project_id AS project FROM mdm_catalog WHERE company_id=? AND page='categories' AND state='APPROVED' AND deleted_at IS NULL ORDER BY code,project_id",
    s.c,
  );
  // An item code starts with the code of its category.
  const counts = new Map(
    s
      .all(
        "SELECT substr(code,1,instr(code,'-')-1)||'|'||project_id AS k,count(*) AS n FROM mdm_items WHERE company_id=? AND deleted_at IS NULL AND instr(code,'-')>1 GROUP BY 1",
        s.c,
      )
      .map((r) => [r.k, r.n]),
  );
  const list = new Map();
  for (const r of all) {
    if (projects && !projects.includes(r.project)) continue;
    const c = list.get(r.code) ?? { code: r.code, name: r.name, items: 0 };
    c.items += counts.get(r.code + "|" + r.project) ?? 0;
    list.set(r.code, c);
  }
  return [...list.values()];
}
// The accounts that Finance gives a category of the Item Master.
export function categoryAccounts(s) {
  const rows = s.all(
    `SELECT m.name,m.item_categories AS codes,e.code AS expense,i.code AS stock,c.code AS costCode FROM fin_category_mappings m
 JOIN fin_accounts e ON e.id=m.expense_account_id JOIN fin_cost_codes c ON c.id=m.cost_code_id
 LEFT JOIN fin_accounts i ON i.id=m.inventory_account_id WHERE m.company_id=? AND m.deleted_at IS NULL`,
    s.c,
  );
  return new Map(
    rows.flatMap((r) =>
      JSON.parse(r.codes).map((code) => [
        code,
        [r.stock, r.expense, r.costCode].filter(Boolean).join(" / "),
      ]),
    ),
  );
}
