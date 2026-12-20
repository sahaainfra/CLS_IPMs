import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { hash } from "../../platform/auth/crypto.js";
import { writeAudit } from "../../platform/audit/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { staffLink } from "../updates/cover.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { defineEvent, emit } from "../../platform/events/index.js";
defineEvent("iam.requisition.fulfilled", {
  module: "iam",
  fields: ["id", "projectId", "requester", "subject"],
});
const table = "iam_access_requests";
export const kinds = [
  "account",
  "role",
  "module",
  "posting",
  "transfer",
  "temporary",
  "device",
  "password",
  "factor",
  "removal",
  "limit",
];
const grants = kinds.slice(0, 6);
const sensitive = [
  "DIR",
  "CFO",
  "PD",
  "ITADMIN",
  "SUPERADMIN",
  "ITADM",
  "SYSADM",
];
export function projects(s) {
  return s.all(
    "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    s.c,
  );
}
export function companyAccess(s, a, permission) {
  const ps = projects(s);
  return (
    ps.length > 0 && ps.every((p) => can(a, permission, { projectId: p.code }))
  );
}
function roleExists(s, role) {
  return (
    valid(role) &&
    s.one(
      "SELECT id FROM iam_roles WHERE id=? AND deleted_at IS NULL AND (company_id IS NULL OR company_id=?)",
      role,
      s.c,
    )
  );
}
function eligible(s, a, row) {
  const projectId = row.project_id;
  return (
    !!row.kind_detail &&
    can(a, "iam.requisition.view", { projectId }) &&
    (row.owner_id === a.userId ||
      can(a, "admin.super.view", { projectId }) ||
      a.roles.some(
        (r) =>
          (!r.projectId || r.projectId === projectId) &&
          ["HRMGR", "COMMGR", "PD"].includes(r.code),
      ))
  );
}
export function board(deps, a, p) {
  const s = store(deps, a),
    scope = projects(s)
      .filter(
        (r) =>
          (!p || p === "all" || r.code === p) &&
          can(a, "iam.requisition.view", { projectId: r.code }),
      )
      .map((r) => r.code);
  check(scope.length, 403, "Project access denied");
  const filter = (rows) => rows.filter((r) => scope.includes(r.project_id));
  const rows = filter(
    s.all(
      "SELECT r.*,w.id instanceId FROM iam_access_requests r LEFT JOIN wf_instances w ON w.doc_id=r.id AND w.company_id=r.company_id AND w.doc_type='IT_REQUISITION' WHERE r.company_id=? AND r.kind_detail IS NOT NULL AND r.deleted_at IS NULL ORDER BY r.created_at DESC",
      s.c,
    ),
  )
    .filter((r) => eligible(s, a, r))
    .map((r) => ({
      ...r,
      details: JSON.parse(r.details),
      age: Math.max(
        0,
        Math.floor(
          (Date.parse(instant(deps)) - Date.parse(r.created_at)) / 86400000,
        ),
      ),
    }));
  const raise = scope.filter((projectId) =>
    can(a, "iam.requisition.raise", { projectId }),
  );
  if (!raise.length) return { rows, scope, raise };
  return {
    rows,
    scope,
    raise,
    kinds,
    roles: s.all(
      "SELECT id,designation FROM iam_roles WHERE (company_id IS NULL OR company_id=?) AND deleted_at IS NULL",
      s.c,
    ),
    sites: filter(
      s.all(
        "SELECT project_id,code,name FROM proj_sites WHERE company_id=? AND deleted_at IS NULL",
        s.c,
      ),
    ),
    people: s
      .all(
        "SELECT id,name FROM iam_users WHERE company_id=? AND deleted_at IS NULL ORDER BY name",
        s.c,
      )
      .filter(
        (u) =>
          scope.some((projectId) =>
            can(s.person(u.id), "ui.home.view", { projectId }),
          ) || companyAccess(s, a, "iam.requisition.raise"),
      ),
    joiners: filter(
      s.all(
        "SELECT p.id,p.name,p.project_id FROM hr_people p JOIN hr_onboarding h ON h.id=p.id AND h.company_id=p.company_id WHERE p.company_id=? AND p.kind='Staff' AND p.deleted_at IS NULL AND h.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM iam_users u WHERE u.staff_id=p.id)",
        s.c,
      ),
    ),
  };
}
export function raise(deps, a, b, key, source = null) {
  const s = store(deps, a),
    p = b.projectId,
    k = b.kind,
    id = randomUUID(),
    day = today(deps);
  check(
    can(a, "iam.requisition.raise", { projectId: p }),
    403,
    "Manager required",
  );
  check(
    projects(s).some((r) => r.code === p) &&
      kinds.includes(k) &&
      valid(b.reason),
  );
  const subject = k === "account" ? null : b.subjectId,
    info = {};
  if (k === "account") {
    const staff = s.find("hr_people", b.staffId);
    check(
      staff?.kind === "Staff" &&
        staff.project_id === p &&
        s.find("hr_onboarding", staff.id),
      422,
      "HR joiner required",
    );
    check(
      valid(b.login) &&
        /^[a-z][a-z0-9._-]{2,49}$/.test(b.login) &&
        valid(b.email) &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email),
    );
    Object.assign(info, {
      staffId: staff.id,
      login: b.login,
      email: b.email,
      name: staff.name,
    });
  } else {
    const person = valid(subject) && s.person(subject);
    check(
      person &&
        (can(person, "ui.home.view", { projectId: p }) ||
          companyAccess(s, a, "iam.requisition.raise")),
      403,
      "Person outside scope",
    );
    info.name = person.name;
  }
  if (grants.includes(k) || k === "limit" || (k === "removal" && b.role)) {
    check(roleExists(s, b.role), 422, "Select a role");
    info.role = b.role;
  }
  if (k === "limit") {
    check(
      Number.isSafeInteger(b.limitPaise) &&
        b.limitPaise >= 0 &&
        s.person(subject).roles.some((r) => r.code === b.role),
      422,
      "Invalid authority limit",
    );
    info.limitPaise = b.limitPaise;
  }
  if (k === "posting" && b.site) {
    check(
      s.one(
        "SELECT 1 FROM proj_sites WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        s.c,
        p,
        b.site,
      ),
    );
    info.site = b.site;
  }
  if (k === "temporary") {
    check(date(b.endDate) && b.endDate >= day, 422, "End date required");
    info.endDate = b.endDate;
  }
  if (k === "transfer") {
    check(
      date(b.lastDay) &&
        b.lastDay >= day &&
        projects(s).some((r) => r.code === b.destination && r.code !== p) &&
        can(a, "iam.requisition.raise", { projectId: b.destination }),
    );
    Object.assign(info, { destination: b.destination, lastDay: b.lastDay });
  }
  if (source?.exit) info.exit = true;
  const director =
    sensitive.includes(info.role) ||
    ["account", "limit", "factor", "password", "transfer", "removal"].includes(
      k,
    );
  const number = issueNumber(deps.db, {
    companyId: s.c,
    series: "IAM",
    projectId: p,
    requestKey: id,
    at: instant(deps),
  });
  s.save(
    table,
    {
      project_id: p,
      number,
      code: number,
      title: k + " · " + info.name,
      reference: b.reason.trim(),
      kind:
        k === "removal" ? "removal" : grants.includes(k) ? "grant" : "review",
      kind_detail: k,
      due_on: source?.due || day,
      owner_id: a.userId,
      subject_id: subject,
      limit_paise: info.limitPaise ?? null,
      details: JSON.stringify(info),
      state: "Management",
      source_ref: source?.id ?? null,
    },
    null,
    id,
  );
  return {
    id,
    ...workflow(deps).submit(
      a,
      {
        docId: id,
        docType: "IT_REQUISITION",
        docNo: number,
        projectId: p,
        amount: info.limitPaise ?? 0,
        reasonType: director ? "director" : "pd",
      },
      key,
    ),
  };
}
export function requisitionResolver(deps) {
  return {
    chain: "IT_REQUISITION",
    canView(a, id, p) {
      const r = store(deps, a).find(table, id);
      return r?.project_id === p && eligible(store(deps, a), a, r);
    },
    details(d) {
      const r = store(deps, { companyId: d.company_id }).find(table, d.doc_id);
      return {
        ops: [
          r.title,
          r.reference,
          ...Object.entries(JSON.parse(r.details)).map(
            ([k, v]) => k + " · " + v,
          ),
        ],
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        r = s.find(table, d.doc_id);
      if (d.status === "APPROVED") {
        const approvals = s.all(
          "SELECT role FROM wf_history WHERE instance_id=? AND cycle=? AND action='approve' ORDER BY ordinal",
          d.id,
          d.cycle,
        );
        const finalRole =
          JSON.parse(d.context).reasonType === "director" ? "DIR" : "PD";
        check(
          ["HRMGR", "COMMGR"].includes(approvals[0]?.role) &&
            approvals.at(-1)?.role === finalRole,
          403,
          "Management approval required",
        );
        const owner = s.role("ITADMIN", r.project_id, r.owner_id);
        check(owner, 409, "IT Admin required");
        s.assign(
          "fulfil:" + r.id,
          owner.id,
          r.project_id,
          "iam",
          "IT · " + r.title,
          r.reference,
          r.due_on,
          "/admin/it-requisitions?id=" + r.id,
          "iam.requisition.fulfil",
        );
      }
      s.save(
        table,
        {
          state:
            d.status === "APPROVED"
              ? "IT"
              : d.status === "SUBMITTED"
                ? "Management"
                : d.status,
        },
        r,
      );
    },
  };
}
function revokeTokens(deps, s, id) {
  for (const t of [
    "iam_sessions",
    "iam_devices",
    "iam_challenges",
    "iam_backup_codes",
  ])
    deps.db
      .prepare("DELETE FROM " + t + " WHERE company_id=? AND user_id=?")
      .run(s.c, id);
}
export function fulfil(deps, a, id, b) {
  const s = store(deps, a),
    r = s.find(table, id);
  check(
    r?.kind_detail &&
      can(a, "iam.requisition.fulfil", { projectId: r.project_id }) &&
      r.owner_id !== s.me &&
      r.subject_id !== s.me,
    403,
    "Independent IT Admin required",
  );
  check(
    r.state === "IT" &&
      s.one(
        "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type='IT_REQUISITION' AND doc_id=? AND status='APPROVED' AND deleted_at IS NULL",
        s.c,
        id,
      ),
    409,
    "Management approval required",
  );
  check(
    b.checked === true && valid(b.evidence) && valid(b.done),
    422,
    "Complete checklist and record evidence",
  );
  check(
    !s.one(
      "SELECT 1 FROM wf_history h JOIN wf_instances w ON h.instance_id=w.id AND h.cycle=w.cycle WHERE w.company_id=? AND w.doc_id=? AND w.doc_type='IT_REQUISITION' AND h.action='approve' AND h.created_by=?",
      s.c,
      id,
      s.me,
    ),
    403,
    "Approver cannot fulfil the request",
  );
  const k = r.kind_detail,
    info = JSON.parse(r.details),
    p = r.project_id,
    target = info.destination || p,
    at = instant(deps);
  let uid = r.subject_id;
  if (k === "account") {
    check(
      s.find("hr_onboarding", info.staffId) &&
        s.find("hr_people", info.staffId) &&
        !s.one(
          "SELECT 1 FROM iam_users WHERE login=? OR staff_id=? OR lower(email)=lower(?)",
          info.login,
          info.staffId,
          info.email,
        ),
      409,
      "Check joiner and unique login",
    );
    uid = s.c + ":" + info.login;
    s.save(
      "iam_users",
      {
        login: info.login,
        email: info.email,
        name: info.name,
        designation: s.one(
          "SELECT designation FROM iam_roles WHERE id=?",
          info.role,
        ).designation,
        password_hash: hash(randomUUID()),
        staff_id: info.staffId,
        requisition_id: id,
      },
      null,
      uid,
      false,
    );
    writeAudit(
      deps.db,
      s.c,
      "iam_users",
      uid,
      null,
      { requisition: id, login: info.login },
      s.me,
    );
  }
  const user = s.find("iam_users", uid);
  check(user, 409, "Account unavailable");
  if (grants.includes(k)) {
    check(!info.endDate || info.endDate >= today(deps), 409, "Access expired");
    check(roleExists(s, info.role));
    const prior = s.one(
      "SELECT * FROM iam_assignments WHERE user_id=? AND role_code=? AND project_id=? AND company_id=?",
      uid,
      info.role,
      target,
      s.c,
    );
    check(
      !prior ||
        prior.deleted_at ||
        (prior.expires_on && prior.expires_on < today(deps)),
      409,
      "Role already held",
    );
    s.save(
      "iam_assignments",
      {
        user_id: uid,
        role_code: info.role,
        project_id: target,
        site_code: info.site ?? null,
        requisition_id: id,
        expires_on: info.endDate ?? null,
        deleted_at: null,
      },
      prior,
    );
    if (k === "transfer")
      s.save("iam_transfer_events", {
        user_id: uid,
        last_day: info.lastDay,
        project_id: p,
        destination: target,
      });
  }
  if (k === "limit") {
    const old = s.one(
      "SELECT * FROM wf_authority_limits WHERE company_id=? AND user_id=? AND role=? AND deleted_at IS NULL",
      s.c,
      uid,
      info.role,
    );
    s.save(
      "wf_authority_limits",
      { user_id: uid, role: info.role, max_paise: info.limitPaise },
      old,
    );
  }
  if (k === "removal") {
    const rows = s
      .all(
        "SELECT * FROM iam_assignments WHERE company_id=? AND user_id=? AND deleted_at IS NULL",
        s.c,
        uid,
      )
      .filter(
        (x) =>
          info.exit ||
          (x.project_id === p && (!info.role || info.role === x.role_code)),
      );
    check(rows.length || info.exit, 409, "No matching assignment");
    for (const row of rows) s.save("iam_assignments", { deleted_at: at }, row);
  }
  if (["removal", "device", "factor", "password"].includes(k))
    revokeTokens(deps, s, uid);
  if (info.exit || k === "password" || k === "factor") {
    const change = info.exit
      ? { deleted_at: at }
      : k === "password"
        ? { password_hash: hash(randomUUID()), attempts: 0, locked_until: 0 }
        : { totp: null, last_step: -1 };
    s.save("iam_users", change, user, uid, false);
    writeAudit(
      deps.db,
      s.c,
      "iam_users",
      uid,
      null,
      { requisition: id, action: k },
      s.me,
    );
  }
  s.save(
    table,
    {
      state: "Done",
      subject_id: uid,
      evidence: JSON.stringify({ done: b.done, evidence: b.evidence }),
      fulfilled_by: s.me,
    },
    r,
  );
  emit(deps, a, "iam.requisition.fulfilled", {
    id,
    projectId: p,
    requester: r.owner_id,
    subject: uid,
  });
  s.finish("fulfil:" + id);
  for (const recipient of new Set([r.owner_id, uid])) {
    const person = s.person(recipient);
    const project =
      person &&
      [target, p, ...projects(s).map((x) => x.code)].find((projectId) =>
        can(person, "ui.home.view", { projectId }),
      );
    if (project)
      s.assign(
        "it-done:" + id + ":" + recipient,
        recipient,
        project,
        "iam",
        "IT completed · " + r.title,
        r.number,
        today(deps),
        recipient === uid ? "/me" : "/admin/it-requisitions?id=" + id,
      );
  }
  return { id, state: "Done", subjectId: uid };
}
export function processDepartures(deps, a) {
  const s = store(deps, a),
    day = today(deps);
  for (const r of s.all(
    "SELECT * FROM iam_assignments WHERE company_id=? AND expires_on<? AND deleted_at IS NULL",
    s.c,
    day,
  ))
    atomic(deps.db, () =>
      s.save("iam_assignments", { deleted_at: instant(deps) }, r),
    );
  const exits = s.all(
    "SELECT id,person_code,project_id,event_on last_day FROM hr_cases WHERE company_id=? AND kind='exit' AND state='Cleared' AND event_on<=? AND deleted_at IS NULL",
    s.c,
    day,
  );
  const transfers = s.all(
    "SELECT * FROM iam_transfer_events WHERE company_id=? AND last_day<=? AND deleted_at IS NULL",
    s.c,
    day,
  );
  for (const r of [...exits, ...transfers]) {
    const p = r.project_id,
      uid = r.user_id || staffLink(deps, a, p, r.person_code);
    if (
      !uid ||
      !s.person(uid) ||
      s.one(
        "SELECT 1 FROM iam_access_requests WHERE company_id=? AND source_ref=?",
        s.c,
        r.id,
      )
    )
      continue;
    const manager = s.role("HRMGR", p, uid) || s.role("PM", p, uid);
    if (manager)
      atomic(deps.db, () =>
        raise(
          deps,
          s.person(manager.id),
          {
            kind: "removal",
            projectId: p,
            subjectId: uid,
            reason: (r.user_id ? "Transfer" : "HR exit") + " · " + r.last_day,
          },
          "departure:" + r.id,
          { id: r.id, due: r.last_day, exit: !r.user_id },
        ),
      );
  }
}
