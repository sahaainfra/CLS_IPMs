import { store, today, instant, offset, atomic } from "./store.js";
import { can } from "../../platform/authz/index.js";
import { repository } from "../../platform/workflow/repository.js";
import { check, valid } from "../eng/validators.js";
import { workspace } from "../ui/navigation.js";
import { calendarFor } from "../core/calendar.js";
const sources = new Map();
export function registerCoverSource(code, fn) {
  check(valid(code) && !sources.has(code) && typeof fn === "function");
  sources.set(code, fn);
  return () => sources.delete(code);
}
// A module that lets a stand-in take the papers that come during the leave too.
const starters = [];
export const registerCoverStart = (fn) => starters.push(fn);
export function staffLink(deps, a, project, code) {
  const { one, c } = store(deps, a);
  return (
    one(
      "SELECT user_id FROM hr_punch_profiles WHERE company_id=? AND project_id=? AND person_code=? AND deleted_at IS NULL",
      c,
      project,
      code,
    )?.user_id ??
    one("SELECT u.id FROM iam_users u JOIN hr_people h ON u.staff_id=h.id WHERE u.company_id=? AND h.project_id=? AND h.code=? AND u.deleted_at IS NULL",c,project,code)?.id ??
    (deps.config.demo && c === "CLS"
      ? {
          "LVR-A:E1015": "CLS:ramesh.p",
          "LVR-A:E1003": "CLS:kiran.j",
          "NH44-B:E2009": "CLS:gopal.k",
          "NH44-B:E2012": "CLS:venkat.s",
        }[project + ":" + code]
      : null)
  );
}
export function duties(deps, a, p, id) {
  const { all, c, person } = store(deps, a),
    repo = repository(deps.db);
  if (!id || !person(id)) return [];
  const items = all(
    "SELECT id,title,permission FROM ui_work_items WHERE company_id=? AND project_id=? AND user_id=? AND completed_at IS NULL AND deleted_at IS NULL AND id NOT LIKE 'accept:%' AND id NOT LIKE 'plant-log:%'",
    c,
    p,
    id,
  );
  for (const d of all(
    "SELECT * FROM wf_instances WHERE company_id=? AND project_id=? AND status='SUBMITTED' AND deleted_at IS NULL",
    c,
    p,
  )) {
    const t = repo.current(d.id);
    if (t?.seq && repo.candidates(d, t, instant(deps)).some((u) => u.id === id))
      items.push({
        id: t.id,
        title: d.doc_no,
        role: repo.actingRole(d, t, instant(deps), id),
        instance: d.id,
        amount: d.amount,
        doc: d,
      });
  }
  for (const [code, fn] of sources)
    for (const row of fn(deps, person(id), p))
      items.push({ ...row, source: code });
  return items;
}
export function choices(deps, a, p, id) {
  const { person, manager, c, all } = store(deps, a);
  if (!id) return [];
  const boss = manager(id, p),
    name = person(id)?.designation;
  return all(
    "SELECT DISTINCT u.id,u.name,u.designation FROM iam_users u JOIN iam_assignments x ON x.company_id=u.company_id AND u.id=x.user_id WHERE x.company_id=? AND (x.project_id=? OR x.project_id IS NULL) AND x.deleted_at IS NULL AND u.deleted_at IS NULL AND u.id<>? ORDER BY u.name",
    c,
    p,
    id,
  ).sort((x, y) => rank(x) - rank(y));
  function rank(u) {
    return u.designation === name ? 0 : u.id === boss ? 1 : 2;
  }
}
export function propose(
  deps,
  a,
  p,
  id,
  request,
  start,
  end,
  b,
  absence = false,
) {
  const { one, c, save, person, assign, option, finish } = store(deps, a);
  if (!option("hr.opt.leave_cover")) return;
  const old = one(
    "SELECT * FROM hr_covers WHERE company_id=? AND request_id=?",
    c,
    request,
  );
  const tasks = duties(deps, a, p, id);
  check(!tasks.length || b.cover, 422, "Name a cover for open work");
  if (!b.cover) {
    if (old) {
      finish("accept:" + old.id + ":" + old.version);
      save("hr_covers", { state: "Cancelled" }, old);
    }
    return;
  }
  check(
    id && choices(deps, a, p, id).some((r) => r.id === b.cover),
    422,
    "Choose another project member",
  );
  check(
    !one(
      "SELECT 1 FROM hr_covers WHERE company_id=? AND request_id<>? AND project_id=? AND person IN (?,?) AND start_on<=? AND end_on>=? AND state NOT IN ('Cancelled','Returned')",
      c,
      request,
      p,
      id,
      b.cover,
      end,
      start,
    ),
    409,
    "Overlapping cover",
  );
  const notes = {};
  if (option("hr.opt.handover_note"))
    for (const t of tasks) {
      const note = b["note-" + t.id] ?? b.notes?.[t.id];
      if (note) {
        check(valid(note));
        notes[t.id] = note;
      }
    }
  const key = save(
    "hr_covers",
    {
      project_id: p,
      request_id: request,
      person: id,
      substitute: b.cover,
      start_on: start,
      end_on: end,
      state: "Requested",
      notes: JSON.stringify(notes),
    },
    old,
  );
  if (old) finish("accept:" + key + ":" + old.version);
  assign(
    "accept:" + key + ":" + ((old?.version || 0) + 1),
    b.cover,
    p,
    "hr",
    "Accept cover · " + person(id).name,
    start + " – " + end,
    start,
    "/hr/cover",
  );
  return key;
}
export function activate(deps, a, row) {
  const { save, person, manager, one, c, assign } = store(deps, a),
    p = row.project_id;
  check(row.state === "Accepted", 409, "Cover must accept first");
  const from = row.start_on + "T00:00:00+05:30",
    until = offset(row.end_on, 1) + "T00:00:00+05:30";
  const tasks = duties(deps, a, p, row.person);
  for (const t of tasks) {
    if (t.role) {
      const eligible = (id) => {
        const u = person(id),
          resolver = deps.workflowResolvers?.[t.doc.doc_type];
        return (
          u &&
          id !== row.person &&
          id !== t.doc.submitted_by &&
          can(u, "workflow.protocol.act", { projectId: p }) &&
          (!one(
            "SELECT 1 FROM wf_matrix WHERE company_id=? AND role=? AND project_id=? AND deleted_at IS NULL",
            c,
            t.role,
            p,
          ) ||
            one(
              "SELECT 1 FROM wf_matrix WHERE company_id=? AND role=? AND project_id=? AND user_id=? AND deleted_at IS NULL",
              c,
              t.role,
              p,
              id,
            )) &&
          !one(
            "SELECT 1 FROM hr_covers WHERE company_id=? AND person=? AND project_id=? AND state='Approved' AND start_on<=? AND end_on>=?",
            c,
            id,
            p,
            row.end_on,
            row.start_on,
          ) &&
          (!resolver || resolver.canView(u, t.doc.doc_id, p)) &&
          !one(
            "SELECT 1 FROM wf_authority_limits WHERE company_id=? AND role=? AND user_id=? AND max_paise<? AND deleted_at IS NULL",
            c,
            t.role,
            id,
            t.amount,
          ) &&
          !one(
            "SELECT 1 FROM wf_history WHERE instance_id=? AND cycle=? AND created_by=? AND action IN ('approve','acknowledge')",
            t.instance,
            t.doc.cycle,
            id,
          )
        );
      };
      const target = [row.substitute, manager(row.person, p)].find(
        (id) => id && eligible(id),
      );
      check(
        target,
        409,
        "No eligible cover or reporting manager for " + t.title,
      );
      save("wf_delegations", {
        cover_id: row.id,
        instance_id: t.instance,
        role: t.role,
        user_id: row.person,
        delegate_id: target,
        starts_at: new Date(from).toISOString(),
        ends_at: new Date(until).toISOString(),
      });
    } else {
      check(
        can(person(row.substitute), t.permission || "ui.home.view", {
          projectId: p,
        }),
        409,
        "Cover lacks access to " + t.title,
      );
      save("hr_cover_items", { cover_id: row.id, item_id: t.id });
      if (t.source) sources.get(t.source).transfer?.(deps, a, row, t);
    }
  }
  for (const fn of starters)
    fn(deps, a, row, {
      startsAt: new Date(from).toISOString(),
      endsAt: new Date(until).toISOString(),
    });
  save("hr_covers", { state: "Approved" }, row);
}
export function leaveDecision(deps, a, d) {
  const { one, c, save, finish } = store(deps, a);
  const row = one(
    "SELECT * FROM hr_covers WHERE company_id=? AND request_id=? AND state<>'Cancelled'",
    c,
    d.doc_id,
  );
  if (!row) return;
  if (d.status === "APPROVED") activate(deps, a, row);
  if (["REJECTED", "WITHDRAWN"].includes(d.status)) {
    finish("accept:" + row.id + ":" + row.version);
    save("hr_covers", { state: "Cancelled" }, row);
  }
}
export function returnCovers(deps, a) {
  const { all, one, save, find, option, assign, c } = store(deps, a),
    day = today(deps),
    days = calendarFor(deps, c);
  return atomic(deps.db, () => {
    for (const row of all(
      "SELECT * FROM hr_covers WHERE company_id=? AND state='Approved' AND end_on<?",
      c,
      day,
    )) {
      const p = row.project_id;
      if (
        !days.isWorkingDay({ project: p }, day)
      )
        continue;
      const summary = { done: [], open: [], decisions: [] };
      for (const i of all(
        "SELECT * FROM hr_cover_items WHERE company_id=? AND cover_id=?",
        c,
        row.id,
      )) {
        const w = find("ui_work_items", i.item_id);
        if (!w) continue;
        summary[w.completed_at ? "done" : "open"].push(w.title);
        if (i.keep && !w.completed_at && w.user_id === row.person)
          save("ui_work_items", { user_id: row.substitute }, w);
      }
      const decided = new Map();
      for (const d of all(
        "SELECT * FROM wf_delegations WHERE company_id=? AND cover_id=?",
        c,
        row.id,
      )) {
        // A paper that was open already may stand in two of these rows.
        for (const { id, ...said } of all(
          `SELECT h.id,h.action,h.created_at FROM wf_history h JOIN wf_instances w ON w.id=h.instance_id
           WHERE h.company_id=? AND (h.instance_id=? OR (? IS NULL AND w.doc_type=? AND w.project_id=? AND h.role=?)) AND h.created_by=? AND h.created_at>=? AND h.created_at<?`,
          c,
          d.instance_id,
          d.instance_id,
          d.doc_type,
          d.place,
          d.role,
          d.delegate_id,
          d.starts_at,
          d.ends_at,
        ))
          decided.set(id, said);
        save("wf_delegations", { deleted_at: instant(deps) }, d);
      }
      summary.decisions.push(...decided.values());
      for (const fn of sources.values()) fn.restore?.(deps, a, row);
      save(
        "hr_covers",
        { state: "Returned", summary: JSON.stringify(summary) },
        row,
      );
      if (option("hr.opt.return_summary"))
        for (const id of [row.person, row.substitute])
          assign(
            "return:" + row.id + ":" + id,
            id,
            p,
            "hr",
            "Return summary",
            summary.done.length + " done · " + summary.open.length + " open",
            day,
            "/hr/cover",
          );
    }
  });
}
export function coverBoard(deps, a, q) {
  const { all, one, manager, option, me, c, person } = store(deps, a),
    day = today(deps);
  check(option("hr.opt.leave_cover"), 404, "Cover disabled");
  returnCovers(deps, a);
  const rows = [],
    absent = [];
  for (const { code: p } of workspace(deps, a, q.projectId || "all").scope) {
    const hr = can(a, "hr.employee.view", { projectId: p });
    const covers = all(
      "SELECT * FROM hr_covers WHERE company_id=? AND project_id=? AND state<>'Cancelled' ORDER BY start_on DESC",
      c,
      p,
    );
    for (const r of covers) {
      if (!hr && ![r.person, r.substitute, manager(r.person, p)].includes(me))
        continue;
      rows.push({
        ...r,
        name: person(r.person)?.name,
        coverName: person(r.substitute)?.name,
        notes: JSON.parse(r.notes),
        summary: option("hr.opt.return_summary") && JSON.parse(r.summary),
        items: ["Requested", "Accepted"].includes(r.state)
          ? duties(deps, a, p, r.person).map(({ id, title }) => ({ id, title }))
          : all(
              "SELECT w.id,w.title,i.keep FROM hr_cover_items i JOIN ui_work_items w ON w.id=i.item_id AND w.company_id=i.company_id WHERE i.cover_id=? AND w.completed_at IS NULL",
              r.id,
            ),
      });
    }
    if (!option("hr.opt.absence")) continue;
    const time = new Date(instant(deps)).toLocaleTimeString("en-GB", {
      timeZone: "Asia/Kolkata",
    });
    for (const u of all(
      "SELECT x.person_code,x.user_id,s.starts_at FROM hr_punch_profiles x JOIN hr_attendance_rules s ON s.company_id=x.company_id AND s.project_id=x.project_id AND s.kind='shifts' AND s.deleted_at IS NULL WHERE x.company_id=? AND x.project_id=? AND x.deleted_at IS NULL GROUP BY x.user_id HAVING min(s.starts_at)<?",
      c,
      p,
      time,
    )) {
      if (
        manager(u.user_id, p) !== me ||
        covers.some(
          (r) => r.person === u.user_id && r.start_on <= day && r.end_on >= day,
        ) ||
        one(
          "SELECT 1 FROM hr_punches WHERE company_id=? AND project_id=? AND person_code=? AND work_day=? AND direction='in'",
          c,
          p,
          u.person_code,
          day,
        ) ||
        one(
          "SELECT 1 FROM hr_work h JOIN wf_instances w ON w.doc_id=h.id AND w.company_id=h.company_id WHERE h.company_id=? AND h.project_id=? AND h.subject_code=? AND h.kind='leave' AND w.status='APPROVED' AND h.start_on<=? AND h.end_on>=?",
          c,
          p,
          u.person_code,
          day,
          day,
        )
      )
        continue;
      absent.push({
        project: p,
        id: u.user_id,
        name: person(u.user_id)?.name,
        choices: choices(deps, a, p, u.user_id),
      });
    }
  }
  return { rows, absent, day, me, handover: option("hr.opt.handover_note") };
}
export function coverAct(deps, a, b) {
  const { find, save, finish, one, me, c } = store(deps, a),
    board = coverBoard(deps, a, b);
  if (b.action === "absence") {
    const gap = board.absent.find(
      (g) => g.id === b.person && g.project === b.projectId,
    );
    check(gap, 403, "Absence not in scope");
    return propose(
      deps,
      a,
      gap.project,
      gap.id,
      "absence:" + gap.id + ":" + gap.project + ":" + board.day,
      board.day,
      board.day,
      b,
      true,
    );
  }
  const r = find("hr_covers", b.id);
  check(
    r && r.substitute === me && board.rows.some((v) => v.id === r.id),
    403,
    "Not your cover",
  );
  if (b.action === "accept") {
    check(r.state === "Requested", 409, "Already answered");
    finish("accept:" + r.id + ":" + r.version);
    save("hr_covers", { state: "Accepted" }, r);
    if (r.request_id.startsWith("absence:"))
      activate(deps, a, find("hr_covers", r.id));
  } else {
    check(
      b.action === "keep" &&
        r.state === "Approved" &&
        r.start_on <= board.day &&
        r.end_on >= board.day,
    );
    const i = one(
      "SELECT * FROM hr_cover_items WHERE cover_id=? AND item_id=? AND company_id=?",
      r.id,
      b.itemId,
      c,
    );
    check(i);
    save("hr_cover_items", { keep: 1 }, i);
  }
  return { id: r.id };
}
