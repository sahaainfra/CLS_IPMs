import { standard } from "../../modules/updates/dashboard.js";
import { can } from "../authz/index.js";

function requireHome(condition, status, message) {
  if (!condition) throw Object.assign(Error(message), { status });
}

export function parseProjectId(projectId = "all") {
  requireHome(
    ["string", "number"].includes(typeof projectId) &&
      /^[\w-]{1,100}$/.test(String(projectId)),
    422,
    "Invalid projectId",
  );
  return String(projectId);
}

// Section providers receive the authorised scope before any query is run.
// Each tile gets its own (possibly narrower) scope and is lazy.
export function buildHome(
  actor,
  { module, projectId = "all", sections, deps = undefined, view = "" },
) {
  requireHome(actor?.userId && actor.companyId, 401, "Sign in required");
  const permission = sections.permission ?? module + ".home.view";
  requireHome(can(actor, permission), 403, "Home access denied");
  projectId = parseProjectId(projectId);
  const selected = sections.projects.filter(
    (p) =>
      (projectId === "all" ||
        [String(p.id), p.code].includes(String(projectId))) &&
      can(actor, permission, { projectId: p.code }),
  );
  requireHome(
    projectId === "all" || selected.length,
    403,
    "Project access denied",
  );
  const scope = {
    actor,
    projects: selected,
    asOf: new Date((sections.clock ?? Date.now)()).toISOString(),
  };
  const resolve = (fn, ctx = scope) =>
    typeof fn === "function" ? fn(ctx) : fn;
  const data = resolve(sections.load, scope) ?? sections;
  const tiles = [];
  for (const tile of data.tiles ?? []) {
    const { permission: right = permission, ...fields } = tile;
    const projects = selected.filter((p) =>
      can(actor, right, { projectId: p.code }),
    );
    if (!can(actor, right) || (!projects.length && selected.length)) continue;
    if (projects.length !== selected.length && typeof tile.value !== "function")
      continue;
    tiles.push({
      ...fields,
      value: resolve(tile.value, { ...scope, projects }),
    });
  }
  const result = {
    ...data.extra,
    module,
    projects: selected,
    tiles,
    chips: resolve(data.chips) ?? [],
    work: resolve(data.work) ?? [],
    chart: resolve(data.chart) ?? null,
    asOf: scope.asOf,
  };
  if (deps) result.standard = standard(deps, actor, result, view);
  return result;
}
