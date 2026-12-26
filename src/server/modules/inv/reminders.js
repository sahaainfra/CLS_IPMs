import { can } from "../../platform/authz/index.js";
import {
  grnFlag as flag,
  grnView,
  noOrderWords,
  receiptsPath,
  remindAt,
} from "../../../shared/stores.js";
import { calendarFor } from "../core/calendar.js";
import { isEnabled } from "../core/flags.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { apart, linksOf, openMilli, openReceipts } from "./noPo.js";
import { linesOf, linkOf, newItemsOf } from "./grns.js";
import { noteAgeing } from "./ageing.js";
import { monthEnd } from "./reductions.js";
import { suggestNightly } from "./reorder.js";
import { quantity } from "./service.js";
// The reminder of material that came before its order: at once to three people,
// then every working day to the one whose step it is.
const setting = (g, code) =>
  g.s.one(
    "SELECT setting_value v FROM core_parameters WHERE company_id=? AND project_id=? AND code=? AND state='Live' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    code,
  )?.v;
const roleId = (g, code) => g.s.role(code, g.projectId)?.id ?? null;
const unique = (list) => [...new Set(list.filter(Boolean))];
// Whose step it is now, and where the order stands.
export function stepOf(g, grn, lines = linesOf(g.s, grn.id)) {
  return resolveStep(g, grn, lines);
}
// The inbox only needs the label, using facts already fetched for the list.
function resolveStep(g, grn, lines, facts = null) {
  const { s } = g,
    buyer = facts ? null : (roleId(g, "PROCIC") ?? roleId(g, "PROCMGR")),
    pm = facts ? null : roleId(g, "PM"),
    answer = (words, ...people) => ({ words, people: unique(people) });
  if (!grn.vendor_id) return answer("Supplier to add", buyer);
  if (facts ? grn.pending_item : newItemsOf(s, grn.id).length)
    return answer("Item code to come", buyer);
  const planned =
      !facts &&
      lines
        .filter((l) => openMilli(l) > 0)
        .flatMap((l) => linksOf(s, l.id))
        .find((k) => k.state === "PLANNED"),
    order = facts
      ? facts.order
      : planned && s.find("proc_orders", planned.order_id);
  if (order) {
    const blocked = facts
      ? facts.blocked
      : s.one(
          "SELECT 1 FROM proc_order_lines WHERE company_id=? AND order_id=? AND gate_result='Blocked' AND deleted_at IS NULL LIMIT 1",
          s.c,
          order.id,
        );
    if (blocked)
      return answer(
        order.reference + " · PO waits for a budget revision",
        buyer,
        facts ? null : roleId(g, "PCMGR"),
      );
    if (order.state === "SUBMITTED") {
      const task =
        !facts &&
        s.all(
          `SELECT t.assignee,t.role FROM wf_tasks t JOIN wf_instances w ON w.id=t.instance_id
         WHERE w.company_id=? AND w.doc_id=? AND w.status='SUBMITTED' AND w.deleted_at IS NULL AND t.action IS NULL AND t.deleted_at IS NULL ORDER BY t.seq DESC LIMIT 1`,
          s.c,
          order.id,
        )[0];
      return answer(
        order.reference + " · Waiting for approval",
        task?.assignee ?? (task && roleId(g, task.role)) ?? buyer,
      );
    }
    return answer(order.reference + " · " + stateWord[order.state], buyer);
  }
  if (lines.some((l) => !l.wbs_code)) return answer("Work to be given", pm);
  return answer("No PO yet", buyer);
}
const stateWord = { DRAFT: "Draft", RETURNED: "Sent back" };
// The next person up after two days.
function above(g, person) {
  if (person === roleId(g, "PROCIC")) return roleId(g, "PROCMGR");
  if (person === roleId(g, "PM")) return roleId(g, "PD");
  return g.s.manager(person, g.projectId) ?? null;
}
// One row for each person and day. A second run or a restart adds nothing.
function note(g, grn, people, first = 0) {
  const day = today(g.deps);
  for (const user_id of unique(people)) {
    if (
      g.s.one(
        "SELECT 1 FROM inv_no_po_reminders WHERE company_id=? AND grn_id=? AND user_id=? AND day=?",
        g.s.c,
        grn.id,
        user_id,
        day,
      )
    )
      continue;
    g.s.save("inv_no_po_reminders", {
      project_id: g.projectId,
      grn_id: grn.id,
      user_id,
      day,
      first,
    });
  }
}
export const tell = (g, grn) =>
  note(g, grn, [roleId(g, "PROCIC"), roleId(g, "PM"), grn.ordered_by], 1);
export function remindNoPo(deps, actor) {
  if (!isEnabled(deps.db, flag, deps.config.mode, actor.companyId)) return;
  const s = store(deps, actor),
    day = today(deps),
    now = instant(deps),
    time = new Date(Date.parse(now) + 19800000).toISOString().slice(11, 16);
  let calendar;
  for (const { code } of s.all(
    "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
    s.c,
  )) {
    const g = { deps, actor, s, projectId: code },
      asked = setting(g, remindAt),
      at = /^([01]\d|2[0-3]):[0-5]\d$/.test(asked ?? "") ? asked : "09:30";
    if (time < at) continue;
    const open = openReceipts(g);
    if (!open.length) continue;
    calendar ??= calendarFor(deps, s.c);
    if (!calendar.isWorkingDay({ project: code }, day)) continue;
    atomic(deps.db, () => {
      for (const grn of open) {
        // The day it came has its own reminder.
        if (grn.posted_on === day) continue;
        const { people } = stepOf(g, grn),
          first = s.one(
            "SELECT min(created_at) AS at FROM inv_no_po_reminders WHERE company_id=? AND grn_id=?",
            s.c,
            grn.id,
          ).at,
          late = first && Date.parse(now) - Date.parse(first) >= 48 * 3600000;
        note(g, grn, [
          ...people,
          ...(late ? people.map((p) => above(g, p)) : []),
        ]);
      }
    });
  }
}
// The night's look at what runs out, once for each day and company.
const lookedAt = new Map();
function nightly(deps, actor) {
  const day = today(deps);
  if (lookedAt.get(actor.companyId) === day) return;
  suggestNightly(deps, actor);
  noteAgeing(deps, actor);
  monthEnd(deps, actor.companyId);
  lookedAt.set(actor.companyId, day);
}
export function scheduledInv(deps) {
  for (const { id: companyId } of deps.db
    .prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL")
    .all()) {
    const actor = { companyId, userId: "scheduler" };
    remindNoPo(deps, actor);
    nightly(deps, actor);
  }
}
// The open reminders of one person in one project: one line, however many
// receipts. The server closes it when the order is linked.
export function noPoNeeds(g) {
  const { s, actor, projectId } = g;
  if (!isEnabled(g.deps.db, flag, g.deps.config.mode, s.c)) return [];
  // Pick the latest day before filtering by recipient. A hand-off must remove
  // yesterday's reminder from the previous recipient's list.
  const mine = s
    .all(
      `WITH notified AS (
       SELECT grn_id,user_id,created_at,day,
              max(day) OVER (PARTITION BY grn_id) AS latest
       FROM inv_no_po_reminders
       WHERE company_id=? AND project_id=? AND deleted_at IS NULL
     )
     SELECT g.*,n.created_at AS notified_at,coalesce(nullif(v.name,''),g.supplier_name,'') AS supplier,
       EXISTS (SELECT 1 FROM inv_grn_new_items i WHERE i.company_id=g.company_id
         AND i.grn_id=g.id AND i.line_id IS NULL AND i.deleted_at IS NULL) AS pending_item
     FROM inv_grns g JOIN notified n ON n.grn_id=g.id AND n.day=n.latest AND n.user_id=?
     LEFT JOIN mdm_catalog v ON v.id=g.vendor_id AND v.company_id=g.company_id AND v.deleted_at IS NULL
     WHERE g.company_id=? AND g.project_id=? AND g.kind='AWAITED' AND g.state='POSTED'
       AND g.settled_on IS NULL AND g.deleted_at IS NULL ORDER BY g.received_on,g.reference`,
      s.c,
      projectId,
      actor.userId,
      s.c,
      projectId,
    )
    .map((grn) => ({ grn, at: grn.notified_at }));
  if (!mine.length) return [];
  const grouped = Map.groupBy(
    s.all(
      `SELECT l.*,i.name AS item_name,o.reference AS order_ref,o.state AS order_state,
       EXISTS (SELECT 1 FROM proc_order_lines p WHERE p.company_id=l.company_id
         AND p.order_id=o.id AND p.gate_result='Blocked' AND p.deleted_at IS NULL) AS blocked
     FROM inv_grn_lines l
     LEFT JOIN mdm_items i ON i.company_id=l.company_id AND i.id=l.item_id AND i.deleted_at IS NULL
     LEFT JOIN proc_orders o ON o.company_id=l.company_id AND o.project_id=l.project_id
       AND o.deleted_at IS NULL AND o.id=(
         SELECT k.order_id FROM inv_grn_order_links k WHERE k.company_id=l.company_id
         AND k.grn_line_id=l.id AND k.state='PLANNED' AND k.deleted_at IS NULL
         ORDER BY k.created_at,k.rowid LIMIT 1)
     WHERE l.company_id=? AND l.grn_id IN (SELECT value FROM json_each(?))
       AND l.deleted_at IS NULL ORDER BY l.position,l.rowid`,
      s.c,
      JSON.stringify(mine.map(({ grn }) => grn.id)),
    ),
    (line) => line.grn_id,
  );
  const day = today(g.deps);
  const words = ({ grn }) => {
      const lines = grouped.get(grn.id) ?? [],
        used = lines.reduce((n, l) => n + l.used_milli, 0),
        order = lines.find((l) => openMilli(l) > 0 && l.order_ref),
        step = resolveStep(g, grn, lines, {
          order: order && {
            reference: order.order_ref,
            state: order.order_state,
          },
          blocked: order?.blocked,
        }).words;
      return [
        grn.reference,
        lines
          .map(
            (l) =>
              quantity(l.accepted_milli) +
              " " +
              l.unit +
              " " +
              (l.item_name ?? ""),
          )
          .join(", "),
        grn.supplier,
        "day " + apart(grn.received_on, day),
        used && quantity(used) + " " + lines[0].unit + " used",
        step,
      ]
        .filter(Boolean)
        .join(" · ");
    },
    since = mine
      .map((m) => m.at)
      .sort()
      .at(-1);
  return [
    {
      id: "inv-no-po:" + projectId,
      project: projectId,
      module: "inv",
      kind: "task",
      title:
        mine.length === 1
          ? noOrderWords
          : mine.length + " materials came without a PO",
      detail:
        mine.map(words).join("; ") + " · The supplier's bill waits for this PO",
      due: null,
      since,
      updatedAt: since,
      link:
        mine.length === 1 && can(actor, grnView, { projectId })
          ? linkOf(mine[0].grn)
          : receiptsPath +
            "?" +
            new URLSearchParams({ project: projectId, chip: "PO awaited" }),
    },
  ];
}
