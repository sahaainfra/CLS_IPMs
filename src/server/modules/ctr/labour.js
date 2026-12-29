// The labour a subcontractor promised for a work order, and who came.
import { emit } from "../../platform/events/index.js";
import { calendarFor } from "../core/calendar.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { instant, offset, today } from "../updates/store.js";
import {
  dueDay,
  labourFlag as flag,
  labourOption,
  labourPath,
  labourRoles,
  labourView as view,
  shortfallLimit,
  wagesOption,
} from "../../../shared/labour.js";
import { application } from "./registrationFields.js";
import { days as between, role } from "./financeLedger.js";
import { chooseProject, ctrScope } from "./service.js";
import { ctrOption, settingOf } from "./values.js";
const promises = "ctr_labour_commitments",
  diary = "ctr_labour_days",
  most = 5000;
const whole = (n) => Number.isSafeInteger(n) && n >= 0 && n <= most;
const sum = (rows) => rows.reduce((n, r) => n + r.workers, 0);
export const month = (day) => day.slice(0, 7);
export const actsAs = (g, act) => role(g, ...labourRoles[act]);
export function labourScope(d, actor, wanted) {
  const { project, projects } = chooseProject(d, actor, wanted, view),
    g = ctrScope(d, actor, project, view, flag);
  return {
    ...g,
    projects,
    day: today(d),
    enabled: ctrOption(g.s, project, labourOption),
  };
}
export const switchedOn = (g) =>
  check(g.enabled, 409, "Labour and compliance is switched off");
// The subcontractors that work here: a live order, or labour on record.
export const firmsHere = (g, id = "") =>
  g.s.all(
    `SELECT f.*,c.name FROM ctr_subcontractors f JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE f.company_id=? AND f.deleted_at IS NULL AND (?='' OR f.id=?) AND (
         EXISTS(SELECT 1 FROM ctr_work_orders o WHERE o.subcontractor_id=f.id AND o.project_id=? AND o.state IN ('APPROVED','ISSUED') AND o.deleted_at IS NULL)
         OR EXISTS(SELECT 1 FROM ctr_labour_days l WHERE l.subcontractor_id=f.id AND l.project_id=? AND l.deleted_at IS NULL))
       ORDER BY c.name`,
    g.s.c,
    id,
    id,
    g.projectId,
    g.projectId,
  );
export function firmHere(g, id) {
  const [f] = valid(id) ? firmsHere(g, id) : [];
  check(f, 422, "Choose a subcontractor of this project");
  return f;
}
export const ordersOf = (g, firmId) =>
  g.s.all(
    "SELECT id,reference,starts_on,ends_on FROM ctr_work_orders WHERE company_id=? AND project_id=? AND subcontractor_id=? AND state IN ('APPROVED','ISSUED') AND deleted_at IS NULL ORDER BY reference",
    g.s.c,
    g.projectId,
    firmId,
  );
const promised = (g, firmId, from, to) =>
  g.s.all(
    `SELECT m.*,o.reference FROM ctr_labour_commitments m JOIN ctr_work_orders o ON o.id=m.work_order_id
     WHERE m.company_id=? AND m.project_id=? AND m.subcontractor_id=? AND m.from_on<=? AND m.to_on>=? AND m.deleted_at IS NULL ORDER BY m.trade,m.from_on`,
    g.s.c,
    g.projectId,
    firmId,
    to,
    from,
  );
const came = (g, firmId, from, to) =>
  g.s.all(
    "SELECT * FROM ctr_labour_days WHERE company_id=? AND project_id=? AND subcontractor_id=? AND day BETWEEN ? AND ? AND deleted_at IS NULL ORDER BY day,trade",
    g.s.c,
    g.projectId,
    firmId,
    from,
    to,
  );
// How many are missing of the promise, in basis points.
export const shortBp = (committed, actual) =>
  committed > 0 && actual < committed
    ? Math.round(((committed - actual) * 10000) / committed)
    : 0;
export const licenceFor = (g, firm) => application(g.s, firm).workers ?? null;
// Each day of the period: promised and present by trade, and the days that
// nobody wrote down.
export function labourOf(g, firm, from, to) {
  const list = promised(g, firm.id, from, to),
    present = Map.groupBy(came(g, firm.id, from, to), (r) => r.day),
    calendar = calendarFor(g.deps, g.s.c),
    limitBp = settingOf(g.s, g.projectId, shortfallLimit),
    allowed = licenceFor(g, firm),
    rows = [];
  for (let day = from; day <= to; day = offset(day, 1)) {
    const due = list.filter((m) => m.from_on <= day && m.to_on >= day),
      here = present.get(day),
      trades = [...new Set([...due, ...(here ?? [])].map((r) => r.trade))].map(
        (trade) => {
          const committed = sum(due.filter((m) => m.trade === trade)),
            actual = here ? sum(here.filter((r) => r.trade === trade)) : null;
          return {
            trade,
            committed,
            actual,
            shortfallBp: here ? shortBp(committed, actual) : null,
          };
        },
      ),
      committed = sum(due),
      actual = here ? sum(here) : null,
      shortfallBp = here ? shortBp(committed, actual) : null,
      off = !here && !calendar.isWorkingDay({ project: g.projectId }, day);
    rows.push({
      day,
      committed,
      actual,
      trades,
      shortfallBp,
      short: shortfallBp > limitBp,
      overLicence: allowed != null && actual > allowed,
      word: here
        ? shortfallBp > limitBp
          ? "Shortfall"
          : "Reported"
        : off
          ? "Day off"
          : committed
            ? "Not reported"
            : "",
    });
  }
  return { rows, limitBp, allowed };
}
function period(g, q) {
  const to = q.to ?? offset(g.day, -1),
    from = q.from ?? offset(to, -13);
  check(
    date(from) && date(to) && from <= to && between(from, to) < 62,
    422,
    "Choose two months at the most",
  );
  return { from, to };
}
const summary = (g, firm, from, to) => {
  const { rows, limitBp, allowed } = labourOf(g, firm, from, to),
    told = rows.filter((r) => r.actual != null),
    latest = told.at(-1) ?? null;
  return {
    id: firm.id,
    reference: firm.reference,
    name: firm.name,
    orders: ordersOf(g, firm.id),
    limitBp,
    licence: {
      allowed,
      over: told
        .filter((r) => r.overLicence)
        .map((r) => ({ day: r.day, actual: r.actual })),
    },
    days: rows,
    latest,
    average: told.length
      ? Math.round(told.reduce((n, r) => n + r.actual, 0) / told.length)
      : null,
    notReported: rows
      .filter((r) => r.word === "Not reported")
      .map((r) => r.day),
  };
};
const rights = (g) => ({
  diary: g.enabled && actsAs(g, "diary"),
  committed: g.enabled && actsAs(g, "committed"),
  enter: g.enabled && actsAs(g, "enter"),
  waive: g.enabled && actsAs(g, "waive"),
  wages: g.enabled && ctrOption(g.s, g.projectId, wagesOption) && role(g, "PM"),
});
export function subLabour(d, r) {
  const g = labourScope(d, r.actor, r.query.projectId),
    { from, to } = period(g, r.query),
    id = r.query.subcontractorId;
  return {
    project: g.projectId,
    projects: g.projects,
    today: g.day,
    enabled: g.enabled,
    from,
    to,
    can: rights(g),
    firms: g.enabled
      ? (id ? [firmHere(g, id)] : firmsHere(g)).map((f) =>
          summary(g, f, from, to),
        )
      : [],
  };
}
// The promise and its changes, with the days beside it.
export function subManpower(d, r) {
  const g = labourScope(d, r.actor, r.query.projectId),
    { from, to } = period(g, r.query),
    id = r.query.subcontractorId;
  const list = !g.enabled ? [] : id ? [firmHere(g, id)] : firmsHere(g);
  return {
    project: g.projectId,
    enabled: g.enabled,
    from,
    to,
    can: rights(g),
    firms: list.map((f) => ({
      id: f.id,
      name: f.name,
      orders: ordersOf(g, f.id),
      commitments: g.s
        .all(
          `SELECT m.*,o.reference FROM ctr_labour_commitments m JOIN ctr_work_orders o ON o.id=m.work_order_id
           WHERE m.company_id=? AND m.project_id=? AND m.subcontractor_id=? AND m.deleted_at IS NULL ORDER BY o.reference,m.from_on,m.trade`,
          g.s.c,
          g.projectId,
          f.id,
        )
        .map((m) => ({
          id: m.id,
          version: m.version,
          order: m.reference,
          trade: m.trade,
          workers: m.workers,
          from: m.from_on,
          to: m.to_on,
          reason: m.reason,
          history: JSON.parse(m.history),
        })),
      days: labourOf(g, f, from, to).rows.map(
        ({ day, committed, actual, trades }) => ({
          day,
          committed,
          actual,
          trades,
        }),
      ),
    })),
  };
}
function checkPromise(g, o, b, own = "") {
  check(whole(b.workers), 422, "Enter the number of workers");
  check(date(b.from) && date(b.to) && b.from <= b.to, 422, "Check the dates");
  const other = g.s.one(
    "SELECT from_on,to_on FROM ctr_labour_commitments WHERE work_order_id=? AND trade=? AND id<>? AND from_on<=? AND to_on>=? AND deleted_at IS NULL",
    o.id,
    b.trade,
    own,
    b.to,
    b.from,
  );
  check(!other, 409, "This trade already has a number for these dates");
}
export function addManpower(d, r) {
  const b = r.body || {},
    g = labourScope(d, r.actor, b.projectId);
  switchedOn(g);
  check(actsAs(g, "committed"), 403, "Subcontracts access denied");
  const { s } = g,
    o = s.one(
      "SELECT * FROM ctr_work_orders WHERE company_id=? AND project_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
      s.c,
      g.projectId,
      b.workOrderId ?? "",
      b.workOrderId ?? "",
    );
  check(o, 422, "Choose a work order");
  check(
    !["CLOSED", "CANCELLED", "REJECTED", "WITHDRAWN"].includes(o.state),
    409,
    "The work order is closed",
  );
  check(valid(b.trade), 422, "Enter the trade");
  const row = { ...b, trade: b.trade.trim() };
  checkPromise(g, o, row);
  // The first numbers come with the order. Later ones are a change.
  const first = !s.one(
    "SELECT 1 FROM ctr_labour_commitments WHERE work_order_id=? AND deleted_at IS NULL",
    o.id,
  );
  check(first || valid(b.reason), 422, "Give a reason for the change");
  s.save(promises, {
    project_id: g.projectId,
    work_order_id: o.id,
    subcontractor_id: o.subcontractor_id,
    trade: row.trade,
    workers: b.workers,
    from_on: b.from,
    to_on: b.to,
    reason: b.reason?.trim() || null,
  });
  return subManpower(d, {
    actor: r.actor,
    query: { projectId: g.projectId, subcontractorId: o.subcontractor_id },
  });
}
export function changeManpower(d, r) {
  const b = r.body || {},
    g = labourScope(d, r.actor, b.projectId);
  switchedOn(g);
  check(actsAs(g, "committed"), 403, "Subcontracts access denied");
  const { s } = g,
    old = s.find(promises, r.params.id);
  check(old?.project_id === g.projectId, 404, "Record unavailable");
  check(b.version === old.version, 409, "Record changed");
  check(valid(b.reason), 422, "Give a reason for the change");
  const next = {
    trade: old.trade,
    workers: b.workers ?? old.workers,
    from: b.from ?? old.from_on,
    to: b.to ?? old.to_on,
  };
  checkPromise(g, { id: old.work_order_id }, next, old.id);
  s.save(
    promises,
    {
      workers: next.workers,
      from_on: next.from,
      to_on: next.to,
      reason: b.reason.trim(),
      history: JSON.stringify([
        ...JSON.parse(old.history),
        {
          at: instant(d),
          by: r.actor.name,
          workers: old.workers,
          from: old.from_on,
          to: old.to_on,
          reason: b.reason.trim(),
        },
      ]),
    },
    old,
  );
  return subManpower(d, {
    actor: r.actor,
    query: { projectId: g.projectId, subcontractorId: old.subcontractor_id },
  });
}
export const percentText = (bp) => (bp / 100).toFixed(2) + " %";
// The Project Manager hears of a short day and of a day above the licence.
function tell(g, firm, row, key, on, title, detail) {
  const { s } = g,
    id = ["ctr", key, firm.id, g.projectId, row.day].join(":"),
    pm = s.role("PM", g.projectId);
  if (!on) return s.finish(id);
  const old = s.find("ui_work_items", id);
  if (old) return s.save("ui_work_items", { detail, completed_at: null }, old);
  if (pm)
    s.assign(
      id,
      pm.id,
      g.projectId,
      "ctr",
      firm.name + " · " + title,
      detail,
      offset(row.day, 1),
      labourPath + "?id=" + firm.id + "&project=" + g.projectId,
      view,
    );
}
// The site diary: the people of one subcontractor on one day, by trade.
export function recordDay(d, r) {
  const b = r.body || {},
    g = labourScope(d, r.actor, b.projectId),
    { s } = g;
  switchedOn(g);
  check(actsAs(g, "diary"), 403, "Site Engineer required");
  const firm = firmHere(g, b.subcontractorId);
  check(
    date(b.day) && b.day <= g.day && b.day >= offset(g.day, -31),
    422,
    "Choose a day of the last month",
  );
  const rows = Array.isArray(b.rows)
    ? b.rows.map((x) => ({
        trade: typeof x?.trade === "string" ? x.trade.trim() : "",
        workers: x?.workers,
      }))
    : [];
  check(
    rows.length > 0 &&
      rows.length <= 30 &&
      rows.every((x) => valid(x.trade) && whole(x.workers)) &&
      new Set(rows.map((x) => x.trade)).size === rows.length,
    422,
    "Enter the workers of each trade once",
  );
  return writeDay(d, r.actor, g, firm, b.day, rows);
}
// Writes the people of a day, however they were counted: by the Site Engineer
// here, or on the approved daily labour of Site work.
export function writeDay(d, actor, g, firm, day, rows) {
  const { s } = g,
    [before] = labourOf(g, firm, day, day).rows,
    old = s.all(
      "SELECT * FROM ctr_labour_days WHERE company_id=? AND project_id=? AND subcontractor_id=? AND day=?",
      s.c,
      g.projectId,
      firm.id,
      day,
    );
  for (const x of rows)
    s.save(
      diary,
      {
        workers: x.workers,
        deleted_at: null,
        ...(!old.some((o) => o.trade === x.trade) && {
          project_id: g.projectId,
          subcontractor_id: firm.id,
          day,
          trade: x.trade,
        }),
      },
      old.find((o) => o.trade === x.trade) ?? null,
    );
  for (const o of old)
    if (!o.deleted_at && !rows.some((x) => x.trade === o.trade))
      s.save(diary, { deleted_at: instant(d) }, o);
  const { rows: now, allowed } = labourOf(g, firm, day, day),
    [row] = now,
    order = ordersOf(g, firm.id)[0]?.reference ?? firm.reference;
  tell(
    g,
    firm,
    row,
    "labour",
    row.short,
    "Shortfall " + percentText(row.shortfallBp),
    row.actual + " of " + row.committed + " workers on site",
  );
  tell(
    g,
    firm,
    row,
    "licence",
    row.overLicence,
    "Labour licence",
    row.actual + " workers on site, licence allows " + allowed,
  );
  const newlyShort = row.short && !before.short;
  if (newlyShort)
    emit(d, actor, "ctr.labour.shortfall", {
      projectId: g.projectId,
      docNo: order,
      day: row.day,
      subcontractorId: firm.id,
      committed: row.committed,
      actual: row.actual,
      shortfallBp: row.shortfallBp,
    });
  return {
    id: firm.id,
    name: firm.name,
    order,
    ...row,
    licence: allowed,
    newlyShort,
  };
}
// The in-charge of the subcontractor gets one SMS for a short day.
export async function sendShortfall(d, req, row) {
  if (!row?.newlyShort) return;
  const { store } = await import("../updates/store.js"),
    { delivery } = await import("../iam/delivery.js"),
    s = store(d, req.actor),
    firm = s.find("ctr_subcontractors", row.id),
    { site } = application(s, firm);
  if (!site?.name || !/^\d{10}$/.test(site.mobile ?? "")) return;
  if (!d.deliver && !(d.config.relay && d.config.relayToken)) return;
  try {
    await (d.deliver || delivery({ ...d.config, mode: "production" }))({
      kind: "labour-shortfall",
      channel: "sms",
      key: "labour-" + row.id + "-" + row.day,
      reference: row.order,
      recipients: [{ name: site.name, mobile: site.mobile }],
      day: row.day,
      committed: row.committed,
      actual: row.actual,
      shortfall: percentText(row.shortfallBp),
    });
  } catch {
    // The day is saved and the Project Manager knows. A lost SMS is not worth
    // a second entry at the site.
    console.error("Shortfall message not sent", row.order, row.day);
  }
}
export const dueOn = (g, p) => {
  const next = new Date(p + "-01T00:00:00Z"),
    day = Math.min(28, Math.max(1, settingOf(g.s, g.projectId, dueDay)));
  next.setUTCMonth(next.getUTCMonth() + 1, day);
  return next.toISOString().slice(0, 10);
};
