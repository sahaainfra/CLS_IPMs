import { store } from "../updates/store.js";
// Which cost code a budget line should carry. Concrete from our plant and
// material lines follow the item category mapping. A line that no rule names
// keeps its code. Contingency and reserve carry none.
export function proposeCodes(deps, a, lines) {
  const s = store(deps, a);
  const mappings = s
    .all(
      `SELECT m.category,m.name,m.match_words AS words,c.code FROM fin_category_mappings m JOIN fin_cost_codes c ON c.id=m.cost_code_id
 WHERE m.company_id=? AND m.deleted_at IS NULL ORDER BY m.category`,
      s.c,
    )
    .map((m) => ({
      ...m,
      words: m.words
        .split(",")
        .map((w) => w.trim())
        .filter(Boolean),
    }));
  const concrete = mappings.find((m) => m.category === "PLANT_CONCRETE");
  const named = (text) =>
    mappings.find((m) =>
      m.words.some((w) => (" " + text.toLowerCase()).includes(" " + w)),
    );
  return lines.map((l) => {
    let to = l.cost_code,
      rule = "KEEP";
    if (["CONTINGENCY", "RESERVE"].includes(l.category))
      [to, rule] = ["", "NO_CODE"];
    else if (l.category === "PLANT_CONCRETE" && concrete)
      [to, rule] = [concrete.code, "CATEGORY " + concrete.category];
    else if (l.category === "MATERIAL") {
      const item = l.item_id && s.find("mdm_items", l.item_id),
        found = named(item?.name ?? l.resource);
      if (found) [to, rule] = [found.code, "CATEGORY " + found.category];
    }
    return {
      id: l.id,
      from: l.cost_code,
      to,
      rule,
      changes: to !== l.cost_code,
    };
  });
}
