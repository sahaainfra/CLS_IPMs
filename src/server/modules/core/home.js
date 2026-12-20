import { can } from "../../platform/authz/index.js";
import { buildHome } from "../../platform/widgets/home.js";
import { check } from "../eng/validators.js";
import { isEnabled } from "./flags.js";
import { readSetup } from "./setup.js";

export const homePath = "/core/home";
export const homePermission = "core.settings.view";
const numbering = "core.numbering.view",
  fy = "core.fy.view",
  parameters = "core.param.view";
const destinations = {
  calendar: [homePermission, "/admin/holidays"],
  series: [numbering, "/admin/numbering"],
  gst: [parameters, "/admin/parameters"],
};
const steps = ["Draft", "Checked", "Approved", "Live"];
function projectData(deps, actor, code) {
  const { db } = deps;
  const allowed = (permission) => can(actor, permission, { projectId: code });
  const setup = readSetup(deps, actor, code);
  const records = setup.records.filter((r) => allowed(destinations[r.kind][0]));
  const work = records.map((r) => {
    const [permission, to] = destinations[r.kind];
    const status =
      r.step === "Live"
        ? "Done"
        : r.missing
          ? "Late"
          : r.approval === "SUBMITTED"
            ? "Waiting"
            : "Progress";
    return {
      id: r.code,
      project: code,
      title: r.title,
      meta: r.reference,
      owner: r.owner,
      due: r.dueOn,
      status,
      label: r.state,
      approval: r.approval,
      instanceId: r.instanceId,
      stepBar: { steps, at: steps.indexOf(r.step) },
      permission,
      to,
      link: to + "?" + new URLSearchParams({ project: code, id: r.code }),
    };
  });
  const chart = { Live: 0, "In review": 0, Draft: 0 };
  const bucket = (step) =>
    step === "Live" ? "Live" : step === "Draft" ? "Draft" : "In review";
  const holidays = setup.holidays.filter((h) =>
    h.date.startsWith("2027-"),
  ).length;
  chart.Live += holidays;
  const year = setup.years.at(-1);
  if (allowed(fy))
    chart.Live += setup.years.filter((y) => y.state === "Open").length;
  for (const r of records) if (r.kind === "calendar") chart[bucket(r.step)]++;
  if (allowed(numbering)) {
    const linked = new Map(records.map((r) => [r.id, r.step]));
    for (const s of setup.series) {
      if (!s.recordId) chart.Live++;
      else if (linked.has(s.recordId)) chart[bucket(linked.get(s.recordId))]++;
    }
  }
  if (allowed(parameters)) {
    const groups = db
      .prepare(
        `SELECT state,COUNT(*) AS n FROM core_parameters WHERE company_id=? AND project_id=? AND deleted_at IS NULL GROUP BY state
    UNION ALL SELECT CASE WHEN g.place_of_supply IS NULL THEN 'In review' ELSE 'Live' END AS state,COUNT(*) AS n
    FROM core_gst_items g JOIN core_setup_records r ON g.record_id=r.id AND r.deleted_at IS NULL
    WHERE g.company_id=? AND g.project_id=? AND g.deleted_at IS NULL GROUP BY g.place_of_supply`,
      )
      .all(actor.companyId, code, actor.companyId, code);
    for (const { state, n } of groups) chart[state] += n;
  }
  return {
    work,
    chart,
    year: year?.year,
    values: {
      series: setup.series.length,
      fy: year?.state ?? "—",
      holidays,
      checks: records.filter((r) => r.step === "Checked").length,
    },
    open: work.filter((r) => r.status !== "Done").length,
    late: work.filter((r) => r.status === "Late").length,
  };
}
export function coreHome(deps, actor, projectId = "all") {
  const { db, config, clock } = deps;
  check(actor?.userId, 401, "Sign in required");
  check(can(actor, homePermission), 403, "Company setup access denied");
  check(
    ["ff.core.p0103", "ff.core.setup"].every((f) =>
      isEnabled(db, f, config.mode, actor.companyId),
    ),
    404,
    "Company setup disabled",
  );
  const available = db
    .prepare(
      "SELECT code AS id,code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    )
    .all(actor.companyId)
    .filter((p) => can(actor, homePermission, { projectId: p.code }));
  return buildHome(actor, {
    deps,
    module: "core",
    projectId: projectId === "" ? "all" : projectId,
    sections: {
      permission: homePermission,
      clock,
      projects: available,
      load: ({ projects }) => {
        const rows = projects.map((p) => projectData(deps, actor, p.code));
        const work = rows.flatMap((r) => r.work);
        const byProject = Object.fromEntries(
          projects.map(({ code }, i) => [
            code,
            { open: rows[i].open, late: rows[i].late },
          ]),
        );
        const tiles = [];
        for (const [key, permission] of [
          ["series", numbering],
          ["fy", fy],
          ["holidays", homePermission],
          ["checks", parameters],
        ]) {
          if (
            !projects.every((p) =>
              can(actor, permission, { projectId: p.code }),
            )
          )
            continue;
          const values = rows.map((r) => r.values[key]);
          const years = [...new Set(rows.map((r) => r.year).filter(Boolean))];
          const value =
            key === "fy"
              ? projects.length === 1
                ? values[0]
                : years.join(", ") || "—"
              : values.reduce((sum, v) => sum + v, 0);
          tiles.push({ key, permission, value, values });
        }
        return {
          tiles,
          work,
          extra: { byProject, available },
          chips: ["All", "Late", "Waiting", "Done"].map((key) => ({
            key: key.toLowerCase(),
            count: work.filter((r) => key === "All" || r.status === key).length,
          })),
          chart: {
            titleKey: "Set-up items",
            data: ["Live", "In review", "Draft"].map((label) => [
              label,
              ...rows.map((r) => r.chart[label]),
            ]),
          },
        };
      },
    },
  });
}
export function mountCoreHome(api, deps) {
  api.get(homePath, (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json({ data: coreHome(deps, req.actor, req.query.projectId) });
  });
}
