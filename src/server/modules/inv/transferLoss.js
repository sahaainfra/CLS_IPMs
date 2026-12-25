import { can } from "../../platform/authz/index.js";
import {
  issueCreate,
  settledWords,
  transferCreate,
} from "../../../shared/stores.js";
import { check } from "../eng/validators.js";
import { atomic, today } from "../updates/store.js";
import { makeAdjustment, placeIn } from "./adjustments.js";
import { landedParts, landedRate, transferLines } from "./transferCost.js";
import {
  holds,
  oneTransfer,
  transferScope,
  writeOffOf,
} from "./transferRead.js";
import { text } from "./transfers.js";
// What was lost or damaged on the road. The Project Manager of the sending
// store decides about a short quantity, the one of the receiving store about a
// damaged one: claimed from the transporter, or written off to their project
// through an adjustment.
export function settleTransfer(deps, actor, id, b, key) {
  const { s, t } = transferScope(deps, actor, id),
    line = transferLines(s, t.id).find((l) => l.id === b?.lineId);
  check(line, 422, "Choose a line");
  check(["SHORT", "DAMAGED"].includes(b.part), 422, "Choose short or damaged");
  check(Object.hasOwn(settledWords, b.how), 422, "Choose how it is settled");
  const part = b.part.toLowerCase(),
    note = text(b.note, 300, "Say why"),
    owner = part === "short" ? t.project_id : t.to_project_id;
  check(
    t.state === "RECEIVED" && line[part + "_milli"] > 0,
    409,
    "There is nothing to settle",
  );
  check(!line[part + "_settled"], 409, "It is settled already");
  check(
    !writeOffOf(s, line.id, part === "short" ? "TRANSIT" : "DAMAGED"),
    409,
    "A write-off is on its way",
  );
  return atomic(deps.db, () => {
    if (b.how === "CLAIM") {
      check(
        holds(actor, "PM", owner),
        403,
        "The Project Manager of " + owner + " settles it",
      );
      s.save(
        "inv_transfer_lines",
        {
          [part + "_settled"]: "CLAIM",
          [part + "_settled_on"]: today(deps),
          [part + "_note"]: note,
        },
        line,
      );
    } else {
      check(
        part === "damaged" || t.project_id !== t.to_project_id,
        409,
        "There is nothing to settle",
      );
      check(
        [transferCreate, issueCreate].every((right) =>
          can(actor, right, { projectId: owner }),
        ),
        403,
        "The Storekeeper of " + owner + " writes the adjustment",
      );
      writeOff({ deps, actor, s, projectId: owner }, t, line, part, note, key);
    }
    return oneTransfer(deps, actor, t.id);
  });
}
// The material left the store with its transfer, so nothing leaves the stock
// again when it was lost. What came damaged leaves the Damaged bin.
function writeOff(g, t, line, part, note, key) {
  const short = part === "short",
    milli = line[part + "_milli"],
    paise = landedParts(line)[part],
    itemId = short ? line.item_id : (line.to_item_id ?? line.item_id),
    place = short ? line : placeIn(g, g.s.find("mdm_items", itemId));
  makeAdjustment(
    g,
    {
      store_id: short ? t.from_store_id : t.to_store_id,
      kind: short ? "TRANSIT" : "DAMAGED",
      reason: `${short ? "Lost" : "Damaged"} in transit, ${t.reference}: ${note}`,
      lines: [
        {
          transfer_line_id: line.id,
          item_id: itemId,
          unit: line.unit,
          quantity_milli: -milli,
          rate_paise: landedRate(line),
          value_paise: paise,
          reason: short ? "OTHER" : "DAMAGE",
          note,
          wbs_code: place.wbs_code,
          budget_line_id: place.budget_line_id,
          cost_code: place.cost_code,
        },
      ],
    },
    key,
  );
}
