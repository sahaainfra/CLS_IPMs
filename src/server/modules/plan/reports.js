import { createHash } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { files } from "../core/files/service.js";
import { date } from "../hr/validators.js";
import { offset } from "../updates/store.js";
import { check } from "../eng/validators.js";
import { scope, rows } from "./service.js";
import { guard, readPages } from "./routes.js";
import { compareBaselines, visible } from "./revisions.js";
import { loading } from "./material.js";
import { todayIST } from "../../../shared/today.js";
const catalog = [
  [
    "programme",
    "Programme (Gantt print)",
    "programme",
    "code title starts finish gantt",
    "schedule.print",
  ],
  [
    "activities",
    "Activity list by WBS",
    "activities",
    "wbs_code code title starts finish state",
  ],
  [
    "critical",
    "Critical path and float",
    "critical",
    "code title starts finish float",
  ],
  [
    "quality",
    "Schedule quality check",
    "activities",
    "code title starts finish issue",
  ],
  [
    "milestones",
    "Milestone status",
    "milestones",
    "code contract baseline forecast achieved word value ld",
    "baseline.view",
  ],
  [
    "ld",
    "LD exposure and payment milestones",
    "milestones",
    "code contract forecast word payment ld",
    "baseline.view",
    "delay",
  ],
  [
    "revisions",
    "Baseline revision register",
    "baselines",
    "reference revision kindLabel reason finish_date approvals",
    "baseline.view",
  ],
  [
    "compare",
    "Revision compare",
    "baselines",
    "code oldDate newDate delta word",
    "baseline.view",
  ],
  [
    "revision-summary",
    "Revision summary",
    "baselines",
    "revision reason moves savedPaise overheadPaise approvals",
    "baseline.view",
  ],
  [
    "lookahead",
    "Look-ahead (6 weeks)",
    "lookahead/board",
    "code title starts finish state",
    "lookahead.view",
    "weekly",
  ],
  [
    "constraints",
    "Constraint log",
    "constraints",
    "code title owner due state",
    "constraint.view",
    "weekly",
  ],
  [
    "weekly",
    "Weekly work plan",
    "weekly",
    "reference week code title planned_on done miss",
    "weekly_plan.view",
    "weekly",
  ],
  [
    "ppc",
    "PPC and reasons for misses",
    "ppc",
    "week total done ppc reasons",
    "weekly_plan.view",
    "weekly",
  ],
  [
    "delays",
    "Delay register",
    "delays",
    "reference title from to cause days impactDays status",
    "delay.view",
    "delay",
  ],
  [
    "delay-summary",
    "Delay summary",
    "delay-summary",
    "cause days impactDays",
    "delay.view",
    "delay",
  ],
  [
    "tia",
    "Time impact analysis",
    "tia",
    "reference title from to before after impactDays analysis",
    "delay.analyse",
    "delay",
  ],
  [
    "claim",
    "EOT claim pack",
    "delays",
    "reference title impactDays before after analysis caption photo",
    "delay.view",
    "delay",
  ],
  [
    "histogram",
    "Resource histogram",
    "histogram",
    "month resource unit quantity",
    "resource.view",
  ],
  [
    "material-plan",
    "Material plan by month",
    "histogram",
    "month wbsCode item quantity unit amountPaise result",
    "resource.view",
  ],
  [
    "cost",
    "Cost by month against budget phasing",
    "histogram",
    "month amountPaise budgetPaise",
    "resource.view",
  ],
  [
    "photos",
    "Photo progress report",
    "weekly",
    "week code caption uploadedBy photo",
    "weekly_plan.view",
    "weekly",
  ],
].map(
  ([key, title, page, fields, right = "schedule.view", chain = "plan"]) => ({
    key,
    title,
    page,
    fields,
    right: "plan." + right,
    chain,
  }),
);
export const planPermissions = Object.fromEntries(
  catalog.map((r) => ["planning-" + r.key, r.right]),
);
const money = new Set([
  "value",
  "ld",
  "payment",
  "savedPaise",
  "overheadPaise",
  "amountPaise",
  "budgetPaise",
]);
const dayKeys = new Set(
  "starts finish contract baseline forecast achieved finish_date oldDate newDate week due planned_on from to before after".split(
    " ",
  ),
);
export function planReport(deps, actor, key, q) {
  const g = scope(deps, actor, q.projectId);
  check(g.projectId !== "all", 422, "Choose one project");
  const canRead = (right) => can(actor, right, { projectId: g.projectId });
  const allowed = catalog.filter((r) => {
    if (
      !canRead(r.right) ||
      (["claim", "photos"].includes(r.key) && !canRead("core.file.view")) ||
      (r.key === "tia" && !canRead("plan.delay.view"))
    )
      return false;
    try {
      guard(g, r.page);
      return true;
    } catch {
      return false;
    }
  });
  const docs = rows(g, "documents"),
    schedules = docs.filter((d) => d.kind === "SCHEDULE"),
    bases = visible(g)
      ? docs
          .filter((d) => d.kind === "BASELINE")
          .sort((a, b) => b.baseline_no - a.baseline_no)
      : [];
  const schedule = schedules.find((d) =>
      q.scheduleId ? d.id === q.scheduleId : d.state === "APPROVED",
    ),
    base = q.baselineId ? bases.find((d) => d.id === q.baselineId) : bases[0];
  check(
    (!q.scheduleId || schedule) && (!q.baselineId || base),
    422,
    "Check version",
  );
  const page = (p) => readPages(g, p, {}).groups[0];
  if (!key) {
    const options = (list) =>
      list.map(({ id, reference, state }) => ({ id, reference, state }));
    return {
      reports: allowed,
      schedules: options(schedules),
      delays: canRead("plan.delay.view")
        ? options(docs.filter((d) => d.kind === "DELAY"))
        : [],
      baselines: options(bases),
      forecast: schedule?.finish_date,
      late: schedule
        ? page("milestones").rows.filter((r) => r.delta > 0 && !r.achieved)
            .length
        : 0,
      ppc: allowed.some((r) => r.key === "ppc")
        ? page("ppc").rows[0]?.ppc
        : null,
      waiting: [...bases, ...schedules].filter((d) => d.state === "SUBMITTED")
        .length,
    };
  }
  const r = allowed.find((x) => x.key === key);
  check(r, 403, "Report access denied");
  check(
    schedule &&
      (!q.from || date(q.from)) &&
      (!q.to || date(q.to)) &&
      (!q.from || !q.to || q.from <= q.to),
    422,
    "Check schedule and period",
  );
  const inRange = (start, end = start) =>
    (!q.from || !end || todayIST(end) >= q.from) &&
    (!q.to || !start || todayIST(start) <= q.to);
  const info = readPages(
    g,
    r.page,
    ["programme", "activities", "critical", "milestones", "histogram"].includes(
      r.page,
    )
      ? { scheduleId: schedule.id }
      : {},
  ).groups[0];
  let data = info.rows,
    doc,
    docType;
  const thumbnails = {};
  const papers = ["claim", "delay-summary"].includes(key),
    includeOpen = papers && q.includeOpen === "1";
  check(!q.includeOpen || q.includeOpen === "1", 422, "Check the option");
  let open = false,
    leftOut = 0;
  function thumb(f) {
    if (f.thumbnailUrl) {
      thumbnails[f.id] = f.thumbnailUrl;
      return f.id;
    }
    return f.name;
  }
  if (["programme", "activities", "critical", "quality"].includes(key)) {
    doc = schedule;
    data = data.filter((a) => inRange(a.starts, a.finish));
    if (key === "programme")
      data = data.map((a) => ({
        ...a,
        gantt:
          " ".repeat(
            Math.min(
              32,
              Math.max(
                0,
                Math.floor(
                  (Date.parse(a.starts) -
                    Date.parse(schedule.starts || data[0].starts)) /
                    2592000000,
                ),
              ),
            ),
          ) +
          // The print fonts hold no block sign: long dashes join into a bar.
          "—".repeat(
            Math.min(
              12,
              1 +
                Math.floor(
                  (Date.parse(a.finish) - Date.parse(a.starts)) / 2592000000,
                ),
            ),
          ),
      }));
    if (key === "quality")
      data = data
        .map((a) => ({
          ...a,
          issue: [
            a.openEnd && "Open end",
            a.float < 0 && "Negative float",
            Date.parse(a.finish) - Date.parse(a.starts) > 30 * 86400000 &&
              "Long duration",
          ]
            .filter(Boolean)
            .join(", "),
        }))
        .filter((a) => a.issue);
  } else if (r.page === "milestones") {
    doc = base;
    // Summarise staged payment components once per parent stage.
    const stageGroups = new Map();
    for (const m of data) {
      const stage = m.code.match(/^S-\d+(?=-)/)?.[0] || m.code;
      if (!stageGroups.has(stage))
        stageGroups.set(stage, { ...m, code: stage });
      else {
        const x = stageGroups.get(stage);
        for (const k of ["value", "payment"]) x[k] = (x[k] || 0) + (m[k] || 0);
        if (!m.achieved) x.achieved = null;
        if (m.forecast > x.forecast) x.forecast = m.forecast;
        x.delta = Math.max(x.delta, m.delta);
        x.risk ||= m.risk;
      }
    }
    data = [...stageGroups.values()]
      .filter((m) => inRange(m.contract))
      .map((m) => ({
        ...m,
        word:
          m.delta > 0 && !m.achieved
            ? m.delta + " days late" + (m.risk ? " · At risk" : "")
            : m.status,
        ld: m.ld?.amount ?? (typeof m.ld === "number" ? m.ld : null),
      }));
  } else if (r.page === "baselines") {
    if (key === "compare") {
      const other = bases.find((d) =>
        q.otherId ? d.id === q.otherId : d.id !== base?.id,
      );
      data =
        base && other
          ? compareBaselines(g, {
              a: other.id,
              b: base.id,
              by: "milestone",
              only: "all",
            }).rows.filter((a) => inRange(a.newDate))
          : [];
    } else {
      if (key === "revision-summary" || q.baselineId) doc = base;
      data = data
        .filter((d) => (!doc || d.id === doc.id) && inRange(d.created_at))
        .map((d) => ({
          ...d,
          ...d.payload,
          reference: d.reference,
          revision: "Rev " + d.baseline_no,
          reason: d.payload.summary || d.payload.reason,
          moves: Object.entries(d.payload.milestoneDates || {})
            .map((x) => x.join(" "))
            .join(", "),
          approvals:
            d.protocol?.steps
              .filter((s) => s.by)
              .map((s) => s.by + " " + todayIST(s.at))
              .join(", ") || d.label,
        }));
    }
  } else if (r.page === "histogram") {
    const load = loading(g, schedule.id);
    if (key === "cost") data = load.months;
    if (key === "histogram" && load.rows.length)
      data = load.rows.map((l) => ({
        ...l,
        resource: l.item,
        quantity: l.quantityMilli / 1000,
      }));
    if (key === "material-plan")
      data = load.rows
        .filter((l) => l.kind === "Material")
        .map((l) => ({
          ...l,
          quantity: l.quantityMilli / 1000,
          result: l.gate.result,
        }));
    data = data.filter(
      (l) =>
        (!q.from || l.month >= q.from.slice(0, 7)) &&
        (!q.to || l.month <= q.to.slice(0, 7)),
    );
    if (key === "material-plan") {
      const months = new Set(data.map((l) => l.month));
      for (const m of months) {
        const approved = rows(g, "material_plans").find(
          (p) =>
            p.schedule_id === schedule.id &&
            p.month === m &&
            p.state === "APPROVED",
        );
        if (!approved) continue;
        if (months.size === 1) doc = { ...approved, kind: "MATERIAL" };
        data = data
          .filter((l) => l.month !== m)
          .concat(
            rows(g, "material_lines")
              .filter((l) => l.plan_id === approved.id)
              .map((l) => ({
                month: m,
                wbsCode: l.wbs_code,
                item: l.item,
                quantity: l.quantity_milli / 1000,
                unit: l.unit,
                amountPaise: l.amount_paise,
                result: JSON.parse(l.gate_detail).result,
              })),
          );
      }
    }
  } else if (key === "photos") {
    const seen = new Map();
    data = [];
    for (let i = 1; ; i++) {
      const batch = files(deps).list(
        actor,
        {
          projectId: g.projectId,
          planning: "1",
          size: "100",
          page: String(i),
          from: q.from || undefined,
          to: q.to || undefined,
        },
        true,
      );
      for (const f of batch.data) {
        const day = todayIST(f.meta.taken_at || f.received_at),
          week = offset(day, -((new Date(day).getUTCDay() + 6) % 7)),
          code = f.meta.activity_code,
          k = code + week;
        if (!code || seen.get(k) >= 2) continue;
        seen.set(k, (seen.get(k) || 0) + 1);
        data.push({
          week,
          code,
          caption: f.caption,
          uploadedBy: f.uploadedBy,
          photo: thumb(f),
        });
      }
      if (i * 100 >= batch.page.total) break;
    }
  } else if (r.chain === "delay") {
    data = data
      .filter((d) => inRange(d.payload.from, d.payload.to))
      .map((d) => ({
        ...d,
        ...d.payload,
        status: d.label,
        before: d.payload.analysis?.before,
        after: d.payload.analysis?.after,
        analysis: d.payload.analysis
          ? "Analysed: " + d.payload.analysis.impact + " days"
          : "Not analysed",
      }));
    if (["claim", "tia"].includes(key) && q.delayId)
      data = data.filter((d) => d.id === q.delayId);
    if (papers && !includeOpen) {
      const approved = data.filter((d) => d.state === "APPROVED");
      leftOut = data.length - approved.length;
      data = approved;
    }
    open = data.some((d) => d.state !== "APPROVED");
    if (key === "delay-summary")
      data = [
        ...new Map(
          data.map((d) => [
            JSON.stringify([d.cause, d.status]),
            [d.cause, d.status],
          ]),
        ).values(),
      ].map(([cause, status]) =>
        data
          .filter((d) => d.cause === cause && d.status === status)
          .reduce(
            (x, d) => ({
              cause,
              status,
              days: x.days + d.days,
              impactDays: x.impactDays + d.impactDays,
            }),
            { days: 0, impactDays: 0 },
          ),
      );
    if (["claim", "tia"].includes(key)) {
      if (data.length === 1) doc = data[0];
      if (key === "claim")
        data = data.flatMap((d) => {
          const proofs = files(deps).listFiles(actor, "plan_documents", d.id);
          return proofs.length
            ? proofs.map((f) => ({
                ...d,
                caption: f.caption,
                photo: thumb(f),
              }))
            : { ...d, caption: "No photo or file" };
        });
    }
  } else if (key === "weekly") {
    data = data.filter((d) =>
      inRange(d.payload.week, offset(d.payload.week, 6)),
    );
    if (data.length === 1) doc = data[0];
    data = data.flatMap((d) =>
      d.lines.map((l) => ({
        ...l,
        week: d.payload.week,
        reference: d.reference,
        done: l.done ? "Done" : "Open",
      })),
    );
  } else if (key === "ppc")
    data = data
      .filter((d) => inRange(d.week))
      .map((d) => ({
        ...d,
        reasons: Object.entries(d.misses)
          .map((x) => x.join(" × "))
          .join(", "),
      }));
  else data = data.filter((d) => inRange(d.starts || d.due, d.finish || d.due));
  const fields = r.fields.split(" ");
  if (includeOpen) fields.push("status");
  const columns = fields.map((k) => ({
    key: k,
    label: k
      .replace(/Paise$/, "")
      .replace(/_/g, " ")
      .replace(/^./, (c) => c.toUpperCase()),
    type: money.has(k) ? "money" : dayKeys.has(k) ? "date" : "text",
    width: ["title", "caption", "approvals", "reason", "item"].includes(k)
      ? 36
      : 18,
  }));
  const list = data.map((d) =>
    Object.fromEntries(columns.map((c) => [c.key, d[c.key] ?? null])),
  );
  const totals = { count: list.length };
  for (const c of columns)
    if (money.has(c.key) || ["days", "impactDays", "total"].includes(c.key))
      totals[c.key] = list.reduce((n, l) => n + (l[c.key] || 0), 0);
  // The claim pack repeats a delay for each photo. Its days count once.
  if (key === "claim")
    totals.impactDays = [
      ...new Map(data.map((d) => [d.id, d.impactDays])).values(),
    ].reduce((n, v) => n + v, 0);
  docType = doc && "PLAN_" + doc.kind;
  const single =
    doc && doc.state !== "DRAFT" ? { docType, docId: doc.id } : undefined;
  const signoff = single ? workflow(deps).signoff(actor, single) : null;
  if (signoff)
    signoff.approvedBy = signoff.approvedBy.filter(
      (s) => s.code !== "PCMGR" || doc.kind === "SCHEDULE",
    );
  const stamp =
    open || (doc && signoff?.status !== "APPROVED") ? "WAITING" : "";
  const note = leftOut
    ? leftOut +
      (leftOut === 1 ? " delay" : " delays") +
      " not approved " +
      (leftOut === 1 ? "is" : "are") +
      " left out"
    : "";
  const digest = createHash("sha256")
    .update(JSON.stringify([list, totals, signoff, ...(note ? [note] : [])]))
    .digest("hex");
  return {
    key,
    title: r.title,
    chain: r.chain,
    columns,
    rows: list,
    totals,
    digest,
    single,
    signoff,
    stamp,
    leftOut,
    note,
    thumbnails,
  };
}
