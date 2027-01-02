import { yearDays, yearName, yearOf } from "../../../../shared/finAssets.js";
import { daysBetween, shareOf } from "./book.js";
import { blockOn, blockRows, classOn, openingOf } from "./masters.js";
// The book of the Income-tax Act, by block and year. It is a working for the
// computation of the tax adviser: nothing of it is an entry in the books.
//
// Opening value, plus what was put to use in the year, less the money received for
// what left the block. Used for fewer days than the block says: its share of the
// rate. Below zero, or with no asset left, the block takes no depreciation and
// shows the capital gain or loss.
const sum = (rows, read) => rows.reduce((n, r) => n + read(r), 0);
/** The assets of a block by the class that each has. */
function assetsOf(s, block, end) {
  return s
    .all(
      `SELECT a.*,(SELECT sum(p.money_paise) FROM fin_asset_papers p WHERE p.asset_id=a.id AND p.kind='OUT' AND p.state='APPROVED' AND p.deleted_at IS NULL) money_paise
       FROM fin_assets a WHERE a.company_id=? AND a.state IN ('ACTIVE','CLOSED') AND a.used_on<=? AND a.deleted_at IS NULL ORDER BY a.number`,
      s.c,
      end,
    )
    .filter((a) => classOn(s, a.class_code, end)?.tax_block === block);
}
/** One block in one year. `kept` holds the years that are worked out already. */
export function blockYear(s, block, year, kept = new Map()) {
  if (kept.has(year)) return kept.get(year);
  const [start, end] = yearDays(year),
    rule = blockOn(s, block, end),
    opening = openingOf(s, block),
    assets = assetsOf(s, block, end),
    // The opening value holds all that came before it.
    first =
      opening?.year ??
      Math.min(
        ...assets.map((a) =>
          a.tax_opening_paise == null ? yearOf(a.used_on) : Infinity,
        ),
      ),
    before = year > first ? blockYear(s, block, year - 1, kept) : null;
  if (!rule || year < first) return null;
  const openingPaise =
      before?.closingPaise ??
      (opening?.year === year ? opening.amount_paise : 0),
    rows = assets
      .filter((a) => !a.closed_on || a.closed_on >= start)
      .map((a) => {
        const added = a.used_on >= start && a.tax_opening_paise == null,
          days = added ? daysBetween(a.used_on, end) : null,
          out = a.state === "CLOSED" && a.closed_on <= end,
          last = before?.rows.find((r) => r.id === a.id);
        return {
          id: a.id,
          // The part of the block that the opening balances gave to the machine.
          openingPaise: added
            ? 0
            : (last?.closingPaise ?? a.tax_opening_paise ?? 0),
          known: added || last != null || a.tax_opening_paise != null,
          additionPaise: added ? a.cost_paise : 0,
          days,
          short: added && days < rule.short_days,
          usedOn: a.used_on,
          out,
          moneyPaise: out ? (a.money_paise ?? 0) : 0,
          // The rest of the additional share of an asset of the year before.
          laterPaise: last?.short ? last.restPaise : 0,
        };
      }),
    additionsPaise = sum(rows, (r) => r.additionPaise),
    moneyPaise = sum(rows, (r) => r.moneyPaise),
    basePaise = openingPaise + additionsPaise - moneyPaise,
    // What the opening value holds and no machine of the register explains.
    unsplitPaise = before
      ? before.restPaise
      : openingPaise - sum(rows, (r) => r.openingPaise),
    empty = !rows.some((r) => !r.out) && unsplitPaise <= 0,
    gainPaise = basePaise < 0 ? -basePaise : 0,
    lossPaise = empty && basePaise > 0 ? basePaise : 0,
    closed = basePaise <= 0 || empty;
  const half = Math.min(
      closed ? 0 : basePaise,
      sum(rows, (r) => (r.short && !r.out ? r.additionPaise : 0)),
    ),
    shortRate = (paise) => shareOf(shareOf(paise, rule.rate_bp), rule.short_bp),
    normalPaise = closed
      ? 0
      : shareOf(basePaise - half, rule.rate_bp) + shortRate(half);
  for (const r of rows) {
    const base = r.openingPaise + r.additionPaise;
    r.ratePaise = closed || r.out ? 0 : r.short ? shortRate(base) : shareOf(base, rule.rate_bp);
    const whole = shareOf(r.additionPaise, rule.additional_bp),
      now = r.short ? shareOf(whole, rule.short_bp) : whole;
    r.restPaise = closed || r.out ? 0 : whole - now;
    r.additionalPaise = closed || r.out ? 0 : now + r.laterPaise;
    r.depreciationPaise = Math.min(base, r.ratePaise + r.additionalPaise);
    r.closingPaise = r.out || closed ? 0 : base - r.depreciationPaise;
  }
  const additionalPaise = Math.min(
      closed ? 0 : basePaise - normalPaise,
      sum(rows, (r) => r.additionalPaise),
    ),
    depreciationPaise = normalPaise + additionalPaise,
    result = {
      block,
      name: rule.name,
      year,
      yearName: yearName(year),
      rateBp: rule.rate_bp,
      additionalBp: rule.additional_bp,
      shortDays: rule.short_days,
      shortBp: rule.short_bp,
      confirmed: !!rule.confirmed,
      openingPaise,
      additionsPaise,
      shortPaise: half,
      moneyPaise,
      normalPaise,
      additionalPaise,
      depreciationPaise,
      closingPaise: closed ? 0 : basePaise - depreciationPaise,
      gainPaise,
      lossPaise,
      word: gainPaise ? "GAIN" : empty ? "EMPTY" : "OPEN",
      unsplitPaise,
      // The same after the depreciation of the year.
      restPaise: closed ? 0 : unsplitPaise - shareOf(unsplitPaise, rule.rate_bp),
      rows,
    };
  kept.set(year, result);
  return result;
}
/** Every block of a year. */
export const taxYear = (s, year) =>
  blockRows(s)
    .map(([r]) => blockYear(s, r.code, year))
    .filter(Boolean);
