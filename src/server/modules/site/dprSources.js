// What the daily progress report takes from the records of a day. Reads only. The
// rows have the columns of the tables of the report, and every row names the
// record that it comes from.
import { hindranceType, labourType, measureType } from "../../../shared/site.js";
import { dprPath, dprType, ownSections } from "../../../shared/siteDpr.js";
import { eachDay, calendarFor } from "../core/calendar.js";
import { protocolOf } from "../engg/papers.js";
import { offset } from "../updates/store.js";
import { committedAll } from "./labour.js";
import { nameOf } from "./service.js";
const indiaDay = (at) =>
  new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
// The hours of an India day in the times of the database.
const span = (day) => [
  new Date(day + "T00:00:00+05:30").toISOString(),
  new Date(offset(day, 1) + "T00:00:00+05:30").toISOString(),
];
// Who has a paper now, by name. A reader who may not open the paper does not
// learn it.
function holders(g, type, id) {
  try {
    return protocolOf(g, type, id)?.waitingWith?.names ?? [];
  } catch (e) {
    if ([403, 404].includes(e.status)) return [];
    throw e;
  }
}
// g: the scope of a call. of: { day, siteId, makerId }. With makerId only what
// this person entered: the part of a supervisor.
const narrow = (table, of) =>
  (of.siteId ? ` AND ${table}.site_id=?` : "") +
  (of.makerId ? ` AND ${table}.created_by=?` : "");
const narrowed = (of) => [of.siteId, of.makerId].filter(Boolean);
// The papers of the day: sent or approved ones are in the report, the others are
// told with the person who has them.
function papersOf(g, of, { table, type, section, path, label, where = "" }) {
  const list = g.s.all(
      `SELECT h.* FROM ${table} h WHERE h.company_id=? AND h.project_id=? AND h.day=? AND h.deleted_at IS NULL ${where}${narrow("h", of)} ORDER BY h.reference`,
      g.s.c,
      g.projectId,
      of.day,
      ...narrowed(of),
    ),
    waiting = list
      .filter((h) => h.state !== "APPROVED")
      .map((h) => ({
        section,
        id: h.id,
        ref: h.reference,
        path,
        state: h.state,
        // A paper on its way is in the report; a draft is not.
        counted: h.state === "SUBMITTED" && !h.replaces_id,
        with:
          h.state === "DRAFT"
            ? [nameOf(g.s, h.created_by)]
            : holders(g, type, h.id),
      }));
  return {
    counted: list.filter(
      (h) =>
        h.state === "APPROVED" || (h.state === "SUBMITTED" && !h.replaces_id),
    ),
    pending: list.length
      ? waiting
      : [{ section, id: null, ref: null, path, state: "MISSING", label, with: [] }],
  };
}
const ids = (list) => JSON.stringify(list.map((x) => x.id));
function workOf(g, of) {
  const { counted, pending } = papersOf(g, of, {
    table: "site_daily_measure_sheets",
    type: measureType,
    section: "WORK",
    path: "/site/measure",
    label: "Daily measurement",
  });
  return {
    pending,
    rows: g.s
      .all(
        `SELECT r.*,h.reference sheet_no,a.title activity,coalesce(w.title,i.description) work,c.name firm FROM site_daily_measures r JOIN site_daily_measure_sheets h ON h.id=r.sheet_id JOIN plan_activities a ON a.id=r.activity_id
         LEFT JOIN site_work_items w ON w.id=r.work_item_id LEFT JOIN ctr_work_order_items i ON i.id=r.work_order_item_id
         LEFT JOIN ctr_subcontractors f ON f.id=r.subcontractor_id LEFT JOIN mdm_catalog c ON c.id=f.partner_id
         WHERE r.company_id=? AND r.sheet_id IN (SELECT value FROM json_each(?)) AND r.deleted_at IS NULL ORDER BY h.reference,a.code,r.rowid`,
        g.s.c,
        ids(counted),
      )
      .map((r) => ({
        measure_id: r.id,
        sheet_id: r.sheet_id,
        source_ref: r.sheet_no,
        activity_id: r.activity_id,
        activity: r.activity,
        work: r.work,
        work_item_id: r.work_item_id,
        wbs_code: r.wbs_code,
        location: r.location,
        subcontractor_id: r.subcontractor_id,
        firm: r.firm,
        work_order_item_id: r.work_order_item_id,
        unit: r.unit,
        planned_milli: r.planned_qty || null,
        done_milli: r.quantity_milli,
        elements_json: r.elements_json,
        drawing_refs_json: r.drawing_refs_json,
        photos: JSON.parse(r.proof_files),
      })),
  };
}
function labourOf(g, of) {
  const { counted, pending } = papersOf(g, of, {
      table: "site_daily_labour",
      type: labourType,
      section: "LABOUR",
      path: "/site/labour",
      label: "Daily labour",
      where: "AND h.reversed_at IS NULL",
    }),
    promises = new Map(),
    promised = (order) => {
      if (!promises.has(order))
        promises.set(order, committedAll(g, order, of.day) || null);
      return promises.get(order);
    };
  return {
    pending,
    rows: g.s
      .all(
        `SELECT l.*,h.reference paper_no,c.name firm FROM site_daily_labour_lines l JOIN site_daily_labour h ON h.id=l.labour_id
         LEFT JOIN ctr_subcontractors f ON f.id=l.subcontractor_id LEFT JOIN mdm_catalog c ON c.id=f.partner_id
         WHERE l.company_id=? AND l.labour_id IN (SELECT value FROM json_each(?)) AND l.deleted_at IS NULL ORDER BY h.reference,l.position`,
        g.s.c,
        ids(counted),
      )
      .map((l) => ({
        line_id: l.id,
        labour_id: l.labour_id,
        source_ref: l.paper_no,
        category: l.category,
        subcontractor_id: l.subcontractor_id,
        work_order_id: l.work_order_id,
        firm: l.firm ?? l.contractor,
        trade: l.trade,
        headcount: l.headcount,
        needed: l.needed,
        promised: l.work_order_id ? promised(l.work_order_id) : null,
        man_days_milli: l.man_days_milli,
        ot_hours_milli: l.ot_hours_milli,
      })),
  };
}
// Received: the receipt notes of the day that are posted. Issued: what a gang or
// a subcontractor took over at the work front. Cement for the batching plant and
// diesel for a machine are not of the work front.
function materialsOf(g, { day }) {
  const { s, projectId } = g,
    received = s.all(
      `SELECT l.id,l.grn_id,h.reference,l.item_id,i.name item,l.unit,l.accepted_milli,l.wbs_code,coalesce(c.name,h.supplier_name) party FROM inv_grn_lines l JOIN inv_grns h ON h.id=l.grn_id JOIN mdm_items i ON i.id=l.item_id LEFT JOIN mdm_catalog c ON c.id=h.vendor_id
       WHERE l.company_id=? AND l.project_id=? AND h.received_on=? AND h.state='POSTED' AND l.accepted_milli>0 AND l.deleted_at IS NULL AND h.deleted_at IS NULL ORDER BY h.reference,l.position`,
      s.c,
      projectId,
      day,
    ),
    issued = s.all(
      `SELECT l.id,l.slip_id,h.reference,l.item_id,i.name item,l.unit,l.quantity_milli,coalesce(l.wbs_code,h.wbs_code) wbs_code,h.acknowledged_at,
        coalesce(c.name,h.acknowledged_name,h.receiver_name,u.name) party,k.name keeper FROM inv_issues l JOIN inv_issue_slips h ON h.id=l.slip_id JOIN mdm_items i ON i.id=l.item_id
        LEFT JOIN mdm_catalog c ON c.id=h.subcontractor_id LEFT JOIN iam_users u ON u.id=h.issued_to LEFT JOIN inv_stores t ON t.id=h.store_id LEFT JOIN iam_users k ON k.id=t.storekeeper_id
       WHERE l.company_id=? AND l.project_id=? AND h.day=? AND h.kind IN ('WBS','SUBCON') AND h.state='POSTED' AND l.deleted_at IS NULL AND h.deleted_at IS NULL ORDER BY h.reference,l.position`,
      s.c,
      projectId,
      day,
    ),
    open = new Map(
      issued
        .filter((x) => !x.acknowledged_at)
        .map((x) => [
          x.slip_id,
          {
            section: "MATERIAL",
            id: x.slip_id,
            ref: x.reference,
            path: "/inv/issues",
            state: "NOT_RECEIVED",
            counted: false,
            with: [x.party ?? x.keeper].filter(Boolean),
          },
        ]),
    );
  return {
    pending: [...open.values()],
    rows: [
      ...received.map((x) => ({
        direction: "RECEIVED",
        grn_line_id: x.id,
        issue_id: null,
        source_id: x.grn_id,
        source_ref: x.reference,
        item_id: x.item_id,
        item: x.item,
        unit: x.unit,
        quantity_milli: x.accepted_milli,
        wbs_code: x.wbs_code,
        party: x.party,
      })),
      ...issued
        .filter((x) => x.acknowledged_at)
        .map((x) => ({
          direction: "ISSUED",
          grn_line_id: null,
          issue_id: x.id,
          source_id: x.slip_id,
          source_ref: x.reference,
          item_id: x.item_id,
          item: x.item,
          unit: x.unit,
          quantity_milli: x.quantity_milli,
          wbs_code: x.wbs_code,
          party: x.party,
        })),
    ],
  };
}
// The logs of the machines. A log without its hours says only the meter.
const machinesOf = (g, { day }) =>
  g.s.all(
    `SELECT e.id entry_id,e.number source_ref,e.machine_id,m.name machine,m.code machine_code,e.shift,d.operator,coalesce(d.working_milli,e.closing_milli-e.opening_milli) working_milli,
      coalesce(d.idle_milli,0) idle_milli,coalesce(d.breakdown_milli,0) breakdown_milli,d.idle_reason
     FROM plant_entries e JOIN plant_machines m ON m.id=e.machine_id LEFT JOIN plant_shift_details d ON d.id=e.id AND d.deleted_at IS NULL
     WHERE e.company_id=? AND e.project_id=? AND e.kind='logs' AND e.day=? AND e.closing_milli IS NOT NULL AND e.deleted_at IS NULL ORDER BY e.number`,
    g.s.c,
    g.projectId,
    day,
  );
// The photos behind the measured rows, those that came with the work items of the
// day and those of a hindrance that were taken on it. A photo that stands on more
// than one is there once.
function photosOf(g, of, work) {
  const out = new Map(),
    [from, to] = span(of.day);
  for (const r of work)
    for (const id of r.photos)
      if (!out.has(id))
        out.set(id, {
          source_kind: "MEASURE",
          source_id: r.sheet_id,
          source_ref: r.source_ref,
          caption: r.location,
        });
  for (const e of g.s.all(
    `SELECT e.photo_ids_json,i.id,i.reference,i.title FROM site_work_item_events e JOIN site_work_items i ON i.id=e.item_id
     WHERE e.company_id=? AND e.project_id=? AND coalesce(e.made_at,e.at)>=? AND coalesce(e.made_at,e.at)<? AND e.photo_ids_json<>'[]' AND i.deleted_at IS NULL
      ${of.siteId ? "AND i.site_id=?" : ""} ${of.makerId ? "AND e.actor_id=?" : ""} ORDER BY e.at,e.sequence`,
    g.s.c,
    g.projectId,
    from,
    to,
    ...narrowed(of),
  ))
    for (const id of JSON.parse(e.photo_ids_json))
      if (!out.has(id))
        out.set(id, {
          source_kind: "WORK_ITEM",
          source_id: e.id,
          source_ref: e.reference,
          caption: e.title,
        });
  for (const p of g.s.all(
    `SELECT r.file_id,h.id,h.reference,h.title FROM core_record_files r JOIN site_hindrances h ON h.id=r.entity_id AND h.company_id=r.company_id LEFT JOIN core_file_meta m ON m.file_id=r.file_id
     WHERE r.company_id=? AND r.entity_type='site_hindrances' AND r.deleted_at IS NULL AND h.project_id=? AND h.state<>'DRAFT' AND h.deleted_at IS NULL
      AND coalesce(m.taken_at,r.created_at)>=? AND coalesce(m.taken_at,r.created_at)<? ${narrow("h", of)} ORDER BY h.reference,r.created_at,r.rowid`,
    g.s.c,
    g.projectId,
    from,
    to,
    ...narrowed(of),
  ))
    if (!out.has(p.file_id))
      out.set(p.file_id, {
        source_kind: "HINDRANCE",
        source_id: p.id,
        source_ref: p.reference,
        caption: p.title,
      });
  const meta = new Map(
    g.s
      .all(
        "SELECT f.id,m.taken_at,m.lat,m.lng FROM core_files f LEFT JOIN core_file_meta m ON m.file_id=f.id WHERE f.company_id=? AND f.project_id=? AND f.id IN (SELECT value FROM json_each(?)) AND f.deleted_at IS NULL",
        g.s.c,
        g.projectId,
        JSON.stringify([...out.keys()]),
      )
      .map((f) => [f.id, f]),
  );
  return [...out]
    .filter(([id]) => meta.has(id))
    .map(([id, x]) => ({
      file_id: id,
      ...x,
      taken_at: meta.get(id).taken_at,
      lat: meta.get(id).lat,
      lng: meta.get(id).lng,
    }));
}
const note = (section, kind, id, ref, text, facts) => ({
  section,
  kind,
  source_id: id,
  source_ref: ref,
  text,
  facts_json: JSON.stringify(facts),
});
// The hindrances that stood on the day, with the days up to it. The register has
// its own prompt (ERP-096); until its page is there nothing links to it.
function hindrancesOf(g, of) {
  const [, end] = span(of.day),
    list = g.s.all(
      `SELECT h.* FROM site_hindrances h WHERE h.company_id=? AND h.project_id=? AND h.state<>'DRAFT' AND h.from_at<? AND (h.to_at IS NULL OR h.to_at>=?) AND h.deleted_at IS NULL${narrow("h", of)} ORDER BY h.reference`,
      g.s.c,
      g.projectId,
      end,
      span(of.day)[0],
      ...narrowed(of),
    );
  return {
    pending: list
      .filter((h) => h.state === "SUBMITTED")
      .map((h) => ({
        section: "HINDRANCES",
        id: h.id,
        ref: h.reference,
        path: "/site/hindrances",
        state: h.state,
        counted: true,
        with: holders(g, hindranceType, h.id),
      })),
    rows: list.map((h) =>
      note("HINDRANCES", "HINDRANCE", h.id, h.reference, h.title, {
        cause: h.cause,
        location: h.location,
        from: indiaDay(h.from_at),
        // Closed on this day or before its end: the day has it as closed.
        open: !h.to_at || h.to_at >= end,
        days: eachDay(indiaDay(h.from_at), of.day).length,
      }),
    ),
  };
}
// The requests for inspection, the inspections and the NCRs of the day (ERP-103).
// They stand apart from the work: a pass is no quantity.
function qualityOf(g, { day }) {
  const [from, to] = span(day),
    { s, projectId } = g;
  return [
    ...s
      .all(
        "SELECT id,reference,title,location,state FROM qa_inspection_requests WHERE company_id=? AND project_id=? AND issued_on=? AND state<>'DRAFT' AND deleted_at IS NULL ORDER BY reference",
        s.c,
        projectId,
        day,
      )
      .map((r) =>
        note("QUALITY", "REQUEST", r.id, r.reference, r.title, {
          location: r.location,
        }),
      ),
    ...s
      .all(
        "SELECT id,reference,title,location,result,attempt FROM qa_inspection_requests WHERE company_id=? AND project_id=? AND result IS NOT NULL AND finalized_at>=? AND finalized_at<? AND deleted_at IS NULL ORDER BY reference",
        s.c,
        projectId,
        from,
        to,
      )
      .map((r) =>
        note("QUALITY", "INSPECTION", r.id, r.reference, r.title, {
          location: r.location,
          result: r.result,
          attempt: r.attempt,
        }),
      ),
    ...s
      .all(
        "SELECT id,reference,defect,location,severity FROM qa_ncrs WHERE company_id=? AND project_id=? AND found_on=? AND deleted_at IS NULL ORDER BY reference",
        s.c,
        projectId,
        day,
      )
      .map((r) =>
        note("QUALITY", "NCR", r.id, r.reference, r.defect ?? r.reference, {
          location: r.location,
          severity: r.severity,
        }),
      ),
  ];
}
// The next working day: its planned work, and the work of before that is not
// done, with what is left. This is a plan and never counts as work done.
function nextDay(g, of) {
  const calendar = calendarFor(g.deps, g.s.c);
  let next = offset(of.day, 1);
  for (
    let n = 0;
    n < 10 && !calendar.isWorkingDay({ project: g.projectId }, next);
    n++
  )
    next = offset(next, 1);
  return g.s
    .all(
      `SELECT i.id,i.reference,i.title,i.location,i.unit,i.planned_milli,i.actual_milli,i.day FROM site_work_items i
       WHERE i.company_id=? AND i.project_id=? AND i.kind='PLAN' AND i.state NOT IN ('CLOSED','REJECTED','REVIEW') AND i.deleted_at IS NULL
        AND coalesce(i.day,substr(i.created_at,1,10))<=? AND (i.planned_milli IS NULL OR coalesce(i.actual_milli,0)<i.planned_milli)${of.siteId ? " AND i.site_id=?" : ""} ORDER BY i.reference LIMIT 50`,
      g.s.c,
      g.projectId,
      next,
      ...(of.siteId ? [of.siteId] : []),
    )
    .map((i) =>
      note("NEXT_DAY", "NEXT", i.id, i.reference, i.title, {
        day: next,
        location: i.location,
        unit: i.unit,
        plannedMilli:
          i.planned_milli === null
            ? null
            : i.planned_milli - (i.actual_milli ?? 0),
      }),
    );
}
// The parts of the supervisors: their remarks, once the Site Engineer has checked
// them. Their figures are in the papers of the day already.
function supervisorsOf(g, of) {
  const list = g.s.all(
    `SELECT h.*,u.name maker FROM site_dprs h JOIN iam_users u ON u.id=h.created_by WHERE h.company_id=? AND h.project_id=? AND h.day=? AND h.scope='SUPERVISOR' AND h.deleted_at IS NULL${narrow("h", { siteId: of.siteId })} ORDER BY h.reference`,
    g.s.c,
    g.projectId,
    of.day,
    ...narrowed({ siteId: of.siteId }),
  );
  return {
    pending: list
      .filter((h) => h.state !== "APPROVED")
      .map((h) => ({
        section: "GENERAL",
        id: h.id,
        ref: h.reference,
        path: dprPath,
        state: h.state,
        counted: false,
        with:
          h.state === "DRAFT" ? [h.maker] : holders(g, dprType, h.id),
      })),
    rows: list
      .filter((h) => h.state === "APPROVED")
      .flatMap((h) =>
        g.s
          .all(
            "SELECT section,text FROM site_dpr_notes WHERE company_id=? AND dpr_id=? AND kind='REMARK' AND deleted_at IS NULL ORDER BY position",
            g.s.c,
            h.id,
          )
          .map((n) =>
            note(n.section, "REPORT", h.id, h.reference, n.text, {
              by: h.maker,
            }),
          ),
      ),
  };
}
const none = { rows: [], pending: [] };
/** Everything of one day: the rows of the report by table, what still waits, and
 * with whom. */
export function gather(g, of) {
  const own = !!of.makerId,
    work = workOf(g, of),
    labour = labourOf(g, of),
    materials = own ? none : materialsOf(g, of),
    hindrances = hindrancesOf(g, of),
    supervisors = own ? none : supervisorsOf(g, of);
  return {
    work: work.rows.map(({ photos: _, ...r }) => r),
    labour: labour.rows,
    materials: materials.rows,
    equipment: own ? [] : machinesOf(g, of),
    photos: photosOf(g, of, work.rows),
    notes: [
      ...hindrances.rows,
      ...(own ? [] : [...qualityOf(g, of), ...nextDay(g, of)]),
      ...supervisors.rows,
    ],
    pending: [
      ...work.pending,
      ...labour.pending,
      ...materials.pending,
      ...hindrances.pending,
      ...supervisors.pending,
    ].filter(
      // A supervisor owes only the own papers that are begun.
      (p) =>
        !own || (ownSections.includes(p.section) && p.state !== "MISSING"),
    ),
  };
}
export const nothing = () => ({
  work: [],
  labour: [],
  materials: [],
  equipment: [],
  photos: [],
  notes: [],
  pending: [],
});
// The day of the contract, and the days of the whole contract. An extension that
// is approved moves the end.
export function contractOf(g, day) {
  const p = g.s.one(
    "SELECT p.start_date,coalesce(c.revised_completion,p.end_date) end_date FROM proj_projects p LEFT JOIN proj_contracts c ON c.company_id=p.company_id AND c.project_id=p.code AND c.deleted_at IS NULL WHERE p.company_id=? AND p.code=? AND p.deleted_at IS NULL",
    g.s.c,
    g.projectId,
  );
  const count = (from, to) =>
    Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  if (!p?.start_date || !p.end_date || day < p.start_date)
    return { contract_day: null, contract_days: null };
  return {
    contract_day: count(p.start_date, day),
    contract_days: count(p.start_date, p.end_date),
  };
}

