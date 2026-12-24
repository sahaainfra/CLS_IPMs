import { randomUUID } from "node:crypto";
import { todayIST } from "../../../shared/today.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, instant, offset, store } from "../updates/store.js";
import { calendarFor, openYear } from "./calendar.js";
import { isEnabled } from "./flags.js";

// Company holidays: the HR manager writes them, the Director approves them.
export const declare = "core.company_holiday.declare";
export const nationalWarning =
  "Working on a national holiday may need extra pay or another day off under labour law. Check with your labour adviser.";
const table = "core_company_holidays",
  weekTable = "core_work_weeks",
  national = ["01-26", "08-15", "10-02"];
const scopes = ["COMPANY", "STATE", "PROJECT", "SITE"];
export const projectCodes = (s) =>
  s
    .all(
      "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .map((p) => p.code);
const everywhere = (s, a, permission) => {
  const codes = projectCodes(s);
  return (
    codes.length > 0 &&
    codes.every((projectId) => can(a, permission, { projectId }))
  );
};
// A project HR manager speaks for that project only.
function owner(s, a, scope, id, permission = declare) {
  if (scope === "PROJECT") {
    check(projectCodes(s).includes(id), 422, "Choose a project");
    return can(a, permission, { projectId: id });
  }
  if (scope === "SITE") {
    const site = s.find("proj_sites", id);
    check(site, 422, "Choose a site");
    return can(a, permission, { projectId: site.project_id });
  }
  if (scope === "STATE")
    check(
      s.one("SELECT 1 FROM core_states WHERE code=?", id),
      422,
      "Choose a state",
    );
  else check(scope === "COMPANY" && id === "", 422, "Choose a scope");
  return everywhere(s, a, permission);
}
const isNational = (s, day) =>
  national.includes(day.slice(5)) ||
  !!s.one(
    "SELECT 1 FROM core_state_holidays WHERE company_id=? AND holiday_on=? AND kind='NATIONAL' AND deleted_at IS NULL",
    s.c,
    day,
  );
const text = (value, max = 200) => {
  check(value == null || typeof value === "string", 422, "Invalid text");
  const clean = (value ?? "").trim();
  check(clean.length <= max, 422, "Text too long");
  return clean || null;
};
export function saveDrafts(deps, a, body) {
  const s = store(deps, a),
    rows = body?.rows ?? [],
    weeks = body?.weeks ?? [];
  check(
    Array.isArray(rows) &&
      Array.isArray(weeks) &&
      rows.length + weeks.length > 0 &&
      rows.length <= 200 &&
      weeks.length <= 20,
    422,
    "Choose at least one day",
  );
  return atomic(deps.db, () => {
    let warning = null;
    const place = (r) => {
      check(scopes.includes(r?.scope), 422, "Choose a scope");
      const id = r.scope === "COMPANY" ? "" : r.scopeId;
      check(r.scope === "COMPANY" || valid(id), 422, "Choose a scope");
      check(owner(s, a, r.scope, id), 403, "Access denied");
      return id;
    };
    const ids = rows.map((r) => {
      const scopeId = place(r);
      check(date(r.date), 422, "Invalid date");
      const old = s.one(
        "SELECT * FROM core_company_holidays WHERE company_id=? AND scope=? AND scope_id=? AND holiday_on=? AND state IN ('Draft','Submitted') AND deleted_at IS NULL",
        s.c,
        r.scope,
        scopeId,
        r.date,
      );
      check(old?.state !== "Submitted", 409, "Waiting for approval");
      // "Not said" takes a draft away again.
      if (r.decision === null) {
        if (old) s.save(table, { deleted_at: instant(deps) }, old);
        return old?.id ?? null;
      }
      check(
        ["HOLIDAY", "WORKING"].includes(r.decision),
        422,
        "Choose Holiday or Working",
      );
      const name = text(r.name),
        reason = text(r.reason, 500);
      check(name, 422, "Enter a name");
      if (r.decision === "WORKING" && isNational(s, r.date)) {
        warning = nationalWarning;
        check(reason, 422, "Enter a reason for working on a national holiday");
      }
      return s.save(
        table,
        {
          scope: r.scope,
          scope_id: scopeId,
          holiday_on: r.date,
          name,
          name_te: text(r.nameTe),
          decision: r.decision,
          sites_work: Number(r.decision === "HOLIDAY" && r.sitesWork === true),
          state: "Draft",
          reason,
        },
        old,
      );
    });
    for (const w of weeks) {
      const scopeId = place(w);
      check(
        date(w.from) &&
          Array.isArray(w.offDays) &&
          w.offDays.length < 7 &&
          w.offDays.every((d) => Number.isInteger(d) && d >= 0 && d < 7),
        422,
        "Check the weekly off days",
      );
      const old = s.one(
        "SELECT * FROM core_work_weeks WHERE company_id=? AND scope=? AND scope_id=? AND from_on=? AND state IN ('Draft','Submitted') AND deleted_at IS NULL",
        s.c,
        w.scope,
        scopeId,
        w.from,
      );
      check(old?.state !== "Submitted", 409, "Waiting for approval");
      s.save(
        weekTable,
        {
          scope: w.scope,
          scope_id: scopeId,
          off_days: JSON.stringify([...new Set(w.offDays)].sort()),
          from_on: w.from,
          state: "Draft",
          reason: text(w.reason, 500),
        },
        old,
      );
    }
    return { ids: ids.filter(Boolean), warning };
  });
}
const inBatch = (s, id) => [
  ...s
    .all(
      "SELECT * FROM core_company_holidays WHERE company_id=? AND batch_id=? AND deleted_at IS NULL ORDER BY holiday_on",
      s.c,
      id,
    )
    .map((row) => ({ table, row })),
  ...s
    .all(
      "SELECT * FROM core_work_weeks WHERE company_id=? AND batch_id=? AND deleted_at IS NULL ORDER BY from_on",
      s.c,
      id,
    )
    .map((row) => ({ table: weekTable, row })),
];
export function submitDrafts(deps, a, key) {
  const s = store(deps, a);
  return atomic(deps.db, () => {
    const drafts = [table, weekTable].flatMap((name) =>
      s
        .all(
          "SELECT * FROM " +
            name +
            " WHERE company_id=? AND state='Draft' AND created_by=? AND deleted_at IS NULL",
          s.c,
          s.me,
        )
        .filter((r) => owner(s, a, r.scope, r.scope_id))
        .map((row) => ({ table: name, row })),
    );
    check(drafts.length, 409, "Nothing to submit");
    const flow = workflow(deps),
      batches = [];
    // A returned list goes back into its own approval.
    for (const id of new Set(
      drafts.map((d) => d.row.batch_id).filter(Boolean),
    )) {
      const { instanceId } = flow.protocol(a, {
        docType: "CORE_HOLIDAY",
        docId: id,
      });
      flow.transition(a, instanceId, "resubmit", {}, key + ":" + id);
      batches.push(id);
    }
    const fresh = drafts.filter((d) => !d.row.batch_id);
    if (fresh.length) {
      const batch = randomUUID();
      for (const { table: name, row } of fresh)
        s.save(name, { state: "Submitted", batch_id: batch }, row);
      const project = projectCodes(s).find((projectId) =>
        can(a, declare, { projectId }),
      );
      const days = fresh.map((d) => d.row.holiday_on ?? d.row.from_on).sort();
      flow.submit(
        a,
        {
          docType: "CORE_HOLIDAY",
          docId: batch,
          docNo: "Company holidays · " + days[0],
          projectId: project,
          amount: 0,
        },
        key,
      );
      batches.push(batch);
    }
    return { batches };
  });
}
function peopleIn(deps, s, rows, day) {
  const calendar = calendarFor(deps, s.c);
  return s
    .all(
      "SELECT id FROM iam_users WHERE company_id=? AND deleted_at IS NULL ORDER BY id",
      s.c,
    )
    .map(({ id }) => s.person(id))
    .filter((u) => u?.roles.length)
    .map((user) => ({ user, at: calendar.place({ person: user.userId }, day) }))
    .filter(({ at }) =>
      rows.some(
        (r) =>
          r.scope === "COMPANY" ||
          at[{ STATE: "state", PROJECT: "project", SITE: "site" }[r.scope]] ===
            r.scope_id,
      ),
    );
}
const listeners = new Set();
// Modules that keep dates may look at them again after a decision.
export const onHolidayApproval = (fn) => listeners.add(fn);
export function holidayResolver(deps) {
  return {
    chain: "CORE_HOLIDAY",
    companyWide: true,
    canView: (a, id) =>
      isEnabled(deps.db, "ff.core.calendar", deps.config.mode, a.companyId) &&
      (can(a, declare) || a.roles.some((r) => r.code === "DIR")) &&
      inBatch(store(deps, a), id).length > 0,
    details: (d) => {
      const list = inBatch(store(deps, { companyId: d.company_id }), d.doc_id);
      return {
        days: list
          .filter((x) => x.table === table)
          .map(({ row }) =>
            [
              row.holiday_on,
              row.name,
              row.decision === "WORKING"
                ? "Working"
                : row.sites_work
                  ? "Holiday, sites still work"
                  : "Holiday",
              row.scope_id || "Company",
              row.reason,
            ]
              .filter(Boolean)
              .join(" · "),
          ),
        weeks: list
          .filter((x) => x.table === weekTable)
          .map(({ row }) =>
            [row.from_on, row.off_days, row.scope_id || "Company"].join(" · "),
          ),
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        list = inBatch(s, d.doc_id);
      const state = {
        SUBMITTED: "Submitted",
        RETURNED: "Draft",
        REJECTED: "Withdrawn",
        WITHDRAWN: "Withdrawn",
        APPROVED: "Approved",
      }[d.status];
      const at = instant(deps);
      for (const { table: name, row } of list) {
        if (row.state === state) continue;
        if (state === "Approved" && name === table)
          for (const old of s.all(
            "SELECT * FROM core_company_holidays WHERE company_id=? AND scope=? AND scope_id=? AND holiday_on=? AND state='Approved' AND id<>? AND deleted_at IS NULL",
            s.c,
            row.scope,
            row.scope_id,
            row.holiday_on,
            row.id,
          ))
            s.save(table, { state: "Withdrawn", replaced_by: row.id }, old);
        s.save(
          name,
          { state, ...(state === "Approved" ? { approved_at: at } : {}) },
          row,
        );
      }
      if (state !== "Approved") return;
      const days = list.filter((x) => x.table === table).map((x) => x.row),
        first = list.map((x) => x.row.holiday_on ?? x.row.from_on).sort()[0];
      const detail =
        days
          .slice(0, 3)
          .map((r) => r.holiday_on + " " + r.name)
          .join(", ") + (days.length > 3 ? " +" + (days.length - 3) : "");
      for (const { user, at: place } of peopleIn(
        deps,
        s,
        list.map((x) => x.row),
        first,
      )) {
        const project = [place.project, ...projectCodes(s)].find(
          (projectId) => projectId && can(user, "ui.home.view", { projectId }),
        );
        if (project)
          s.assign(
            "holiday-news:" + d.doc_id + ":" + user.userId,
            user.userId,
            project,
            "core",
            "Company holidays changed",
            detail || "Weekly off changed",
            first,
            "/calendar?date=" + first,
          );
      }
      for (const fn of listeners) fn(deps, a);
    },
  };
}
export function board(deps, a, query = {}) {
  const s = store(deps, a),
    today = todayIST((deps.clock ?? Date.now)());
  const year = query.year ? Number(query.year) : openYear(deps.db, s.c, today);
  check(
    Number.isInteger(year) && year > 1999 && year < 2200,
    422,
    "Invalid year",
  );
  const projects = s
    .all(
      "SELECT code,name,COALESCE(state_code,'MP') AS state FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter((p) => can(a, declare, { projectId: p.code }));
  const company = everywhere(s, a, declare);
  const states = s.all(
    "SELECT code,name FROM core_states WHERE deleted_at IS NULL ORDER BY position",
  );
  const calendar = calendarFor(deps, s.c);
  let scope = query.scope || (company ? "STATE" : "PROJECT"),
    id = query.scopeId;
  if (!id)
    id =
      scope === "STATE"
        ? (projects[0]?.state ?? "MP")
        : scope === "PROJECT"
          ? projects[0]?.code
          : "";
  check(owner(s, a, scope, id), 403, "Access denied");
  const at = calendar.place(
    { STATE: { state: id }, PROJECT: { project: id }, SITE: { site: id } }[
      scope
    ],
    today,
  );
  const lists = s.all(
    `SELECT holiday_on AS date,name_en AS en,name_te AS te,name_hi AS hi,kind,moon,verified_at IS NOT NULL AS verified,origin FROM core_state_holidays
 WHERE company_id=? AND kind IN ('NATIONAL','GENERAL') AND deleted_at IS NULL AND ${scope === "COMPANY" ? "holiday_year=?" : "state_code=? AND holiday_year=?"} ORDER BY holiday_on,name_en`,
    s.c,
    ...(scope === "COMPANY" ? [year] : [at.state, year]),
  );
  const decided = s.all(
    "SELECT id,scope,scope_id AS scopeId,holiday_on AS date,name,name_te AS te,decision,sites_work AS sitesWork,state,reason,note FROM core_company_holidays WHERE company_id=? AND holiday_on BETWEEN ? AND ? AND state<>'Withdrawn' AND deleted_at IS NULL ORDER BY holiday_on,created_at",
    s.c,
    year + "-01-01",
    year + "-12-31",
  );
  const mine = (r) => r.scope === scope && r.scopeId === id;
  const days = new Map();
  for (const h of lists) {
    if (!days.has(h.date)) days.set(h.date, { date: h.date, names: [] });
    const names = days.get(h.date).names;
    if (!names.some((n) => n.en === h.en)) names.push(h);
  }
  const where =
    scope === "COMPANY"
      ? {}
      : { STATE: { state: id }, PROJECT: { project: id }, SITE: { site: id } }[
          scope
        ];
  const festivals = [...days.values()]
    .sort((x, y) => x.date.localeCompare(y.date))
    .map((d) => {
      const result = calendar.dayStatus(where, d.date);
      return {
        ...d,
        national: isNational(s, d.date),
        draft:
          decided.find(
            (r) => mine(r) && r.date === d.date && r.state !== "Approved",
          ) ?? null,
        decision: result.reasons.find((r) => r.kind === "COMPANY") ?? null,
        own:
          decided.find(
            (r) => mine(r) && r.date === d.date && r.state === "Approved",
          ) ?? null,
        weeklyOff: calendar
          .offDays(where, d.date)
          .includes(new Date(d.date).getUTCDay()),
      };
    });
  const until = offset(today, 60);
  // Days still not said, whatever year is on the screen.
  const open = new Set(
    s
      .all(
        "SELECT DISTINCT holiday_on AS date FROM core_state_holidays WHERE company_id=? AND kind IN ('NATIONAL','GENERAL') AND deleted_at IS NULL AND holiday_on BETWEEN ? AND ? AND (?='' OR state_code=?)",
        s.c,
        today,
        until,
        at.state ?? "",
        at.state ?? "",
      )
      .map((r) => r.date)
      .filter((d) =>
        scope === "COMPANY"
          ? !decided.some((r) => r.date === d && r.state === "Approved")
          : calendar.dayStatus(where, d).status === "NOT_DECIDED",
      ),
  );
  const sites = s
    .all(
      "SELECT id,name,project_id AS project FROM proj_sites WHERE company_id=? AND deleted_at IS NULL ORDER BY project_id,code",
      s.c,
    )
    .filter((x) => projects.some((p) => p.code === x.project));
  return {
    today,
    year,
    scope,
    scopeId: id,
    company,
    states: company
      ? states.filter(
          (x) =>
            x.code === "MP" ||
            projects.some((p) => p.state === x.code) ||
            s.one(
              "SELECT 1 FROM core_state_holidays WHERE company_id=? AND state_code=? AND deleted_at IS NULL",
              s.c,
              x.code,
            ),
        )
      : [],
    projects,
    sites,
    festivals,
    other: decided.filter(
      (r) =>
        !days.has(r.date) &&
        (mine(r) ||
          r.scope === "COMPANY" ||
          (r.scope === "STATE" && r.scopeId === at.state)),
    ),
    offDays: calendar.offDays(where, today),
    weeks: s
      .all(
        "SELECT scope,scope_id AS scopeId,off_days AS off,from_on AS 'from',state FROM core_work_weeks WHERE company_id=? AND state<>'Withdrawn' AND deleted_at IS NULL ORDER BY from_on DESC",
        s.c,
      )
      .filter(mine)
      .map((w) => ({ ...w, off: JSON.parse(w.off) })),
    notSaid: open.size,
    drafts: [table, weekTable].reduce(
      (n, name) =>
        n +
        s.one(
          "SELECT count(*) AS n FROM " +
            name +
            " WHERE company_id=? AND state='Draft' AND created_by=? AND deleted_at IS NULL",
          s.c,
          s.me,
        ).n,
      0,
    ),
    waiting: s.one(
      "SELECT count(*) AS n FROM core_company_holidays WHERE company_id=? AND state='Submitted' AND deleted_at IS NULL",
      s.c,
    ).n,
    warning: nationalWarning,
  };
}
// The news item of a past holiday leaves My work by itself.
export function clearNews(deps, a) {
  const s = store(deps, a),
    today = todayIST((deps.clock ?? Date.now)());
  for (const { id } of s.all(
    "SELECT id FROM ui_work_items WHERE company_id=? AND id LIKE 'holiday-news:%' AND completed_at IS NULL AND due<?",
    s.c,
    today,
  ))
    s.finish(id);
}
