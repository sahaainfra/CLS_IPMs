import { loadConfig } from "../../src/server/platform/config/index.js";
import { projectGroup } from "../../src/server/modules/msg/conversations.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import {
  openAlerts,
  postWaiting,
  queueAlert,
} from "../../src/server/platform/notify/approval-alerts/queue.js";
// The group chats of the demo. The approvals of 18 Dec 2026, the purchase order of the
// evening before and the payroll were made by the steps before, through their own
// services; here they are told to the groups at the time of each approval, and what
// is collected is posted at its hour. Nothing leaves the application.
const order = "PO-0412",
  followUp = "NH-44 · steel suppliers follow-up",
  quiet = ["Kiran J", "Raju B"];
export function seedApprovalAlerts(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    const before = db.prepare("SELECT total_changes() n").get().n;
    let at = "2026-12-17T02:00:00.000Z";
    const deps = { db, config, clock: () => Date.parse(at) },
      companyId = "CLS",
      s = store(deps, { companyId, userId: "seed" }),
      person = (name) => s.one("SELECT id FROM iam_users WHERE company_id=? AND name=?", s.c, name)?.id;
    openAlerts(deps, companyId);
    if (!s.one("SELECT 1 FROM msg_conversations WHERE company_id=? AND kind='CUSTOM' AND title=?", s.c, followUp)) {
      const group = s.save("msg_conversations", { kind: "CUSTOM", title: followUp });
      for (const name of ["Rajesh B", "Anand K", "Venkat S", "Mahesh R"])
        s.save("msg_members", { conversation_id: group, user_id: person(name) });
      for (const doc_type of ["PROC_RELEASE", "PROC_ORDER_REV"])
        s.save("ntf_approval_routes", {
          doc_type,
          project_id: "NH44-B",
          group_kind: "CUSTOM",
          conversation_id: group,
          show_amount: 1,
          mode: "INSTANT",
          active_from: "2026-12-17",
        });
    }
    // Two people of Lakeview read the group of the project without the cards.
    const lakeview = projectGroup(s, "LVR-A").id;
    for (const name of quiet)
      if (!s.one("SELECT 1 FROM ntf_approval_mutes WHERE conversation_id=? AND user_id=?", lakeview, person(name)))
        s.save("ntf_approval_mutes", { conversation_id: lakeview, user_id: person(name), mode: "OFF" });
    const alerts = s.all(
      `SELECT * FROM ntf_approval_alerts WHERE company_id=? AND deleted_at IS NULL
         AND (date(approved_at,'+330 minutes')='2026-12-18' OR number=? OR doc_type='HR_PAYROLL') ORDER BY approved_at,rowid`,
      s.c,
      order,
    );
    const evening = "2026-12-18T13:00:00.000Z";
    for (const x of alerts) {
      // What was collected on that day is posted before the alert of a later day.
      if (at < evening && x.approved_at > evening) {
        at = evening;
        postWaiting(deps, companyId);
      }
      at = x.approved_at;
      postWaiting(deps, companyId);
      queueAlert(
        deps,
        { companyId, userId: x.approved_by },
        {
          paper: { ...s.find("wf_instances", x.instance_id), cycle: x.cycle, updated_at: x.approved_at },
          act: x.final_act,
          alertId: x.id,
        },
      );
      postWaiting(deps, companyId);
    }
    if (at < evening) at = evening;
    postWaiting(deps, companyId);
    return db.prepare("SELECT total_changes() n").get().n - before;
  });
}
