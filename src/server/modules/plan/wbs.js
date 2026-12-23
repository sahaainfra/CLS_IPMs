import { rows } from "./service.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { offset } from "../updates/store.js";
import { current, effective } from "../bud/service.js";
import { network } from "./network.js";

export function nodes(g) {
  const { s, projectId } = g;
  const lines = s.all(
    `SELECT b.id,b.wbs_id,b.quantity_milli,b.unit,b.item_title,b.item_code FROM proj_boq_lines b JOIN proj_records r ON r.id=b.record_id AND r.company_id=b.company_id AND r.project_id=b.project_id WHERE b.company_id=? AND b.project_id=? AND b.deleted_at IS NULL AND r.deleted_at IS NULL AND r.state='APPROVED'`,
    s.c,
    projectId,
  );
  return s
    .all(
      `SELECT w.id,w.code,w.name,d.parent_id,d.drawing FROM proj_wbs w LEFT JOIN proj_wbs_details d ON d.wbs_id=w.id AND d.company_id=w.company_id AND d.deleted_at IS NULL WHERE w.company_id=? AND w.project_id=? AND w.deleted_at IS NULL ORDER BY w.code`,
      s.c,
      projectId,
    )
    .map((w) => ({ ...w, lines: lines.filter((l) => l.wbs_id === w.id) }));
}
export function generator(g, schedules, d) {
  const config = rows(g, "code_masks")[0],
    settings = JSON.parse(config?.settings || "{}");
  const tasks = rows(g, "activities");
  const available = schedules.filter(
    (x) =>
      x.state === "APPROVED" ||
      (x.created_by === g.s.me && x.state === "DRAFT"),
  );
  const selected = available.find((x) => x.id === d?.id) || available.at(-1);
  return {
    start: JSON.parse(selected?.payload || "{}").from,
    scheduleId: selected?.id,
    schedules: available.map((x) => ({
      id: x.id,
      reference: x.reference,
      title: x.title,
    })),
    mask: config?.mask || "{WBS}-{SEQ:3}",
    separator: config?.separator || "-",
    templates: settings.templates || [],
    rows: nodes(g).map((n) => ({
      ...n,
      locations: settings.locations?.[n.code] || [],
      count: tasks.filter(
        (t) => t.schedule_id === selected?.id && t.wbs_code === n.code,
      ).length,
    })),
  };
}
export function grouped(g, tasks) {
  const budget =
    can(g.actor, "bud.budget.view", { projectId: g.projectId }) &&
    isEnabled(g.deps.db, "ff.bud.p1201", g.deps.config.mode, g.s.c) &&
    current(g);
  const lines = budget ? effective(g, budget) : [];
  const list = nodes(g);
  if (tasks.some((a) => !a.wbs_code))
    list.push({ code: null, name: "Project milestones", lines: [] });
  return list.map((n) => {
    const items = tasks.filter((t) => t.wbs_code === n.code),
      cost = n.code ? lines.filter((l) => l.wbs_code === n.code) : [];
    const duration = items.reduce((s, t) => s + t.duration, 0);
    const earned = items.reduce(
      (s, t) =>
        s + t.duration * (t.progress_bp ?? (t.state === "Done" ? 10000 : 0)),
      0,
    );
    return {
      ...n,
      count: items.length,
      percent: duration ? Math.round(earned / duration) / 100 : 0,
      budget: cost.length
        ? {
            id: budget.id,
            revision: budget.revision,
            amountPaise: cost.reduce((s, l) => s + l.amount_paise, 0),
          }
        : null,
      resources: cost.map((l) => ({
        name: l.resource,
        qty: l.quantity_milli,
        unit: l.unit,
      })),
      activities: items,
    };
  });
}
export function linkBoq(g, t, b) {
  const n = nodes(g).find((w) => w.code === t.wbs_code);
  check(
    n &&
      Array.isArray(b.lineIds) &&
      b.lineIds.length > 0 &&
      b.lineIds.length <= 100,
    422,
    "Choose BOQ lines",
  );
  const lines = n.lines.filter((l) => b.lineIds.includes(l.id)),
    units = new Set(lines.map((l) => l.unit));
  const total = lines.reduce((s, l) => s + l.quantity_milli, 0),
    qty = b.quantityMilli ?? total;
  check(
    lines.length === b.lineIds.length &&
      units.size === 1 &&
      Number.isSafeInteger(qty) &&
      qty > 0 &&
      qty <= total,
    422,
    "Choose approved lines in one unit within this WBS",
  );
  return {
    id: g.s.save(
      "plan_activities",
      {
        boq_ids: JSON.stringify(b.lineIds),
        quantity_milli: qty,
        unit: lines[0].unit,
      },
      t,
    ),
  };
}
export function generatePlan(g, b, schedules, svc, preview) {
  const origin = b.scheduleId
    ? schedules.find((x) => x.id === b.scheduleId)
    : schedules.find((x) => x.state === "APPROVED");
  const config = generator(g, schedules, origin);
  check(
    !b.scheduleId || config.schedules.some((d) => d.id === b.scheduleId),
    422,
    "Choose the approved schedule or your draft",
  );
  const chosen = b.nodes ?? (b.wbs ? [b.wbs] : config.rows.map((n) => n.code)),
    mode = b.mode || "TEMPLATE";
  const duration = b.duration ?? 1,
    prefix = b.prefix ?? "",
    start = b.start || JSON.parse(origin?.payload || "{}").from;
  check(
    Array.isArray(chosen) &&
      chosen.length &&
      chosen.every((c) => config.rows.some((n) => n.code === c)) &&
      ["BOQ", "TEMPLATE"].includes(mode) &&
      date(start) &&
      Number.isInteger(duration) &&
      duration >= 1 &&
      duration <= 365 &&
      typeof prefix === "string" &&
      prefix.length <= 80,
    422,
    "Check nodes, dates and duration",
  );
  const template =
    mode === "TEMPLATE" && config.templates.find((t) => t.key === b.template);
  check(!b.template || mode === "BOQ" || template, 422, "Choose a template");
  const existing = rows(g, "activities").filter(
      (t) => t.schedule_id === origin?.id,
    ),
    known = new Map(existing.map((t) => [t.code, t]));
  const tasks = [],
    links = [],
    seen = new Set(),
    warnings = new Set();
  let previous = null;
  for (const node of config.rows.filter((n) => chosen.includes(n.code))) {
    const spots =
      b.locations?.[node.code] ??
      (b.mode ? node.locations.map((l) => l.id) : []);
    check(
      Array.isArray(spots) &&
        (!b.locations?.[node.code] || spots.length) &&
        spots.every((id) => node.locations.some((l) => l.id === id)),
      422,
      "Check locations",
    );
    const places = spots.length
      ? node.locations.filter((l) => spots.includes(l.id))
      : [null];
    const line = node.lines[0];
    if (!line?.quantity_milli) warnings.add(node.code + " · No BOQ quantity");
    for (const place of places) {
      const steps = template?.steps || [{ key: "", name: node.name, duration }];
      let prior = null;
      for (const [index, step] of steps.entries()) {
        const sequence = String(index + 1);
        const suffix = (place?.key || "") + step.key + (place?.number ?? "");
        const masked = config.mask
          .replace("{WBS}", node.code)
          .replace(/\{SEQ:(\d+)\}/, (_, n) =>
            sequence.padStart(Math.min(30, Number(n)), "0"),
          );
        const raw =
          prefix +
          (suffix
            ? node.code + config.separator + suffix
            : mode === "BOQ"
              ? node.code
              : masked);
        const code = raw.slice(0, 30);
        const row = tasks.length + 1;
        check(
          masked.startsWith(node.code) && code.startsWith(node.code),
          422,
          "Row " +
            row +
            ": Code does not start with its WBS code · " +
            node.code,
        );
        check(
          !seen.has(code) && row <= 500,
          422,
          "Row " + row + ": duplicate code or more than 500 activities",
        );
        seen.add(code);
        if (raw.length > 30) warnings.add(raw + " · Cut to 30 characters");
        if (index && !step.link)
          warnings.add(step.name + " · Template step has no link");
        const parent = index
          ? step.link
            ? prior
            : null
          : b.chain
            ? previous
            : null;
        const starts = parent ? offset(parent.finish, 1) : start;
        const t = {
          code,
          title: step.name + (place ? " · " + place.name : ""),
          wbs_code: node.code,
          wbs_node_id: node.id,
          starts,
          finish: offset(starts, step.duration - 1),
          state: "Not started",
          late: 0,
          activity_type: step.type || "Task",
          location_id: place?.id || null,
          quantity_milli: place?.quantityMilli ?? line?.quantity_milli ?? null,
          unit: line?.unit || null,
          boq_ids: line ? JSON.stringify([line.id]) : null,
          crew: step.crew || g.actor.name,
        };
        const exists = known.get(code);
        if (parent && !exists) links.push([parent.code, t.code]);
        tasks.push({
          ...t,
          location: place?.name,
          existing: !!exists,
          label: exists ? "Already in the schedule" : "New",
          predecessor: parent?.code,
          duration: step.duration,
        });
        prior = exists || t;
      }
      previous = prior;
    }
  }
  if (preview)
    return { rows: tasks, links: links.length, warnings: [...warnings] };
  check(tasks.length, 422, "Choose WBS nodes");
  const fresh = tasks
    .filter((t) => !t.existing)
    .map(({ location, existing, label, predecessor, duration, ...t }) => t);
  if (!fresh.length) return { id: origin.id, created: 0 };
  const draft = schedules.find((x) =>
    ["DRAFT", "RETURNED", "SUBMITTED"].includes(x.state),
  );
  const editing = origin?.state === "DRAFT";
  if (
    draft &&
    !editing &&
    draft.created_by === g.s.me &&
    JSON.parse(draft.payload).source === origin?.id
  ) {
    const codes = new Set(
      rows(g, "activities")
        .filter((a) => a.schedule_id === draft.id)
        .map((a) => a.code),
    );
    if (fresh.every((t) => codes.has(t.code)))
      return { id: draft.id, created: 0 };
  }
  check(!draft || editing, 409, "Finish the open schedule first");
  const edition =
    1 + Math.max(0, ...schedules.map((d) => JSON.parse(d.payload).edition));
  check(valid(b.title) && b.title.length <= 160, 422, "Enter a schedule name");
  const meta = origin
    ? JSON.parse(origin.payload)
    : { dataDate: start, from: start, to: offset(start, 41) };
  const id = editing
    ? origin.id
    : svc.create("SCHEDULE", b.title + " · v" + edition, {
        ...meta,
        edition,
        source: origin?.id,
        owner: g.actor.name,
        undo: null,
      });
  const baseLinks = rows(g, "links").filter(
    (l) => l.schedule_id === origin?.id,
  );
  const n = network(
    [...existing, ...fresh],
    [
      ...baseLinks,
      ...links.map(([predecessor, successor]) => ({ predecessor, successor })),
    ],
  );
  if (editing) {
    for (const a of n.activities) {
      const old = known.get(a.code);
      if (old && old.critical !== a.critical)
        g.s.save("plan_activities", { critical: a.critical }, old);
    }
    for (const t of fresh)
      g.s.save("plan_activities", {
        ...t,
        project_id: g.projectId,
        schedule_id: id,
        critical: n.activities.find((a) => a.code === t.code).critical,
      });
    for (const [predecessor, successor] of links)
      g.s.save("plan_links", {
        project_id: g.projectId,
        schedule_id: id,
        predecessor,
        successor,
      });
    g.s.save(
      "plan_documents",
      {
        finish_date: n.finish,
        payload: JSON.stringify({ ...meta, undo: null }),
      },
      origin,
    );
  } else
    svc.generate(
      id,
      [...existing.map(clone), ...fresh],
      [...baseLinks.map((l) => [l.predecessor, l.successor]), ...links],
    );
  return {
    id,
    created: fresh.length,
    edition: editing ? meta.edition : edition,
  };
}
export function clone(t) {
  const {
    id,
    company_id,
    project_id,
    schedule_id,
    created_at,
    created_by,
    updated_at,
    updated_by,
    deleted_at,
    version,
    ...fields
  } = t;
  return fields;
}
