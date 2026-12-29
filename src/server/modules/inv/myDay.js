import {
  approvalFlag as flag,
  countsPath,
  gatepassesPath,
  ledgerView,
  myDayPath,
  receiptsPath,
  reorderPath,
  requisitionsPath,
  storesHome,
  transfersPath,
} from "../../../shared/stores.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { store, today } from "../updates/store.js";
import { moving } from "./coming.js";
import { passLines, passWords } from "./gatePasses.js";
import { openReceipts } from "./noPo.js";
import { stepOf } from "./reminders.js";
import { itemOf, linesOf } from "./grns.js";
import { photoOf, photoWords, projectData } from "./home.js";
import { chooseProject, invScope, quantity } from "./service.js";
import { storesOf } from "./stores.js";
// The day of the Storekeeper, in the order of the work: what comes, what waits,
// what goes, what is counted, and what runs out.
const names = (lines) =>
  (lines[0]?.item ?? "") + (lines.length > 1 ? " + " + (lines.length - 1) : "");
function sectionsOf(g) {
  const { deps, actor, s, projectId, storeId } = g,
    day = today(deps),
    data = projectData(deps, actor, s, projectId, storeId),
    mine = { ...g, homes: data.g.homes },
    link = (path, id) =>
      path +
      (path.includes("?") ? "&" : "?") +
      new URLSearchParams({ project: projectId, ...(id && { id }) }),
    row = (id, title, detail, to, more) => ({
      id,
      title,
      detail: detail.filter(Boolean).join(" · "),
      link: to,
      ...more,
    });
  const requisitions = s
    .all(
      `SELECT d.id,d.reference,d.need_by,l.quantity_milli-l.allocated_milli AS milli,l.unit,i.name AS item FROM inv_requisitions d
       JOIN inv_requisition_lines l ON l.requisition_id=d.id AND l.deleted_at IS NULL JOIN mdm_items i ON i.id=l.item_id
       WHERE d.company_id=? AND d.project_id=? AND d.state='APPROVED' AND d.deleted_at IS NULL AND l.quantity_milli>l.allocated_milli
       AND (?='' OR d.store_id=?) ORDER BY d.need_by,d.reference,l.position`,
      s.c,
      projectId,
      storeId,
      storeId,
    )
    .reduce((by, l) => by.set(l.id, [...(by.get(l.id) ?? []), l]), new Map());
  const transfers = s.all(
    `SELECT t.*,a.name AS from_store,b.name AS to_store,l.unit,i.name AS item,l.quantity_milli,l.dispatched_milli FROM inv_transfers t
     JOIN inv_stores a ON a.id=t.from_store_id JOIN inv_stores b ON b.id=t.to_store_id
     JOIN inv_transfer_lines l ON l.transfer_id=t.id AND l.deleted_at IS NULL JOIN mdm_items i ON i.id=l.item_id
     WHERE t.company_id=? AND t.deleted_at IS NULL AND ((t.project_id=? AND t.state='APPROVED' AND (?='' OR t.from_store_id=?)))
     ORDER BY t.need_by,t.reference,l.position`,
    s.c,
    projectId,
    storeId,
    storeId,
  );
  const onRoad = moving(mine),
    first = (rows) => [...new Map(rows.map((r) => [r.id, r])).values()];
  const passes = s.all(
    "SELECT * FROM inv_gate_passes WHERE company_id=? AND project_id=? AND state='OUT' AND returnable=1 AND deleted_at IS NULL AND (?='' OR store_id=?) ORDER BY due_on",
    s.c,
    projectId,
    storeId,
    storeId,
  );
  const counts = s.all(
    "SELECT c.*,a.name AS store FROM inv_counts c JOIN inv_stores a ON a.id=c.store_id WHERE c.company_id=? AND c.project_id=? AND c.state IN ('COUNTING','RETURNED') AND c.deleted_at IS NULL AND (?='' OR c.store_id=?) ORDER BY c.counted_at",
    s.c,
    projectId,
    storeId,
    storeId,
  );
  return [
    {
      key: "deliveries",
      title: "Deliveries",
      rows: data.deliveries.map((d) =>
        row(
          d.id,
          d.item,
          [d.quantity, d.vendor, d.reference],
          link(receiptsPath),
          {
            schedule: d.id,
            lateDays: d.lateDays,
            due: d.due,
          },
        ),
      ),
    },
    {
      key: "receipts",
      title: "Receipts waiting",
      rows: data.receipts
        .filter((d) => !d.closed)
        .map((d) =>
          row(
            d.id,
            d.reference,
            [
              names(d.lines),
              quantity(d.lines[0]?.milli ?? 0) + " " + (d.lines[0]?.unit ?? ""),
            ],
            link(receiptsPath, d.id),
            {
              status:
                d.state !== "DRAFT"
                  ? "Waiting for the check"
                  : photoOf(mine, d.id)
                    ? "Receipt is still a draft"
                    : photoWords,
            },
          ),
        ),
    },
    {
      key: "allocate",
      title: "Requisitions to allocate",
      rows: [...requisitions.values()].map((lines) =>
        row(
          lines[0].id,
          lines[0].reference,
          [names(lines), quantity(lines[0].milli) + " " + lines[0].unit],
          link(requisitionsPath, lines[0].id),
          { due: lines[0].need_by },
        ),
      ),
    },
    {
      key: "transfers",
      title: "Transfers",
      rows: [
        ...first(transfers).map((t) =>
          row(
            t.id,
            t.reference,
            [t.item, quantity(t.quantity_milli) + " " + t.unit, t.to_store],
            link(transfersPath, t.id),
            { status: "To dispatch", due: t.need_by },
          ),
        ),
        ...first(onRoad).map((t) =>
          row(
            t.id,
            t.reference,
            [
              t.item,
              quantity(t.milli) + " " + t.unit,
              t.to_project_id === projectId ? t.from_store : t.to_store,
            ],
            link(transfersPath, t.id),
            {
              status:
                t.to_project_id === projectId ? "To receive" : "Dispatched",
              due: t.need_by,
            },
          ),
        ),
      ],
    },
    {
      // The buyer puts it right. The store only knows it.
      key: "awaited",
      title: "Material without a PO",
      note: "The buyer raises the PO",
      rows: openReceipts(mine)
        .filter((d) => !storeId || d.store_id === storeId)
        .map((d) => {
          const lines = linesOf(s, d.id);
          return row(
            d.id,
            d.reference,
            [
              lines
                .map((l) => itemOf(s, l.item_id).name)
                .slice(0, 2)
                .join(", "),
            ],
            link(receiptsPath, d.id),
            { status: stepOf(mine, d, lines).words },
          );
        }),
    },
    {
      key: "passes",
      title: "Gate passes due back",
      rows: passes.map((d) =>
        row(
          d.id,
          d.reference,
          [passLines(s, d.id)[0]?.description, d.party],
          link(gatepassesPath, d.id),
          {
            due: d.due_on,
            status: passWords(d, day) === "Out" ? null : passWords(d, day),
            late: !!d.due_on && d.due_on < day,
          },
        ),
      ),
    },
    {
      key: "counts",
      title: "Counts in progress",
      rows: counts.map((c) =>
        row(c.id, c.reference, [c.store], link(countsPath, c.id), {
          status: c.state === "RETURNED" ? "Sent back" : "Counting",
        }),
      ),
    },
    {
      key: "out",
      title: "Running out",
      rows: data.out.map((r) =>
        row(
          r.id,
          r.item,
          [r.store, r.stock],
          can(actor, ledgerView, { projectId }) ? link(reorderPath) : null,
          { days: r.days },
        ),
      ),
    },
  ];
}
export function myStoresDay(
  deps,
  actor,
  { projectId = "all", storeId = "" } = {},
) {
  check(
    actor?.userId &&
      isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    actor?.userId ? 404 : 401,
    actor?.userId ? "Page unavailable" : "Sign in required",
  );
  const asked =
      storeId &&
      store(deps, actor).find("inv_stores", String(storeId))?.project_id,
    { projects, project } = chooseProject(
      deps,
      actor,
      asked || projectId,
      storesHome,
    ),
    g = invScope(deps, actor, project, storesHome, flag),
    stores = storesOf(g);
  check(
    !storeId || stores.some((x) => x.id === storeId),
    403,
    "Stores access denied",
  );
  const sections = sectionsOf({ ...g, storeId });
  return {
    day: today(deps),
    projects,
    project,
    stores: stores.map((x) => ({ id: x.id, name: x.name })),
    storeId,
    sections,
    count: sections.reduce((n, x) => n + x.rows.length, 0),
    canReceive: can(actor, "inv.grn.create", { projectId: project }),
    canIssue: can(actor, "inv.issue.create", { projectId: project }),
    canCount: can(actor, "inv.count.create", { projectId: project }),
  };
}
// The same list as a part of the person's own day.
registerMyDaySection("inv", (deps, actor, projectId) => {
  if (
    !isEnabled(deps.db, flag, deps.config.mode, actor.companyId) ||
    !can(actor, storesHome, { projectId })
  )
    return null;
  const data = myStoresDay(deps, actor, { projectId });
  return {
    permission: storesHome,
    title: "Stores",
    count: data.count,
    link: myDayPath + "?" + new URLSearchParams({ project: projectId }),
    rows: data.sections
      .flatMap((x) =>
        x.rows.map((r) => ({
          id: x.key + ":" + r.id,
          title: r.title,
          detail: [x.title, r.detail].join(" · "),
          project: projectId,
          link: r.link,
        })),
      )
      .slice(0, 5),
  };
});
