// What our own shuttering costs for one use, and for one m² and use. Purchase cost
// over the expected uses, and the repairs over the uses that were made. A figure
// that is not known is not guessed: the row says what is missing.
import { shutView, units } from "../../../shared/shuttering.js";
import { usesOf } from "./items.js";
import { costOn, inList, seesMoney, shutProjects } from "./service.js";
/** The cost of one own item. `null` where a figure is missing. */
export function costOf(s, item) {
  const uses = usesOf(s, item.id),
    repair = s.one(
      `SELECT coalesce(sum(l.value_paise),0) AS n FROM shut_move_lines l JOIN shut_moves m ON m.id=l.move_id AND m.kind='REPAIRED' AND m.deleted_at IS NULL
       WHERE l.company_id=? AND l.item_id=? AND l.deleted_at IS NULL`,
      s.c,
      item.id,
    ).n,
    known = item.cost_paise !== null && item.life_uses,
    buy = known ? item.cost_paise / item.life_uses : null,
    // Uses are counted in thousandths of a piece.
    mend = uses ? (repair * 1000) / uses : 0,
    each = known ? buy + mend : null;
  return {
    usesMilli: uses,
    repairPaise: repair,
    buyPaise: known ? Math.round(buy) : null,
    mendPaise: uses ? Math.round(mend) : null,
    usePaise: known ? Math.round(each) : null,
    squarePaise:
      known && item.area_milli ? Math.round((each * 1000) / item.area_milli) : null,
    missing: [
      item.cost_paise === null && "No purchase cost",
      !item.life_uses && "No expected uses",
      repair && !uses && "Repaired, not used yet",
    ].filter(Boolean),
  };
}
// Every own item that is kept at one of the projects, the largest area first. The
// later cost of a formwork line (ERP-416) reads this.
export function ownCosts(s, codes) {
  return s
    .all(
      `SELECT i.*,(SELECT coalesce(sum(k.quantity_milli),0) FROM shut_stock k WHERE k.item_id=i.id AND k.project_id IN (${inList(codes)}) AND k.deleted_at IS NULL) AS pieces
       FROM shut_items i WHERE i.company_id=? AND i.ownership='OWN' AND i.state='ACTIVE' AND i.deleted_at IS NULL ORDER BY pieces*coalesce(i.area_milli,0) DESC,i.name`,
      ...codes,
      s.c,
    )
    .filter((i) => i.pieces)
    .map((i) => ({ item: i, ...costOf(s, i) }));
}
// The area that was shuttered in each month: the approved daily measurement in m²
// on the WBS codes of the pour areas.
export const areaByMonth = (s, codes) =>
  s.all(
    `SELECT m.project_id AS project,substr(m.day,1,7) AS month,sum(m.quantity_milli) AS squareMilli,count(*) AS n FROM site_daily_measures m
     WHERE m.company_id=? AND m.project_id IN (${inList(codes)}) AND m.state='APPROVED' AND m.unit IN ('m²','m2','sqm','Sqm','SQM') AND m.deleted_at IS NULL
      AND EXISTS(SELECT 1 FROM shut_components c WHERE c.company_id=m.company_id AND c.project_id=m.project_id AND c.wbs_code=m.wbs_code AND c.deleted_at IS NULL)
     GROUP BY 1,2 ORDER BY 2 DESC,1`,
    s.c,
    ...codes,
  );
export function costsView(deps, { actor, query = {} }) {
  const x = shutProjects(deps, actor, query.projectId),
    { s } = x,
    codes = x.chosen.filter((p) => costOn(s, p.code)).map((p) => p.code),
    money = codes.some((code) => seesMoney(actor, code));
  return {
    projects: x.projects,
    off: !codes.length,
    money,
    rows: codes.length
      ? ownCosts(s, codes).map(({ item: i, ...c }) => ({
          id: i.id,
          item: i.name,
          code: i.code,
          unitLabel: units[i.unit],
          pieces: i.pieces,
          areaMilli: i.area_milli,
          lifeUses: i.life_uses,
          usesMilli: c.usesMilli,
          missing: c.missing,
          ...(money && {
            costPaise: i.cost_paise,
            repairPaise: c.repairPaise,
            buyPaise: c.buyPaise,
            mendPaise: c.mendPaise,
            usePaise: c.usePaise,
            squarePaise: c.squarePaise,
          }),
        }))
      : [],
    months: codes.length ? areaByMonth(s, codes) : [],
  };
}
export const routes = [["get", "/shut/costs", shutView, costsView]];
