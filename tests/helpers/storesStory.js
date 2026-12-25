import { transaction } from "../../src/server/platform/db/index.js";
import { identity } from "../../src/server/platform/authz/index.js";
import { post } from "../../src/server/modules/inv/posting.js";
import { offset, store } from "../../src/server/modules/updates/store.js";
// The papers of 18 Dec 2026 that later Stores prompts will make through their
// own pages: the daily plant slips, a transfer on the road, a receipt without
// its photo, one without an order, a requisition and an adjustment.
export function storyRows(deps) {
  const { db } = deps,
    who = (login) =>
      identity(
        db,
        db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
      ),
    actor = who("naresh.p"),
    s = store(deps, actor),
    lake = "LVR-A",
    bridge = "NH44-B";
  const g = (projectId) => ({ deps, actor, s, projectId });
  const place = (code) =>
      db.prepare("SELECT id FROM inv_stores WHERE code=?").get(code).id,
    item = (project, name) =>
      db
        .prepare(
          "SELECT id FROM mdm_items WHERE project_id=? AND name=? AND deleted_at IS NULL",
        )
        .get(project, name).id;
  const cement = item(lake, "Cement OPC 53 grade"),
    bulk = item(bridge, "Bulk cement"),
    tmt = item(lake, "TMT Fe550D · Reinforcement"),
    aggregate = item(lake, "20 mm aggregate");
  transaction(db, () => {
    const issue = (projectId, code, itemId, total) => {
      for (let day = 1; day <= 17; day++) {
        const each = Math.floor(total / 17),
          outMilli = day < 17 ? each : total - 16 * each,
          docNo = "ISS-" + code + itemId + day;
        post(g(projectId), {
          docType: "INV_ISSUE",
          docId: docNo,
          docNo,
          movedOn: offset("2026-11-30", day),
          lines: [{ lineId: docNo, storeId: place(code), itemId, outMilli }],
        });
      }
    };
    issue(lake, "LVR-MS", cement, 318000);
    issue(lake, "LVR-YD", item(lake, "M-sand"), 176000);
    issue(bridge, "NH44-MS", bulk, 148000);
    const road = { storeId: place("NH44-MS"), itemId: bulk };
    const transfer = s.save("inv_transfers", {
      project_id: bridge,
      reference: "STO-0001",
      from_store_id: road.storeId,
      to_store_id: place("LVR-MS"),
      to_project_id: lake,
      state: "DISPATCHED",
      dispatched_on: "2026-12-17",
      amount_paise: 24200000,
    });
    const line = s.save("inv_transfer_lines", {
      project_id: bridge,
      transfer_id: transfer,
      item_id: bulk,
      to_item_id: cement,
      unit: "t",
      quantity_milli: 40000,
      dispatched_milli: 40000,
    });
    post(g(bridge), {
      docType: "INV_TRANSFER",
      docId: transfer,
      docNo: "STO-0001",
      movedOn: "2026-12-17",
      lines: [{ lineId: line, ...road, outMilli: 40000 }],
    });
    // GRN-0003 of the demo waits for its photo since two days.
    db.prepare(
      "UPDATE inv_grns SET created_at='2026-12-16T05:00:00.000Z' WHERE reference='GRN-0003'",
    ).run();
    const grn_id = s.save("inv_grns", {
      project_id: lake,
      reference: "GRN-0904",
      store_id: place("LVR-YD"),
      received_on: "2026-12-15",
      kind: "AWAITED",
      state: "POSTED",
      amount_paise: 500000,
      supplier_name: "Sample Sand Suppliers",
    });
    s.save("inv_grn_lines", {
      project_id: lake,
      grn_id,
      item_id: aggregate,
      unit: "m³",
      delivered_milli: 140000,
      accepted_milli: 140000,
    });
    s.save("inv_no_po_reminders", {
      project_id: lake,
      grn_id,
      user_id: who("sunil.t").userId,
      day: "2026-12-18",
      first: 0,
    });
    const requisition_id = s.save("inv_requisitions", {
      project_id: lake,
      reference: "SRQ-0914",
      store_id: place("LVR-MS"),
      raised_by: who("kiran.j").userId,
      need_by: "2026-12-20",
      purpose: "Slab 14 Tower B",
      state: "APPROVED",
    });
    s.save("inv_requisition_lines", {
      project_id: lake,
      requisition_id,
      wbs_code: "LVR-A.04.002",
      item_id: tmt,
      unit: "MT",
      quantity_milli: 18000,
      allocated_milli: 11620,
    });
    const adjustment_id = s.save("inv_adjustments", {
      project_id: lake,
      reference: "ADJ-0901",
      store_id: place("LVR-YD"),
      reason: "Yard count",
      state: "SUBMITTED",
      amount_paise: 928000,
    });
    s.save("inv_adjustment_lines", {
      project_id: lake,
      adjustment_id,
      item_id: aggregate,
      unit: "m³",
      quantity_milli: -6400,
    });
  });
}
