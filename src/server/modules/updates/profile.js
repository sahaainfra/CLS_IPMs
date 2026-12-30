import { store, today, offset } from "./store.js";
import { workspace } from "../ui/navigation.js";
import { readAgentic } from "../ui/agentic.js";
import { turnaround } from "./dashboard.js";
import { staffLink } from "./cover.js";
import { balances } from "../hr/leave.js";
import { workflow } from "../../platform/workflow/service.js";
import { check } from "../eng/validators.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { todayIST } from "../../../shared/today.js";
import { calendarFor } from "../core/calendar.js";
const extensions = new Map();
export function registerProfileSection(code, fn) {
  check(
    /^\w+$/.test(code) && typeof fn === "function" && !extensions.has(code),
  );
  extensions.set(code, fn);
  return () => extensions.delete(code);
}
const keys = [
  "agentic",
  "approvals",
  "week",
  "modules",
  "numbers",
  "hr",
  "budget",
  "cover",
];
const defaults = {
  DIR: "approvals",
  PM: "agentic",
  CM: "agentic",
  SE: "week",
  // Its own dashboard, from Client billing (bill/home.js).
  QS: "qs",
  SK: "modules",
  ACC: "approvals",
  HRMGR: "hr",
  PLAN: "week",
  SYSADM: "modules",
};
export function layout(deps, a, b) {
  const { one, save, c, me } = store(deps, a);
  const old = one(
    "SELECT * FROM ui_profile_layouts WHERE company_id=? AND person=?",
    c,
    me,
  );
  check(b.version === (old?.version ?? 0), 409, "Layout changed");
  check(
    [b.order, b.hidden].every(
      (x) =>
        Array.isArray(x) &&
        new Set(x).size === x.length &&
        x.every((k) => keys.includes(k) || extensions.has(k)),
    ),
  );
  return {
    id: save(
      "ui_profile_layouts",
      {
        person: me,
        ordering: JSON.stringify(b.order),
        hidden: JSON.stringify(b.hidden),
      },
      old,
    ),
  };
}
export function profile(deps, a, q = {}) {
  const { one, all, option, person, manager, c, me } = store(deps, a),
    id = q.userId || me,
    self = me === id,
    day = today(deps);
  const target = person(id);
  check(target, 404, "Profile unavailable");
  const nav = workspace(deps, target, q.projectId || "all"),
    scope = workspace(deps, a, q.projectId || "all").scope.map((p) => p.code);
  const codes = nav.scope.map((p) => p.code).filter((p) => scope.includes(p));
  const hr = codes.every((projectId) =>
    a.roles.some(
      (r) =>
        ["HRMGR", "PAY"].includes(r.code) &&
        (!r.projectId || r.projectId === projectId),
    ),
  );
  const manages = (p) =>
    can(a, "ui.profile.team.view", { projectId: p }) &&
    (manager(id, p) === me || manager(manager(id, p) || "", p) === me);
  check(
    codes.length && (self || hr || codes.every(manages)),
    403,
    "Private profile",
  );
  const allowed = (k) =>
    option("ui.opt.profile_" + k) &&
    (k !== "cover" ||
      (isEnabled(deps.db, "ff.hr.p0702", deps.config.mode, c) &&
        option("hr.opt.leave_cover")));
  const stored = one(
    "SELECT * FROM ui_profile_layouts WHERE company_id=? AND person=?",
    c,
    id,
  );
  const first =
    defaults[
      target.roles.find((r) => codes.includes(r.projectId) || !r.projectId)
        ?.code
    ] || keys[0];
  const order = JSON.parse(stored?.ordering || "null") || [
    first,
    ...keys.filter((k) => k !== first),
  ];
  const data = {
      self,
      day,
      layout: {
        order,
        hidden: JSON.parse(stored?.hidden || "[]"),
        version: stored?.version || 0,
      },
      sections: {},
    },
    out = data.sections;
  const posts = codes.map((p) => {
    const code =
      one(
        "SELECT person_code FROM hr_punch_profiles WHERE company_id=? AND project_id=? AND user_id=? AND deleted_at IS NULL",
        c,
        p,
        id,
      )?.person_code ??
      (deps.config.demo
        ? all(
            "SELECT code FROM hr_people WHERE company_id=? AND project_id=? AND kind='Staff'",
            c,
            p,
          ).find((r) => staffLink(deps, a, p, r.code) === id)?.code
        : null);
    const staff =
      code &&
      one(
        "SELECT h.id,h.code,x.joined_on,x.photo FROM hr_people h LEFT JOIN hr_employee_profiles x ON x.id=h.id WHERE h.company_id=? AND h.project_id=? AND h.code=? AND h.deleted_at IS NULL",
        c,
        p,
        code,
      );
    return {
      project: p,
      staff,
      manager: person(manager(id, p) || "")?.name,
      sites: all(
        "SELECT name FROM proj_sites WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
        c,
        p,
      ).map((r) => r.name),
    };
  });
  if (allowed("identity"))
    data.who = {
      name: target.name,
      access:self?target.roles.filter(r=>!r.projectId||codes.includes(r.projectId)).map(r=>[target.user,r.code,r.projectId].filter(Boolean).join(" · ")):[],
      designation: target.designation,
      department: all(
        "SELECT DISTINCT r.role_group,x.project_id FROM iam_account_roles r JOIN iam_project_accounts x ON r.account_id=x.id WHERE x.company_id=? AND x.user_id=? AND r.deleted_at IS NULL AND x.deleted_at IS NULL",
        c,
        id,
      )
        .filter((r) => codes.includes(r.project_id))
        .map((r) => r.role_group),
      posts,
      contact: one("SELECT email FROM iam_users WHERE id=?", id)?.email,
    };
  const work = [],
    suggestions = [],
    waiting = [],
    sent = [],
    records = [],
    week = [],
    cover = [],
    modules = [];
  const flow = workflow(deps);
  for (const { project: p, staff } of posts) {
    const proj = { projectId: p };
    if (isEnabled(deps.db, "ff.ui.p0312", deps.config.mode, c)) {
      const board = readAgentic(deps, target, { ...proj, scope: "me" });
      const visible = (r) =>
        self ||
        (can(a, r.permission || "ui.home.view", proj) &&
          r.native &&
          r.module !== "wf" &&
          r.module !== "hr");
      work.push(
        ...board.rows.filter(visible).map((r) =>
          self
            ? r
            : {
                title: r.title,
                stage: r.stage,
                due: r.due,
                planned: r.planned,
                actual: r.actual,
                unit: r.unit,
                project: p,
                done: r.done,
                completedAt: r.completedAt,
                proofs: r.proofs.map(() => true),
                returned: r.returned,
              },
        ),
      );
      if (self) suggestions.push(...board.suggestions);
    }
    if (allowed("modules") && self) {
      const roles = all(
        "SELECT role_code,created_at FROM iam_assignments WHERE user_id=? AND company_id=? AND (project_id=? OR project_id IS NULL) AND deleted_at IS NULL",
        id,
        c,
        p,
      );
      // Reuse only the target's exact single-project menu. The viewer's
      // independent scope check above still applies, including for managers.
      const menu = q.projectId === p ? nav : workspace(deps, target, p);
      const openByPath = new Map();
      for (const row of work) {
        if (row.project !== p || row.done || !row.link) continue;
        const path = row.link.split("?")[0];
        openByPath.set(path, (openByPath.get(path) || 0) + 1);
      }
      for (const e of menu.entries.filter((r) => r.menu)) {
        const eligible = roles.filter((r) =>
          can(
            { ...target, roles: [{ code: r.role_code, projectId: p }] },
            e.permission,
            proj,
          ),
        );
        const fresh =
          eligible.length > 0 &&
          eligible.every((r) => r.created_at >= offset(day, -6));
        modules.push({
          project: p,
          group: e.title,
          name: e.name,
          path: e.path,
          open: openByPath.get(e.path) || 0,
          fresh,
        });
      }
    }
    if (allowed("approvals") && self) {
      waiting.push(
        ...flow.homeItems(target, "waiting", p).map((r) => ({
          ...r,
          number: r.docNo,
          link:
            "/work/approvals?" +
            new URLSearchParams({ project: p, id: r.docId, q: r.docType }),
          age: Math.max(
            0,
            Math.floor(
              ((deps.clock ?? Date.now)() - Date.parse(r.since)) / 86400000,
            ),
          ),
        })),
      );
      for (const d of all(
        "SELECT * FROM wf_instances WHERE company_id=? AND project_id=? AND submitted_by=? AND deleted_at IS NULL",
        c,
        p,
        id,
      )) {
        let x;
        try {
          x = flow.describe(target, d.id);
        } catch (e) {
          if (e.status === 403 || e.status === 404) continue;
          throw e;
        }
        sent.push({
          number: d.doc_no,
          status: d.status,
          step: x.waitingWith?.step,
          remark: x.history.at(-1)?.remark,
          link:
            "/work/approvals?" +
            new URLSearchParams({ project: p, id: d.doc_id, q: d.doc_type }),
        });
      }
    }
    if (
      allowed("week") &&
      (self || hr) &&
      isEnabled(deps.db, "ff.hr.p0701", deps.config.mode, c)
    ) {
      const punches = staff
        ? all(
            "SELECT direction,punched_at FROM hr_punches WHERE company_id=? AND project_id=? AND person_code=? AND work_day=? AND deleted_at IS NULL ORDER BY punched_at",
            c,
            p,
            staff.code,
            day,
          )
        : [];
      const hours = punches.reduce(
        (sum, r, i) =>
          sum +
          (r.direction === "out" && punches[i - 1]?.direction === "in"
            ? (Date.parse(r.punched_at) -
                Date.parse(punches[i - 1].punched_at)) /
              3600000
            : 0),
        0,
      );
      week.push({
        project: p,
        meetings: all(
          "SELECT title,event_on FROM ui_profile_records WHERE company_id=? AND project_id=? AND person=? AND kind='meeting' AND event_on BETWEEN ? AND ? AND deleted_at IS NULL",
          c,
          p,
          id,
          day,
          offset(day, 6),
        ),
        punches,
        hours,
        leave: staff
          ? balances(deps.db, [c, p], +day.slice(0, 4)).rows.filter(
              (r) => r.person === staff.code,
            )
          : [],
        holidays: calendarFor(deps, c)
          .holidays({ project: p }, day, offset(day, 6))
          .map((h) => ({ name: h.name, holiday_on: h.date })),
      });
    }
    if (
      staff &&
      allowed("hr") &&
      (self || hr) &&
      isEnabled(deps.db, "ff.hr.p0701", deps.config.mode, c)
    ) {
      const personal = all(
        "SELECT h.kind,h.title,h.amount_paise,h.event_on,h.until_on,COALESCE(w.status,'Draft') status FROM hr_personnel_entries h LEFT JOIN wf_instances w ON h.id=w.doc_id AND h.company_id=w.company_id WHERE h.company_id=? AND h.project_id=? AND h.person_code=? AND h.deleted_at IS NULL AND h.kind IN ('claim','advance','travel','kpi','asset','custody','payslip')",
        c,
        p,
        staff.code,
      );
      personal.push(
        ...all(
          "SELECT kind,title,event_on,record_link FROM ui_profile_records WHERE company_id=? AND project_id=? AND person=? AND kind<>'meeting' AND deleted_at IS NULL",
          c,
          p,
          id,
        ),
      );
      records.push({
        project: p,
        payslips: personal
          .filter((r) => r.kind === "payslip")
          .sort((x, y) => y.event_on.localeCompare(x.event_on)),
        claims: personal.filter((r) => r.kind !== "payslip"),
        goals: all(
          "SELECT kind,title,target_milli,achieved_milli,event_on FROM hr_staff_documents WHERE company_id=? AND project_id=? AND person_code=? AND kind IN ('goal','appraisal','course','session') AND deleted_at IS NULL",
          c,
          p,
          staff.code,
        ),
        documents: all(
          "SELECT kind,valid_to,check_state FROM hr_employee_documents WHERE company_id=? AND employee_id=? AND deleted_at IS NULL",
          c,
          staff.id,
        ),
        training: all(
          "SELECT outcome,proficiency FROM hr_training_attendance WHERE company_id=? AND project_id=? AND person_code=? AND deleted_at IS NULL",
          c,
          p,
          staff.code,
        ),
        certificates: all(
          "SELECT document_name,expires_on FROM hr_expiries WHERE company_id=? AND project_id=? AND person_code=? AND deleted_at IS NULL",
          c,
          p,
          staff.code,
        ),
      });
    }
    if (allowed("cover"))
      cover.push(
        ...all(
          "SELECT person,substitute,state,start_on,end_on FROM hr_covers WHERE company_id=? AND project_id=? AND (person=? OR substitute=?) AND state IN ('Approved','Accepted','Requested')",
          c,
          p,
          id,
          id,
        ).map((r) => ({
          ...r,
          project: p,
          name: person(r.person)?.name,
          coverName: person(r.substitute)?.name,
        })),
      );
  }
  if (allowed("modules") && self) out.modules = modules;
  if (
    allowed("agentic") &&
    isEnabled(deps.db, "ff.ui.p0312", deps.config.mode, c)
  )
    out.agentic = {
      work,
      suggestions,
      today: work.filter((r) => r.due === day).length,
      waiting: work.filter((r) => r.stage === "Waiting").length,
      open: work.filter((r) => !r.done).length,
    };
  if (allowed("approvals") && self)
    out.approvals = {
      sent,
      waiting,
      actions: work.filter((r) => /^(query|condition):/.test(r.id) && !r.done),
    };
  if (allowed("week") && (self || hr))
    out.week = {
      days: week,
      next: work.filter(
        (r) => !r.done && r.due >= day && r.due <= offset(day, 6),
      ),
    };
  if (allowed("hr") && (self || hr)) out.hr = records;
  if (allowed("cover")) out.cover = cover;
  if (
    allowed("budget") &&
    target.roles.some(
      (r) =>
        ["PM", "CM", "QS", "SK"].includes(r.code) &&
        (!r.projectId || codes.includes(r.projectId)),
    )
  )
    out.budget = "Budget comes with Step 12";
  if (allowed("numbers")) {
    const list = work.filter((r) => r.due?.startsWith(day.slice(0, 7))),
      approved = turnaround(deps, target, codes).filter(
        (r) => r.approver === id && r.action === "approve",
      );
    out.numbers = {
      onTime: list.filter((r) => r.done && (r.completedAt && todayIST(r.completedAt)) <= r.due)
        .length,
      proof: list.length
        ? Math.round(
            (100 * list.filter((r) => r.proofs.length).length) / list.length,
          )
        : null,
      returns: list.reduce((s, r) => s + (r.returned || 0), 0),
      minutes: approved.length
        ? Math.round(
            approved.reduce((s, r) => s + r.minutes, 0) / approved.length,
          )
        : null,
    };
  }
  for (const [code, fn] of extensions)
    if (allowed(code))
      for (const projectId of codes) {
        const r = fn(deps, a, target, projectId);
        if (r?.permission && can(a, r.permission, { projectId }))
          (out[code] ??= []).push(r.data);
      }
  if (self)
    data.team = all(
      "SELECT DISTINCT user_id id,project_id FROM iam_assignments WHERE company_id=? AND user_id<>? AND deleted_at IS NULL",
      c,
      me,
    ).flatMap((r) =>
      codes
        .filter(
          (p) =>
            (!r.project_id || r.project_id === p) &&
            (hr ||
              (manager(r.id, p) === me &&
                can(a, "ui.profile.team.view", { projectId: p }))),
        )
        .map((project) => ({ id: r.id, name: person(r.id)?.name, project })),
    );
  return data;
}
