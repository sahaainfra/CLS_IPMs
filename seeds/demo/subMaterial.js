import { readFileSync } from "node:fs";
import {
  atomic,
  store,
  instant,
} from "../../src/server/modules/updates/store.js";
import { withInv } from "../../src/server/modules/inv/index.js";
import { withCtr } from "../../src/server/modules/ctr/index.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { seedFinance } from "./subFinance.js";
import {
  materialScope,
  accounts,
  lines,
} from "../../src/server/modules/ctr/materialIssues.js";
import { submit, update } from "../../src/server/modules/ctr/materialRecons.js";
import { representative } from "../../src/server/modules/ctr/jmsSignature.js";
function plant(s, o, p) {
  const item = "CLS:SMR-M30",
    name = "Concrete M30 from our plant";
  if (!s.find("mdm_items", item))
    s.save(
      "mdm_items",
      { project_id: p, code: "SMR-M30", name, in_use: 1 },
      null,
      item,
    );
  s.save("ctr_wo_free_issue", {
    project_id: p,
    work_order_id: o.id,
    wbs_code: "LVR-A.03.004",
    item_id: item,
    name,
    unit: "m³",
    plant_grade: "M30",
    allowance_bp: 200,
  });
  const base = {
    project_id: p,
    plant_id: "CLS:LVR-A:rmc:plants",
    grade: "M30",
    owner_id: "CLS:ravi.t",
  };
  // Historical delivery totals for the two measured elements, kept apart from today's dispatches.
  for (const [i, quantity_milli] of [
    [12, 202000],
    [13, 202200],
  ]) {
    const day = "2026-12-" + i,
      title = "Tower B slab " + i;
    const shared = { ...base, quantity_milli, day };
    const pour_id = s.save("rmc_pours", {
      ...shared,
      title,
      source_code: "SMR-S" + i,
      number: "SMR-S" + i,
    });
    const ticketId = s.save("rmc_tickets", {
      ...shared,
      pour_id,
      source_code: "SMR-D" + i,
      number: "SMR-D" + i,
      mixer: "Historical deliveries",
      received_at: day + "T12:00:00Z",
      state: "RECEIVED",
      accepted_milli: quantity_milli,
      ...(i === 12 && { slump_milli: 60000 }),
    });
    // The pour that the subcontractor speaks of when it disputes SDN-0003.
    const note =
      i === 12 &&
      s.one(
        "SELECT * FROM ctr_debit_notes WHERE company_id=? AND work_order_id=? AND reference='SDN-0003'",
        s.c,
        o.id,
      );
    if (note?.detail)
      s.save(
        "ctr_debit_notes",
        {
          detail: JSON.stringify({ ...JSON.parse(note.detail), ticketId }),
        },
        note,
      );
  }
}
export function seedMaterial(deps) {
  if (!deps.config.demo || !["test", "development"].includes(deps.config.mode))
    throw Error("Demo seeding disabled");
  return atomic(deps.db, () => {
    const d = withCtr(
      withInv({ ...deps, clock: () => Date.parse("2026-12-18T05:12:00Z") }),
    );
    const base = store(d, { companyId: "CLS" }),
      count = () => base.one("SELECT total_changes() n").n,
      before = count();
    seedFinance(deps);
    const who = (login) => base.person("CLS:" + login),
      actor = who("naresh.p");
    const g = materialScope(d, actor, "SMR-0001", undefined, true),
      { s, doc, o, projectId: p } = g;
    if (
      s.one(
        "SELECT id FROM wf_instances WHERE doc_id=? AND doc_type='CTR_MAT_RECON'",
        doc.id,
      )
    )
      return count() - before;
    const rep = representative(g),
      service = files(d);
    const gps = s.one(
      "SELECT lat_micro lat,lng_micro lng FROM proj_geofences WHERE project_id=? LIMIT 1",
      p,
    );
    const photo = (person, key, n, at) =>
      service.generatedSitePhoto(
        person,
        { projectId: p, name: "demo-" + key + ".png", takenAt: at, ...gps },
        readFileSync(
          new URL(
            "./service-" + (n % 2 ? "before" : "after") + ".png",
            import.meta.url,
          ),
        ),
        key,
      ).id;
    for (const ref of ["ISS-0001", "ISS-0002"]) {
      const slip = s.one(
        "SELECT * FROM inv_issue_slips WHERE company_id=? AND reference=?",
        s.c,
        ref,
      );
      s.save("ctr_material_links", {
        project_id: p,
        slip_id: slip.id,
        work_order_id: o.id,
        reason: "Issued before subcontractor registration",
        receiver_name: rep.name,
        receiver_last4: rep.mobile.slice(-4),
        acknowledged_name: rep.name,
        acknowledged_how: "CODE",
        acknowledged_by: actor.userId,
        acknowledged_at: instant(d),
      });
      for (let n = 0; n < 2; n++) {
        const key = "demo-" + ref + "-" + n;
        service.attach(
          actor,
          {
            entityType: "inv_issue_slips",
            entityId: slip.id,
            fileId: photo(actor, key, n, slip.posted_at),
            kind: "PHOTO",
            purpose: "HANDOVER",
            caption: "Demo handover",
          },
          key,
        );
      }
    }
    plant(s, o, p);
    const free = s.all(
      "SELECT id,item_id,plant_grade FROM ctr_wo_free_issue WHERE work_order_id=? AND deleted_at IS NULL",
      o.id,
    );
    for (const f of free) {
      const old = s.one(
        "SELECT * FROM ctr_material_account_lines WHERE account_id=? AND free_issue_id=?",
        doc.id,
        f.id,
      );
      s.save(
        lines,
        {
          account_id: doc.id,
          project_id: p,
          free_issue_id: f.id,
          snapshot: JSON.stringify({ freeId: f.id, itemId: f.item_id }),
        },
        old,
      );
    }
    // Upgrade the historical dashboard placeholder in place, preserving its SRA reservation.
    s.save(accounts, { state: "DRAFT", created_by: actor.userId }, doc);
    const params = { id: doc.id },
      se = who("kiran.j");
    const b = update(
      d,
      {
        actor: se,
        params,
        body: {
          rows: [
            {
              itemId: free.find((x) => !x.plant_grade).item_id,
              inHand: 0,
              photoId: photo(se, "smr-count", 1, instant(d)),
            },
          ],
        },
      },
      "demo-count",
    );
    if (b.amount !== doc.recovery_paise)
      throw Error("Check the historical material recovery " + b.amount);
    submit(d, { actor, params }, "demo-smr");
    const flow = workflow(d);
    for (const login of ["kiran.j", "ramesh.p", "lakshmi.v"]) {
      const a = who(login),
        task = flow.protocol(a, { docId: doc.id, docType: "CTR_MAT_RECON" });
      flow.transition(
        a,
        task.taskId,
        "act",
        { action: "approve", comment: "Checked material account" },
        "demo-smr-" + login,
      );
    }
    return count() - before;
  });
}
