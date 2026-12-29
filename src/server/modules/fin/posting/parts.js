// What the readers of the modules share: the party, the place and the item of a
// part of a paper, in the masters of the company.
const partnerRows = (s, where, value) =>
  s.all(
    `SELECT code,name,state FROM mdm_catalog WHERE company_id=? AND page='partners' AND ${where}=? AND deleted_at IS NULL ORDER BY state='APPROVED' DESC,code LIMIT 2`,
    s.c,
    value,
  );
const partnerRow = (s, where, value) => partnerRows(s, where, value)[0];
// Two partners with one name are two parties: nobody guesses which one is meant.
function partnerNamed(s, name) {
  const [first, second] = partnerRows(s, "name", name);
  return second && second.state === first.state && second.code !== first.code
    ? undefined
    : first;
}
/** A party by its code or its name. One that the partner master does not know, or
 * has twice, keeps its name and has no code: the engine stops there. */
export function partnerOf(s, party) {
  const name = String(party ?? "").trim();
  if (!name) return null;
  const r = partnerRow(s, "code", name) ?? partnerNamed(s, name);
  return r ? { code: r.code, name: r.name } : { code: null, name };
}
export const subcontractor = (s, id) => {
  const r = id && s.find("ctr_subcontractors", id),
    p = r && partnerRow(s, "id", r.partner_id);
  return p ? { code: p.code, name: p.name } : null;
};
/** The accounts of an item by the mapping of its category. */
export function itemPlace(s, itemId) {
  const r = s.one(
    `SELECT m.category,a.code stock,p.code provision FROM mdm_item_profiles i JOIN fin_category_mappings m ON m.company_id=i.company_id AND m.deleted_at IS NULL
     JOIN json_each(m.item_categories) j ON j.value=i.category_code LEFT JOIN fin_accounts a ON a.id=m.inventory_account_id LEFT JOIN fin_accounts p ON p.id=m.provision_account_id
     WHERE i.company_id=? AND i.id=? LIMIT 1`,
    s.c,
    itemId,
  );
  return r
    ? {
        itemCategory: r.category,
        accounts: { STOCK: r.stock, PROVISION: r.provision },
      }
    : {};
}
export const total = (parts) => parts.reduce((n, p) => n + p.amountPaise, 0);
/** The parts of a paper when they make up its amount to the paisa, or the whole
 * amount as one part. */
export const partsOr = (parts, amountPaise, whole) =>
  total(parts) === amountPaise ? parts : [{ ...whole, amountPaise }];
/** The places of a money line, as the events of Subcontracts name them. */
export const placed = (l) => ({
  wbs: l.wbsCode ?? null,
  costCode: l.costCode ?? null,
  budgetLine: l.budgetLineId ?? l.budgetLine ?? null,
});
