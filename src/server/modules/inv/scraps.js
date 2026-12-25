import { can } from "../../platform/authz/index.js";
import { emit } from "../../platform/events/index.js";
import {
  countCreate,
  countFlag as flag,
  scrapBin,
  scrapEntity,
  scrapLimit,
  scrapLimitPercent,
  scrapPhotos,
  storesHome,
} from "../../../shared/stores.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { atomic, store, today } from "../updates/store.js";
import { percentOf } from "./adjustments.js";
import { photosOf } from "./issueRead.js";
import { attachPhotos } from "./issues.js";
import { post, unitOf } from "./posting.js";
import { pageOf } from "./requisitions.js";
import { binOf } from "./returns.js";
import { chooseProject, invScope, quantity } from "./service.js";
import { setting } from "./transferGst.js";
import { holds } from "./transferRead.js";
// Scrap that the work made, back in the store at no value: its cost stays on the
// work. Finance sells it, and it leaves on a gate pass.
export const scrapType = "INV_SCRAP";
const scrapped = (s, lineId) =>
  s.one(
    "SELECT coalesce(sum(quantity_milli),0) AS n FROM inv_scraps WHERE company_id=? AND issue_line_id=? AND deleted_at IS NULL",
    s.c,
    lineId,
  ).n;
// Scrap of an item on one work, as a share of what was issued to it.
export function shareOf(g, itemId, wbsCode) {
  const { s } = g,
    read = (table, sum, more = "") =>
      s.one(
        `SELECT coalesce(sum(${sum}),0) AS n FROM ${table} x WHERE x.company_id=? AND x.project_id=? AND x.item_id=? AND x.wbs_code IS ? AND x.deleted_at IS NULL ${more}`,
        s.c,
        g.projectId,
        itemId,
        wbsCode,
      ).n,
    issued = read(
      "inv_issues",
      "x.quantity_milli-x.returned_milli",
      "AND EXISTS(SELECT 1 FROM inv_issue_slips d WHERE d.id=x.slip_id AND d.state='POSTED')",
    ),
    milli = read("inv_scraps", "x.quantity_milli"),
    v = Number(setting(s, g.projectId, scrapLimit) ?? scrapLimitPercent),
    limit = v >= 0 && v <= 100 ? v : scrapLimitPercent;
  return {
    issuedMilli: issued,
    scrapMilli: milli,
    percent: percentOf(milli, issued),
    limitPercent: limit,
    over: milli * 100 > issued * limit,
  };
}
export function recordScrap(deps, actor, b, key) {
  check(actor?.userId, 401, "Sign in required");
  const place = store(deps, actor).find("inv_stores", String(b?.storeId ?? ""));
  check(place, 422, "Choose a store");
  const g = invScope(deps, actor, place.project_id, countCreate, flag),
    { s } = g,
    item = s.find("mdm_items", String(b.itemId ?? "")),
    milli = b.quantityMilli ?? b.qty,
    note = String(b.note ?? "").trim();
  check(item?.project_id === g.projectId, 422, "Choose an item");
  const scrap = s.find(
    "mdm_items",
    s.one(
      "SELECT scrap_item_id AS id FROM mdm_item_profiles WHERE company_id=? AND id=?",
      s.c,
      item.id,
    )?.id ?? "",
  );
  check(scrap, 422, item.name + " has no scrap item in the Item Master");
  check(Number.isSafeInteger(milli) && milli > 0, 422, "Enter a quantity");
  check(note.length <= 300, 422, "Shorten the note");
  const slip = s.find("inv_issue_slips", String(b.fromIssueId ?? "")),
    line =
      slip?.project_id === g.projectId &&
      slip.state === "POSTED" &&
      s.one(
        "SELECT * FROM inv_issues WHERE company_id=? AND slip_id=? AND item_id=? AND deleted_at IS NULL ORDER BY rowid LIMIT 1",
        s.c,
        slip.id,
        item.id,
      ),
    unit = unitOf(s, scrap.id);
  check(line, 422, "Choose the issue it came from");
  check(unit === line.unit, 422, `${scrap.name} is kept in ${unit}`);
  return atomic(deps.db, () => {
    const rest =
      line.quantity_milli - line.returned_milli - scrapped(s, line.id);
    check(
      milli <= rest,
      422,
      `Only ${quantity(rest)} ${unit} of ${slip.reference} can be scrap`,
    );
    const day = today(deps),
      id = s.save("inv_scraps", {
        project_id: g.projectId,
        store_id: place.id,
        item_id: item.id,
        scrap_item_id: scrap.id,
        bin_id: binOf(g, place.id, scrapBin, "Scrap yard"),
        issue_line_id: line.id,
        wbs_code: line.wbs_code,
        unit,
        quantity_milli: milli,
        recorded_on: day,
        note: note || null,
      });
    post(g, {
      docType: scrapType,
      docId: id,
      docNo: slip.reference,
      movedOn: day,
      lines: [
        {
          lineId: id,
          storeId: place.id,
          itemId: scrap.id,
          inMilli: milli,
          valuePaise: 0,
          wbsCode: line.wbs_code,
        },
      ],
    });
    attachPhotos(g, scrapEntity, id, scrapPhotos, b.photos, key);
    emit(deps, actor, "inv.scrap.recorded", {
      projectId: g.projectId,
      docNo: slip.reference,
      docId: id,
      itemId: item.id,
      scrapItemId: scrap.id,
      wbsCode: line.wbs_code,
      unit,
      quantityMilli: milli,
    });
    return oneScrap(g, s.find("inv_scraps", id));
  });
}
function oneScrap(g, r) {
  const { s } = g,
    line = s.find("inv_issues", r.issue_line_id),
    slip = s.find("inv_issue_slips", line.slip_id),
    share = shareOf(g, r.item_id, r.wbs_code);
  return {
    id: r.id,
    on: r.recorded_on,
    store: s.find("inv_stores", r.store_id).name,
    item: s.find("mdm_items", r.item_id).name,
    scrapItem: s.find("mdm_items", r.scrap_item_id).name,
    unit: r.unit,
    quantityMilli: r.quantity_milli,
    issue: { id: slip.id, reference: slip.reference },
    wbsCode: r.wbs_code,
    note: r.note,
    by: s.person(r.created_by)?.name ?? null,
    share,
    seenBy: r.seen_by ? (s.person(r.seen_by)?.name ?? null) : null,
    canSee: share.over && !r.seen_by && holds(g.actor, "PM", g.projectId),
    photos: photosOf(g, r.id, scrapEntity),
  };
}
export const scrapFiles = (deps) => (actor, id) => {
  const row = valid(id) && store(deps, actor).find("inv_scraps", id);
  if (!row) return null;
  const { project_id: projectId } = row;
  return {
    projectId,
    canView: can(actor, storesHome, { projectId }),
    canAttach: can(actor, countCreate, { projectId }),
  };
};
export function listScraps(deps, actor, query = {}) {
  const { projects, project } = chooseProject(
      deps,
      actor,
      query.projectId,
      storesHome,
    ),
    g = invScope(deps, actor, project, storesHome, flag),
    { s } = g,
    paging = pageOf(query),
    canCreate = can(actor, countCreate, { projectId: project });
  return {
    project,
    projects,
    canCreate,
    rows: s
      .all(
        "SELECT * FROM inv_scraps WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY recorded_on DESC,created_at DESC,id LIMIT ? OFFSET ?",
        s.c,
        project,
        paging.size,
        (paging.page - 1) * paging.size,
      )
      .map((r) => oneScrap(g, r)),
    page: {
      page: paging.page,
      size: paging.size,
      total: s.one(
        "SELECT count(*) AS n FROM inv_scraps WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
        s.c,
        project,
      ).n,
    },
    // What can leave scrap, and the issues it can come from.
    start: canCreate
      ? {
          stores: s.all(
            "SELECT id,name FROM inv_stores WHERE company_id=? AND project_id=? AND state='ACTIVE' AND kind<>'FUEL' AND deleted_at IS NULL ORDER BY code",
            s.c,
            project,
          ),
          items: s
            .all(
              "SELECT i.id,i.name,coalesce(p.stock_unit,p.unit) AS unit FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id WHERE i.company_id=? AND i.project_id=? AND p.scrap_item_id IS NOT NULL AND i.deleted_at IS NULL ORDER BY i.name",
              s.c,
              project,
            )
            .map((item) => ({
              ...item,
              issues: s
                .all(
                  `SELECT l.id AS line_id,d.id,d.reference,d.day,d.note,l.wbs_code,l.quantity_milli-l.returned_milli AS milli FROM inv_issues l JOIN inv_issue_slips d ON d.id=l.slip_id
                   WHERE l.company_id=? AND l.project_id=? AND l.item_id=? AND d.state='POSTED' AND l.deleted_at IS NULL ORDER BY d.day DESC,d.reference DESC LIMIT 100`,
                  s.c,
                  project,
                  item.id,
                )
                .map((l) => ({
                  id: l.id,
                  reference: l.reference,
                  on: l.day,
                  note: l.note,
                  wbsCode: l.wbs_code,
                  restMilli: l.milli - scrapped(s, l.line_id),
                }))
                .filter((l) => l.restMilli > 0),
            })),
        }
      : null,
  };
}
// The Project Manager has read it. The next scrap over the limit asks again.
export function seeScrap(deps, actor, id) {
  check(actor?.userId, 401, "Sign in required");
  const s = store(deps, actor),
    row = valid(id) && s.find("inv_scraps", id);
  check(row, 404, "Scrap unavailable");
  const g = invScope(deps, actor, row.project_id, storesHome, flag);
  check(holds(actor, "PM", g.projectId), 403, "The Project Manager reads it");
  return atomic(deps.db, () => {
    for (const r of s.all(
      "SELECT * FROM inv_scraps WHERE company_id=? AND project_id=? AND item_id=? AND wbs_code IS ? AND seen_by IS NULL AND deleted_at IS NULL",
      s.c,
      g.projectId,
      row.item_id,
      row.wbs_code,
    ))
      s.save("inv_scraps", { seen_by: s.me, seen_on: today(deps) }, r);
    return oneScrap(g, s.find("inv_scraps", row.id));
  });
}
// One line per work whose scrap is over the limit, until it was read.
export function scrapNeeds(g) {
  const { s, actor, projectId } = g;
  if (
    !isEnabled(g.deps.db, flag, g.deps.config.mode, s.c) ||
    !holds(actor, "PM", projectId)
  )
    return [];
  return s
    .all(
      "SELECT max(id) AS id,item_id,wbs_code,max(created_at) AS at FROM inv_scraps WHERE company_id=? AND project_id=? AND seen_by IS NULL AND deleted_at IS NULL GROUP BY item_id,wbs_code ORDER BY item_id,wbs_code",
      s.c,
      projectId,
    )
    .map((r) => ({
      ...r,
      share: shareOf(g, r.item_id, r.wbs_code),
      item: s.find("mdm_items", r.item_id).name,
      unit: unitOf(s, r.item_id),
    }))
    .filter((r) => r.share.over)
    .map((r) => ({
      id: r.id,
      title: `${r.item} · Scrap over ${r.share.limitPercent} %`,
      detail: `${r.wbs_code ?? "No work"}: ${quantity(r.share.scrapMilli)} ${r.unit} of ${quantity(r.share.issuedMilli)} ${r.unit} issued, ${r.share.percent} %`,
      since: r.at,
    }));
}
