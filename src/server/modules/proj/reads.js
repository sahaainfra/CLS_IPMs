import { weighted } from "./boqFromEstimate.js";
import { projectData, setupCheck } from "./setup.js";
import { today } from "../updates/store.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { rows, writers, ownerPermission, hasWbsBaseline } from "./provision.js";
import { operational, progress } from "./home.js";

function masters(s, code) {
  const details = rows(s, "proj_wbs_details", code);
  const wbs = rows(s, "proj_wbs", code).map((r) => {
    const d = details.find((item) => item.wbs_id === r.id);
    return {
      id: r.id,
      title: r.name,
      reference: r.code,
      version: r.version,
      number: r.number,
      drawing: d?.drawing,
      weight: d?.weight_bp == null ? null : d.weight_bp / 100,
      discipline: d?.discipline,
      controlAccount: !!d?.control_account,
      parentId: d?.parent_id,
      projectId: code,
    };
  });
  const sites = rows(s, "proj_sites", code).map((r) => ({
    id: r.id,
    title: r.name,
    reference: r.code,
    version: r.version,
    projectId: code,
  }));
  const items = rows(s, "proj_boq_items", code);
  const byVersion = Map.groupBy(items, (r) => r.record_id);
  const latest = items.at(-1);
  let allocations;
  if (latest) {
    allocations = rows(s, "proj_boq_allocations", code);
    weighted(
      wbs,
      rows(s, "proj_boq_lines", code).filter(
        (l) => l.record_id === latest.record_id,
      ),
      allocations,
    );
  }
  // Only pages displaying BOQ lines need the joined locations and allocations.
  let lines, splits;
  function lineItems(recordId) {
    lines ??= Map.groupBy(
      s.all(
        "SELECT l.*, m.site_id, x.name AS site FROM proj_boq_lines l LEFT JOIN proj_boq_locations m ON m.line_id=l.id AND m.project_id=l.project_id AND m.company_id=l.company_id AND m.deleted_at IS NULL LEFT JOIN proj_sites x ON x.id=m.site_id AND x.company_id=l.company_id AND x.project_id=l.project_id AND x.deleted_at IS NULL WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL ORDER BY l.record_id,l.wbs_id",
        s.c,
        code,
      ),
      (r) => r.record_id,
    );
    splits ??= Map.groupBy(
      allocations ?? rows(s, "proj_boq_allocations", code),
      (r) => r.line_id,
    );
    const pending = (byVersion.get(recordId) ?? [])
      .filter((i) => !i.line_id)
      .map((i) => ({
        id: i.id,
        itemCode: i.item_code,
        wbsCode: i.wbs_code,
        title: i.title,
        quantityMilli: i.quantity_milli,
        ratePaise: i.rate_paise,
        unit: i.unit,
        amountPaise: Math.round((i.quantity_milli * i.rate_paise) / 1000),
      }));
    return pending.concat(
      (lines.get(recordId) ?? []).map((i) => ({
        id: i.id,
        splits: (splits.get(i.id) ?? []).map((r) => ({
          siteId: r.site_id,
          wbsId: r.wbs_id,
          percent: r.share_bp / 100,
          amountPaise: r.amount_paise,
        })),
        siteId: i.site_id,
        site: i.site,
        drawing: wbs.find((w) => w.id === i.wbs_id)?.drawing,
        wbsId: i.wbs_id,
        itemCode: i.item_code,
        wbsCode: i.wbs_code || wbs.find((w) => w.id === i.wbs_id)?.reference,
        title: i.item_title || wbs.find((w) => w.id === i.wbs_id)?.title,
        unit: i.unit,
        ratePaise: i.rate_paise,
        quantityMilli: i.quantity_milli,
        amountPaise: Math.round((i.quantity_milli * i.rate_paise) / 1000),
      })),
    );
  }
  return { wbs, sites, byVersion, lineItems };
}
function comparison(g, code, docs, wbs, lineItems) {
  const pack = docs.find((d) => d.kind === "PACK" && d.state === "APPROVED");
  const imports = rows(g.s, "proj_contract_versions", code);
  const current = docs
    .filter((r) => !imports.some((v) => v.record_id === r.id))
    .find(
      (d) =>
        d.kind === "VERSION" && !["REJECTED", "WITHDRAWN"].includes(d.state),
    );
  if (!pack || !current) return [];
  const base = lineItems(pack.source_id),
    live = lineItems(current.id);
  const lines = wbs
    .map((w) => {
      const original = base.find((l) => l.wbsId === w.id)?.amountPaise ?? 0;
      const now = live.find((l) => l.wbsId === w.id)?.amountPaise ?? 0;
      return { title: w.title, original, now, variance: now - original };
    })
    .filter((l) => l.original || l.now);
  return [
    {
      projectId: code,
      id: pack.id,
      title: pack.title,
      reference: pack.reference,
      current: current.reference,
      state: current.state,
      original: pack.amount_paise,
      now: current.amount_paise,
      variance: current.amount_paise - pack.amount_paise,
      lines,
    },
  ];
}
export function readPage(g, q) {
  const { actor, s, page, projects } = g,
    { key, kind } = page;
  const filter = q.filter || "";
  check(
    !filter ||
      (key === "project" && filter === "setup") ||
      (key === "milestones" && ["month", "late"].includes(filter)),
    422,
    "Unknown filter",
  );
  check(!q.id || valid(q.id), 422, "Choose a record");
  const options = [],
    result = [];
  for (const p of projects) {
    const projectId = p.code;
    const { wbs, sites, byVersion, lineItems } = masters(s, projectId);
    const project = {
      projectId,
      name: p.name,
      report: progress(g, p),
      client: p.client,
      place: p.place,
      work: p.work,
      start: p.start_date,
      end: p.end_date,
      number: p.number,
    };
    const write =
      key !== "boq-reports" && can(actor, writers[kind], { projectId });
    const docs = rows(s, "proj_records", projectId).sort(
      (a, b) =>
        b.created_at.localeCompare(a.created_at) ||
        b.reference.localeCompare(a.reference),
    );
    const sources = docs
      .filter(
        (r) =>
          r.state === "APPROVED" &&
          ((kind === "ACTION" && r.kind === "MEETING") ||
            (kind === "PACK" && r.kind === "VERSION") ||
            (kind === "SETUP" && r.kind === "AWARD")),
      )
      .map((r) => ({
        id: r.id,
        title: r.reference + " · " + r.title,
        amountPaise: r.amount_paise,
      }));
    const owners =
      write &&
      [
        "ISSUE",
        "MILESTONE",
        "RISK",
        "CHANGE",
        "TEAM",
        "STAKEHOLDER",
        "MEETING",
        "ACTION",
      ].includes(kind)
        ? s
            .all(
              "SELECT id,name FROM iam_users WHERE company_id=? AND deleted_at IS NULL ORDER BY name",
              s.c,
            )
            .filter((u) =>
              can(s.person(u.id), "proj.project.view", { projectId }),
            )
        : [];
    const allowed = (key) => can(actor, key, { projectId });
    options.push({
      ...project,
      write,
      baselined: hasWbsBaseline(s, projectId),
      canImport: allowed("proj.boq.import"),
      canEstimate: allowed("est.estimate.view") && allowed("est.estimate.cost"),
      canManageWbs: allowed("proj.wbs.manage"),
      canMap: allowed("proj.boq.map"),
      hasAward: docs.some(
        (r) =>
          r.kind === "AWARD" &&
          r.state === "APPROVED" &&
          r.category === "Tender",
      ),
      versions: allowed("proj.version.view")
        ? docs
            .filter((r) => r.kind === "VERSION" && byVersion.has(r.id))
            .map((r) => ({ id: r.id, state: r.state, title: r.title }))
        : [],
      wbs,
      sites,
      sources,
      owners,
    });
    if (["map", "strip-chart", "project-360", "portfolio"].includes(key)) {
      const pins = rows(s, "proj_geofences", projectId);
      const layers = docs
        .filter((r) => r.kind === "LAYER" && r.state === "APPROVED")
        .map((r) => ({
          id: r.id,
          title: r.title,
          siteId: r.site_id,
          ...JSON.parse(r.setup),
        }))
        .filter((r) => r.visible);
      const issues = docs.filter(
        (r) =>
          r.kind === "ISSUE" &&
          ["ACTIVE", "APPROVED"].includes(r.state) &&
          r.progress_state !== "CLOSED",
      );
      result.push({
        ...project,
        id: p.id,
        title: p.name,
        sites: sites.map((r) => ({
          ...r,
          pin: pins.find((x) => x.site_id === r.id),
        })),
        layers,
        issues: issues.map((r) => ({
          id: r.id,
          title: r.title,
          due: r.due_on,
        })),
        late: operational(g, p).late.length,
        team: docs
          .filter((r) => r.kind === "TEAM" && r.state === "APPROVED")
          .map((r) => r.title),
      });
      continue;
    }
    if (key === "project") {
      const data = projectData({ ...g, projectId, projects: [p] });
      const gaps = data ? setupCheck(data).missing : ["Set up the contract"];
      if (filter === "setup" && data?.lifecycle !== "Setup" && !gaps.length)
        continue;
      result.push({
        gaps,
        hasContract: !!data,
        ...project,
        id: p.id,
        title: p.name,
        reference: p.number,
        wbs,
        sites,
        stores: rows(s, "proj_stores", projectId).map((r) => r.name),
      });
      continue;
    }
    if (key === "baseline-compare") {
      result.push(...comparison(g, projectId, docs, wbs, lineItems));
      continue;
    }
    if (kind === "WBS" || kind === "SITE") {
      result.push(
        ...(kind === "WBS" ? wbs : sites).map((r) => ({
          ...r,
          editable: write,
          parent: wbs.find((w) => w.id === r.parentId)?.title,
        })),
      );
      continue;
    }
    const operations = ["MILESTONE", "RISK", "CHANGE"].includes(kind)
      ? operational(g, p)
      : null;
    for (const d of docs.filter((d) => d.kind === kind)) {
      if (filter && !operations[filter].some((v) => v.id === d.id)) continue;
      const row = operations?.work.find((r) => r.id === d.id);
      const protocol = ["DRAFT", "ACTIVE", "SETUP"].includes(d.state)
        ? null
        : workflow(g.deps).protocol(actor, {
            docType: "PROJ_" + kind,
            docId: d.id,
          });
      const w = wbs.find((w) => w.id === d.wbs_id);
      const fields = d.setup ? JSON.parse(d.setup) : {};
      const closed = ["DONE", "CLOSED"].includes(d.progress_state);
      const status =
        ["ISSUE", "ACTION"].includes(kind) &&
        ["ACTIVE", "APPROVED"].includes(d.state)
          ? closed
            ? "Done"
            : d.due_on < today(g.deps)
              ? "Late"
              : "Open"
          : row?.label;
      result.push({
        projectId,
        id: d.id,
        kind,
        reference: d.reference,
        title: d.title,
        description: d.description,
        category: d.category,
        version: d.version,
        stage: d.stage,
        state: protocol?.status ?? d.state,
        due: d.due_on,
        ownerId: d.owner_id,
        owner: s.person(d.owner_id)?.name,
        status,
        ...(kind === "MEETING"
          ? {
              items: docs
                .filter((x) => x.kind === "ACTION" && x.source_id === d.id)
                .map((x) => ({
                  id: x.id,
                  title: x.title,
                  reference: x.reference,
                  due: x.due_on,
                })),
            }
          : {}),
        ...(kind === "RISK"
          ? {
              type: fields.type || "Risk",
              score: fields.likelihood
                ? fields.likelihood * fields.impact
                : null,
            }
          : {}),
        canComplete:
          ["RISK", "ACTION", "ISSUE"].includes(kind) &&
          ["ACTIVE", "APPROVED"].includes(d.state) &&
          !closed &&
          d.owner_id === s.me,
        canAssign: kind === "MEETING" && write,
        canSetup: can(actor, "proj.project.create", { projectId }),
        editable:
          key !== "boq-reports" &&
          allowed(ownerPermission(s, projectId, d)) &&
          s.me === d.created_by &&
          ["DRAFT", "RETURNED"].includes(d.state),
        actions: protocol?.canAct ?? [],
        waiting: protocol?.waitingWith?.step,
        workflowId: protocol?.instanceId,
        sourceId: d.source_id,
        source: docs.find((r) => r.id === d.source_id)?.reference,
        quantityMilli: d.quantity_milli,
        unit: d.unit,
        amountPaise: d.amount_paise,
        wbsId: d.wbs_id,
        siteId: d.site_id,
        wbs: w?.title,
        drawing: w?.drawing,
        site: sites.find((x) => x.id === d.site_id)?.title,
        lines: ["PACK", "VERSION"].includes(kind)
          ? lineItems(d.source_id || d.id)
          : undefined,
        ...(kind === "PACK"
          ? {
              clauses: rows(s, "proj_clauses", projectId).filter(
                (x) => x.pack_id === d.id,
              ),
            }
          : {}),
        ...fields,
      });
    }
  }
  const selected = q.id ? result.filter((r) => r.id === q.id) : result;
  check(!q.id || selected.length, 404, "Record unavailable");
  return {
    projects: options,
    rows: selected,
    ...(key === "risk-dashboard"
      ? {
          metrics: [
            ["Risks", selected.filter((r) => r.type === "Risk").length],
            [
              "Opportunities",
              selected.filter((r) => r.type === "Opportunity").length,
            ],
            [
              "High risk",
              selected.filter(
                (r) =>
                  r.type === "Risk" && r.score >= 15 && r.status !== "Done",
              ).length,
            ],
            ["Closed", selected.filter((r) => r.status === "Done").length],
          ],
        }
      : {}),
    ...(key === "boq-reports"
      ? {
          asOf: today(g.deps),
          summaries: selected.map((r) => ({
            id: r.id,
            projectId: r.projectId,
            reference: r.reference,
            title: r.title,
            state: r.state,
            amountPaise: r.amountPaise,
            mapped: r.lines.filter((l) => l.site).length,
            groups: [...new Set(r.lines.map((l) => l.site))].map((site) => ({
              site,
              amountPaise: r.lines
                .filter((l) => l.site === site)
                .reduce((n, l) => n + l.amountPaise, 0),
            })),
          })),
        }
      : {}),
    canCreateProject: actor.roles.some(
      (r) => r.projectId === null && r.code === "PCMGR",
    ),
  };
}
