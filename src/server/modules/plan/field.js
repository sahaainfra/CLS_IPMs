import { can } from "../../platform/authz/index.js";
import { eventTypes, on } from "../../platform/events/index.js";
import "../engg/events.js";
import { isEnabled } from "../core/flags.js";
import { financeCard } from "./revisions.js";
import { current } from "../bud/service.js";
import { gate } from "../bud/ledger.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { offset, today, store } from "../updates/store.js";
import { rows, protocol } from "./service.js";
import { board } from "./home.js";
import { setAside } from "./material.js";
import { days } from "./network.js";
import { terms, exposure } from "./milestones.js";
import { calendarFor } from "../core/calendar.js";
import { constraintStages } from "../engg/submittalPages.js";
import { holdingQueries } from "../engg/queryPages.js";

const reasons = [
  "Material",
  "Labour",
  "Plant",
  "Drawing",
  "Weather",
  "Predecessor",
  "Client",
  "Other",
];
const allowed = (g, right) =>
  can(g.actor, "plan." + right, { projectId: g.projectId });
const monday = (d) => offset(d, -((new Date(d).getUTCDay() + 6) % 7));
export function checkMaterial(g, asked) {
  // The amount asked holds the quantity set aside too.
  const { coveredPaise = 0, ...request } = setAside(g, asked);
  if (coveredPaise) {
    request.amountPaise = Math.max(0, request.amountPaise - coveredPaise);
    if (asked.fromMonth)
      request.quantityMilli -= asked.reservedMilli - request.reservedMilli;
  }
  const answer = gate(g, { ...request, stage: "PLAN" });
  const { result, reference, requestedQty, quantityLeft, checkId, blocked } =
    answer;
  return {
    check_id: checkId,
    state: blocked ? "STOPPED" : "OPEN",
    gate_detail: JSON.stringify({
      request,
      result,
      reference,
      requestedQty,
      quantityLeft,
    }),
  };
}
on("core.revision.approved", (p, actor, deps) => {
  if (
    p.entityType !== "bud.budget" ||
    !isEnabled(deps.db, "ff.plan.p1304", deps.config.mode, actor.companyId)
  )
    return;
  const g = { s: store(deps, actor), projectId: p.projectId, actor, deps };
  if (current(g)?.id !== p.recordId) return;
  for (const c of rows(g, "constraints").filter(
    (x) => x.kind === "Material" && x.state === "STOPPED",
  )) {
    const old = c.check_id && g.s.find("bud_checks", c.check_id);
    if (!old) continue;
    const request = JSON.parse(c.gate_detail || "{}").request || {
      item: old.item,
      wbsCode: old.wbs_code,
      quantityMilli: old.quantity_milli,
      amountPaise: old.amount_paise,
    };
    const next = checkMaterial(g, request);
    next.state =
      JSON.parse(next.gate_detail).result === "Within budget"
        ? "CLOSED"
        : "STOPPED";
    g.s.save("plan_constraints", next, c);
  }
});
// An approved hire order brings the machine that a plant constraint waited for.
// Defined here too, because the ledger that defines it may load later.
eventTypes.define("proc.hire_order.approved", { module: "proc" });
on("proc.hire_order.approved", (p, actor, deps) => {
  if (
    !p.constraintId ||
    !isEnabled(deps.db, "ff.plan.p1304", deps.config.mode, actor.companyId)
  )
    return;
  const s = store(deps, actor),
    c = s.find("plan_constraints", p.constraintId);
  if (c?.project_id === p.projectId && c.kind === "Plant" && c.state === "OPEN")
    s.save("plan_constraints", { state: "CLOSED" }, c);
});
// A drawing that the look-ahead waited for went to the site.
on("engg.revision.released", (p, actor, deps) => {
  if (!isEnabled(deps.db, "ff.plan.p1304", deps.config.mode, actor.companyId)) return;
  const s = store(deps, actor);
  for (const id of p.constraintIds ?? []) {
    const c = s.find("plan_constraints", id);
    if (c?.project_id === p.projectId && c.state === "OPEN")
      s.save("plan_constraints", { state: "CLOSED" }, c);
  }
});
export function constraints(g, labels) {
  const tasks = rows(g, "activities"),
    submittals = constraintStages(g);
  const saved = rows(g, "constraints").map((c) => {
    const a = tasks.find((t) => t.id === c.activity_id);
    const detail = JSON.parse(c.gate_detail || "null");
    let gateWord = null;
    if (detail) {
      const unit = detail.request.unit || a?.unit || "units",
        qty = (v) =>
          (v / 1000).toLocaleString("en-IN", {
            minimumFractionDigits: 1,
            maximumFractionDigits: 3,
          }) +
          " " +
          unit;
      gateWord =
        detail.result === "Within budget"
          ? detail.result + " · " + detail.reference
          : (c.state === "STOPPED" ? "Stopped: budget" : detail.result) +
            ", " +
            qty(
              detail.requestedQty -
                (detail.request.fromMonth ? detail.request.reservedMilli : 0),
            ) +
            " asked, " +
            qty(detail.quantityLeft - (detail.request.reservedMilli || 0)) +
            " left in " +
            (detail.reference?.split(" · ").at(-1) || "—");
    }
    return {
      ...c,
      gate_detail: undefined,
      gateWord,
      // Where the design submittal of the drawing stands, when one is followed.
      submittal:
        (c.kind === "Drawing" && c.state === "OPEN" && submittals.get(c.id)) || null,
      kind: c.kind === "Approval" ? "Client approval" : c.kind,
      label: labels[c.state],
      person: g.s.person(c.owner)?.name,
      activity: a?.title,
      code: a?.code,
    };
  });
  return [...saved, ...queryConstraints(g, labels)];
}
// The technical queries that hold work. They are read, not kept: such a line goes
// when the query is closed in Drawings, and cannot be cleared or waived here.
const queryConstraints = (g, labels) =>
  holdingQueries(g).map((q) => ({
    id: q.id,
    kind: "Technical query",
    title: [q.reference, q.question].filter(Boolean).join(" · "),
    due: q.dueOn,
    state: "OPEN",
    label: labels.OPEN,
    person: q.with ?? undefined,
    activity: q.activity ?? q.location ?? q.wbsCode ?? undefined,
    code: q.activityCode ?? undefined,
    gateWord: null,
    submittal: null,
    query: q,
  }));
function look(g, labels) {
  const info = board(g);
  if (!info) return { rows: [], weeks: [], saved: [] };
  const issues = constraints(g, labels);
  const list = info.lookahead
    .map((a) => {
      const all = issues.filter((c) => c.code === a.code);
      const open = all.filter((c) => ["OPEN", "STOPPED"].includes(c.state));
      return {
        ...a,
        week: monday(a.starts),
        constraints: all,
        label: a.ready
          ? "Ready"
          : "Not ready: " + [...new Set(open.map((c) => c.kind))].join(", "),
      };
    })
    .sort((a, b) => a.starts.localeCompare(b.starts));
  const weeks = Array.from({ length: 6 }, (_, i) =>
    offset(monday(info.meta.from), i * 7),
  );
  const window = new Set(list.map((a) => a.code));
  return {
    rows: list,
    // Queries that hold a place or a WBS code, not an activity of these weeks.
    queries: issues.filter((c) => c.query && !window.has(c.code)),
    scheduleId: info.schedule.id,
    weeks,
    make: allowed(g, "weekly_plan.edit"),
    saved: rows(g, "lookaheads").map((r) => ({
      id: r.id,
      created: r.created_at,
      week: r.start_on,
      snapshot: JSON.parse(r.snapshot),
    })),
  };
}
function weekly(g, labels) {
  const tasks = rows(g, "activities"),
    lines = rows(g, "commitments"),
    now = today(g.deps);
  return rows(g, "documents")
    .filter((d) => d.kind === "WEEKLY")
    .map((d) => {
      const payload = JSON.parse(d.payload);
      const items = lines
        .filter((l) => l.weekly_id === d.id)
        .map((l) => {
          const a = tasks.find((t) => t.id === l.activity_id);
          return {
            ...l,
            title: a.title,
            code: a.code,
            crew: a.crew || "Site team",
            percent:
              l.progress_bp == null
                ? l.done
                  ? 100
                  : null
                : l.progress_bp / 100,
            label: l.done
              ? "Done"
              : l.progress_bp
                ? "Part done"
                : l.miss
                  ? "Not done"
                  : "To record",
          };
        })
        .sort(
          (a, b) =>
            Number(b.planned_on === now) - Number(a.planned_on === now) ||
            a.crew.localeCompare(b.crew),
        );
      return {
        ...d,
        payload,
        lines: items,
        label: payload.closed ? "Closed" : labels[d.state],
        protocol: protocol(g, d),
        maker: d.created_by === g.s.me,
        ppc: Math.round(
          (100 * items.filter((x) => x.done).length) / items.length,
        ),
      };
    })
    .sort((a, b) => b.payload.week.localeCompare(a.payload.week));
}
function ppc(plans, weeks) {
  check(
    Number.isInteger(weeks) && weeks > 0 && weeks <= 52,
    422,
    "Choose 1 to 52 weeks",
  );
  return plans
    .filter((d) => d.payload.closed && d.state === "APPROVED")
    .slice(0, weeks)
    .map((d) => {
      const misses = {},
        crew = new Map();
      for (const l of d.lines) {
        if (l.miss) misses[l.miss] = (misses[l.miss] || 0) + 1;
        const c = crew.get(l.crew) || { crew: l.crew, total: 0, done: 0 };
        c.total++;
        c.done += l.done;
        crew.set(l.crew, c);
      }
      return {
        week: d.payload.week,
        total: d.lines.length,
        done: d.lines.filter((l) => l.done).length,
        ppc: d.ppc,
        misses,
        crew: [...crew.values()].map((c) => ({
          ...c,
          ppc: Math.round((100 * c.done) / c.total),
        })),
      };
    });
}
// What the company calendar says for this project: from today to the end of the next year.
function companyDays(g) {
  const day = today(g.deps),
    year = Number(day.slice(0, 4)),
    calendar = calendarFor(g.deps, g.s.c),
    at = { project: g.projectId };
  return {
    off: calendar.offDays(at, day)[0] ?? null,
    from: day,
    to: year + 1 + "-12-31",
    dates: calendar.holidays(at, day, year + 1 + "-12-31").map((h) => h.date),
  };
}
export function fieldRead(g, path, q, labels) {
  if (path === "lookahead/board") return look(g, labels);
  if (["weekly", "weekly-plans", "ppc"].includes(path)) {
    const plans = weekly(g, labels),
      stats = ppc(plans, Number(q.weeks ?? 8));
    return {
      rows: path === "ppc" ? stats : plans,
      stats,
      reasons,
      today: today(g.deps),
      record: allowed(g, "weekly_plan.record"),
      manage: allowed(g, "weekly_plan.edit"),
    };
  }
  if (path === "calendars")
    return {
      rows: rows(g, "calendars").map((c) => ({
        ...c,
        dates: JSON.parse(c.holidays),
      })),
      manage: allowed(g, "calendar.edit"),
      today: today(g.deps),
      company: companyDays(g),
    };
  if (["delays", "delay-summary", "tia"].includes(path)) {
    const info = board(g);
    const list = rows(g, "documents")
      .filter((d) => d.kind === "DELAY")
      .map((d) => ({
        ...d,
        payload: JSON.parse(d.payload),
        label: labels[d.state],
        maker: d.created_by === g.s.me,
        protocol: protocol(g, d),
        finance: financeCard(g, protocol(g, d)),
        evidence: g.s.one(
          "SELECT count(*) n FROM core_record_files WHERE company_id=? AND entity_type='plan_documents' AND entity_id=? AND deleted_at IS NULL",
          g.s.c,
          d.id,
        ).n,
      }));
    const figures = (list) => {
      const split = (key) =>
        [...new Set(list.map((r) => r.payload[key]))].map((name) => ({
          name,
          ...totals(list.filter((r) => r.payload[key] === name)),
        }));
      return {
        byCause: split("cause"),
        byParty: split("responsibility"),
        ...totals(list),
      };
    };
    const approved = list.filter((r) => r.state === "APPROVED");
    const end = g.projects.find((p) => p.code === g.projectId).end_date;
    return {
      rows: list,
      manage: allowed(g, "delay.edit"),
      ...figures(list),
      approved: figures(approved),
      leftOut: list.length - approved.length,
      ld: exposure(terms(g), days(info?.schedule.finish_date, end)),
      activities:
        path === "tia"
          ? info?.activities.map((a) => ({
              id: a.id,
              code: a.code,
              title: a.title,
            }))
          : undefined,
    };
  }
}
function totals(list) {
  return list.reduce(
    (v, r) => ({
      days: v.days + r.payload.days,
      impact: v.impact + r.payload.impactDays,
    }),
    { days: 0, impact: 0 },
  );
}
export function fieldWrite(g, path, b, svc, labels, graph) {
  const { s, projectId } = g;
  const doc = rows(g, "documents").find((d) => d.id === b.id);
  if (path === "lookahead/save" || path === "weekly/create") {
    const data = look(g, labels),
      week = data.weeks[0];
    check(week && data.rows.length, 422, "No activities in this window");
    if (path === "lookahead/save")
      return {
        id: s.save("plan_lookaheads", {
          project_id: projectId,
          schedule_id: data.scheduleId,
          start_on: week,
          snapshot: JSON.stringify(
            data.rows.map((a) => ({
              id: a.id,
              code: a.code,
              title: a.title,
              crew: a.crew,
              week: a.week,
              label: a.label,
            })),
          ),
        }),
      };
    check(
      !rows(g, "documents").some(
        (d) => d.kind === "WEEKLY" && JSON.parse(d.payload).week === week,
      ),
      409,
      "Weekly plan already exists",
    );
    const ids = data.rows
      .filter((a) => a.ready && a.week === week)
      .map((a) => a.id);
    check(ids.length, 422, "No ready activities");
    const id = svc.create("WEEKLY", "Weekly plan week of " + week, {
      week,
      owner: g.actor.name,
      closed: false,
      recordedTo: offset(week, -1),
    });
    svc.weekly(id, ids, [], 0);
    return { id, count: ids.length };
  }
  if (["weekly/submit", "delays/submit"].includes(path)) {
    check(
      doc?.kind === (path.startsWith("weekly") ? "WEEKLY" : "DELAY") &&
        doc.version === b.version,
      409,
      "Refresh the record",
    );
    return svc.submit(doc.id);
  }
  if (path.startsWith("weekly/")) {
    check(
      doc?.kind === "WEEKLY" && doc.state === "APPROVED",
      409,
      "Choose an approved plan",
    );
    const payload = JSON.parse(doc.payload);
    check(!payload.closed, 409, "Plan closed");
    const list = rows(g, "commitments").filter((l) => l.weekly_id === doc.id);
    if (path === "weekly/close") {
      check(
        doc.version === b.version && list.every((l) => l.done || l.miss),
        409,
        "Record each task and refresh before closing",
      );
      payload.closed = true;
    } else {
      check(
        Array.isArray(b.tasks) &&
          b.tasks.length &&
          b.tasks.length <= list.length &&
          new Set(b.tasks.map((r) => r?.id)).size === b.tasks.length &&
          date(b.day) &&
          b.day >= payload.week &&
          b.day <= offset(payload.week, 6),
        422,
        "Check tasks and date within this week",
      );
      for (const r of b.tasks) {
        const line = list.find((l) => l.id === r?.id);
        check(
          line && line.version === r.version,
          409,
          "Task changed. Refresh before recording",
        );
        check(
          Number.isInteger(r.percent) &&
            r.percent >= 0 &&
            r.percent <= 100 &&
            (r.percent === 100 || reasons.includes(r.reason)),
          422,
          "Check progress and reason",
        );
        s.save(
          "plan_commitments",
          {
            done: +(r.percent === 100),
            progress_bp: 100 * r.percent,
            miss: r.percent === 100 ? null : r.reason,
            recorded_on: b.day,
          },
          line,
        );
      }
      if (b.day > payload.recordedTo) payload.recordedTo = b.day;
    }
    return {
      id: s.save("plan_documents", { payload: JSON.stringify(payload) }, doc),
    };
  }
  if (path === "calendars") {
    check(
      valid(b.name) &&
        Array.isArray(b.dates) &&
        b.dates.length <= 366 &&
        b.dates.every(date) &&
        Number.isInteger(b.off) &&
        b.off >= 0 &&
        b.off < 7,
      422,
      "Check calendar, holidays and rest day",
    );
    const calendars = rows(g, "calendars"),
      old = calendars.find((c) => c.id === b.id);
    check(
      !b.id || (old?.version === b.version && !!old),
      409,
      "Calendar changed",
    );
    check(
      !calendars.some((c) => c.name === b.name && c.id !== b.id),
      422,
      "Name already in use",
    );
    return {
      id: s.save(
        "plan_calendars",
        {
          project_id: projectId,
          name: b.name,
          holidays: JSON.stringify([...new Set(b.dates)]),
          off_day: b.off,
        },
        old,
      ),
    };
  }
  if (path === "delays") {
    check(
      valid(b.title) &&
        date(b.from) &&
        date(b.to) &&
        b.to >= b.from &&
        valid(b.cause) &&
        ["Client", "Neutral", "Ours"].includes(b.responsibility) &&
        Number.isInteger(b.impactDays) &&
        b.impactDays >= 0 &&
        b.impactDays <= days(b.to, b.from) + 1,
      422,
      "Check dates, cause, responsibility and impact",
    );
    const schedule = board(g)?.schedule.id;
    check(schedule, 409, "Approved schedule required");
    const payload = {
      schedule,
      days: days(b.to, b.from) + 1,
      from: b.from,
      to: b.to,
      cause: b.cause,
      responsibility: b.responsibility,
      impactDays: b.impactDays,
    };
    if (!b.id) return { id: svc.create("DELAY", b.title, payload) };
    check(
      doc?.kind === "DELAY" &&
        doc.created_by === s.me &&
        doc.version === b.version &&
        ["DRAFT", "RETURNED"].includes(doc.state),
      409,
      "Choose your editable delay",
    );
    // A saved analysis belongs to the dates and impact it was made for.
    const old = JSON.parse(doc.payload);
    // The hindrance of the site that the draft was made from stays behind it.
    if (old.hindrance) payload.hindrance = old.hindrance;
    if (
      old.analysis &&
      ["schedule", "from", "to", "impactDays"].every(
        (k) => old[k] === payload[k],
      )
    )
      payload.analysis = old.analysis;
    return {
      id: s.save(
        "plan_documents",
        { title: b.title, payload: JSON.stringify(payload) },
        doc,
      ),
    };
  }
  if (["tia/preview", "tia/save"].includes(path)) {
    const schedule = board(g)?.schedule;
    check(
      schedule &&
        doc?.kind === "DELAY" &&
        Array.isArray(b.fragnet) &&
        b.fragnet.length &&
        b.fragnet.length <= 50 &&
        b.fragnet.every(
          (r) =>
            valid(r?.title) &&
            Number.isInteger(r.days) &&
            r.days > 0 &&
            r.days <= 3650,
        ),
      422,
      "Choose a delay and fragnet activities",
    );
    const n = graph(g, schedule),
      start = n.activities.find((t) => t.id === b.activityId);
    check(start, 422, "Choose the affected activity");
    const impact = b.fragnet.reduce((v, r) => v + r.days, 0);
    const finish = new Map([[start.code, offset(start.finish, impact)]]);
    const successors = n.activities
      .filter((t) => t !== start)
      .sort((a, b) => a.starts.localeCompare(b.starts));
    for (const t of successors) {
      const shift = Math.max(
        0,
        ...t.predecessors
          .filter((k) => finish.has(k))
          .map((k) => days(finish.get(k), t.starts) + 1),
      );
      if (shift > 0) finish.set(t.code, offset(t.finish, shift));
    }
    const after = [n.finish, ...finish.values()].sort().at(-1);
    const result = {
      before: n.finish,
      after,
      impact: days(after, n.finish),
      affected: finish.size,
    };
    if (path === "tia/preview") return result;
    const payload = JSON.parse(doc.payload);
    check(doc.version === b.version, 409, "Refresh the record");
    // The approvers read the delay as it was sent, and an approved analysis is
    // in the client papers.
    check(
      ["DRAFT", "RETURNED"].includes(doc.state) ||
        (doc.state === "APPROVED" && !payload.analysis),
      409,
      "The analysis of this delay can no longer change",
    );
    payload.analysis = {
      ...result,
      schedule: schedule.id,
      activity: start.code,
      fragnet: b.fragnet.map((r) => ({ title: r.title, days: r.days })),
      on: today(g.deps),
      by: s.me,
    };
    s.save("plan_documents", { payload: JSON.stringify(payload) }, doc);
    return { id: doc.id, ...result };
  }
}
