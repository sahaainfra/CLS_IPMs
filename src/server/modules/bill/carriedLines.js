// The lines of a bill that stand for what the client left of an earlier one (ERP-138) and
// that no record of a billing type brings back: the rest of a quantity, a rate, a line of a
// bill from before the ERP. A stage, a milestone or a measurement comes back by itself;
// its type asks `hold` of carriedForward (carried.js) whether it still waits.
import { check } from "../eng/validators.js";
import { withGates } from "./planning.js";
import { listOf } from "./service.js";
import { earlierOf } from "./types/boq/index.js";
export const carriedPick = "carriedIds";
// What the server takes of them for the next bill.
export const collectCarried = ({ carried, parts, mine, off, leave }) => {
  const only = parts.length === 1 ? parts[0].id : null;
  return carried.own.filter(
    (r) =>
      mine(r.part_id ?? only) &&
      (!off.has(r.id) || leave("Left out of this bill", { id: r.id, code: r.item_code, name: r.description, amountPaise: r.amount_paise })),
  );
};
// Chosen by hand: a revision keeps the ones of its bill.
export const chosenCarried = ({ carried, body }) =>
  listOf(body[carriedPick] ?? [], "Choose the lines", 200).map((id) => {
    const row = carried.own.find((r) => r.id === id);
    check(row, 409, "This line is in a bill already");
    return row;
  });
const counted = (rule) => (["BEYOND", "BALANCE"].includes(rule) ? rule : ""),
  keyOf = (f) => [f.extra_item_id ?? f.boq_line_id ?? "code:" + f.item_code, counted(f.rate_rule)].join("|");
// `made` are the lines of the same bill: another line of the same item goes on where the
// last one ends.
export function carriedLines(ctx, rows, made) {
  const { g, at } = ctx,
    seen = new Map();
  for (const { hold, fields: f } of made)
    if (!hold && f.cumulative_milli != null) seen.set(keyOf(f), { milli: f.cumulative_milli, paise: f.previous_paise + f.amount_paise });
  return rows.map((r) => {
    const rule = r.item_id ? (g.s.find("bill_client_bill_items", r.item_id)?.rate_rule ?? null) : null,
      of = { extra_item_id: r.extra_item_id, boq_line_id: r.boq_line_id, item_code: r.item_code, rate_rule: rule },
      before = seen.get(keyOf(of)) ?? earlierOf(g, { boqLineId: r.boq_line_id, code: r.item_code, extraItemId: r.extra_item_id, rule }, at),
      line = withGates(ctx, "BOQ", {
        code: r.item_code,
        wbsCode: null,
        extra: r.extra_item_id && g.s.find("bill_extra_items", r.extra_item_id),
        beyond: rule === "BEYOND",
        deferred: r.hold,
        fields: {
          ...of,
          item_kind: r.extra_item_id ? "EXTRA" : "BOQ",
          part_id: r.part_id,
          description: r.description,
          unit: r.unit,
          rate_paise: r.left_milli ? r.rate_paise : null,
          previous_milli: before.milli,
          this_milli: r.left_milli,
          cumulative_milli: before.milli + r.left_milli,
          previous_paise: before.paise,
          amount_paise: r.amount_paise,
          carried_id: r.id,
        },
      });
    if (!line.hold) seen.set(keyOf(of), { milli: before.milli + r.left_milli, paise: before.paise + r.amount_paise });
    return line;
  });
}
