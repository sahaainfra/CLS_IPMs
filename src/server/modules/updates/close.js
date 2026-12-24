import {beforeClose} from "../ops/companyBackups.js";
import { createHash } from "node:crypto";
import { check, valid } from "../eng/validators.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { periodState } from "../hr/periods.js";
import { date } from "../hr/validators.js";
import { store, today, offset, instant, atomic } from "./store.js";
import { workspace } from "../ui/navigation.js";
import { emit, defineEvent } from "../../platform/events/index.js";
import { todayIST } from "../../../shared/today.js";
import { calendarFor, registerCalendarFeed } from "../core/calendar.js";
import { isEnabled } from "../core/flags.js";
defineEvent("mis.close.intimation", {
  module: "mis",
  fields: ["id", "projectId", "recipient"],
});
const items = new Map();
export function registerCloseItem(r) {
  check(
    [r.department, r.module, r.code, r.ownerDesignation, r.title].every(
      valid,
    ) &&
      typeof r.check === "function" &&
      !items.has(r.code),
  );
  items.set(r.code, r);
  return () => items.delete(r.code);
}
registerCloseItem({
  department: "HR and Payroll",
  module: "hr",
  code: "hr",
  title: "Attendance, leave and overtime",
  ownerDesignation: "HRMGR",
  perProject: true,
  check(period, p, { db, c }) {
    const lines = [];
    if (!periodState(db, [c, p], period).locked)
      lines.push("Attendance not locked");
    const n = db
      .prepare(
        "SELECT COUNT(*) n FROM hr_requests r LEFT JOIN wf_instances w ON w.company_id=r.company_id AND w.doc_id=r.id WHERE r.company_id=? AND r.project_id=? AND r.start_on<=? AND r.end_on>=? AND r.kind IN ('leave','overtime') AND r.deleted_at IS NULL AND (w.id IS NULL OR w.status IN ('SUBMITTED','RETURNED'))",
      )
      .get(c, p, period + "-31", period + "-01").n;
    if (n) lines.push(n + " leave or overtime requests open");
    return {
      lines,
      marks: db
        .prepare(
          "SELECT count(*) n FROM hr_attendance WHERE company_id=? AND project_id=? AND work_day LIKE ? AND present=1 AND deleted_at IS NULL",
        )
        .get(c, p, period + "%").n,
    };
  },
});
registerCloseItem({
  department: "HR and Payroll",
  module: "pay",
  code: "pay",
  title: "Payroll and statutory dues",
  ownerDesignation: "HRMGR",
  perProject: true,
  check(period, p, { db, c }) {
    const row = db
      .prepare(
        "SELECT * FROM pay_periods WHERE company_id=? AND project_id=? AND period_month=? AND deleted_at IS NULL",
      )
      .get(c, p, period);
    const lines = [];
    if (
      !row ||
      !db
        .prepare(
          "SELECT 1 FROM pay_items i JOIN wf_instances w ON w.company_id=i.company_id AND w.doc_id=i.id WHERE i.period_id=? AND w.doc_type='HR_PAYROLL' AND w.status='APPROVED' AND i.deleted_at IS NULL",
        )
        .get(row.id)
    )
      lines.push("Payroll not approved");
    if (
      row?.statutory_paise == null ||
      db
        .prepare(
          "SELECT 1 FROM pay_items WHERE period_id=? AND kind='statutory' AND state='calculate'",
        )
        .get(row.id)
    )
      lines.push("Statutory calculation pending");
    return {
      lines,
      payrollPaise: row?.payroll_paise,
      statutoryPaise: row?.statutory_paise,
    };
  },
});
const hash = (s) => createHash("sha256").update(s).digest("hex");
export const previous = (day) =>
  offset(day.slice(0, 7) + "-01", -1).slice(0, 7);
const next = (m) => offset(m + "-28", 4).slice(0, 7);
export function calendar(deps, a, period) {
  check(date(period + "-01"), 422, "Invalid period");
  const { one, all, c } = store(deps, a),
    days = calendarFor(deps, c),
    settings = {};
  for (const r of all("SELECT * FROM mis_defaults"))
    settings[r.code.slice(10)] =
      one(
        "SELECT setting_value FROM core_parameters WHERE company_id=? AND code=? AND state='Live' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1",
        c,
        r.code,
      )?.setting_value ?? r.setting;
  function adjust(n) {
    let day = next(period) + "-" + String(n).padStart(2, "0");
    check(date(day));
    while (!days.isWorkingDay({ office: true }, day))
      day = offset(day, settings.holiday_rule === "next" ? 1 : -1);
    return day;
  }
  return {
    settings,
    dept_due: adjust(settings.dept_day),
    final_due: adjust(settings.final_day),
  };
}
// The monthly close dates, for people who take part in the close.
registerCalendarFeed("mis", ({ deps, actor, from, to }) => {
  if (
    !can(actor, "core.misclose.view") ||
    !isEnabled(deps.db, "ff.core.p0104", deps.config.mode, actor.companyId)
  )
    return [];
  const project = actor.roles.find((r) => r.projectId)?.projectId,
    rows = [];
  // A close falls in the month after its period.
  for (let period = previous(from); period < to.slice(0, 7); period = next(period)) {
    const { dept_due, final_due } = calendar(deps, actor, period);
    for (const [date, title] of [
      [dept_due, "Department close"],
      [final_due, "MIS close"],
    ])
      if (date >= from && date <= to)
        rows.push({
          id: period + ":" + title,
          date,
          kind: "CLOSE",
          title,
          detail: period,
          project,
          link: "/mis-close",
        });
  }
  return rows;
});
function figures(deps, c, r) {
  const result =
    items.get(r.code)?.check(r.period, r.project_id, { db: deps.db, c }) ??
    JSON.parse(r.checks);
  if (Array.isArray(result)) return { lines: result };
  if (typeof result === "number")
    return { lines: result ? [result + " open"] : [] };
  check(Array.isArray(result?.lines));
  return result;
}
function freeze(s, r, stage, checks) {
  s.save("mis_snapshots", {
    item_id: r.id,
    stage,
    figures: checks,
    hash: hash(checks),
  });
  s.finish("close:" + r.id);
}
export function runClose(deps, a, period = previous(today(deps))) {
  const s = store(deps, a),
    { one, all, c, save, manager, role, option, assign } = s,
    day = today(deps),
    dayNo = +day.slice(-2);
  check(
    period <= previous(day) && date(period + "-01"),
    422,
    "Month still open",
  );
  // The month closes only after its backup has ended.
  const ready = !(option("mis.opt.auto_close") && day>calendar(deps,a,period).final_due && !one("SELECT 1 FROM mis_periods WHERE company_id=? AND period=? AND state='CLOSED'",c,period)) || beforeClose(deps,a,period);
  return atomic(deps.db, () => {
    const { settings, dept_due, final_due } = calendar(deps, a, period);
    let month = one(
      "SELECT * FROM mis_periods WHERE company_id=? AND period=?",
      c,
      period,
    );
    if (month?.state === "CLOSED") return month;
    const closed = ready && day > final_due && option("mis.opt.auto_close");
    const state = closed
      ? "CLOSED"
      : day > dept_due
        ? "CLOSING"
        : day === dept_due
          ? "DEPARTMENTS_DUE"
          : "OPEN";
    if (
      !month ||
      month.state !== state ||
      month.dept_due !== dept_due ||
      month.final_due !== final_due
    ) {
      const id = save(
        "mis_periods",
        { period, dept_due, final_due, state },
        month,
      );
      month = s.find("mis_periods", id);
    }
    const projects = all(
      "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      c,
    );
    for (const spec of items.values()) {
      if (spec.enabled && !spec.enabled(deps, c)) continue;
      for (const { code: p } of spec.perProject
        ? projects
        : projects.slice(0, 1)) {
        const old = one(
          "SELECT * FROM mis_close_items WHERE company_id=? AND period=? AND project_id=? AND code=?",
          c,
          period,
          p,
          spec.code,
        );
        if (old?.state === "Final") {
          if (closed) freeze(s, old, "closed", old.checks);
          continue;
        }
        const owner =
          role(spec.ownerDesignation, p)?.id ??
          one(
            "SELECT u.id FROM iam_users u JOIN iam_assignments x ON u.id=x.user_id AND u.company_id=x.company_id WHERE u.company_id=? AND u.designation=? AND (x.project_id=? OR x.project_id IS NULL) AND u.deleted_at IS NULL AND x.deleted_at IS NULL",
            c,
            spec.ownerDesignation,
            p,
          )?.id ??
          (deps.config.demo && spec.demoOwner ? role(spec.demoOwner, p)?.id : undefined);
        const superior = owner && manager(owner, p);
        const data = figures(deps, c, {
            period,
            project_id: p,
            code: spec.code,
          }),
          checks = JSON.stringify(data);
        const status = closed
          ? "Closed not final"
          : day > dept_due
            ? "Late"
            : data.lines.length
              ? "Pending"
              : "Ready";
        const fields = {
          period,
          department: spec.department,
          module: spec.module,
          title: spec.title,
          code: spec.code,
          project_id: p,
          owner: owner ?? null,
          superior: superior ?? null,
          checks,
          state: status,
        };
        const id =
          old &&
          old.state === status &&
          old.checks === checks &&
          old.owner === fields.owner &&
          old.superior === fields.superior
            ? old.id
            : save("mis_close_items", fields, old);
        const link = "/mis-close?project=" + p + "&id=" + id + "&q=" + period;
        if (owner && !closed)
          assign(
            "close:" + id,
            owner,
            p,
            "mis",
            spec.title + " · " + period,
            "Month close · " + period,
            dept_due,
            link,
          );
        function notify(recipient, stage) {
          if (
            !recipient ||
            one(
              "SELECT 1 FROM mis_escalations WHERE company_id=? AND item_id=? AND recipient=? AND stage=?",
              c,
              id,
              recipient,
              stage,
            )
          )
            return;
          const alert = save("mis_escalations", {
            item_id: id,
            recipient,
            stage,
            delivery: "Bell · email and chat queued",
          });
          assign(
            "notice:" + alert,
            recipient,
            p,
            "mis",
            spec.department +
              " · " +
              stage +
              (day > dept_due
                ? " · " +
                  Math.ceil(
                    (Date.parse(day) - Date.parse(dept_due)) / 86400000,
                  ) +
                  " d late"
                : ""),
            p + " · " + period,
            dept_due,
            link,
          );
          emit(deps, a, "mis.close.intimation", {
            id: alert,
            projectId: p,
            recipient,
            stage,
            channels: ["mail", "chat"],
          });
        }
        if (option("mis.opt.escalation")) {
          if (
            settings.reminders.split(",").map(Number).includes(dayNo) &&
            day <= dept_due
          )
            notify(owner, "Reminder " + dayNo);
          if (day > dept_due) {
            const direct = role("DIR", p)?.id;
            notify(owner, "Late");
            notify(superior, "Superior");
            for (const who of [owner, superior])
              if (who)
                notify(
                  one(
                    "SELECT substitute FROM hr_covers WHERE company_id=? AND person=? AND project_id=? AND state='Approved' AND ? BETWEEN start_on AND end_on",
                    c,
                    who,
                    p,
                    day,
                  )?.substitute,
                  "Cover",
                );
            if (dayNo >= +settings.escalate_day || closed) {
              notify(
                (superior && manager(superior, p)) || direct,
                "Next level",
              );
              notify(role("PD", p)?.id, "Project Director");
            }
            if (dayNo >= +settings.director_day || closed)
              notify(direct, "Director");
          }
        }
        if (closed) freeze(s, { id }, "closed", checks);
      }
    }
    return month;
  });
}
export function board(deps, a, q = {}, history = false) {
  const result = readBoard(deps,a,q,history);
  if (history) return result;
  const hidden = new Set();
  for (const row of result.rows) {
    if (row.module !== "pay" || can(a,"pay.salary.view",{projectId:row.project_id})) continue;
    hidden.add(row.id);
    row.checks = {lines:row.checks.lines};
    delete row.hash;
  }
  result.adjustments = result.adjustments.filter(r=>!hidden.has(r.item_id));
  return result;
}
// Finalisation compares the complete original snapshot, never a display projection.
function readBoard(deps, a, q, history = false) {
  const s = store(deps, a),
    { one, all, c, person, me } = s,
    day = today(deps),
    period = q.period || previous(day);
  const projects = workspace(deps, a, q.projectId || "all").scope;
  check(
    projects.length &&
      projects.every((p) =>
        can(a, "core.misclose.view", { projectId: p.code }),
      ),
    403,
    "Close board access denied",
  );
  check(
    period === previous(day) ||
      one(
        "SELECT 1 FROM mis_periods WHERE company_id=? AND period=?",
        c,
        period,
      ),
    404,
    "No close record for this month",
  );
  const current = runClose(deps, a, period);
  const visible = (r) => projects.some((p) => r.project_id === p.code);
  const list = all(
    "SELECT * FROM mis_close_items WHERE company_id=? AND period=? ORDER BY department,project_id,code",
    c,
    period,
  ).filter(visible);
  const past = all(
    "SELECT i.period,i.department,i.project_id,i.state,p.dept_due,s.created_at FROM mis_close_items i JOIN mis_periods p ON i.company_id=p.company_id AND i.period=p.period LEFT JOIN mis_snapshots s ON s.item_id=i.id AND s.stage='final' WHERE i.company_id=? AND i.period<=? AND i.period>strftime('%Y-%m',date(?,'-12 months')) ORDER BY i.period DESC",
    c,
    period,
    period + "-01",
  )
    .filter(visible)
    .map((r) => ({
      ...r,
      onTime: !!r.created_at && todayIST(r.created_at) <= r.dept_due,
    }));
  if (history) return past;
  const rows = list.map((r) => {
    const alerts = all(
      "SELECT id,recipient,stage,created_at,read_at FROM mis_escalations WHERE company_id=? AND item_id=?",
      c,
      r.id,
    ).map((v) => ({ ...v, name: person(v.recipient)?.name }));
    const snap = one(
      "SELECT hash,figures FROM mis_snapshots WHERE company_id=? AND item_id=? ORDER BY created_at DESC LIMIT 1",
      c,
      r.id,
    );
    return {
      ...r,
      checks: JSON.parse(snap?.figures ?? r.checks),
      hash: snap?.hash,
      changed:
        !!snap && snap.hash !== hash(JSON.stringify(figures(deps, c, r))),
      ownerName: person(r.owner)?.name,
      superiorName: person(r.superior)?.name,
      alerts,
      daysLate: ["Late", "Closed not final"].includes(r.state)
        ? Math.max(
            0,
            (Date.parse(day) - Date.parse(current.dept_due)) / 86400000,
          )
        : 0,
    };
  });
  const adjustments = all(
    "SELECT * FROM mis_adjustments WHERE company_id=? AND period=? AND state='APPROVED'",
    c,
    period,
  ).filter((r) => visible(s.find("mis_close_items", r.item_id)));
  return {
    day,
    lastPeriod: previous(day),
    me,
    month: current,
    rows,
    past,
    adjustments,
    settings: calendar(deps, a, period).settings,
  };
}
export function closeAct(deps, a, b, id, op, key) {
  const s = store(deps, a),
    { all, one, save, find, c, me } = s;
  if (op === "read") {
    const r = find("mis_escalations", id);
    check(r?.recipient === me, 403, "Recipient only");
    if (!r.read_at) {
      save("mis_escalations", { read_at: instant(deps) }, r);
      s.finish("notice:" + id);
    }
    return { id };
  }
  const item = find("mis_close_items", id);
  check(item, 404, "Item unavailable");
  const { period, project_id: projectId, department } = item;
  const { month, rows } = readBoard(deps, a, { period, projectId });
  let docId, docType;
  if (op === "adjust") {
    check(
      month.state === "CLOSED" &&
        valid(b.reason) &&
        valid(b.record) &&
        valid(b.old) &&
        valid(b.new) &&
        b.old !== b.new,
    );
    check(
      !one(
        "SELECT 1 FROM mis_periods WHERE company_id=? AND period=? AND state='CLOSED'",
        c,
        next(period),
      ),
      409,
      "Adjustment period locked",
    );
    docType = "MIS_ADJUSTMENT";
    docId = save("mis_adjustments", {
      item_id: id,
      period: next(period),
      reason: b.reason,
      record: b.record,
      old_figures: b.old,
      new_figures: b.new,
      state: "SUBMITTED",
    });
  } else {
    check(month.state !== "CLOSED", 409, "Month closed");
    const group = rows.filter((r) => r.department === department);
    check(
      !group.some((r) => r.state === "Final") &&
        !one(
          "SELECT 1 FROM mis_submissions s JOIN wf_instances w ON w.doc_id=s.id AND w.company_id=s.company_id WHERE s.company_id=? AND s.department=? AND s.project_id=? AND s.period=? AND w.status IN ('SUBMITTED','RETURNED')",
          c,
          department,
          projectId,
          period,
        ),
      409,
      "Already submitted",
    );
    check(
      !group.some(r => items.get(r.code)?.requiresComplete && r.checks.lines.length),
      422,
      "Complete the missing reconciliation before finalising",
    );
    const missing = group.flatMap((r) =>
      r.checks.lines.filter((line, i) => !valid(b.reasons?.[r.id + ":" + i])),
    );
    check(!missing.length, 422, "Reasons required — " + missing.join(", "));
    docType = "MIS_DEPT_CLOSE";
    docId = save("mis_submissions", {
      period,
      department,
      project_id: projectId,
      reasons: JSON.stringify(b.reasons ?? {}),
      figures: JSON.stringify(group.map((r) => [r.id, r.checks])),
    });
  }
  return workflow(deps).submit(
    a,
    {
      docType,
      docId,
      docNo: department + " · " + period,
      projectId,
      amount: 0,
      company: !items.get(item.code)?.perProject,
    },
    key,
  );
}
export function closeResolver(deps, adjust = false) {
  const table = adjust ? "mis_adjustments" : "mis_submissions";
  return {
    chain: (i) => (i.company ? "MIS_COMPANY" : "MIS_PROJECT"),
    canView: (a, id, p) =>
      can(a, "core.misclose.view", { projectId: p }) &&
      !!store(deps, a).find(table, id),
    details: (d) =>
      store(deps, { companyId: d.company_id }).find(table, d.doc_id),
    onDecision(a, d) {
      const s = store(deps, a),
        r = s.find(table, d.doc_id);
      if (adjust) {
        check(
          !s.one(
            "SELECT 1 FROM mis_periods WHERE company_id=? AND period=? AND state='CLOSED'",
            s.c,
            r.period,
          ),
          409,
          "Adjustment period locked",
        );
        s.save(table, { state: d.status }, r);
        return;
      }
      if (d.status !== "APPROVED") return;
      const month = runClose(deps, a, r.period);
      check(month.state !== "CLOSED", 409, "Month closed");
      for (const [id, data] of JSON.parse(r.figures)) {
        const item = s.find("mis_close_items", id);
        check(
          item.checks === JSON.stringify(data),
          409,
          "Figures changed during review",
        );
        s.save("mis_close_items", { state: "Final" }, item);
        freeze(s, item, "final", item.checks);
      }
    },
  };
}
