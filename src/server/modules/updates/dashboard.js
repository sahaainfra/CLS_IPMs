import {monthlyWarning} from "../ops/backups.js";
import {projectWarnings} from "../ops/projectBackups.js";
import { isEnabled } from "../core/flags.js";
import { store, today, offset, instant } from "./store.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { previous } from "./close.js";
import { approvedEntries } from "../hr/periods.js";
import { staffLink } from "./cover.js";
const formulas = {
  staffAndWorkers: [
    "Staff and workers posted to the selected projects",
    "/hr/workforce",
  ],
  presentToday: [
    "People marked present in the latest attendance register",
    "/att/today",
    "Present",
  ],
  withoutDesignation: [
    "Staff without an assigned designation",
    "/hr/employees",
    "Without designation",
  ],
  missingProofs: [
    "Workers without an ID proof",
    "/labour/workers",
    "Missing ID",
  ],
  users: ["User accounts in the selected projects", "/admin/users"],
  unused: ["Accounts with no recent sign-in", "/admin/users", "Unused"],
  accessRequests: [
    "Open requests for a change of access",
    "/admin/assignments",
  ],
  twoStepPercent: [
    "Accounts with two-step verification divided by accounts in scope",
    "/admin/users",
  ],
  series: ["Number series in the selected projects", "/admin/numbering"],
  fy: [
    "Active financial year of the selected projects",
    "/admin/financial-years",
  ],
  holidays: ["Dates in the company holiday calendar", "/calendar"],
  checks: ["Company setup checks requiring attention", "/admin/parameters"],
};
export function turnaround(deps, a, projects, module) {
  const { all, c } = store(deps, a),
    flow = workflow(deps),
    rows = [];
  for (const d of all(
    "SELECT * FROM wf_instances WHERE company_id=? AND deleted_at IS NULL",
    c,
  )) {
    const code = d.doc_type.split("_")[0].toLowerCase();
    if (!projects.includes(d.project_id) || (module && code !== module))
      continue;
    try {
      flow.describe(a, d.id);
    } catch (e) {
      if ([403, 404].includes(e.status)) continue;
      throw e;
    }
    for (const t of all(
      "SELECT * FROM wf_tasks WHERE instance_id=? AND seq>0 AND deleted_at IS NULL",
      d.id,
    )) {
      const queries = all("SELECT * FROM wf_queries WHERE task_id=?", t.id),
        until = t.action ? t.updated_at : instant(deps);
      const ms =
        Date.parse(until) -
        Date.parse(t.created_at) -
        queries.reduce(
          (n, q) =>
            n + Date.parse(q.answered_at || until) - Date.parse(q.created_at),
          0,
        );
      rows.push({
        project: d.project_id,
        module: code,
        number: d.doc_no,
        role: t.role,
        cycle: t.cycle,
        approver: t.action ? t.updated_by : null,
        action: t.action,
        minutes: Math.max(0, Math.round(ms / 60000)),
        queries: queries.length,
        returns: Number(t.action === "return"),
      });
    }
  }
  return rows;
}
function hrSummary(deps, a, p, day) {
  const { all, one, c } = store(deps, a),
    month = day.slice(0, 7);
  const count = (sql, ...v) =>
    one("SELECT count(*) n FROM " + sql, c, p, ...v).n;
  const leave = approvedEntries(deps.db, [c, p], day, day).filter(
    (r) => r.kind === "leave",
  );
  const covered = leave.filter((r) =>
    one(
      "SELECT 1 FROM hr_covers WHERE company_id=? AND project_id=? AND person=? AND state='Approved' AND ? BETWEEN start_on AND end_on",
      c,
      p,
      staffLink(deps, a, p, r.person) ?? "",
      day,
    ),
  ).length;
  const payroll =
    can(a, "pay.payroll.view", { projectId: p }) &&
    one(
      "SELECT statutory_paise,statutory_due,attendance_gaps FROM pay_periods WHERE company_id=? AND project_id=? AND period_month=?",
      c,
      p,
      month,
    );
  const result = {
    project: p,
    sites: all(
      "SELECT name FROM proj_sites WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
      c,
      p,
    ).map((r) => r.name),
    groups: all(
      "SELECT h.kind,count(*) headcount,sum(COALESCE(t.present,0)) present FROM hr_people h LEFT JOIN hr_attendance t ON h.company_id=t.company_id AND h.project_id=t.project_id AND h.code=t.person_code AND t.work_day=? AND t.deleted_at IS NULL WHERE h.company_id=? AND h.project_id=? AND h.deleted_at IS NULL GROUP BY h.kind",
      day,
      c,
      p,
    ).filter(
      (r) => r.kind === "Staff" || can(a, "hr.worker.view", { projectId: p }),
    ),
    leave: leave.length,
    covered,
    gaps: leave.length - covered,
    joiners: count(
      "hr_people h JOIN hr_employee_profiles x ON h.id=x.id WHERE h.company_id=? AND h.project_id=? AND x.joined_on LIKE ?",
      month + "%",
    ),
    leavers: count(
      "hr_cases h JOIN wf_instances w ON h.id=w.doc_id WHERE h.company_id=? AND h.project_id=? AND h.kind='exit' AND w.status='APPROVED' AND event_on LIKE ?",
      month + "%",
    ),
    requisitions: all(
      "SELECT h.number,CAST(julianday(?)-julianday(h.created_at) AS INTEGER) age FROM hr_work h LEFT JOIN wf_instances w ON h.id=w.doc_id WHERE h.company_id=? AND h.project_id=? AND h.kind='hiring' AND coalesce(w.status,'DRAFT') NOT IN ('APPROVED','REJECTED','WITHDRAWN')",
      day,
      c,
      p,
    ),
    expiring: count(
      "hr_expiries WHERE company_id=? AND project_id=? AND expires_on BETWEEN ? AND ?",
      day,
      offset(day, 30),
    ),
    probation: count(
      "hr_staff_documents WHERE company_id=? AND project_id=? AND kind='probation' AND event_on<=?",
      day,
    ),
    appraisals: count(
      "hr_staff_documents WHERE company_id=? AND project_id=? AND kind='appraisal' AND event_on<=?",
      day,
    ),
    exceptions: count(
      "hr_requests WHERE company_id=? AND project_id=? AND kind='regularisation' AND start_on LIKE ?",
      month + "%",
    ),
    overtime:
      approvedEntries(deps.db, [c, p], month + "-01", day).reduce(
        (n, r) => n + (r.hoursMilli || 0),
        0,
      ) / 1000,
    overtimePlan: null,
    payroll: payroll || undefined,
  };
  // Never attribute the same attendance to every site in a multi-site project.
  result.bySite = [
    {
      site: result.sites.length === 1 ? result.sites[0] : "Unallocated",
      groups: result.groups,
    },
  ];
  return result;
}
export function standard(deps, a, home, view = "") {
  const { one, all, save, c, me, option } = store(deps, a),
    day = today(deps),
    codes = home.projects.map((p) => p.code),
    scope = codes.join(",") + ":" + view,
    mod = home.module,
    // Finance master changes are numbered and typed FMC.
    prefix = (mod === "fin" ? "FMC" : mod.toUpperCase()) + "_",
    // The bill to the client has a type of its own beside BILL_*.
    ownType = (type) => type.startsWith(prefix) || (mod === "bill" && type === "CLIENT_BILL");
  const on = (k) => option("ui.opt.dash_" + k),
    out = { language: a.language };
  const now = Date.parse(home.asOf),
    cut = new Date(now - 86400000).toISOString();
  if (on("stale")) out.refreshMinutes = deps.refreshMinutes?.[mod] ?? 15;
  if (on("snapshot") && (mod !== "pay" || codes.every(projectId => can(a,"pay.run.export",{projectId})))) out.snapshot = true;
  if (!["plan","fin","proc","inv","ctr","bill","site"].includes(mod) && on("budget")) out.budget = mod==="bud"?home.stats.map(r=>r.project+" · "+(r.cost==null?"—":"₹"+(r.cost/1e9).toFixed(2)+" Cr")).join(" / "): "Budget comes with Step 12";
  const age = { one: 0, three: 0, older: 0, late: 0, mine: 0 },
    changes = { new: 0, approved: 0, returned: 0, overdue: 0 };
  const flow = workflow(deps),
    alerts = [];
  for (const d of all(
    "SELECT * FROM wf_instances WHERE company_id=? AND doc_type LIKE ? AND deleted_at IS NULL",
    c,
    ["admin", "bill"].includes(mod) ? "%" : prefix + "%",
  ).filter(
    (r) =>
      codes.includes(r.project_id) &&
      (mod==="admin"?r.doc_type==="IT_REQUISITION"||r.doc_type.startsWith("OPS_"):ownType(r.doc_type)),
  )) {
    let detail;
    try {
      detail = flow.describe(a, d.id);
    } catch (e) {
      if ([403, 404].includes(e.status)) continue;
      throw e;
    }
    const pending = detail.waitingWith;
    if (d.status === "SUBMITTED" && pending) {
      const days = Math.floor((now - Date.parse(pending.since)) / 86400000);
      age[days <= 1 ? "one" : days <= 3 ? "three" : "older"]++;
      if (detail.canAct.length) age.mine++;
      if (pending.dueBy && pending.dueBy < home.asOf) {
        age.late++;
        if (pending.dueBy >= cut) changes.overdue++;
        alerts.push({
          title: d.doc_no + " · SLA",
          link:
            "/work/approvals?" +
            new URLSearchParams({
              project: d.project_id,
              q: d.doc_type,
              id: d.doc_id,
            }),
          red: true,
        });
      }
    }
    for (const event of all(
      "SELECT json_extract(payload,'$.action') action,json_extract(payload,'$.status') status FROM wf_outbox WHERE company_id=? AND created_at>=? AND created_at<=? AND json_extract(payload,'$.instance_id')=?",
      c,
      cut,
      home.asOf,
      d.id,
    )) {
      if (event.action === "return") changes.returned++;
      if (event.status === "APPROVED") changes.approved++;
    }
  }
  if (on("approvals")) out.approvals = age;
  if (on("changes")) {
    changes.new = all(
      "SELECT after_json FROM core_audit WHERE company_id=? AND created_at BETWEEN ? AND ? AND entity LIKE ? AND before_json='null'",
      c,
      cut,
      home.asOf,
      mod + "_%",
    ).filter((r) => {
      const x = JSON.parse(r.after_json);
      return codes.includes(x?.project_id ?? x?.projectId);
    }).length;
    out.changes = changes;
  }
  if (on("alerts")) {
    for (const r of home.work.filter((r) => r.status === "Late"))
      alerts.push({ title: r.title, link: r.link, red: true });
    for (const r of home.alerts ?? [])
      alerts.push({
        title: r.documentName || r.document || r.title || r.name,
        red: r.expires <= day,
        link: r.link || "/hr/employees",
      });
    for (const p of codes)
      if (can(a, "core.posting.view", { projectId: p }))
        for (const r of all(
          "SELECT doc_no FROM core_posting_queue WHERE company_id=? AND module=? AND project_id=? AND state='FAILED'",
          c,
          mod,
          p,
        ))
          alerts.push({
            title: r.doc_no + " · Posting failed",
            red: true,
            link: "/agentic",
          });
    out.alerts = alerts.sort((x, y) => Number(y.red) - Number(x.red));
  }
  if(["core","admin"].includes(mod)&&isEnabled(deps.db,"ff.ops.super",deps.config.mode,c)&&monthlyWarning(deps,a))out.alerts=[{title:"Monthly backup needs verification",red:true,link:can(a,"admin.super.view")?"/admin/backups":"/admin"},...out.alerts||[]];
  if(["core","admin"].includes(mod)&&can(a,"admin.super.view")){const late=projectWarnings(deps,a);if(late.length)out.alerts=[{title:"Monthly project backup missing · {projects}",values:{projects:late.map(m=>m.code).join(", ")},red:true,link:"/admin/backups?project=all&tab=project"},...out.alerts||[]];}
  if (on("compare")) {
    const old = one(
      "SELECT tiles FROM ui_home_samples WHERE company_id=? AND reader=? AND module=? AND scope=? AND day LIKE ? ORDER BY day DESC LIMIT 1",
      c,
      me,
      mod,
      scope,
      previous(day) + "%",
    );
    const values = JSON.parse(old?.tiles || "{}");
    for (const tile of home.tiles)
      if (
        typeof tile.value === "number" &&
        typeof values[tile.key] === "number"
      ) {
        const change = tile.value - values[tile.key];
        tile.compare = {
          previous: values[tile.key],
          change,
          word: change > 0 ? "Up" : change < 0 ? "Down" : "Same",
        };
      }
    const tiles = JSON.stringify(
      Object.fromEntries(home.tiles.map((t) => [t.key, t.value])),
    );
    const sample = one(
      "SELECT * FROM ui_home_samples WHERE company_id=? AND reader=? AND module=? AND scope=? AND day=?",
      c,
      me,
      mod,
      scope,
      day,
    );
    if (sample?.tiles !== tiles)
      save(
        "ui_home_samples",
        { reader: me, module: mod, scope, day, tiles },
        sample,
        undefined,
        false,
      );
  }
  if (on("explain"))
    for (const tile of home.tiles) {
      const [formula, path, q] = formulas[tile.key] || [
        tile.formula || tile.key,
        tile.link,
      ];
      tile.formula = formula;
      tile.filter = { path, q, projects: codes };
    }
  const close = closeSummary(deps, a, codes, mod);
  if (close) out.close = close;
  if (mod === "hr" && option("hr.opt.dashboard"))
    out.hr = codes.map((p) => hrSummary(deps, a, p, day));
  return out;
}

export function closeSummary(deps, a, codes, mod) {
  const { one, all, c, me, option } = store(deps, a);
  const day = today(deps);
  const out = {};
  // Module readers can see the status of their own projects, without board access.
  const dedicated = ["plant", "rmc", "proj","bud","proc","ctr","inv","bill","site"].includes(mod);
  const permission = mod==="site"?"site.workhome.view":mod==="bill"?"bill.home.view":mod==="inv"?"inv.home.view":mod==="proc"?"proc.home.view":mod==="ctr"?"ctr.subhome.view":mod==="bud"?"bud.budget.view":mod === "proj" ? "proj.project.view" : dedicated ? mod + ".register.view" : "core.misclose.view";
  if (
    option("ui.opt.dash_close") &&
    isEnabled(deps.db, "ff.core.p0104", deps.config.mode, c) &&
    can(a, permission)
  ) {
    const month = one(
      "SELECT * FROM mis_periods WHERE company_id=? ORDER BY period DESC LIMIT 1",
      c,
    );
    if (month) {
      const rows = all(
        "SELECT * FROM mis_close_items WHERE company_id=? AND period=?",
        c,
        month.period,
      ).filter(
        (r) =>
          codes.includes(r.project_id) &&
          (!dedicated || r.module === mod) &&
          can(a, permission, { projectId: r.project_id }) &&
          (r.module === mod ||
            (mod === "hr" && r.module === "pay") ||
            r.owner === me ||
            a.roles.some(
              (v) =>
                ["PM", "PD", "DIR", "ACCMGR", "CFO"].includes(v.code) &&
                (!v.projectId || v.projectId === r.project_id),
            )),
      );
      if (rows.length)
        out.close = {
          ...month,
          day,
          ...(dedicated ? {
            canOpen: codes.every(projectId => can(a, "core.misclose.view", {projectId})),
            outstanding: codes.map(projectId => ({
              projectId,
              lines: rows.filter(r=>r.project_id===projectId && r.state!=="Final")
                .flatMap(r=>JSON.parse(r.checks).lines),
            })).filter(group=>group.lines.length),
          } : {}),
          final: rows.filter((r) => r.state === "Final").length,
          count: rows.length,
          late: rows.some((r) => r.state === "Late" || (dedicated && r.state === "Closed not final")),
          lines: rows
            .filter((r) => r.state !== "Final")
            .flatMap((r) => JSON.parse(r.checks).lines),
        };
    }
  }
  return out.close;
}
