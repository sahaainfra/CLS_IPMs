// What the pages of the daily progress report read: the list, one report, the
// month of the reports that came in, and the text to share. Writing is in dprs.js.
import {
  dprChips,
  dprCreate,
  dprPath,
  dprSections,
  dprType,
  dprView,
  labourSums,
  materialWords,
  weathers,
  workSums,
  workWord,
} from "../../../shared/siteDpr.js";
import { dprFlag as flag, labourCategories } from "../../../shared/site.js";
import { ncrView, requestView } from "../../../shared/qa.js";
import { fullDate } from "../../../shared/longDate.js";
import { sitePageBuilt } from "../../../shared/sitePages.js";
import { say } from "../../../shared/words/say.js";
import { can } from "../../platform/authz/index.js";
import { calendarFor } from "../core/calendar.js";
import { check } from "../eng/validators.js";
import { shownRefs } from "../engg/drawingRefs.js";
import { instanceOf } from "../engg/papers.js";
import { dayOf } from "../engg/service.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { instant, offset, store, today } from "../updates/store.js";
import {
  digestOf,
  dprs,
  fillsItself,
  gathered,
  moved,
  parts,
  remarksOf,
  rowsOf,
  saveDpr,
  sendDpr,
  showWith,
} from "./dprs.js";
import { dprPrint } from "./dprPrint.js";
import { noted } from "../core/paperTrail.js";
import { lateDays } from "./labourDue.js";
import { photoLinks } from "./measurePages.js";
import { hasRole, may, nameOf, siteProjects, siteRecord } from "./service.js";
const pageSize = 50;
// ---------- one report ----------
const from = (path, id, ref) => ({
  path: sitePageBuilt(path) ? path : null,
  id,
  ref,
});
const rowViews = {
  work: (r) => ({
    source: from("/site/measure", r.sheet_id, r.source_ref),
    activityId: r.activity_id,
    activity: r.activity,
    work: r.work ?? r.activity,
    workOrderItemId: r.work_order_item_id,
    workItemId: r.work_item_id,
    location: r.location,
    wbsCode: r.wbs_code,
    firm: r.firm,
    unit: r.unit,
    plannedMilli: r.planned_milli,
    doneMilli: r.done_milli,
    word: workWord(r.done_milli, r.planned_milli),
    elements: JSON.parse(r.elements_json).map(({ id, code, wbsCode }) => ({
      id,
      code,
      wbsCode,
    })),
    drawingRefs: JSON.parse(r.drawing_refs_json),
  }),
  labour: (r) => ({
    source: from("/site/labour", r.labour_id, r.source_ref),
    category: r.category,
    workOrderId: r.work_order_id,
    firm: r.firm,
    trade: r.trade,
    headcount: r.headcount,
    needed: r.needed,
    promised: r.promised,
    manDaysMilli: r.man_days_milli,
    otHoursMilli: r.ot_hours_milli,
  }),
  materials: (r) => ({
    source: from(
      r.direction === "RECEIVED" ? "/inv/grn" : "/inv/issues",
      r.source_id,
      r.source_ref,
    ),
    direction: r.direction,
    item: r.item,
    unit: r.unit,
    quantityMilli: r.quantity_milli,
    wbsCode: r.wbs_code,
    party: r.party,
  }),
  equipment: (r) => ({
    source: from("/plant/logs", r.entry_id, r.source_ref),
    machine: r.machine,
    code: r.machine_code,
    shift: r.shift,
    operator: r.operator,
    workingMilli: r.working_milli,
    idleMilli: r.idle_milli,
    breakdownMilli: r.breakdown_milli,
    idleReason: r.idle_reason,
  }),
};
const notePath = {
  HINDRANCE: "/site/hindrances",
  REQUEST: "/qa/inspection-requests",
  INSPECTION: "/qa/inspection-requests",
  NCR: "/qa/ncrs",
  NEXT: "/site/desk",
  REPORT: dprPath,
};
const photoPath = {
  MEASURE: "/site/measure",
  WORK_ITEM: notePath.NEXT,
  HINDRANCE: notePath.HINDRANCE,
};
const noteView = (n) => ({
  source: from(notePath[n.kind], n.source_id, n.source_ref),
  section: n.section,
  kind: n.kind,
  text: n.text,
  ...JSON.parse(n.facts_json),
});
// A request and its inspection of the same day are one line.
function qualityRows(notes) {
  const out = new Map();
  for (const { kind, ...n } of notes) {
    const x = out.get(n.source.id) ?? { ...n, requested: false, result: null };
    out.set(n.source.id, {
      ...x,
      ncr: kind === "NCR",
      requested: x.requested || kind === "REQUEST",
      result: n.result ?? x.result,
    });
  }
  return [...out.values()];
}
/** A report as a page and the paper read it. A draft shows the records as they
 * are now; a sent one keeps its rows and says what has moved since. */
export function reportView(g, row) {
  const { s, actor, deps, projectId } = g,
    draft = row.state === "DRAFT",
    now = gathered(g, row),
    found = draft
      ? now
      : Object.fromEntries(
          [...Object.keys(parts), "photos", "notes"].map((p) => [
            p,
            rowsOf(g, p, row.id),
          ]),
        ),
    sees = {
      REQUEST: may(g, requestView),
      INSPECTION: may(g, requestView),
      NCR: may(g, ncrView),
    },
    notes = found.notes.filter((n) => n.kind !== "REMARK").map(noteView),
    links = photoLinks(
      g,
      found.photos.map((p) => p.file_id),
    ),
    maker = row.created_by === actor.userId && may(g, dprCreate),
    lines = Object.fromEntries(
      Object.entries(rowViews).map(([p, view]) => [
        p,
        found[p].map((r) => ({
          // A draft has no row of its own yet: its key is the one of the source.
          id: r.id ?? parts[p].source(r),
          sourceId: parts[p].source(r),
          ...view(r),
        })),
      ]),
    );
  return {
    id: row.id,
    version: row.version,
    reference: row.reference,
    projectId,
    project: s.one(
      "SELECT name FROM proj_projects WHERE company_id=? AND code=?",
      s.c,
      projectId,
    ).name,
    site: row.site_id ? (s.find("proj_sites", row.site_id)?.name ?? null) : null,
    scope: row.scope,
    day: row.day,
    today: g.day,
    state: row.state,
    weather: row.weather,
    temperatureC: row.temperature_c,
    contractDay: row.contract_day,
    contractDays: row.contract_days,
    daysLeft:
      row.contract_day === null ? null : row.contract_days - row.contract_day,
    sentAt: row.sent_at,
    approvedAt: row.approved_at,
    sentBack: row.sent_back,
    offline: !!row.entered_offline,
    maker: nameOf(s, row.created_by),
    fillsItself: fillsItself(g),
    ...lines,
    work: lines.work.map((r) => ({
      ...r,
      drawingRefs: shownRefs({ deps, actor, projectId, refs: r.drawingRefs }),
    })),
    workSums: workSums(lines.work),
    labourSums: labourSums(lines.labour),
    hindrances: notes.filter((n) => n.kind === "HINDRANCE"),
    quality: qualityRows(notes.filter((n) => sees[n.kind])),
    // Quality has its own right. Without it the page says so and shows nothing.
    qualityOpen: sees.REQUEST || sees.NCR,
    next: notes.filter((n) => n.kind === "NEXT"),
    supervisors: notes.filter((n) => n.kind === "REPORT"),
    photos: found.photos.map((p) => ({
      id: p.file_id,
      source: from(
        photoPath[p.source_kind],
        p.source_id,
        p.source_ref,
      ),
      caption: p.caption,
      takenAt: p.taken_at,
      lat: p.lat,
      lng: p.lng,
      ...links[p.file_id],
    })),
    remarks: remarksOf(g, row.id),
    // What is not approved or not in yet, with the person who has it.
    pending: now.pending.map((p) => ({
      ...p,
      path: p.id && sitePageBuilt(p.path) ? p.path : null,
    })),
    moved: draft ? null : moved(g, row, now),
    digest: draft ? digestOf(now) : null,
    inApproval: !!instanceOf(g, dprType, row.id),
    canEdit: draft && maker,
    canSend: draft && maker,
  };
}
showWith(reportView);
const oneOf = (deps, actor, id) => {
  // Without the right it is 403, whatever id is named.
  siteProjects(deps, actor, null, dprView, flag);
  return siteRecord(deps, actor, dprs, id, dprView, flag);
};
export function getDpr(deps, { actor, params }) {
  const { row, ...g } = oneOf(deps, actor, params?.id);
  return reportView(g, row);
}
const answer = (write) => (deps, r, key) => {
  const { id } = write(deps, r, key);
  return getDpr(deps, { actor: r.actor, params: { id } });
};
// ---------- the list ----------
const filterSql = {
  all: "",
  check: " AND h.state='SUBMITTED'",
  open: " AND EXISTS(SELECT 1 FROM site_dpr_notes n WHERE n.dpr_id=h.id AND n.kind='HINDRANCE' AND json_extract(n.facts_json,'$.open')=1 AND n.deleted_at IS NULL)",
  draft: " AND h.state='DRAFT'",
};
// A report gathers the entries that are due in the evening, so it is on time
// until the day is over.
const reports = {
  dueTime: "23:59",
  table: dprs,
  right: dprCreate,
  flag,
  where: "scope='SITE'",
};
// The report of the site is due from its engineer; the Construction Manager sees
// that it is not in.
const lateReports = (deps, actor, projectId, options = {}) =>
  hasRole(actor, "SE", projectId) || hasRole(actor, "CM", projectId)
    ? lateDays(deps, actor, projectId, { ...options, of: reports })
    : [];
function period(q, day) {
  const to = dayOf(q.to, "Check the date") ?? day,
    first = dayOf(q.from, "Check the date") ?? to.slice(0, 8) + "01";
  check(first <= to && first >= offset(to, -400), 422, "Check the date");
  return { first, to };
}
export function listDprs(deps, { actor, query: q = {} }) {
  const projects = siteProjects(deps, actor, q.projectId, dprView, flag),
    s = store(deps, actor),
    day = today(deps),
    { first, to } = period(q, day),
    filter = Object.hasOwn(dprChips, q.filter) ? q.filter : "all",
    skip = /^\d{1,6}$/.test(q.offset ?? "") ? Number(q.offset) : 0,
    where =
      "h.company_id=? AND h.project_id IN (SELECT value FROM json_each(?)) AND h.day BETWEEN ? AND ? AND h.deleted_at IS NULL",
    args = [s.c, JSON.stringify(projects.map((p) => p.code)), first, to],
    count = (k) =>
      s.one(
        `SELECT count(*) n FROM site_dprs h WHERE ${where}${filterSql[k]}`,
        ...args,
      ).n,
    counts = Object.fromEntries(
      Object.keys(dprChips).map((k) => [k, count(k)]),
    ),
    list = s.all(
      `SELECT h.*,u.name maker,t.name site FROM site_dprs h JOIN iam_users u ON u.id=h.created_by LEFT JOIN proj_sites t ON t.id=h.site_id
       WHERE ${where}${filterSql[filter]} ORDER BY h.day DESC,h.project_id,h.scope,h.reference DESC LIMIT ${pageSize} OFFSET ?`,
      ...args,
      skip,
    ),
    of = (table) =>
      Map.groupBy(
        s.all(
          `SELECT * FROM ${table} WHERE company_id=? AND dpr_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL`,
          s.c,
          JSON.stringify(list.map((r) => r.id)),
        ),
        (r) => r.dpr_id,
      ),
    [work, labour, notes, photos] = [
      "site_dpr_work",
      "site_dpr_labour",
      "site_dpr_notes",
      "site_dpr_photos",
    ].map(of);
  return {
    today: day,
    from: first,
    to,
    filter,
    offset: skip,
    limit: pageSize,
    total: counts[filter],
    counts,
    projects,
    canCreate: projects
      .filter((p) => can(actor, dprCreate, { projectId: p.code }))
      .map((p) => p.code),
    due: projects.flatMap((p) =>
      lateReports(deps, actor, p.code, { withToday: true }),
    ),
    rows: list.map((h) => ({
      id: h.id,
      reference: h.reference,
      projectId: h.project_id,
      site: h.site,
      day: h.day,
      state: h.state,
      scope: h.scope,
      maker: h.maker,
      sentBack: h.sent_back,
      offline: !!h.entered_offline,
      work: workSums((work.get(h.id) ?? []).map(rowViews.work)),
      labour: labourSums((labour.get(h.id) ?? []).map(rowViews.labour)),
      photos: photos.get(h.id)?.length ?? 0,
      open: (notes.get(h.id) ?? [])
        .filter((n) => n.kind === "HINDRANCE")
        .map(noteView)
        .filter((n) => n.open)
        .map((n) => ({ ref: n.source.ref, days: n.days })),
    })),
  };
}
// ---------- were the reports in on time ----------
/** The working days of a month, from the first report of the project: in on time,
 * late, or not in, and who made it. */
export function getCompliance(deps, { actor, query: q = {} }) {
  const projects = siteProjects(deps, actor, q.projectId, dprView, flag),
    s = store(deps, actor),
    day = today(deps),
    month = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month ?? "")
      ? q.month
      : day.slice(0, 7),
    end = offset(offset(month + "-01", 31).slice(0, 8) + "01", -1),
    calendar = calendarFor(deps, s.c),
    now = Date.parse(instant(deps));
  return {
    month,
    projects: projects.map((p) => {
      const first = s.one(
          "SELECT min(day) day FROM site_dprs WHERE company_id=? AND project_id=? AND scope='SITE' AND deleted_at IS NULL",
          s.c,
          p.code,
        ).day,
        // The first time that it was sent: a report that came back was not late.
        sent = Map.groupBy(
          s.all(
            "SELECT h.id,h.day,h.reference,h.state,u.name maker,w.created_at sent FROM site_dprs h JOIN iam_users u ON u.id=h.created_by LEFT JOIN wf_instances w ON w.company_id=h.company_id AND w.doc_type=? AND w.doc_id=h.id AND w.deleted_at IS NULL WHERE h.company_id=? AND h.project_id=? AND h.scope='SITE' AND h.day BETWEEN ? AND ? AND h.deleted_at IS NULL",
            dprType,
            s.c,
            p.code,
            month + "-01",
            end,
          ),
          (r) => r.day,
        ),
        days = [];
      for (
        let d = month + "-01";
        first && d <= end && d <= day;
        d = offset(d, 1)
      ) {
        const limit = Date.parse(d + "T23:59:59+05:30"),
          list = sent.get(d) ?? [];
        if (d < first || (!list.length && !calendar.isWorkingDay({ project: p.code }, d)))
          continue;
        const went = list.filter((r) => r.sent);
        // Today is not late before its time.
        if (!went.length && now <= limit) continue;
        days.push({
          day: d,
          word: !went.length
            ? "Not in"
            : went.some((r) => Date.parse(r.sent) > limit)
              ? "Late"
              : "On time",
          id: list[0]?.id ?? null,
          reference: list[0]?.reference ?? null,
          maker: list[0]?.maker ?? null,
          sentAt: went[0]?.sent ?? null,
        });
      }
      const of = (w) => days.filter((x) => x.word === w).length;
      return {
        projectId: p.code,
        name: p.name,
        days,
        onTime: of("On time"),
        late: of("Late"),
        missing: of("Not in"),
      };
    }),
  };
}
// ---------- the text to share ----------
const qty = (milli) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
const percent = (bp) => (bp / 100).toFixed(bp % 100 ? 2 : 0) + " %";
/** Short lines for a message. The person sends it; the server sends nothing. */
export function shareText(deps, r) {
  const d = getDpr(deps, r),
    w = (x) => say(r.actor.language, x),
    lines = [
      `${w("Daily progress report")} · ${fullDate(d.day)}`,
      [d.project, d.site, d.reference].filter(Boolean).join(" · "),
      d.state !== "APPROVED" && w("Not approved yet"),
      d.weather &&
        [
          `${w("Weather")}: ${w(weathers[d.weather])}`,
          d.temperatureC !== null && d.temperatureC + " °C",
        ]
          .filter(Boolean)
          .join(", "),
      ...d.work.map(
        (x) =>
          `• ${x.work}, ${x.location}: ${qty(x.doneMilli)}${x.plannedMilli ? " / " + qty(x.plannedMilli) : ""} ${x.unit}`,
      ),
      ...d.labourSums.map(
        (x) =>
          `• ${x.firm ?? w(labourCategories[x.category])}: ${x.people}${x.promised ? " / " + x.promised : ""}${x.short ? ` (${w("Short")} ${percent(x.short.bp)})` : ""}`,
      ),
      ...d.materials.map(
        (x) =>
          `• ${w(materialWords[x.direction])}: ${x.item} ${qty(x.quantityMilli)} ${x.unit}`,
      ),
      ...d.equipment.map(
        (x) => `• ${x.machine}: ${qty(x.workingMilli)} h`,
      ),
      ...d.hindrances
        .filter((x) => x.open)
        .map((x) => `• ${x.source.ref} ${x.text}: ${x.days} ${w("days")}`),
      ...Object.entries(d.remarks).map(
        ([k, text]) => `${w(dprSections[k])}: ${text}`,
      ),
    ].filter(Boolean);
  return { title: `${d.reference} · ${fullDate(d.day)}`, text: lines.join("\n") };
}
// ---------- My day ----------
registerMyDaySection("site-dpr", (deps, actor, projectId, day) => {
  if (!sitePageBuilt(dprPath) || day !== today(deps)) return null;
  const maker = can(actor, dprCreate, { projectId }),
    rows = lateReports(deps, actor, projectId);
  return (
    rows.length && {
      title: "Daily progress report not in",
      permission: dprView,
      rows: rows.map((r) => ({
        id: "site-dpr-" + projectId + "-" + r.day,
        title: say(actor.language, "Daily progress report not in"),
        project: projectId,
        detail: fullDate(r.day),
        link:
          dprPath +
          "?project=" +
          projectId +
          (r.id ? "&id=" + r.id : maker ? "&q=" + r.day : ""),
      })),
    }
  );
});
export const routes = [
  ["get", "/site/dprs", dprView, listDprs],
  ["get", "/site/dprs/compliance", dprView, getCompliance],
  ["get", "/site/dprs/:id", dprView, getDpr],
  ["get", "/site/dprs/:id/share-text", dprView, shareText],
  // The preview, the share and the download of the paper.
  ["get", "/site/dprs/:id/print-a4", dprView, noted("site_dprs", dprPrint(getDpr))],
  ["post", "/site/dprs/prefill", dprCreate, answer(saveDpr), 201],
  ["post", "/site/dprs", dprCreate, answer(saveDpr), 201],
  ["put", "/site/dprs/:id", dprCreate, answer(saveDpr)],
  ["post", "/site/dprs/:id/send", dprCreate, answer(sendDpr)],
];
