import { can } from "../../platform/authz/index.js";
import { emit, queuePosting } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  adjustType,
  issueCreate,
  settledWords,
  storesHome,
  transferCreate,
  transferFlag as flag,
  transfersPath,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { cardScope } from "../proc/cards.js";
import { atomic, store, today } from "../updates/store.js";
import { nextNumber } from "./service.js";
import {
  costIn,
  landedParts,
  landedRate,
  transferLines,
} from "./transferCost.js";
import {
  holds,
  oneTransfer,
  transferScope,
  writeOffOf,
} from "./transferRead.js";
import { text } from "./transfers.js";
// What was lost or damaged on the road. The Project Manager of the sending
// store decides about a short quantity: claimed from the transporter, or
// written off to the sending project through an adjustment. The Project Manager
// of the receiving store claims what is damaged; its write-off comes with the
// adjustments of the counts (ERP-056).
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
    part === "damaged" || !writeOffOf(s, line.id),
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
        part === "short",
        422,
        "Damaged material is written off with the stock adjustments",
      );
      check(
        t.project_id !== t.to_project_id,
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
      writeOff({ deps, actor, s, projectId: owner }, t, line, note, key);
    }
    return oneTransfer(deps, actor, t.id);
  });
}
function writeOff(g, t, line, note, key) {
  const { s } = g,
    paise = landedParts(line).short,
    id = s.save("inv_adjustments", {
      project_id: g.projectId,
      reference: nextNumber(g, "ADJ", key),
      store_id: t.from_store_id,
      kind: "TRANSIT",
      reason: `Lost in transit, ${t.reference}: ${note}`,
      amount_paise: paise,
      state: "SUBMITTED",
    });
  s.save("inv_adjustment_lines", {
    project_id: g.projectId,
    adjustment_id: id,
    transfer_line_id: line.id,
    item_id: line.item_id,
    unit: line.unit,
    quantity_milli: -line.short_milli,
    rate_paise: landedRate(line),
    value_paise: paise,
    wbs_code: line.wbs_code,
    budget_line_id: line.budget_line_id,
    cost_code: line.cost_code,
  });
  workflow(g.deps).submit(
    g.actor,
    {
      docType: adjustType,
      docId: id,
      docNo: s.find("inv_adjustments", id).reference,
      projectId: g.projectId,
      amount: paise,
    },
    key + ":submit",
  );
}
const linesOf = (s, id) =>
  s.all(
    "SELECT * FROM inv_adjustment_lines WHERE company_id=? AND adjustment_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    s.c,
    id,
  );
// The material left the store with its transfer, so nothing leaves the stock
// again. Only the loss becomes a cost of the sending project.
function postLoss(g, a) {
  const { s, deps, actor } = g,
    day = today(deps),
    moves = [];
  for (const l of linesOf(s, a.id)) {
    const line = s.find("inv_transfer_lines", l.transfer_line_id),
      // Costs may have come after the adjustment was written.
      paise = landedParts(line).short;
    s.save("inv_adjustment_lines", { value_paise: paise }, l);
    s.save(
      "inv_transfer_lines",
      {
        short_settled: "WRITE_OFF",
        short_settled_on: day,
        short_note: a.reference,
      },
      line,
    );
    moves.push(
      costIn(s, a.project_id, l, s.find("mdm_items", l.item_id), l.unit, {
        eventId: line.id + ":lost",
        amountPaise: paise,
        quantityMilli: line.short_milli,
      }),
    );
  }
  const total = moves.reduce((n, m) => n + m.amountPaise, 0),
    sent = emit(deps, actor, "inv.adjust.posted", {
      projectId: a.project_id,
      docNo: a.reference,
      docId: a.id,
      amountPaise: total,
      moves,
    });
  queuePosting(deps, actor, {
    eventId: sent,
    module: "inv",
    eventName: "inv.adjust.posted",
    docType: adjustType,
    docId: a.id,
    docNo: a.reference,
    projectId: a.project_id,
    amountPaise: total,
    postingDate: day,
  });
  s.save(
    "inv_adjustments",
    { state: "APPROVED", amount_paise: total, posted_on: day },
    s.find("inv_adjustments", a.id),
  );
}
export const adjustResolver = (deps) => ({
  chain: adjustType,
  submitContext: (actor, projectId) => ({
    siteAccountant: !!store(deps, actor).role("SACC", projectId),
    shelfLife: false,
  }),
  card(d) {
    const { s } = cardScope(deps, d),
      a = s.find("inv_adjustments", d.doc_id),
      line = s.find(
        "inv_transfer_lines",
        linesOf(s, a.id)[0]?.transfer_line_id ?? "",
      );
    return {
      vendor: s.find("inv_stores", a.store_id).name,
      amountPaise: a.amount_paise,
      note: a.reason,
      link:
        transfersPath +
        "?" +
        new URLSearchParams({
          id: line?.transfer_id ?? "",
          project: d.project_id,
        }),
    };
  },
  withdrawReturned: true,
  canView: (a, id, projectId) =>
    valid(id) &&
    store(deps, a).find("inv_adjustments", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    can(a, storesHome, { projectId }),
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      a = s.find("inv_adjustments", d.doc_id);
    return {
      adjustment: [
        a.reference,
        linesOf(s, a.id).map((l) => [l.item_id, l.quantity_milli]),
      ],
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      a = s.find("inv_adjustments", d.doc_id);
    if (a.posted_on) return;
    if (d.status === "APPROVED")
      postLoss({ deps, actor, s, projectId: a.project_id }, a);
    else if (a.state !== d.status)
      s.save("inv_adjustments", { state: d.status }, a);
  },
});
