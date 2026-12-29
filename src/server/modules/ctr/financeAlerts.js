import { isEnabled } from "../core/flags.js";
import { atomic, store, today, offset } from "../updates/store.js";
import { can } from "../../platform/authz/index.js";
import { draft, rtr } from "./financePapers.js";
import {
  flag,
  role,
  setting,
  days,
  advance,
  retention,
  accounts,
  portions,
  guarantees,
} from "./financeLedger.js";

// The needs list and My Day share these dated reminders. Give the current
// milestone a stable id until the next one replaces it or the release clears.
export function financeNeeds(deps, actor, projectId) {
  if (!isEnabled(deps.db, flag, deps.config.mode, actor.companyId)) return [];
  const s = store(deps, actor),
    day = today(deps),
    root = { s, actor, deps, projectId, day },
    rows = [];
  const qs = role(root, "QS"),
    finance = role(root, "ACC", "ACCMGR"),
    pm = role(root, "PM"),
    pd = role(root, "PD");
  if (!qs && !finance && !pm && !pd) return [];
  const warn = setting(root, "bg_warn_days");
  const add = (o, key, title, detail, due, page) =>
    rows.push({
      id: "ctr-" + key + "-" + due,
      project: projectId,
      module: "ctr",
      kind: "expiry",
      title: o.reference + " · " + title,
      detail,
      due,
      since: due,
      updatedAt: due,
      link:
        "/ctr/" +
        page +
        "?project=" +
        encodeURIComponent(projectId) +
        "&workOrderId=" +
        o.id,
    });
  for (const o of s.all(
    `SELECT * FROM ctr_work_orders o WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND
 (o.retention_due_on IS NOT NULL OR EXISTS(SELECT 1 FROM ctr_defect_parts p WHERE p.work_order_id=o.id AND p.deleted_at IS NULL)
 OR EXISTS(SELECT 1 FROM ctr_sub_guarantees b WHERE b.work_order_id=o.id AND b.deleted_at IS NULL AND b.valid_to<=?))`,
    s.c,
    projectId,
    offset(day, warn),
  )) {
    const g = { ...root, o };
    if ((qs || finance || pm) && can(actor, retention, { projectId }))
      for (const part of portions(g)) {
        if (!part.end || part.balance <= 0) continue;
        const mark = [0, 7, 30, 60].find((n) => days(day, part.end) <= n);
        if (mark != null)
          add(
            o,
            "defect-" + (part.partId || o.id),
            mark ? "Defect period ending" : "Retention due",
            part.part + " · " + part.end,
            offset(part.end, -mark),
            "defect-liability",
          );
      }
    if ((qs || finance || pd) && can(actor, advance, { projectId }))
      for (const bg of guarantees(g)) {
        if (
          bg.days > warn ||
          bg.returned ||
          bg.decision === "Invoke approved" ||
          bg.decision === "Invocation declined"
        )
          continue;
        if (bg.purpose === "ADVANCE" && !accounts(g).left) continue;
        const invoke = bg.purpose === "ADVANCE" && bg.days < 0;
        if (pd && !invoke && !qs && !finance) continue;
        add(
          o,
          "bg-" + bg.id,
          invoke ? "Invoke the guarantee" : "Guarantee ending",
          bg.bank + " · " + bg.number + " · " + bg.validTo,
          offset(bg.validTo, invoke ? 1 : -warn),
          "sub-guarantees",
        );
      }
  }
  return rows;
}
const lastRun = new WeakMap();
export function scheduledFinance(deps) {
  const { db } = deps,
    day = today(deps);
  if (lastRun.get(db) === day) return;
  atomic(db, () => {
    const due = db
      .prepare(
        `SELECT * FROM ctr_work_orders o WHERE deleted_at IS NULL AND state IN ('APPROVED','ISSUED','CLOSED') AND
 (retention_due_on<=? OR EXISTS(SELECT 1 FROM ctr_defect_parts p WHERE p.work_order_id=o.id AND p.deleted_at IS NULL AND p.end_on<=?))`,
      )
      .all(day, day);
    for (const o of due) {
      const companyId = o.company_id,
        projectId = o.project_id;
      if (!isEnabled(db, flag, deps.config.mode, companyId)) continue;
      const base = store(deps, { companyId }),
        actor = base.person(base.role("QS", projectId)?.id);
      if (!actor || !can(actor, rtr.make, { projectId })) continue;
      const s = store(deps, actor),
        g = { s, o, actor, deps, projectId, day };
      for (const kind of ["RETENTION", "SECURITY"])
        for (const part of portions(g, kind)) {
          const amountPaise = part.dueAmount - part.reserved;
          if (part.end && part.end <= day && amountPaise > 0)
            draft(
              g,
              rtr,
              { partId: part.partId, kind, amountPaise },
              "defects-" +
                (part.partId || o.id) +
                "-" +
                kind +
                "-" +
                part.end +
                "-" +
                part.released,
            );
        }
    }
  });
  lastRun.set(db, day);
}
