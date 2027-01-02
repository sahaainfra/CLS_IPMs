import { check, valid } from "../eng/validators.js";
import { store, instant, today } from "../updates/store.js";
import { can } from "../../platform/authz/index.js";
import { ctrScope, chooseProject, nextNumber } from "./service.js";
import { settingOf } from "./values.js";
import { party } from "./workOrders.js";
import { method, measure, price } from "./quantity.js";
import { files } from "../core/files/service.js";
import { measurementTotal } from "./changeLines.js";
import { checkFinal } from "./closureFacts.js";
import { stopMeasure } from "../hse/permitDays.js";
import {
  attachToLine,
  drawingWords,
  lineDrawings,
  needsDrawing,
  openSheet,
  pickerOn,
  refsOf,
} from "./jmsDrawings.js";

export const view = "ctr.jms.view",
  create = "ctr.jms.create",
  flag = "ff.ctr.p1707";
export const setting = (g, k) => settingOf(g.s, g.projectId, k);
const date = (x) =>
  typeof x === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(x) &&
  Number.isFinite(Date.parse(x)) &&
  new Date(x).toISOString().slice(0, 10) === x;
export function context(d, a, id, right = view) {
  const s = store(d, a),
    m = s.one(
      "SELECT * FROM ctr_measurements WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
      s.c,
      id,
      id,
    );
  check(m, 404, "Measurement unavailable");
  const g = ctrScope(d, a, m.project_id, right, flag);
  if (right === create)
    check(m.created_by === a.userId, 403, "Only the maker can do this");
  return { ...g, m, o: s.find("ctr_work_orders", m.work_order_id) };
}
export const editable = (m) => ["DRAFT", "NOT_AGREED"].includes(m.state);
export const measurementFiles = (d) => (a, id) => {
  const { m, projectId } = context(d, a, id);
  return {
    projectId,
    canView: true,
    canAttach:
      (editable(m) &&
        m.created_by === a.userId &&
        can(a, create, { projectId })) ||
      (m.state === "CHECKED" &&
        a.roles.some(
          (r) => r.code === "PM" && (!r.projectId || r.projectId === projectId),
        )),
    canRemove: false,
    attachmentKinds: ["PHOTO", "SCHEDULE"],
  };
};
const read = (g, sql, ...args) => g.s.all(sql, g.s.c, g.projectId, ...args);
function locations(g) {
  return read(
    g,
    "SELECT name FROM proj_sites WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
  ).map((r) => r.name);
}
function places(g) {
  const mask = read(
    g,
    "SELECT settings FROM plan_code_masks WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
  )[0];
  const tree = JSON.parse(mask?.settings || "{}").locations || {};
  return [
    ...new Set(
      Object.values(tree)
        .flat()
        .map((x) => x.name)
        .filter(valid),
    ),
  ];
}
function items(g, o) {
  return read(
    g,
    `SELECT i.* FROM ctr_work_order_items i WHERE company_id=? AND project_id=? AND work_order_id=? AND deleted_at IS NULL ORDER BY position`,
    o.id,
  ).map((i) => {
    const boq = g.s.one(
      `SELECT b.id,w.name FROM proj_boq_lines b JOIN proj_records r ON r.id=b.record_id AND r.company_id=b.company_id AND r.project_id=b.project_id AND r.state='APPROVED' AND r.deleted_at IS NULL JOIN proj_wbs w ON w.id=b.wbs_id AND w.deleted_at IS NULL WHERE b.company_id=? AND b.project_id=? AND w.code=? AND b.deleted_at IS NULL AND (? IS NULL OR b.id=?) ORDER BY b.created_at DESC LIMIT 1`,
      g.s.c,
      g.projectId,
      i.wbs_code,
      i.boq_line_id,
      i.boq_line_id,
    );
    const activities = read(
      g,
      `SELECT a.id,a.code,a.title FROM plan_activities a JOIN plan_documents p ON p.id=a.schedule_id WHERE a.company_id=? AND a.project_id=? AND a.wbs_code=? AND a.deleted_at IS NULL AND p.deleted_at IS NULL AND p.state='APPROVED' AND (? IS NULL OR a.id=?) ORDER BY a.code`,
      i.wbs_code,
      i.activity_id,
      i.activity_id,
    );
    return {
      id: i.id,
      description: i.description,
      unit: i.unit,
      kind: method(i),
      rate_paise: i.rate_paise,
      quantity_milli: i.quantity_milli,
      wbs_code: i.wbs_code,
      boq: boq?.id,
      code: i.client_boq_code || boq?.name?.split(" ")[0],
      activities,
      previous: i.certified_milli + measurementTotal({ ...g, o }, i.id),
      extra: JSON.parse(i.work_detail || "{}").extraApprovedOn,
    };
  });
}
export function register(d, a, q, booksOnly = false) {
  const { project, projects } = chooseProject(d, a, q.projectId, view),
    g = ctrScope(d, a, project, view, flag);
  const books = read(
    g,
    `SELECT b.*,o.reference AS order_no,(SELECT m.reference FROM ctr_measurements m WHERE m.company_id=b.company_id AND m.project_id=b.project_id AND m.book_no=b.book_no AND m.deleted_at IS NULL ORDER BY book_page DESC LIMIT 1) last_entry FROM ctr_measurement_books b JOIN ctr_work_orders o ON o.id=b.work_order_id WHERE b.company_id=? AND b.project_id=? AND b.deleted_at IS NULL ORDER BY b.book_no`,
  );
  const allowed = can(a, create, { projectId: project });
  if (booksOnly) return { project, projects, books, allowed };
  const rows = read(
    g,
    `SELECT m.id,m.reference,m.book_no,m.book_page,m.page_end,m.location,m.measured_from,m.measured_to,coalesce((SELECT sum(CASE WHEN l.correction_of IS NULL THEN l.amount_paise ELSE -l.amount_paise END) FROM ctr_measurement_lines l WHERE l.measurement_id=m.id AND l.deleted_at IS NULL),m.amount_paise) amount_paise,m.state,o.reference order_no,p.name FROM ctr_measurements m JOIN ctr_work_orders o ON o.id=m.work_order_id JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog p ON p.id=f.partner_id WHERE m.company_id=? AND m.project_id=? AND m.deleted_at IS NULL AND (?='' OR o.id=? OR o.reference=?) AND (?='' OR m.state=?) AND m.measured_to>=? AND m.measured_from<=? ORDER BY m.created_at DESC,m.reference DESC`,
    q.workOrderId || "",
    q.workOrderId || "",
    q.workOrderId || "",
    q.status || "",
    q.status || "",
    q.from || "",
    q.to || "9999-12-31",
  );
  const orders =
    allowed && q.entry
      ? read(
          g,
          "SELECT * FROM ctr_work_orders WHERE company_id=? AND project_id=? AND state IN ('APPROVED','ISSUED') AND deleted_at IS NULL ORDER BY reference",
        ).map((o) => ({
          id: o.id,
          reference: o.reference,
          revision: o.revision,
          name: party(g, o.subcontractor_id).name,
          items: items(g, o),
          corrections: read(
            g,
            "SELECT l.id,l.work_order_item_id,l.activity_id,m.reference FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id WHERE l.company_id=? AND l.project_id=? AND m.work_order_id=? AND l.correction_of IS NULL AND l.part_bp=10000 AND l.quantity_milli>0 AND m.state IN ('APPROVED','BILLED') AND m.deleted_at IS NULL AND l.deleted_at IS NULL",
            o.id,
          ),
          balances: read(
            g,
            `SELECT l.id,l.work_order_item_id,l.quantity_milli,l.part_bp,m.reference FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id WHERE l.company_id=? AND l.project_id=? AND m.work_order_id=? AND l.part_bp<10000 AND l.balance_of IS NULL AND m.state IN ('CHECKED','APPROVED','BILLED') AND l.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM ctr_measurement_lines x WHERE x.balance_of=l.id AND x.deleted_at IS NULL)`,
            o.id,
          ),
        }))
      : [];
  return {
    project,
    projects,
    books,
    rows,
    orders,
    allowed,
    // Off: the drawing is typed, as before the register of drawings.
    pickDrawings: pickerOn(d, a),
    sites: locations(g),
    places: places(g),
    detail: setting(g, "ctr.opt.mb_detail"),
  };
}
export const linesOf = (g) =>
  read(
    g,
    "SELECT * FROM ctr_measurement_lines WHERE company_id=? AND project_id=? AND measurement_id=? AND deleted_at IS NULL ORDER BY position",
    g.m.id,
  );
export function daily(g, l) {
  const rows = read(
    g,
    `SELECT id,day,quantity_milli,proof_files,proof_note,work_item_id FROM site_daily_measures WHERE company_id=? AND project_id=? AND work_order_item_id=? AND subcontractor_id=? AND activity_id=? AND location=? AND boq_line_id=? AND wbs_code=? AND unit=? AND day BETWEEN ? AND ? AND done_by='SUBCONTRACTOR' AND state IN ('SUBMITTED','APPROVED','CHECKED') AND deleted_at IS NULL ORDER BY day`,
    l.work_order_item_id,
    g.o.subcontractor_id,
    l.activity_id,
    l.location,
    l.boq_line_id,
    l.wbs_code,
    l.unit,
    g.m.measured_from,
    g.m.measured_to,
  );
  const total = rows.reduce((s, r) => s + r.quantity_milli, 0),
    diff = l.quantity_milli - total;
  return {
    rows,
    total,
    diff,
    status: !rows.length
      ? "No daily rows yet"
      : Math.abs(diff) * 10000 >
          total * setting(g, "ctr.jms.daily_tolerance_pct")
        ? "Differs"
        : "Same",
  };
}
export function evidence(g) {
  const sites = read(
    g,
    "SELECT * FROM proj_geofences WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
  );
  return read(
    g,
    `SELECT f.id,f.name,f.mime,x.lat,x.lng,x.taken_at FROM core_files f JOIN core_file_meta x ON x.file_id=f.id WHERE f.company_id=? AND f.project_id=? AND x.entity_type='ctr_measurements' AND x.entity_id=? AND f.deleted_at IS NULL AND x.deleted_at IS NULL`,
    g.m.id,
  ).map((f) => {
    const photo =
      f.mime.startsWith("image/") &&
      !!f.taken_at &&
      Number.isInteger(f.lat) &&
      Number.isInteger(f.lng);
    const away =
      photo &&
      sites.length > 0 &&
      sites.every(
        (s) =>
          Math.hypot(
            f.lat - s.lat_micro,
            (f.lng - s.lng_micro) * Math.cos((s.lat_micro * Math.PI) / 180e6),
          ) *
            0.111195 >
          s.radius_m + 200,
      );
    return { ...f, photo, away };
  });
}
export function detail(g) {
  const { s, o, m } = g,
    source = setting(g, "ctr.jms.progress_source");
  const lines = linesOf(g).map((l) => {
    const a = l.activity_id && s.find("plan_activities", l.activity_id);
    const plan =
      source === "PLAN" && a && a.unit === l.unit && a.quantity_milli != null
        ? a.starts > m.measured_to || a.finish < m.measured_from
          ? 0
          : (a.starts >= m.measured_from && a.finish <= m.measured_to) ||
              !a.progress_bp
            ? Math.round((a.quantity_milli * a.progress_bp) / 10000)
            : null
        : null;
    const usage = l.limit_milli
      ? Math.round(
          ((l.previous_milli + l.quantity_milli) * 10000) / l.limit_milli,
        )
      : 0;
    const { drawing_refs_json, ...line } = l;
    return {
      ...line,
      ...lineDrawings(g, l, editable(m)),
      claimDifferenceMilli:
        l.claim_milli == null ? null : l.claim_milli - l.quantity_milli,
      working: JSON.parse(l.working || "{}"),
      activity: a?.title,
      plan,
      progress:
        plan === null ? null : plan === l.quantity_milli ? "Same" : "Differs",
      proofs: read(
        g,
        "SELECT daily_id,proofs FROM ctr_jms_daily_links WHERE company_id=? AND project_id=? AND line_id=? AND deleted_at IS NULL",
        l.id,
      ).map((r) => ({ id: r.daily_id, ...JSON.parse(r.proofs) })),
      daily: daily(g, l),
      warning: usage >= setting(g, "ctr.jms.warn_pct") ? usage / 100 : null,
    };
  });
  const { sign_check, attempts, ...publicRow } = m;
  return {
    ...publicRow,
    lines,
    source,
    order_no: o.reference,
    // An older revision on an open sheet is something to look at.
    drawingsOpen: openSheet(m),
    drawingText:
      drawingWords(lines.flatMap((l) => l.drawingRefs)) ||
      [m.drawing, m.drawing_revision].filter(valid).join(" · "),
    name: party(g, o.subcontractor_id).name,
    files: evidence(g).map((f) => {
      const { previewUrl, downloadUrl } = files(g.deps).get(g.actor, f.id);
      return { ...f, previewUrl, downloadUrl };
    }),
    mine:
      g.actor.userId === m.created_by &&
      can(g.actor, create, { projectId: g.projectId }),
    maker: s.find("iam_users", m.created_by)?.name,
    minPhotos: setting(g, "ctr.jms.min_photos"),
  };
}
export function saveMeasurement(d, a, b, key, id = null, fill = false) {
  const g = id
    ? context(d, a, id, create)
    : ctrScope(d, a, b.projectId, create, flag);
  const { s, projectId, m } = g,
    pick = pickerOn(d, a),
    o = m ? g.o : s.find("ctr_work_orders", b.workOrderId || "");
  check(
    o && o.project_id === projectId && ["APPROVED", "ISSUED"].includes(o.state),
    422,
    "Choose an approved work order",
  );
  check(
    !m || (editable(m) && m.version === b.version),
    409,
    "Draft changed or already submitted",
  );
  check(b.revision === o.revision, 409, "Work order changed");
  check(
    valid(b.book) &&
      /^[A-Za-z0-9/-]{1,40}$/.test(b.book) &&
      date(b.from) &&
      date(b.to) &&
      b.from <= b.to &&
      valid(b.location) &&
      (!b.area ||
        (places(g).includes(b.area) &&
          b.location.split(" · ")[1] === b.area)) &&
      locations(g).some(
        (x) => b.location === x || b.location.startsWith(x + " · "),
      ) &&
      (pick || (valid(b.drawing) && valid(b.drawingRevision))) &&
      (!b.diaryDay ||
        (date(b.diaryDay) && b.diaryDay >= b.from && b.diaryDay <= b.to)),
    422,
    "Check book, dates, location and drawing",
  );
  check(
    Array.isArray(b.lines) && b.lines.length && b.lines.length <= 200,
    422,
    "Add a measurement line",
  );
  const common = { project_id: projectId },
    book = s.one(
      "SELECT * FROM ctr_measurement_books WHERE company_id=? AND project_id=? AND book_no=? AND deleted_at IS NULL",
      s.c,
      projectId,
      b.book,
    );
  check(
    (!m || m.book_no === b.book) && (!book || book.work_order_id === o.id),
    422,
    "Choose the work order book",
  );
  const page = m?.book_page ?? (book?.pages_used || 0) + 1;
  if (!m)
    s.save(
      "ctr_measurement_books",
      { ...common, work_order_id: o.id, book_no: b.book, pages_used: page },
      book,
    );
  let reference = m?.reference;
  if (!m) {
    let n = 0;
    do {
      reference = nextNumber(g, "JMS", key + "-" + n++);
    } while (
      s.one(
        "SELECT id FROM ctr_measurements WHERE company_id=? AND reference=?",
        s.c,
        reference,
      )
    );
  }
  // After the final sheet of the order only a sheet that is final too.
  check(
    b.final === undefined || typeof b.final === "boolean",
    422,
    "Check the final measurement",
  );
  check(
    b.final === true ||
      !s.one(
        "SELECT 1 FROM ctr_measurements WHERE work_order_id=? AND final=1 AND id<>? AND deleted_at IS NULL AND state NOT IN ('REJECTED','CANCELLED','WITHDRAWN')",
        o.id,
        m?.id ?? "",
      ),
    409,
    "The final measurement is made. Mark this sheet as final too",
  );
  const mid = s.save(
    "ctr_measurements",
    {
      ...common,
      reference,
      book_no: b.book,
      book_page: page,
      page_end: m?.page_end || page,
      work_order_id: o.id,
      order_revision: o.revision,
      measured_from: b.from,
      measured_to: b.to,
      location: b.location,
      ...(!pick && {
        drawing: b.drawing,
        drawing_revision: b.drawingRevision,
      }),
      diary_day: b.diaryDay || null,
      final: Number(b.final === true),
      state: "DRAFT",
      review_json: null,
      sign_check: null,
      sent_at: null,
    },
    m,
  );
  if (m)
    for (const l of linesOf(g)) {
      for (const link of s.all(
        "SELECT * FROM ctr_jms_daily_links WHERE line_id=? AND deleted_at IS NULL",
        l.id,
      ))
        s.save("ctr_jms_daily_links", { deleted_at: instant(d) }, link);
      s.save("ctr_measurement_lines", { deleted_at: instant(d) }, l);
    }
  const ctx = { ...g, o, m: s.find("ctr_measurements", mid) },
    list = items(g, o),
    gated = { ...g, deps: d, actor: a, day: today(d) },
    named = [],
    used = new Set();
  let total = 0,
    pm = false;
  for (const [position, input] of b.lines.entries()) {
    const i = list.find((i) => i.id === input?.itemId);
    check(
      i?.boq &&
        i.wbs_code &&
        !used.has(i.id) &&
        i.activities.some((x) => x.id === input.activityId),
      422,
      "Check BOQ, WBS and activity",
    );
    used.add(i.id);
    check(
      !i.extra ||
        i.extra <= b.from ||
        !setting(g, "ctr.opt.extra_item_prior_approval"),
      422,
      "Extra item not approved before the work: start an amendment",
    );
    const line = {
      ...common,
      position,
      measurement_id: mid,
      work_order_item_id: i.id,
      description: i.description,
      unit: i.unit,
      location: b.location,
      boq_line_id: i.boq,
      wbs_code: i.wbs_code,
      activity_id: input.activityId,
      previous_milli: i.previous,
      limit_milli: i.quantity_milli,
      rate_paise: i.rate_paise,
    };
    const claim = input.claimMilli ?? null,
      bp = input.partBp ?? 10000;
    check(
      setting(g, "ctr.opt.mb_detail") || (claim === null && bp === 10000),
      422,
      "Measurement detail disabled",
    );
    check(
      (claim === null || (Number.isSafeInteger(claim) && claim >= 0)) &&
        Number.isInteger(bp) &&
        (bp === 10000 ||
          (bp > 0 &&
            bp <= setting(g, "ctr.jms.part_rate_max_pct") &&
            valid(input.reason))),
      422,
      "Check claim and part rate",
    );
    const fromDays = fill || input.useDaily === true;
    const days =
      fromDays && !input.balanceOf
        ? daily(ctx, { ...line, quantity_milli: 0 }).rows
        : [];
    for (const day of days) {
      check(
        valid(day.proof_note) || JSON.parse(day.proof_files).length,
        422,
        "Check measurement rows",
      );
      check(
        !s.one(
          "SELECT id FROM ctr_jms_daily_links WHERE company_id=? AND daily_id=? AND deleted_at IS NULL",
          s.c,
          day.id,
        ),
        409,
        "Daily row already measured",
      );
      // High-risk work of a day without an active permit is not measured (ERP-118).
      stopMeasure(gated, { ...line, work_item_id: day.work_item_id, quantity_milli: day.quantity_milli }, day.day);
    }
    let qty = days.length ? days.reduce((n, r) => n + r.quantity_milli, 0) : 0,
      amount;
    if (input.correctionOf) {
      const first = s.find("ctr_measurement_lines", input.correctionOf);
      const source = first && s.find("ctr_measurements", first.measurement_id);
      check(
        first &&
          first.work_order_item_id === i.id &&
          first.activity_id === input.activityId &&
          !first.correction_of &&
          first.part_bp === 10000 &&
          ["APPROVED", "BILLED"].includes(source?.state) &&
          valid(input.reason) &&
          !days.length &&
          !input.balanceOf &&
          bp === 10000,
        422,
        "Check correction and reason",
      );
      qty = measure(i, input.rows, setting(g, "ctr.jms.bar_weights"));
      const corrected = s.one(
        "SELECT coalesce(sum(quantity_milli),0) n FROM ctr_measurement_lines WHERE correction_of=? AND deleted_at IS NULL",
        first.id,
      ).n;
      check(
        qty + corrected <= first.quantity_milli,
        422,
        "Check correction and reason",
      );
      line.location = first.location;
      line.rate_paise = first.rate_paise;
      amount = price(
        { ...i, rate_paise: first.rate_paise },
        qty,
        0,
        bp,
        10000,
        0,
      ).amount;
    } else if (input.balanceOf) {
      const first = s.find("ctr_measurement_lines", input.balanceOf);
      check(
        first &&
          first.work_order_item_id === i.id &&
          first.part_bp < 10000 &&
          !first.balance_of &&
          ["APPROVED", "CHECKED", "BILLED"].includes(
            s.find("ctr_measurements", first.measurement_id)?.state,
          ) &&
          !s.one(
            "SELECT 1 FROM ctr_measurement_lines WHERE balance_of=? AND deleted_at IS NULL",
            first.id,
          ) &&
          !days.length &&
          bp === 10000,
        422,
        "Balance already claimed or unavailable",
      );
      qty = 0;
      amount =
        price(first, first.quantity_milli, 0, 10000, 10000, 0).amount -
        first.amount_paise;
    } else {
      if (!days.length) {
        qty = measure(i, input.rows, setting(g, "ctr.jms.bar_weights"));
        stopMeasure(gated, { ...line, quantity_milli: qty }, b.from, b.to);
      }
      const result = price(
        i,
        qty,
        i.previous,
        bp,
        setting(g, "ctr.jms.warn_pct"),
        o.tolerance_bp ?? setting(g, "ctr.measure_tolerance_pct"),
      );
      pm ||= result.pm;
      amount = result.amount;
    }
    total += amount;
    check(Number.isSafeInteger(total), 422, "Amount too large");
    const refs = pick
      ? attachToLine({ deps: d, actor: a, m: ctx.m, line, input, fresh: !m })
      : [];
    named.push(...refs);
    const lid = s.save("ctr_measurement_lines", {
      ...line,
      drawing_refs_json: JSON.stringify(refs),
      quantity_milli: qty,
      amount_paise: amount,
      part_bp: bp,
      correction_of: input.correctionOf || null,
      balance_of: input.balanceOf || null,
      claim_milli: claim,
      working: JSON.stringify({
        kind: method(i),
        rows: days.length ? [] : input.rows,
        reason: input.reason || "",
        code: i.code,
        daily: days.map((x) => x.id),
      }),
    });
    for (const r of days)
      s.save("ctr_jms_daily_links", {
        ...common,
        line_id: lid,
        daily_id: r.id,
        proofs: JSON.stringify({
          day: r.day,
          quantity_milli: r.quantity_milli,
          note: r.proof_note,
          files: JSON.parse(r.proof_files),
        }),
      });
  }
  check(!pick || named.length || !needsDrawing(ctx), 422, "Choose the drawings");
  s.save(
    "ctr_measurements",
    {
      amount_paise: total,
      pm_required: Number(pm),
      ...(pick && {
        drawing: drawingWords(named) || null,
        drawing_revision: null,
      }),
    },
    ctx.m,
  );
  if (b.final) checkFinal(ctx, b.finalWords);
  for (const [n, fileId] of (b.fileIds || []).entries()) {
    const f = s.find("core_files", fileId);
    check(
      f && f.created_by === a.userId && f.project_id === projectId,
      403,
      "File belongs to a different user or project",
    );
    files(d).attach(
      a,
      {
        fileId,
        entityType: "ctr_measurements",
        entityId: mid,
        kind: f.mime.startsWith("image/") ? "PHOTO" : "SCHEDULE",
      },
      key + "-file-" + n,
    );
  }
  return detail({ ...ctx, m: s.find("ctr_measurements", mid) });
}
export function fillDaily(g, key) {
  const { m } = g,
    lines = linesOf(g);
  check(editable(m), 409, "Draft changed or already submitted");
  if (!lines.some((l) => daily(g, l).rows.length))
    return { ...detail(g), message: "No daily rows yet" };
  return saveMeasurement(
    g.deps,
    g.actor,
    {
      version: m.version,
      revision: m.order_revision,
      book: m.book_no,
      from: m.measured_from,
      to: m.measured_to,
      location: m.location,
      drawing: m.drawing,
      drawingRevision: m.drawing_revision,
      diaryDay: m.diary_day,
      final: !!m.final,
      lines: lines.map((l) => ({
        itemId: l.work_order_item_id,
        activityId: l.activity_id,
        claimMilli: l.claim_milli,
        partBp: l.part_bp,
        correctionOf: l.correction_of,
        balanceOf: l.balance_of,
        drawingRefs: refsOf([l]),
        ...JSON.parse(l.working),
      })),
    },
    key,
    m.id,
    true,
  );
}

// Reuse the same precision and limits as a write without reserving a page.
export function preview(d, a, b) {
  const g = ctrScope(d, a, b.projectId, create, flag),
    i = g.s.find("ctr_work_order_items", b.itemId || "");
  check(i?.project_id === g.projectId, 422, "Choose a work order item");
  const o = g.s.find("ctr_work_orders", i.work_order_id);
  check(
    o && ["APPROVED", "ISSUED"].includes(o.state),
    422,
    "Choose an approved work order",
  );
  try {
    const qty = measure(i, b.rows, setting(g, "ctr.jms.bar_weights"));
    let previous = i.certified_milli + measurementTotal({ ...g, o }, i.id);
    if (b.id) {
      const existing = context(d, a, b.id, create);
      check(
        existing.o.id === o.id && editable(existing.m),
        409,
        "Draft changed or already submitted",
      );
      previous -=
        linesOf(existing).find((l) => l.work_order_item_id === i.id)
          ?.quantity_milli || 0;
    }
    if (b.correctionOf) {
      const original = g.s.find("ctr_measurement_lines", b.correctionOf);
      check(
        original?.work_order_item_id === i.id && original.quantity_milli >= qty,
        422,
        "Check correction and reason",
      );
      return {
        qty: -qty,
        previous,
        total: previous - qty,
        amount: -Math.round((original.rate_paise * qty) / 1000),
      };
    }
    const bp = b.partBp ?? 10000;
    check(
      Number.isInteger(bp) &&
        bp > 0 &&
        (bp === 10000 || bp <= setting(g, "ctr.jms.part_rate_max_pct")),
      422,
      "Check claim and part rate",
    );
    return {
      qty,
      previous,
      ...price(
        i,
        qty,
        previous,
        bp,
        setting(g, "ctr.jms.warn_pct"),
        o.tolerance_bp ?? setting(g, "ctr.measure_tolerance_pct"),
      ),
    };
  } catch (error) {
    if (error.status === 422) return { error: error.message };
    throw error;
  }
}
