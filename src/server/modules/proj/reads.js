import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { rows, writers } from "./provision.js";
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
  return { wbs, sites };
}
function lineItems(s, code, recordId, wbs) {
  return s
    .all(
      "SELECT * FROM proj_boq_lines WHERE company_id=? AND project_id=? AND record_id=? AND deleted_at IS NULL ORDER BY wbs_id",
      s.c,
      code,
      recordId,
    )
    .map((i) => ({
      wbsId: i.wbs_id,
      title: wbs.find((w) => w.id === i.wbs_id)?.title,
      unit: i.unit,
      ratePaise: i.rate_paise,
      quantityMilli: i.quantity_milli,
      amountPaise: Math.round((i.quantity_milli * i.rate_paise) / 1000),
    }));
}
function comparison(g, code, docs, wbs) {
  const pack = docs.find((d) => d.kind === "PACK" && d.state === "APPROVED");
  const current = docs.find(
    (d) => d.kind === "VERSION" && !["REJECTED", "WITHDRAWN"].includes(d.state),
  );
  if (!pack || !current) return [];
  const base = lineItems(g.s, code, pack.source_id, wbs),
    live = lineItems(g.s, code, current.id, wbs);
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
    !filter || (key === "milestones" && ["month", "late"].includes(filter)),
    422,
    "Unknown filter",
  );
  check(!q.id || valid(q.id), 422, "Choose a record");
  const options = [],
    result = [];
  for (const p of projects) {
    const projectId = p.code;
    const { wbs, sites } = masters(s, projectId);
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
    const write = can(actor, writers[kind], { projectId });
    const docs = rows(s, "proj_records", projectId).sort(
      (a, b) =>
        b.created_at.localeCompare(a.created_at) ||
        b.reference.localeCompare(a.reference),
    );
    const sources = docs
      .filter(
        (r) =>
          r.state === "APPROVED" &&
          ((kind === "PACK" && r.kind === "VERSION") ||
            (kind === "SETUP" && r.kind === "AWARD")),
      )
      .map((r) => ({
        id: r.id,
        title: r.reference + " · " + r.title,
        amountPaise: r.amount_paise,
      }));
    const owners =
      write && ["MILESTONE", "RISK", "CHANGE"].includes(kind)
        ? s
            .all(
              "SELECT id,name FROM iam_users WHERE company_id=? AND deleted_at IS NULL ORDER BY name",
              s.c,
            )
            .filter((u) =>
              can(s.person(u.id), "proj.project.view", { projectId }),
            )
        : [];
    options.push({ ...project, write, wbs, sites, sources, owners });
    if (key === "project") {
      result.push({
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
      result.push(...comparison(g, projectId, docs, wbs));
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
      const protocol = ["DRAFT", "ACTIVE"].includes(d.state)
        ? null
        : workflow(g.deps).protocol(actor, {
            docType: "PROJ_" + kind,
            docId: d.id,
          });
      const w = wbs.find((w) => w.id === d.wbs_id);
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
        status: row?.label,
        canSetup: can(actor, "proj.project.create", { projectId }),
        editable:
          write &&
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
          ? lineItems(s, projectId, d.source_id || d.id, wbs)
          : undefined,
        ...(d.setup ? JSON.parse(d.setup) : {}),
      });
    }
  }
  const selected = q.id ? result.filter((r) => r.id === q.id) : result;
  check(!q.id || selected.length, 404, "Record unavailable");
  return {
    projects: options,
    rows: selected,
    canCreateProject: actor.roles.some(
      (r) => r.projectId === null && r.code === "PCMGR",
    ),
  };
}
