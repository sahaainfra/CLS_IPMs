import { can } from "../../platform/authz/index.js";
import { emit } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { debitNoteType as type } from "../../../shared/subcontracts.js";
import {
  debitDecisions,
  debitFlag as flag,
  debitKinds,
  debitMake as make,
  debitPath,
  debitStatuses,
  debitView as view,
} from "../../../shared/debitNotes.js";
import {
  chainContext,
  chooseProject,
  ctrScope,
  nextNumber,
} from "./service.js";
import { pageBounds } from "./jmsPool.js";
import { role } from "./financeLedger.js";
import { settingOf } from "./values.js";
import { party } from "./workOrders.js";
import {
  canMake,
  delayLeft,
  hireRates,
  kindLabel,
  machineDays,
  ncrOrder,
  notes,
  penaltyOf,
  recoveryTax,
  workOut,
} from "./debitWorking.js";
import { releaseSource } from "./debitSources.js";
const docKey = (id) => ({ docId: id, docType: type });
export function noteScope(d, a, id, right = view) {
  check(a?.userId, 401, "Sign in required");
  const s = store(d, a),
    note = s.one(
      "SELECT * FROM ctr_debit_notes WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
      s.c,
      String(id || ""),
      String(id || ""),
    );
  check(note, 404, "Debit note unavailable");
  const g = ctrScope(d, a, note.project_id, right, flag),
    o = s.find("ctr_work_orders", note.work_order_id);
  return { ...g, note, o, firm: party(g, o.subcontractor_id), day: today(d) };
}
const again = (g, right) => noteScope(g.deps, g.actor, g.note.id, right);
const instance = (g) =>
  g.s.one(
    "SELECT id,status FROM wf_instances WHERE company_id=? AND doc_id=? AND doc_type=? AND deleted_at IS NULL",
    g.s.c,
    g.note.id,
    type,
  );
// Every act on a note stays on the note.
export const entry = (g, what, words = "", more = {}) =>
  JSON.stringify([
    ...JSON.parse(g.note?.history || "[]"),
    { at: instant(g.deps), by: g.actor.name, what, words, ...more },
  ]);
// The bill that holds the note. A bill that is withdrawn gives it back.
const billOf = `SELECT b.id,b.reference,b.state,a.source_id FROM ctr_bill_adjustments a JOIN ctr_bills b ON b.id=a.bill_id
 WHERE a.source_id IS NOT NULL AND a.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state NOT IN ('CANCELLED','WITHDRAWN','REJECTED')`;
// The word of a note. A read never writes: a note that ran out of time says so
// before the server moves it on.
const statusSql = `CASE WHEN n.state='DRAFT' THEN 'Draft' WHEN n.state='CANCELLED' THEN 'Cancelled'
 WHEN n.state='APPROVED' AND (n.bill_id IS NOT NULL OR b.id IS NOT NULL) THEN 'On bill' WHEN n.state='APPROVED' THEN 'Approved'
 WHEN n.answer='DISPUTED' THEN 'Disputed' WHEN n.answer='ACKNOWLEDGED' THEN 'Acknowledged'
 WHEN n.state='SUBMITTED' OR n.answer_due_at<=$now THEN 'Not acknowledged' ELSE 'Sent' END`;
export function listNotes(d, r) {
  const a = r.actor,
    q = r.query,
    { project, projects } = chooseProject(d, a, q.projectId, view),
    g = ctrScope(d, a, project, view, flag),
    { limit, offset } = pageBounds(q),
    status = q.status || "";
  check(
    !status || status === "WAITING" || debitStatuses.includes(status),
    422,
    "Unknown status",
  );
  const with_ = `WITH held AS (${billOf}),list AS (
 SELECT n.*,${statusSql} status,b.reference bill,o.reference "order",f.id firm_id,c.name firm,t.role step
 FROM ctr_debit_notes n JOIN ctr_work_orders o ON o.id=n.work_order_id JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
 LEFT JOIN held b ON b.source_id=n.id
 LEFT JOIN wf_instances w ON w.doc_id=n.id AND w.doc_type='${type}' AND w.status='SUBMITTED' AND w.deleted_at IS NULL
 LEFT JOIN wf_tasks t ON t.instance_id=w.id AND t.cycle=w.cycle AND t.action IS NULL AND t.deleted_at IS NULL
 WHERE n.company_id=$company AND n.project_id=$project AND n.deleted_at IS NULL AND ($order='' OR o.id=$order OR o.reference=$order))`;
  const roles = JSON.stringify(
    a.roles
      .filter((x) => !x.projectId || x.projectId === project)
      .map((x) => x.code),
  );
  const mine = `state='SUBMITTED' AND created_by<>$me AND coalesce(sent_by,'')<>$me AND step IN (SELECT value FROM json_each($roles))`;
  const base = {
    company: g.s.c,
    project,
    now: instant(d),
    order: q.workOrderId || "",
  };
  const counts = g.s.all(
    `${with_} SELECT status,count(*) n,sum(CASE WHEN ${mine} THEN 1 ELSE 0 END) mine FROM list GROUP BY status`,
    { ...base, me: a.userId, roles },
  );
  const rows = g.s.all(
    `${with_} SELECT *,count(*) over() total FROM list WHERE ${status === "WAITING" ? mine : "($status='' OR status=$status)"} ORDER BY day DESC,reference DESC LIMIT $limit OFFSET $skip`,
    {
      ...base,
      limit,
      skip: offset,
      ...(status === "WAITING" ? { me: a.userId, roles } : { status }),
    },
  );
  return {
    project,
    projects,
    limit,
    offset,
    total: rows[0]?.total ?? 0,
    counts: {
      ...Object.fromEntries(counts.map((c) => [c.status, c.n])),
      WAITING: counts.reduce((n, c) => n + c.mine, 0),
    },
    canCreate: Object.keys(debitKinds).some((k) => canMake(g, k)),
    rows: rows.map((n) => ({
      id: n.id,
      reference: n.reference,
      firm: n.firm,
      firmId: n.firm_id,
      order: n.order,
      kind: n.kind,
      kindLabel: kindLabel(n.kind),
      words: n.words,
      working: workingText(n),
      lines: JSON.parse(n.detail || "{}").lines ?? [],
      amount: n.amount_paise,
      asked: n.asked_paise,
      day: n.day,
      status: n.status,
      answer: n.answer_words,
      bill: n.bill,
    })),
  };
}
/** The live notes of safety records by the id of the record, with the word of the note. */
export const notesOf = (s, ids, now) =>
  new Map(
    s
      .all(
        `WITH held AS (${billOf}) SELECT n.source_id,n.id,n.reference,n.amount_paise amount,${statusSql} status,b.reference bill FROM ctr_debit_notes n LEFT JOIN held b ON b.source_id=n.id
         WHERE n.company_id=$company AND n.source_type='SAFETY' AND n.source_id IN (SELECT value FROM json_each($ids)) AND n.state<>'CANCELLED' AND n.deleted_at IS NULL`,
        { company: s.c, ids: JSON.stringify(ids), now },
      )
      .map((n) => [n.source_id, n]),
  );
const amountOf = (paise) =>
  "₹" +
  (paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const number = (milli) =>
  (milli / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
// "2 day × ₹18,000.00": how the amount was found, in one line.
export function workingText(n) {
  const lines = JSON.parse(n.detail || "{}").lines ?? [];
  return lines
    .map((l) =>
      l.unit === "lump sum"
        ? l.name
        : l.count
          ? `${l.count} × ${l.name}, ${number(l.quantityMilli)} day`
        : l.people
          ? `${l.people} × ${number(l.daysMilli)} day × ${amountOf(l.ratePaise)}`
          : `${number(l.quantityMilli)} ${l.unit} × ${amountOf(l.ratePaise)}`,
    )
    .join(" + ");
}
export const costCodes = (g) =>
  g.s.all(
    "SELECT code,name FROM fin_cost_codes WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY code",
    g.s.c,
  );
const wbsOf = (g) =>
  g.s.all(
    `SELECT DISTINCT i.wbs_code code,coalesce(w.name,'') name FROM ctr_work_order_items i LEFT JOIN proj_wbs w ON w.company_id=i.company_id AND w.project_id=i.project_id AND w.code=i.wbs_code AND w.deleted_at IS NULL
     WHERE i.work_order_id=? AND i.deleted_at IS NULL AND i.wbs_code IS NOT NULL ORDER BY i.wbs_code`,
    g.o.id,
  );
const tickets = (g) =>
  g.s
    .all(
      "SELECT id,number,day,grade,slump_milli FROM rmc_tickets WHERE company_id=? AND project_id=? AND state='RECEIVED' AND deleted_at IS NULL ORDER BY day DESC,number DESC LIMIT 60",
      g.s.c,
      g.projectId,
    )
    .map(ticket);
const ticket = (t) => ({
  id: t.id,
  number: t.number,
  day: t.day,
  grade: t.grade,
  slump: t.slump_milli == null ? null : t.slump_milli / 1000,
});
// What the entry page offers for one work order: machines with their logs, open
// NCRs, safety records, hire rates and cost codes.
export function choices(d, r) {
  const { project, projects } = chooseProject(
      d,
      r.actor,
      r.query.projectId,
      make,
    ),
    root = ctrScope(d, r.actor, project, make, flag),
    { s } = root;
  const orders = s
    .all(
      `SELECT o.*,c.name firm FROM ctr_work_orders o JOIN ctr_subcontractors f ON f.id=o.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE o.company_id=? AND o.project_id=? AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL ORDER BY o.reference`,
      s.c,
      project,
    )
    .map((o) => ({ id: o.id, reference: o.reference, firm: o.firm, row: o }));
  const kinds = Object.entries(debitKinds)
    .filter(([k]) => canMake(root, k))
    .map(([code, k]) => ({ code, ...k }));
  check(kinds.length, 403, "Subcontracts access denied");
  const wanted = r.query.workOrderId,
    order =
      orders.find((o) => o.id === wanted || o.reference === wanted) ??
      (!wanted && orders.length === 1 ? orders[0] : null);
  check(!wanted || order, 422, "Choose an approved work order");
  const base = {
    project,
    projects,
    kinds,
    day: today(d),
    orders: orders.map(({ row, ...o }) => o),
  };
  if (!order) return { ...base, order: null };
  const g = {
      ...root,
      o: order.row,
      firm: party(root, order.row.subcontractor_id),
    },
    held = new Set(
      s
        .all(
          "SELECT source_id FROM ctr_debit_notes WHERE company_id=? AND project_id=? AND source_id IS NOT NULL AND state<>'CANCELLED' AND deleted_at IS NULL",
          s.c,
          project,
        )
        .map((x) => x.source_id),
    );
  const [weekBp = 0, capBp = 0] = JSON.parse(g.o.ld_terms || "[]");
  return {
    ...base,
    order: { id: order.id, reference: order.reference, firm: order.firm },
    costCodes: costCodes(g),
    wbs: wbsOf(g),
    hire: hireRates(g.o),
    machines: s.all(
      "SELECT id,code,name,site_tag tag,hired FROM plant_machines WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY name,site_tag",
      s.c,
      project,
    ),
    ncrs: s
      .all(
        "SELECT * FROM qa_ncrs WHERE company_id=? AND project_id=? AND coalesce(backcharge_status,'PENDING')<>'POSTED' AND deleted_at IS NULL ORDER BY reference",
        s.c,
        project,
      )
      .filter((n) => !held.has(n.id) && ncrOrder(g, n)?.id === g.o.id)
      .map((n) => ({
        id: n.id,
        reference: n.reference,
        defect: n.defect,
        location: n.location,
        costPaise: n.backcharge_paise || n.rectification_paise || null,
      })),
    observations: s
      .all(
        "SELECT * FROM hse_observations WHERE company_id=? AND project_id=? AND responsible_id=? AND coalesce(recovery_status,'PENDING')<>'POSTED' AND penalty_paise>0 AND deleted_at IS NULL ORDER BY day DESC,reference",
        s.c,
        project,
        g.firm.partner_id,
      )
      .filter((x) => !held.has(x.id))
      .map((x) => ({
        id: x.id,
        reference: x.reference,
        finding: x.finding,
        day: x.day,
        amountPaise: penaltyOf(g.o, x).amountPaise,
      })),
    tickets: tickets(g),
    delay: canMake(root, "DELAY")
      ? {
          weekBp,
          capBp,
          endsOn: g.o.ends_on,
          orderPaise: g.o.amount_paise,
          leftPaise: delayLeft(g, capBp),
        }
      : null,
  };
}
// The days and hours of one machine, for the page to show before it saves.
export function machineLog(d, r) {
  const g = ctrScope(d, r.actor, r.query.projectId, make, flag),
    { machineId, from, to } = r.query;
  check(
    date(from) && date(to) && from <= to && valid(machineId),
    422,
    "Check the dates",
  );
  const rows = machineDays(g, machineId, from, to);
  return {
    rows: rows.map((x) => ({
      day: x.day,
      hoursMilli: x.working,
      reference: x.logs.join(", "),
    })),
    days: rows.length,
    hoursMilli: rows.reduce((n, x) => n + x.working, 0),
  };
}
function photosOf(g) {
  const { s, note } = g,
    // The papers of the record that a recovery of Safety comes from are its proof too.
    origin =
      note.source_type === "SAFETY" &&
      s.one("SELECT origin_id FROM hse_observations WHERE company_id=? AND id=?", s.c, note.source_id)?.origin_id,
    ids = [note.id, note.source_id, origin].filter(Boolean);
  const rows = s.all(
    `SELECT DISTINCT f.id,f.name,f.mime,x.taken_at,x.lat,x.lng,r.entity_id,r.created_at FROM core_record_files r JOIN core_files f ON f.id=r.file_id JOIN core_file_meta x ON x.file_id=f.id
     WHERE r.entity_id IN (SELECT value FROM json_each(?)) AND f.company_id=? AND f.project_id=? AND f.deleted_at IS NULL AND r.deleted_at IS NULL ORDER BY r.created_at,f.id`,
    JSON.stringify(ids),
    s.c,
    g.projectId,
  );
  return rows.flatMap((f) => {
    try {
      const file = files(g.deps).get(g.actor, f.id);
      return [
        {
          id: f.id,
          name: f.name,
          photo: f.mime.startsWith("image/"),
          takenAt: f.taken_at,
          lat: f.lat == null ? null : f.lat / 1e6,
          lng: f.lng == null ? null : f.lng / 1e6,
          url: file.previewUrl ?? file.downloadUrl,
        },
      ];
    } catch (e) {
      if ([403, 404].includes(e.status)) return [];
      throw e;
    }
  });
}
const heldBy = (g) =>
  g.s.one(billOf + " AND a.source_id=?", g.note.id) ??
  (g.note.bill_id
    ? g.s.one(
        "SELECT id,reference,state FROM ctr_bills WHERE id=?",
        g.note.bill_id,
      )
    : null);
export function statusOf(g, bill = heldBy(g)) {
  const { note: n } = g;
  if (n.state === "DRAFT") return "Draft";
  if (n.state === "CANCELLED") return "Cancelled";
  if (n.state === "APPROVED") return bill ? "On bill" : "Approved";
  if (n.answer) return n.answer === "DISPUTED" ? "Disputed" : "Acknowledged";
  return n.state === "SUBMITTED" || late(g) ? "Not acknowledged" : "Sent";
}
const upheld = (n) => (n.answer === "DISPUTED" ? "Upheld" : "Approved");
const late = (g) =>
  g.note.state === "SENT" &&
  !!g.note.answer_due_at &&
  g.note.answer_due_at <= instant(g.deps);
const sender = (g) => g.note.state === "DRAFT" && canMake(g, g.note.kind);
export function detail(g) {
  const { s, note: n, o, firm, deps: d, actor: a } = g,
    data = JSON.parse(n.detail || "{}"),
    bill = heldBy(g),
    answering = n.state === "SENT" && can(a, make, { projectId: g.projectId }),
    code = n.cost_code
      ? s.one(
          "SELECT code,name FROM fin_cost_codes WHERE company_id=? AND code=? AND deleted_at IS NULL",
          s.c,
          n.cost_code,
        )
      : null;
  const pour = data.ticketId && s.find("rmc_tickets", data.ticketId);
  const source =
    n.source_type === "NCR"
      ? s.find("qa_ncrs", n.source_id)
      : n.source_type === "SAFETY"
        ? s.find("hse_observations", n.source_id)
        : n.source_type === "HINDRANCE"
          ? s.find("site_hindrances", n.source_id)
          : null;
  return {
    id: n.id,
    version: n.version,
    reference: n.reference,
    state: n.state,
    status: statusOf(g, bill),
    projectId: g.projectId,
    kind: n.kind,
    kindLabel: kindLabel(n.kind),
    day: n.day,
    words: n.words,
    amount: n.amount_paise,
    asked: n.asked_paise,
    tax: n.state === "APPROVED" ? n.tax_paise : recoveryTax(g, n.amount_paise, n.kind),
    costCode: code ?? (n.cost_code ? { code: n.cost_code, name: "" } : null),
    wbs: n.wbs_code,
    order: o.reference,
    workOrderId: o.id,
    firm: firm.name,
    firmId: firm.id,
    working: workingText(n),
    lines: data.lines ?? [],
    log: data.evidence ?? [],
    input: data,
    photos: photosOf(g),
    source: source && {
      type: n.source_type,
      reference: source.reference,
      words: source.defect ?? source.finding ?? source.title,
      location: source.location,
    },
    pour: pour ? ticket(pour) : null,
    maker: s.person(n.created_by)?.name ?? "",
    madeAt: n.created_at,
    sent: n.sent_at && {
      by: s.person(n.sent_by)?.name ?? "",
      at: n.sent_at,
      due: n.answer_due_at,
      to: n.representative,
      mobile: n.masked_mobile,
    },
    answer: n.answer && {
      word: n.answer === "DISPUTED" ? "Disputed" : "Acknowledged",
      words: n.answer_words,
      by: n.answered_by,
      at: n.answered_at,
    },
    decision: n.decision && {
      word:
        n.decision === "UPHELD" ? upheld(n) : debitDecisions[n.decision],
      words: n.decision_words,
      by: s.person(n.decided_by)?.name ?? "",
      at: n.decided_at,
    },
    bill: bill
      ? { id: bill.id, reference: bill.reference, state: bill.state }
      : null,
    history: JSON.parse(n.history || "[]"),
    canEdit: sender(g),
    canSend: sender(g) && !!n.cost_code,
    canAnswer: answering,
    canSubmit: answering && late(g),
    protocol: instance(g) ? workflow(d).protocol(a, docKey(n.id)) : null,
  };
}
export const get = (d, r) => detail(noteScope(d, r.actor, r.params.id));
function common(g, b, day) {
  check(
    date(day) && day <= today(g.deps),
    422,
    "Check the date of the event",
  );
  check(valid(b.words) && b.words.length <= 500, 422, "Say what happened");
  const code = b.costCode || null;
  check(
    !code || costCodes(g).some((c) => c.code === code),
    422,
    "Choose the cost code it gives back to",
  );
  const list = wbsOf(g).map((w) => w.code),
    wbs = b.wbs || list[0] || null;
  check(!wbs || list.includes(wbs), 422, "Choose a WBS code of the work order");
  if (b.working?.ticketId) {
    const t = g.s.find("rmc_tickets", b.working.ticketId);
    check(
      t?.project_id === g.projectId,
      422,
      "Choose a concrete ticket of this project",
    );
  }
  return { day, words: b.words.trim(), cost_code: code, wbs_code: wbs };
}
function attach(g, id, list, key) {
  check(
    list === undefined ||
      (Array.isArray(list) && list.length <= 12 && list.every(valid)),
    422,
    "Check the photos",
  );
  for (const [i, fileId] of (list ?? []).entries())
    files(g.deps).attach(
      g.actor,
      { entityType: notes, entityId: id, fileId, kind: "PHOTO" },
      key + "-photo-" + i,
    );
}
function freeReference(g, key) {
  for (let n = 0; ; n++) {
    const reference = nextNumber(g, "SDN", key + "-" + n);
    if (
      !g.s.one(
        "SELECT 1 FROM ctr_debit_notes WHERE company_id=? AND reference=?",
        g.s.c,
        reference,
      )
    )
      return reference;
  }
}
// A new draft for the order in g, of a kind the caller has checked.
export function draft(g, b, key, reference = null) {
  const day = b.day || today(g.deps),
    fields = common(g, b, day),
    { amount, detail: working, source } = workOut(g, b.kind, b.working, day);
  if (source[1])
    check(
      !g.s.one(
        "SELECT 1 FROM ctr_debit_notes WHERE company_id=? AND source_type=? AND source_id=? AND state<>'CANCELLED' AND deleted_at IS NULL",
        g.s.c,
        ...source,
      ),
      409,
      "This record already has a debit note",
    );
  const row = {
    ...fields,
    project_id: g.projectId,
    work_order_id: g.o.id,
    reference: reference ?? freeReference(g, key),
    kind: b.kind,
    amount_paise: amount,
    asked_paise: amount,
    detail: JSON.stringify({
      ...working,
      ...(b.working?.ticketId && { ticketId: b.working.ticketId }),
    }),
    source_type: source[0],
    source_id: source[1],
    state: "DRAFT",
  };
  const id = g.s.save(notes, {
    ...row,
    history: entry({ ...g, note: null }, "Made"),
  });
  return id;
}
export function create(d, r, key) {
  const b = r.body || {},
    s = store(d, r.actor);
  check(r.actor?.userId, 401, "Sign in required");
  const o = s.one(
    "SELECT * FROM ctr_work_orders WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    s.c,
    String(b.workOrderId || ""),
    String(b.workOrderId || ""),
  );
  check(o, 422, "Choose an approved work order");
  const root = ctrScope(d, r.actor, o.project_id, make, flag),
    g = { ...root, o, firm: party(root, o.subcontractor_id) };
  check(
    ["APPROVED", "ISSUED"].includes(o.state),
    422,
    "Choose an approved work order",
  );
  check(
    canMake(g, b.kind),
    403,
    b.kind === "DELAY"
      ? "Only the Project Manager or Project Director claims delay"
      : b.kind === "WAGES_ON_BEHALF"
        ? "Only the Project Manager records wages paid on behalf"
        : "Subcontracts access denied",
  );
  check(
    b.kind !== "WAGES_ON_BEHALF" || b.fileIds?.length,
    422,
    "Add the proof of the wages paid",
  );
  const id = draft(g, b, key);
  attach(g, id, b.fileIds, key);
  return detail(noteScope(d, r.actor, id));
}
export function update(d, r, key) {
  const g = noteScope(d, r.actor, r.params.id, make),
    { note: n, s } = g,
    b = r.body || {};
  check(canMake(g, n.kind), 403, "Subcontracts access denied");
  check(
    n.state === "DRAFT" && (!b.version || b.version === n.version),
    409,
    "The debit note changed or was sent",
  );
  if (b.cancel !== undefined) {
    check(valid(b.cancel), 422, "Give a reason");
    stop(g, b.cancel.trim());
    return detail(again(g));
  }
  check(
    b.kind === undefined || b.kind === n.kind || !n.source_id,
    409,
    "This note belongs to its record",
  );
  const kind = b.kind ?? n.kind,
    old = JSON.parse(n.detail || "{}"),
    day = b.day ?? n.day;
  check(canMake(g, kind), 403, "Subcontracts access denied");
  const working = b.working ?? old;
  const fields = common(
      g,
      {
        words: b.words ?? n.words,
        costCode: b.costCode === undefined ? n.cost_code : b.costCode,
        wbs: b.wbs ?? n.wbs_code,
        working,
      },
      day,
    ),
    next = workOut(g, kind, working, day);
  check(
    !n.source_id || next.source[1] === n.source_id,
    409,
    "This note belongs to its record",
  );
  s.save(
    notes,
    {
      ...fields,
      kind,
      amount_paise: next.amount,
      asked_paise: next.amount,
      detail: JSON.stringify({
        ...next.detail,
        ...(working.ticketId && { ticketId: working.ticketId }),
      }),
      source_type: next.source[0],
      source_id: next.source[1],
      history: entry(
        g,
        "Changed",
        next.amount === n.amount_paise
          ? ""
          : amountOf(n.amount_paise) + " to " + amountOf(next.amount),
      ),
    },
    n,
  );
  attach(g, n.id, b.fileIds, key);
  return detail(again(g));
}
function stop(g, reason) {
  g.s.save(
    notes,
    {
      state: "CANCELLED",
      decision: "CANCELLED",
      decision_words: reason,
      decided_by: g.s.me,
      decided_at: instant(g.deps),
      history: entry(g, "Cancelled", reason),
    },
    g.note,
  );
  releaseSource(g, reason);
}
// The note goes to the Project Manager as soon as it is answered, or when the
// days to answer are over. It goes in the name of the person who sent it.
export function toManager(g, key) {
  const who = g.s.person(g.note.sent_by ?? g.note.created_by) ?? g.actor,
    mine = noteScope(g.deps, who, g.note.id),
    { s, note } = mine,
    flow = workflow(g.deps),
    old = instance(mine);
  s.save(notes, { state: "SUBMITTED", code_check: null }, note);
  if (old) flow.transition(who, old.id, "resubmit", {}, key);
  else
    flow.submit(
      who,
      {
        ...docKey(note.id),
        docNo: note.reference,
        amount: note.amount_paise,
        projectId: g.projectId,
      },
      key,
    );
}
export function submit(d, r, key) {
  const g = noteScope(d, r.actor, r.params.id, make);
  check(g.note.state === "SENT", 409, "Send the debit note first");
  check(late(g), 409, "The subcontractor still has time to answer");
  g.s.save(
    notes,
    { history: entry(g, "Not acknowledged") },
    g.note,
  );
  toManager(again(g), key + "-submit");
  return detail(again(g));
}
// Runs with the reminders of the server.
export function scheduledDebitNotes(deps) {
  const { db } = deps;
  for (const n of db
    .prepare(
      "SELECT id,company_id,sent_by FROM ctr_debit_notes WHERE state='SENT' AND answer_due_at<=? AND deleted_at IS NULL ORDER BY answer_due_at LIMIT 100",
    )
    .all(instant(deps))) {
    if (!isEnabled(db, flag, deps.config.mode, n.company_id)) continue;
    const who = store(deps, { companyId: n.company_id }).person(n.sent_by);
    if (!who) continue;
    try {
      atomic(db, () => {
        const g = noteScope(deps, who, n.id);
        if (!late(g)) return;
        g.s.save(notes, { history: entry(g, "Not acknowledged") }, g.note);
        toManager(again(g), "late-" + n.id + "-" + g.note.version);
      });
    } catch (error) {
      console.error("Debit note not passed on", error.message);
    }
  }
}
export const noteFiles = (d) => (a, id) => {
  const s = store(d, a),
    n = s.find(notes, id);
  if (!n) return null;
  const projectId = n.project_id,
    canView =
      can(a, view, { projectId }) &&
      isEnabled(d.db, flag, d.config.mode, s.c);
  return {
    projectId,
    canView,
    canAttach:
      canView &&
      n.state === "DRAFT" &&
      canMake({ deps: d, s, actor: a, projectId }, n.kind),
    canRemove: false,
    attachmentKinds: ["PHOTO"],
  };
};
export function noteResolver(d) {
  const context = (a, p, id) => {
    const g = noteScope(d, a, id),
      { note: n } = g,
      maker = role(g, "PD") ? "PD" : role(g, "PM") ? "PM" : null;
    check(
      g.projectId === p &&
        n.state === "SUBMITTED" &&
        (n.sent_by ?? n.created_by) === a.userId,
      403,
      "Send the debit note first",
    );
    const all = chainContext(g.s, p, type, {
      amountPaise: n.amount_paise,
      ...(maker && { makerRole: maker }),
    });
    // The Project Director decides what the Project Manager made. What the
    // Project Director made, the Project Manager decides.
    if (maker) all.limits.PD = maker === "PM" ? 0 : Number.MAX_SAFE_INTEGER;
    return all;
  };
  return {
    chain: type,
    lateHours: 24,
    submitContext: context,
    resubmitContext: (a, x) => context(a, x.project_id, x.doc_id),
    resubmitAmount: (a, x) => noteScope(d, a, x.doc_id).note.amount_paise,
    canView: (a, id, p) =>
      noteFiles(d)(a, id)?.canView === true &&
      store(d, a).find(notes, id)?.project_id === p,
    card: (x) => ({
      link: debitPath + "?id=" + x.doc_id + "&project=" + x.project_id,
    }),
    // The sender cannot take back what the subcontractor has seen.
    enrich(a, x, result) {
      result.canWithdraw = false;
    },
    beforeAction(a, x, task, action, b) {
      const g = noteScope(d, a, x.doc_id),
        { note: n } = g,
        words = typeof b.comment === "string" ? b.comment.trim() : "";
      check(
        n.state === "SUBMITTED" &&
          ["approve", "return", "reject"].includes(action),
        409,
        "Check the decision",
      );
      check(action !== "reject" || words, 422, "Give a reason");
      const at = instant(d),
        by = { decided_by: a.userId, decided_at: at };
      if (action === "reject") return;
      if (action === "return") {
        g.s.save(notes, { history: entry(g, "Sent back", words) }, n);
        return;
      }
      const amount = b.amountPaise ?? n.amount_paise;
      check(
        Number.isSafeInteger(amount) && amount > 0 && amount <= n.amount_paise,
        422,
        "Reduce to an amount above zero and below the note",
      );
      const less = amount < n.amount_paise;
      check(!less || words, 422, "Give a reason for reducing the amount");
      g.s.save(
        notes,
        {
          ...by,
          amount_paise: amount,
          // A later step that agrees keeps the reduction and its reason.
          ...(less || n.decision !== "REDUCED"
            ? {
                decision: less ? "REDUCED" : "UPHELD",
                decision_words: words || null,
              }
            : {}),
          history: entry(
            g,
            less ? "Reduced" : upheld(n),
            words,
            less ? { from: n.amount_paise, to: amount } : {},
          ),
        },
        n,
      );
      x.amount = amount;
      x.context = JSON.stringify({ ...JSON.parse(x.context), amount });
    },
    onDecision(a, x) {
      const g = noteScope(d, a, x.doc_id),
        { s, note: n } = g;
      if (x.status === "RETURNED")
        // The answer stays in the history. A changed note is sent again.
        s.save(
          notes,
          {
            state: "DRAFT",
            answer: null,
            answer_words: null,
            answered_by: null,
            answered_at: null,
            sent_at: null,
            answer_due_at: null,
            decision: null,
            decision_words: null,
            decided_by: null,
            decided_at: null,
          },
          n,
        );
      else if (x.status === "REJECTED") {
        const words = s.one(
          "SELECT comment FROM wf_tasks WHERE instance_id=? AND action='reject' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1",
          x.id,
        )?.comment;
        stop(g, words ?? "");
      } else if (x.status === "APPROVED" && n.state !== "APPROVED") {
        s.save(
          notes,
          {
            state: "APPROVED",
            approved_on: g.day,
            tax_paise: recoveryTax(g, n.amount_paise, n.kind),
          },
          n,
        );
        emit(d, a, "ctr.debitnote.approved", {
          projectId: g.projectId,
          docNo: n.reference,
          docId: n.id,
          workOrderId: n.work_order_id,
          amountPaise: n.amount_paise,
          costCode: n.cost_code,
        });
      }
    },
  };
}
