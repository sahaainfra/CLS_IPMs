import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { buildHome } from "../../platform/widgets/home.js";
import {
  acknowledgeHours,
  ageingPath,
  ageingView,
  adjustmentsPath,
  countsPath,
  homeChips,
  homePath,
  idleDays,
  issueFlag,
  issuesPath,
  openingFlag as flag,
  openingPath,
  openingType,
  receiptsPath,
  reorderPath,
  requisitionsPath,
  slowDays,
  stockFlag,
  storesHome,
  storesReport,
  transfersPath,
} from "../../../shared/stores.js";
import { indentsPath } from "../../../shared/procurement.js";
import { ledger } from "../bud/ledger.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { offset, store, today } from "../updates/store.js";
import { incoming, levels, moving } from "./coming.js";
import { latePasses } from "./gatePasses.js";
import { noPoNeeds } from "./reminders.js";
import { draftNeeds, runningOut } from "./reorder.js";
import { scrapNeeds } from "./scraps.js";
import { lateReservations } from "./requisitions.js";
import { quantity } from "./service.js";
import { storesOf } from "./stores.js";
const steps = ["Draft", "Check", "Approve", "Post"];
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const marks = (list) => "(" + list.map(() => "?").join() + ")";
const allowed = (g, right) => can(g.actor, right, { projectId: g.projectId });
const apart = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const read = (g, sql, ...args) => g.s.all(sql, g.s.c, g.projectId, ...args);
const enabled = (deps, actor) =>
  isEnabled(deps.db, flag, deps.config.mode, actor.companyId);
const link = (g, path, id = "") =>
  path + "?" + new URLSearchParams({ project: g.projectId, ...(id && { id }) });
const dayOf = (instant) =>
  new Date(Date.parse(instant) + 19800000).toISOString().slice(0, 10);
// Stock that has not moved for a long time. What was counted before the ERP
// brings the day it last moved.
function ageing(g) {
  const day = today(g.deps);
  return read(
    g,
    `SELECT k.id,k.store_id,k.value_paise,
     (SELECT max(m.moved_on) FROM inv_stock_moves m WHERE m.company_id=k.company_id AND m.store_id=k.store_id AND m.item_id=k.item_id AND m.doc_type<>'${openingType}') AS moved,
     (SELECT coalesce(l.last_moved_on,o.as_of)||'|'||l.reduction_paise FROM inv_opening_lines l JOIN inv_opening_stock o ON o.id=l.opening_id
      WHERE l.store_id=k.store_id AND l.item_id=k.item_id AND l.deleted_at IS NULL AND o.state='APPROVED') AS opened
     FROM inv_stock k WHERE k.company_id=? AND k.project_id=? AND k.quantity_milli>0 AND k.deleted_at IS NULL`,
  )
    .filter((r) => !g.storeId || r.store_id === g.storeId)
    .map((r) => {
      const [last, reduced] = r.opened?.split("|") ?? [];
      return {
        value: r.value_paise,
        // Finance's reduction holds while the item stays where it was.
        after: r.value_paise - (r.moved ? 0 : Number(reduced ?? 0)),
        days: apart(r.moved ?? last ?? day, day),
      };
    })
    .filter((r) => r.days >= slowDays);
}
const kinds = {
  RECEIPT: {
    type: "INV_GRN",
    path: receiptsPath,
    sql: `SELECT d.*,s.name AS store,d.store_id AS place FROM inv_grns d JOIN inv_stores s ON s.id=d.store_id`,
    lines:
      "SELECT l.*,i.name AS item,l.delivered_milli AS milli FROM inv_grn_lines l JOIN mdm_items i ON i.id=l.item_id WHERE l.company_id=? AND l.grn_id=? AND l.deleted_at IS NULL ORDER BY l.position",
  },
  REQUISITION: {
    type: "INV_REQ",
    path: requisitionsPath,
    sql: `SELECT d.*,s.name AS store,d.store_id AS place FROM inv_requisitions d JOIN inv_stores s ON s.id=d.store_id`,
    lines:
      "SELECT l.*,i.name AS item,l.quantity_milli AS milli FROM inv_requisition_lines l JOIN mdm_items i ON i.id=l.item_id WHERE l.company_id=? AND l.requisition_id=? AND l.deleted_at IS NULL ORDER BY l.position",
  },
  TRANSFER: {
    type: "INV_TRANSFER",
    path: transfersPath,
    sql: `SELECT d.*,s.name||' → '||r.name AS store,d.from_store_id AS place,d.to_store_id AS other FROM inv_transfers d JOIN inv_stores s ON s.id=d.from_store_id JOIN inv_stores r ON r.id=d.to_store_id`,
    lines:
      "SELECT l.*,i.name AS item,l.quantity_milli AS milli FROM inv_transfer_lines l JOIN mdm_items i ON i.id=l.item_id WHERE l.company_id=? AND l.transfer_id=? AND l.deleted_at IS NULL ORDER BY l.position",
  },
  ADJUSTMENT: {
    type: "INV_ADJUST",
    path: adjustmentsPath,
    sql: `SELECT d.*,s.name AS store,d.store_id AS place,
      (SELECT t.transfer_id FROM inv_adjustment_lines l JOIN inv_transfer_lines t ON t.id=l.transfer_line_id WHERE l.adjustment_id=d.id LIMIT 1) AS transfer_id FROM inv_adjustments d JOIN inv_stores s ON s.id=d.store_id`,
    lines:
      "SELECT l.*,i.name AS item,abs(l.quantity_milli) AS milli FROM inv_adjustment_lines l JOIN mdm_items i ON i.id=l.item_id WHERE l.company_id=? AND l.adjustment_id=? AND l.deleted_at IS NULL ORDER BY l.position",
  },
  OPENING: {
    type: openingType,
    path: openingPath,
    sql: "SELECT d.*,NULL AS store,NULL AS place FROM inv_opening_stock d",
    lines:
      "SELECT l.*,i.name AS item,l.quantity_milli AS milli,s.name AS line_store FROM inv_opening_lines l JOIN mdm_items i ON i.id=l.item_id JOIN inv_stores s ON s.id=l.store_id WHERE l.company_id=? AND l.opening_id=? AND l.deleted_at IS NULL ORDER BY l.position",
  },
};
const finished = ["REJECTED", "WITHDRAWN", "CANCELLED", "CLOSED"],
  posted = ["POSTED", "RECEIVED", "ISSUED"];
const photoOf = (g, id) =>
  g.s.one(
    "SELECT 1 FROM core_file_meta m JOIN core_files f ON f.id=m.file_id WHERE m.company_id=? AND m.entity_type='inv_grns' AND m.entity_id=? AND m.purpose='CHALLAN' AND f.deleted_at IS NULL LIMIT 1",
    g.s.c,
    id,
  );
// The papers of Stores that are open, and those of today.
function papers(g, kind) {
  const { type, sql, lines, path } = kinds[kind],
    day = today(g.deps),
    both = kind === "TRANSFER";
  return g.s
    .all(
      sql +
        ` WHERE d.company_id=? AND ${both ? "(d.project_id=? OR d.to_project_id=?)" : "d.project_id=?"} AND d.deleted_at IS NULL AND d.state NOT IN ${marks(finished)} ORDER BY d.reference DESC`,
      g.s.c,
      g.projectId,
      ...(both ? [g.projectId] : []),
      ...finished,
    )
    .map((d) => ({
      ...d,
      kind,
      type,
      path,
      lines: g.s.all(lines, g.s.c, d.id),
      closed:
        posted.includes(d.state) ||
        // Approval posts these at once.
        (["OPENING", "ADJUSTMENT"].includes(kind) && d.state === "APPROVED"),
      ofToday: dayOf(d.updated_at) === day,
    }))
    .filter(
      (d) =>
        !g.storeId ||
        [d.place, d.other, ...d.lines.map((l) => l.store_id)].includes(
          g.storeId,
        ),
    );
}
const photoWords = "Waiting for the challan photo";
function projectData(deps, actor, s, projectId, storeId) {
  const g = { deps, actor, s, projectId, storeId, homes: new Map() };
  for (const r of read(
    g,
    "SELECT store_id,item_id FROM inv_stock WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
  )) {
    if (!g.homes.has(r.item_id)) g.homes.set(r.item_id, new Set());
    g.homes.get(r.item_id).add(r.store_id);
  }
  const day = today(deps),
    flow = workflow(deps),
    due = incoming(g),
    transit = moving(g),
    all = Object.keys(kinds).flatMap((kind) => papers(g, kind)),
    open = all.filter((d) => !d.closed);
  const work = all
    .filter((d) => !d.closed || d.ofToday)
    .map((d) => {
      const instance = s.one(
          "SELECT id FROM wf_instances WHERE company_id=? AND doc_id=? AND doc_type LIKE 'INV_%' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
          s.c,
          d.id,
        ),
        protocol = instance && flow.describe(actor, instance.id),
        waiting = d.closed ? null : protocol?.waitingWith,
        photo =
          d.kind === "RECEIPT" && d.state === "DRAFT" && !photoOf(g, d.id),
        status = photo
          ? "Waiting for photo"
          : d.closed
            ? "Done"
            : d.state === "DISPATCHED"
              ? "In transit"
              : d.state === "RETURNED"
                ? "Sent back"
                : waiting && protocol.canAct?.length
                  ? "Waiting with me"
                  : d.state === "DRAFT"
                    ? "Draft"
                    : "Waiting";
      const names = [...new Set(d.lines.map((l) => l.item))],
        units = new Set(d.lines.map((l) => l.unit));
      return {
        id: d.id,
        project: g.projectId,
        kind: d.kind,
        docId: d.id,
        docType: instance && s.find("wf_instances", instance.id).doc_type,
        reference: d.reference,
        store:
          d.store ?? [...new Set(d.lines.map((l) => l.line_store))].join(", "),
        title:
          (names[0] ?? "") +
          (names.length > 1 ? " + " + (names.length - 1) : ""),
        quantity:
          units.size === 1
            ? quantity(sum(d.lines, "milli")) + " " + d.lines[0].unit
            : null,
        status,
        chips: d.ofToday ? ["Today"] : [],
        label: photo
          ? photoWords
          : waiting
            ? "Waiting for " + waiting.step
            : status === "Done"
              ? "Posted to stock"
              : status,
        owner: waiting?.names.join(", ") || null,
        since: waiting?.since ?? d.updated_at,
        due: waiting?.dueBy ?? d.need_by ?? null,
        stepBar: {
          steps,
          at:
            d.closed || d.state === "DISPATCHED"
              ? 3
              : d.state === "DRAFT"
                ? 0
                : waiting
                  ? 2
                  : 1,
        },
        // What was lost on the road is read on its transfer.
        link: d.transfer_id
          ? link(g, transfersPath, d.transfer_id)
          : link(g, d.path, d.id),
      };
    });
  const stock = read(
    g,
    "SELECT store_id,value_paise+damaged_paise AS value_paise FROM inv_stock WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
  ).filter((r) => !storeId || r.store_id === storeId);
  const awaited = read(
    g,
    "SELECT * FROM inv_grns WHERE company_id=? AND project_id=? AND kind='AWAITED' AND settled_on IS NULL AND deleted_at IS NULL AND state NOT IN ('REJECTED','WITHDRAWN','CANCELLED','CLOSED')",
  ).filter((d) => !storeId || d.store_id === storeId);
  return {
    g,
    project: projectId,
    work,
    // A posted receipt still waits while Quality holds a part of it.
    receipts: all.filter(
      (d) =>
        d.kind === "RECEIPT" && (!d.closed || d.lines.some((l) => l.on_hold)),
    ),
    awaited: awaited.map((d) => ({
      value: d.amount_paise,
      days: apart(d.received_on, day),
    })),
    toAllocate: open
      .filter(
        (d) =>
          d.kind === "REQUISITION" && !["DRAFT", "RETURNED"].includes(d.state),
      )
      .flatMap((d) => d.lines)
      .filter((l) => l.quantity_milli > l.allocated_milli).length,
    low: levels(g).filter((l) => l.stock_milli < l.minimum_milli).length,
    out: runningOut(g, { due, transit }),
    waiting: open.filter(
      (d) => d.kind !== "REQUISITION" && d.state === "SUBMITTED",
    ).length,
    transit: new Set(transit.map((t) => t.id)),
    value: sum(stock, "value_paise"),
    slow: ageing(g),
    deliveries: due
      .filter((d) => d.due_on <= day)
      .map((d) => ({
        id: d.id,
        project: projectId,
        reference: d.reference,
        item: d.item,
        vendor: d.vendor,
        quantity: quantity(d.milli) + " " + d.unit,
        due: d.due_on,
        lateDays: apart(d.due_on, day),
      })),
  };
}
// The end of each of the last six weeks, the running one last.
const weekEnds = (day) => [5, 4, 3, 2, 1, 0].map((n) => offset(day, -7 * n));
function chart(groups, day) {
  const weeks = weekEnds(day);
  const rows = groups.flatMap(({ g }) =>
    storesOf(g)
      .filter((x) => !g.storeId || x.id === g.storeId)
      .map((x) => {
        const moves = read(
          g,
          "SELECT moved_on,doc_type,out_milli,value_paise FROM inv_stock_moves WHERE company_id=? AND project_id=? AND store_id=?",
          x.id,
        );
        return {
          id: x.id,
          name: x.name,
          value: weeks.map((end) =>
            moves
              .filter((m) => m.moved_on <= end)
              .reduce(
                // A corrected rate has a value and no quantity.
                (n, m) => n + (m.out_milli ? -m.value_paise : m.value_paise),
                0,
              ),
          ),
          issued: weeks.map((end) =>
            sum(
              moves.filter(
                (m) =>
                  m.doc_type === "INV_ISSUE" &&
                  m.moved_on <= end &&
                  m.moved_on > offset(end, -7),
              ),
              "value_paise",
            ),
          ),
        };
      }),
  );
  return { weeks, rows };
}
export function invHome(
  deps,
  actor,
  { projectId = "all", storeId = "" } = {},
  launch = false,
) {
  check(actor?.userId, 401, "Sign in required");
  check(enabled(deps, actor), 404, "Page unavailable");
  const s = store(deps, actor),
    day = today(deps);
  const available = s
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter((p) => can(actor, storesHome, { projectId: p.code }));
  return buildHome(actor, {
    module: "inv",
    projectId,
    deps: launch ? undefined : deps,
    sections: {
      permission: storesHome,
      projects: available,
      clock: deps.clock,
      load({ projects }) {
        const places = projects.flatMap((p) =>
          storesOf({ s, projectId: p.code }),
        );
        check(
          !storeId || places.some((x) => x.id === storeId),
          403,
          "Stores access denied",
        );
        const groups = projects
          .filter(
            (p) =>
              !storeId ||
              places.some((x) => x.id === storeId && x.project_id === p.code),
          )
          .map((p) => projectData(deps, actor, s, p.code, storeId));
        // A transfer between two projects is one paper.
        const work = [
          ...new Map(
            groups.flatMap((x) => x.work).map((r) => [r.id, r]),
          ).values(),
        ].sort(
          (a, b) =>
            b.since.localeCompare(a.since) ||
            b.reference.localeCompare(a.reference),
        );
        const count = (key) =>
          work.filter(
            (r) => key === "All" || r.status === key || r.chips.includes(key),
          ).length;
        const tile = (
          key,
          right,
          word,
          formula,
          chip,
          value,
          path = homePath,
          more = {},
        ) => ({
          key,
          permission: right,
          note: word,
          formula,
          chip,
          link:
            path +
            "?" +
            new URLSearchParams({
              project: projectId,
              ...(path === homePath && { chip }),
            }),
          value: groups.reduce((n, x) => n + value(x), 0),
          values: groups.map(value),
          ...more,
        });
        const late = groups
            .flatMap((x) => x.deliveries)
            .filter((d) => d.lateDays > 0),
          awaited = groups.flatMap((x) => x.awaited),
          slow = groups.flatMap((x) => x.slow);
        return {
          extra: {
            available,
            stores: places.map((x) => ({
              id: x.id,
              code: x.code,
              name: x.name,
              project: x.project_id,
            })),
            storeId,
            deliveries: groups
              .flatMap((x) => x.deliveries)
              .sort((a, b) => a.due.localeCompare(b.due)),
            runningOut: groups.flatMap((x) => x.out),
            // The budget is read with the budget's own right.
            compare:
              launch || storeId
                ? []
                : groups
                    .map((x) => x.g)
                    .filter((g) => allowed(g, "bud.budget.view"))
                    .flatMap((g) =>
                      ledger(g, { module: "inv", by: "cost_head" }),
                    ),
            byProject: Object.fromEntries(
              groups.map((x) => [
                x.project,
                {
                  open: x.work.filter((r) => r.status !== "Done").length,
                  late: x.deliveries.filter((d) => d.lateDays > 0).length,
                },
              ]),
            ),
          },
          tiles: [
            tile(
              "deliveries",
              storesHome,
              late.length ? "Late" : "Due today",
              "Deliveries of approved orders that are due today or late and not received",
              "All",
              (x) => x.deliveries.length,
              receiptsPath,
              {
                tone: late.length ? "error" : "",
                late: late.length,
                lateDays: Math.max(0, ...late.map((d) => d.lateDays)),
              },
            ),
            tile(
              "receipts",
              storesHome,
              "Waiting",
              "Goods receipts that are not posted: without a photo, on quality hold or above the tolerance",
              "Waiting for photo",
              (x) => x.receipts.length,
              receiptsPath,
            ),
            tile(
              "awaited",
              storesReport,
              "PO awaited",
              "Material that came without a purchase order, until its order is linked",
              "All",
              (x) => x.awaited.length,
              receiptsPath,
              {
                paise: sum(awaited, "value"),
                oldest: Math.max(0, ...awaited.map((x) => x.days)),
                tone: awaited.some((x) => x.days > 2) ? "error" : "",
              },
            ),
            tile(
              "allocate",
              storesHome,
              "Waiting",
              "Lines of open requisitions that are not allocated in full",
              "All",
              (x) => x.toAllocate,
              requisitionsPath,
            ),
            tile(
              "low",
              storesHome,
              "Below minimum",
              "Items with less stock than the approved reorder level of the store",
              "All",
              (x) => x.low,
              reorderPath,
            ),
            tile(
              "out",
              storesHome,
              "Runs out",
              "Items whose free stock ends before the next receipt, at the use of the last 14 days",
              "All",
              (x) => x.out.length,
              reorderPath,
            ),
            tile(
              "waiting",
              storesHome,
              "Waiting",
              "Transfers, adjustments, stock before the ERP and receipts on their way through the approvals",
              "All",
              (x) => x.waiting,
            ),
            tile(
              "transit",
              storesHome,
              "In transit",
              "Transfers that left one store and have not reached the other",
              "In transit",
              (x) => x.transit.size,
              homePath,
              { value: new Set(groups.flatMap((x) => [...x.transit])).size },
            ),
            tile(
              "stockValue",
              storesReport,
              "At cost",
              "Value of all stock at its average rate",
              "All",
              (x) => x.value,
            ),
            tile(
              "slow",
              ageingView,
              "Slow and non-moving",
              `Items without a movement for ${slowDays} days or more. Non-moving from ${idleDays} days`,
              "All",
              (x) => x.slow.length,
              ageingPath,
              { paise: sum(slow, "value"), afterPaise: sum(slow, "after") },
            ),
          ],
          chips: homeChips.map((key) => ({
            key: key.toLowerCase(),
            count: count(key),
          })),
          work,
          chart: can(actor, storesReport) ? chart(groups, day) : null,
        };
      },
    },
  });
}
// Slips that wait for their receiver, and after a day also for the Project
// Manager.
function waitingSlips(deps, actor, s, projectId, manager) {
  if (!isEnabled(deps.db, issueFlag, deps.config.mode, s.c)) return [];
  const day = new Date((deps.clock ?? Date.now)() - acknowledgeHours * 3600000);
  return s
    .all(
      `SELECT d.id,d.reference,d.posted_at,d.issued_to,coalesce(d.receiver_name,u.name) AS receiver,t.name AS store FROM inv_issue_slips d
       JOIN inv_stores t ON t.id=d.store_id LEFT JOIN iam_users u ON u.id=d.issued_to
       WHERE d.company_id=? AND d.project_id=? AND d.state='POSTED' AND d.acknowledged_at IS NULL AND d.posted_at IS NOT NULL AND d.deleted_at IS NULL
       AND (d.issued_to=? OR (?=1 AND d.posted_at<=?)) ORDER BY d.posted_at`,
      s.c,
      projectId,
      actor.userId,
      +manager,
      day.toISOString(),
    )
    .map((d) => {
      const mine = d.issued_to === actor.userId;
      return {
        id: "inv-slip:" + d.id,
        project: projectId,
        module: "inv",
        kind: "task",
        title:
          d.reference +
          " · " +
          (mine ? "Confirm that you received it" : "Receipt not signed"),
        detail: d.store + " · " + d.receiver,
        due: null,
        since: d.posted_at,
        updatedAt: d.posted_at,
        link:
          issuesPath +
          "?" +
          new URLSearchParams({ project: projectId, id: d.id }),
      };
    });
}
// What needs a person, beside their approvals: for the storekeeper, receipts
// left in draft and transfers to receive; for the buyer, material without an
// order and items that run out before their next load.
export function invNeeds(deps, actor, projectId) {
  if (!enabled(deps, actor)) return [];
  // Whoever ordered the material by phone is reminded, with or without Stores.
  if (!can(actor, storesHome, { projectId }))
    return noPoNeeds({ deps, actor, s: store(deps, actor), projectId });
  const holds = (code) =>
      actor.roles.some(
        (r) => r.code === code && (!r.projectId || r.projectId === projectId),
      ),
    keeper = holds("SK"),
    buyer = holds("PROCIC");
  const s = store(deps, actor),
    awaited = noPoNeeds({ deps, actor, s, projectId });
  awaited.push(...waitingSlips(deps, actor, s, projectId, holds("PM")));
  for (const { id, ...pass } of latePasses({ deps, actor, s, projectId }))
    awaited.push({
      ...pass,
      id: "inv-pass:" + id,
      project: projectId,
      module: "inv",
      kind: "task",
      due: pass.since,
      updatedAt: pass.since,
    });
  for (const { id, ...need } of scrapNeeds({ deps, actor, s, projectId }))
    awaited.push({
      ...need,
      id: "inv-scrap:" + id,
      project: projectId,
      module: "inv",
      kind: "task",
      due: null,
      updatedAt: need.since,
      link:
        countsPath +
        "?" +
        new URLSearchParams({ project: projectId, chip: "Scrap", id }),
    });
  if (!keeper && !buyer) return awaited;
  const data = projectData(deps, actor, s, projectId, ""),
    { g } = data,
    day = today(deps),
    reorderOn = isEnabled(deps.db, stockFlag, deps.config.mode, s.c),
    cut = new Date(Date.parse(day + "T00:00Z") - 86400000).toISOString(),
    items = awaited;
  const item = (id, title, detail, since, path, doc = "") =>
    items.push({
      id: "inv-" + id,
      project: projectId,
      module: "inv",
      kind: "task",
      title,
      detail,
      due: null,
      since,
      updatedAt: since,
      link: link(g, path, doc),
    });
  if (keeper) {
    for (const r of lateReservations(g))
      item(
        r.line_id,
        "Reserved stock is not taken",
        r.detail,
        r.need_by,
        requisitionsPath,
        r.id,
      );
    for (const d of data.receipts)
      if (d.state === "DRAFT" && d.created_at < cut)
        item(
          d.id,
          d.reference,
          photoOf(g, d.id) ? "Receipt is still a draft" : photoWords,
          d.created_at,
          receiptsPath,
          d.id,
        );
    for (const t of moving(g))
      if (t.to_project_id === projectId)
        item(
          t.line_id,
          t.reference + " · To receive",
          t.item + " · " + quantity(t.milli) + " " + t.unit,
          t.dispatched_on,
          transfersPath,
          t.id,
        );
  }
  if (buyer) {
    const drafts = draftNeeds(g);
    for (const r of drafts)
      item(r.id, r.title, r.detail, r.since, indentsPath, r.indent);
    for (const r of data.out)
      if (!drafts.some((d) => d.id === r.id))
        item(
          r.id,
          r.item + " · Runs out soon",
          r.store + ": " + r.stock + ", about " + r.days + " days",
          day,
          reorderOn ? reorderPath : homePath,
          reorderOn ? r.id : "",
        );
  }
  return items;
}
