import { randomUUID } from "node:crypto";
import { issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { today, instant } from "../updates/store.js";
import { list, flag, permitted, writeClauses } from "./commercial.js";
import { own, decision, hasWbsBaseline } from "./provision.js";
import { locate, structure, saveRecord } from "./service.js";
import { projectData } from "./setup.js";
import { wbsRefFor } from "../../../client/modules/est/wbsRef.js";
import { todayIST } from "../../../shared/today.js";
const amount = (r) => Math.round((r.quantity_milli * r.rate_paise) / 1000);
const isCode = (c) =>
  typeof c === "string" && /^[A-Za-z0-9._/-]{1,40}$/.test(c);
function estimate(g, id) {
  check(
    flag(g, "ff.est.p0901") &&
      permitted(g, "est.estimate.view") &&
      permitted(g, "est.estimate.cost"),
    403,
    "Estimate permission required",
  );
  const doc = own(g, "est_documents", id);
  const decision = g.s.one(
    "SELECT status,updated_at FROM wf_instances WHERE company_id=? AND project_id=? AND doc_type='EST_ESTIMATE' AND doc_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    g.s.c,
    g.projectId,
    id,
  );
  check(
    doc.kind === "ESTIMATE" &&
      ["APPROVED", "RELEASED"].includes(doc.state) &&
      decision?.status === "APPROVED",
    422,
    "Choose an approved estimate",
  );
  const sections = new Map(
    list(g, "est_sections")
      .filter((s) => s.estimate_id === id)
      .map((s) => [s.id, s]),
  );
  const analyses = new Map(list(g, "est_documents").map((d) => [d.id, d]));
  const rows = list(g, "est_items")
    .filter((i) => sections.has(i.section_id))
    .sort((a, b) => a.position - b.position)
    .map((i) => {
      const s = sections.get(i.section_id),
        a = analyses.get(i.analysis_id);
      return {
        source_item_id: i.id,
        section: s.code,
        section_name: s.title,
        item_code: i.code,
        title: i.title,
        unit: i.unit,
        quantity_milli: i.quantity_milli,
        rate_paise: i.rate_paise,
        wbs_code: wbsRefFor(g.projectId, { ...i, section: s.code }).code,
        analysis: a
          ? JSON.stringify({
              id: a.id,
              revision: a.revision,
              number: a.doc_no,
              title: a.title,
              settings: a.settings,
            })
          : null,
        problem:
          i.analysis_id && (!a || a.revision !== i.analysis_revision)
            ? "Reprice"
            : "",
      };
    });
  return {
    id,
    code: doc.source_code,
    revision: doc.revision,
    approvedOn: todayIST(decision.updated_at),
    sellingPaise: doc.selling_paise,
    rows,
  };
}
function review(g, raw, source) {
  const seen = new Set(),
    codes = new Set();
  const rows = raw.map((r, i) => {
    const section = String(r?.section ?? "");
    const item_code = r?.item_code || r?.code || r?.itemCode;
    const wbs_code = wbsRefFor(g.projectId, {
      section,
      code: item_code,
      position: i + 1,
      wbs_code: r?.wbs_code || r?.wbsCode,
    }).code;
    const row = {
      section,
      section_name: r?.section_name || r?.sectionName || section,
      item_code,
      title: r?.title || r?.description,
      parent_code: r?.parent_code || r?.parentCode || null,
      wbs_code,
      unit: r?.unit,
      quantity_milli:
        r?.quantity_milli ?? r?.quantityMilli ?? Math.round(r?.quantity * 1000),
      rate_paise: r?.rate_paise ?? r?.ratePaise ?? Math.round(r?.rate * 100),
    };
    if (source)
      Object.assign(row, {
        source_item_id: r.source_item_id,
        analysis: r.analysis,
      });
    const problem =
      !valid(item_code) ||
      !valid(section) ||
      !valid(row.section_name) ||
      !valid(row.title) ||
      !valid(row.unit) ||
      !isCode(wbs_code) ||
      !Number.isSafeInteger(row.quantity_milli) ||
      row.quantity_milli <= 0
        ? "Check item"
        : seen.has(wbs_code) || codes.has(item_code)
          ? "Duplicate code"
          : !Number.isSafeInteger(row.rate_paise) || row.rate_paise <= 0
            ? "Not priced"
            : !Number.isSafeInteger(row.rate_paise * row.quantity_milli)
              ? "Check amount"
              : source
                ? r.problem
                : "";
    seen.add(wbs_code);
    codes.add(item_code);
    return { ...row, amountPaise: problem ? 0 : amount(row), problem };
  });
  const totalPaise = rows.reduce((n, r) => n + r.amountPaise, 0);
  const differencePaise = source ? totalPaise - source.sellingPaise : 0;
  return {
    rows,
    totalPaise,
    differencePaise,
    sections: [...new Set(rows.map((r) => r.section))],
    word: differencePaise ? "Check" : "Matches",
  };
}
export function estimateDetail(g, id) {
  const source = estimate(g, id);
  return { ...source, ...review(g, source.rows, source) };
}
function editable(g, id) {
  const doc = own(g, "proj_records", id);
  check(
    doc.kind === "VERSION" && ["DRAFT", "RETURNED"].includes(doc.state),
    409,
    "BOQ is frozen or in review",
  );
  return doc;
}
export function importRows(g, b) {
  check(permitted(g, "proj.boq.import"), 403, "BOQ import denied");
  const { s, projectId } = g;
  const stage = b.stageId ? own(g, "proj_boq_imports", b.stageId) : null;
  check(
    !stage || (stage.created_by === s.me && !stage.record_id),
    409,
    "Import closed or changed",
  );
  const saved = stage ? JSON.parse(stage.payload) : { rows: [] };
  const estimateId = b.estimateId || stage?.estimate_id;
  const source = estimateId ? estimate(g, estimateId) : null;
  check(
    !stage || stage.estimate_id === (estimateId || null),
    422,
    "Keep the same source",
  );
  check(
    !source ||
      !stage ||
      (saved.revision === source.revision &&
        JSON.stringify(saved.rows) ===
          JSON.stringify(source.rows.slice(0, saved.rows.length))),
    409,
    "Estimate changed",
  );
  check(
    b.commit == null || typeof b.commit === "boolean",
    422,
    "Confirm import",
  );
  const add = b.rows ?? [];
  check(
    Array.isArray(add) && add.length <= 2000,
    422,
    "Limit each upload to 2,000 rows",
  );
  // Never trust prices or norms sent back by the preview.
  const offset = saved.rows.length;
  const chunk = source
    ? source.rows.slice(offset, add.length ? offset + add.length : undefined)
    : add;
  check(
    !source ||
      !add.length ||
      (chunk.length === add.length &&
        add.every((r, i) => r?.source_item_id === chunk[i].source_item_id)),
    422,
    "Check estimate order",
  );
  const raw = [...saved.rows, ...chunk];
  check(raw.length && raw.length <= 2000, 422, "Import 1 to 2,000 items");
  const vtype = b.vtype || saved.vtype || "CONTRACT",
    name =
      b.name ||
      saved.name ||
      (source
        ? "Contract BOQ from " + source.code + " v" + source.revision
        : "Contract quantities");
  check(
    ["CONTRACT", "TENDER"].includes(vtype) && valid(name),
    422,
    "Choose type and name",
  );
  const result = review(g, raw, source);
  const stageId = s.save(
    "proj_boq_imports",
    {
      project_id: projectId,
      estimate_id: estimateId || null,
      payload: JSON.stringify({
        rows: raw,
        name,
        vtype,
        revision: source?.revision,
      }),
    },
    stage,
  );
  if (b.commit === false) return { ...result, stageId };
  const items = result.rows.filter(
    (r) => !r.problem || r.problem !== "Not priced" || !valid(b.exclusionNote),
  );
  check(
    items.length &&
      items.every((r) => !r.problem) &&
      !result.differencePaise &&
      (!source || source.rows.length === raw.length) &&
      Number.isSafeInteger(result.totalPaise) &&
      result.totalPaise > 0,
    422,
    "Check selling total, rates and excluded items",
  );
  const old = b.intoVersionId ? editable(g, b.intoVersionId) : null;
  check(
    !old ||
      (old.created_by === s.me &&
        !list(g, "proj_boq_lines").some((l) => l.record_id === old.id) &&
        !list(g, "proj_boq_items").some((l) => l.record_id === old.id)),
    409,
    "Choose your empty version",
  );
  const id = old?.id || randomUUID();
  const reference =
    old?.reference ||
    issueNumber(g.deps.db, {
      companyId: s.c,
      actor: g.actor,
      series: "BOQ",
      projectId,
      requestKey: id,
    });
  const base = { project_id: projectId, record_id: id };
  s.save(
    "proj_records",
    {
      project_id: projectId,
      kind: "VERSION",
      owner_id: s.me,
      state: "DRAFT",
      stage: 0,
      category: vtype,
      progress_state: "OPEN",
      featured: 0,
      reference,
      title: name,
      description: source ? source.code + " v" + source.revision : name,
      due_on: today(g.deps),
      amount_paise: result.totalPaise,
    },
    old,
    id,
  );
  s.save(
    "proj_contract_versions",
    {
      ...base,
      vtype,
      estimate_id: estimateId || null,
      estimate_revision: source?.revision || null,
      exclusion_note: b.exclusionNote || null,
    },
    list(g, "proj_contract_versions").find((v) => v.record_id === id),
  );
  const resources = source ? list(g, "est_resources") : [];
  for (const { problem, amountPaise, ...row } of items) {
    const item_id = s.save("proj_boq_items", { ...base, ...row });
    if (row.analysis) {
      const analysis = JSON.parse(row.analysis);
      for (const r of resources.filter((r) => r.analysis_id === analysis.id))
        s.save("proj_boq_line_norms", {
          project_id: projectId,
          item_id,
          resource_id: r.id,
          label: r.label,
          unit: r.unit,
          quantity_milli: r.quantity_milli,
          waste_pct_milli: r.waste_pct_milli,
          rate_paise: r.rate_paise,
          amount_paise: r.amount_paise,
        });
    }
  }
  s.save(
    "proj_boq_imports",
    { record_id: id },
    own(g, "proj_boq_imports", stageId),
  );
  return {
    id,
    reference,
    stageId,
    count: items.length,
    totalPaise: result.totalPaise,
    state: "DRAFT",
  };
}
export const itemsFor = (g, id) =>
  list(g, "proj_boq_items").filter((r) => r.record_id === id);
export function planWbs(projectId, items, parents = {}) {
  const plan = new Map();
  for (const r of items) {
    const section = wbsRefFor(projectId, { section: r.section }).code;
    if (!plan.has(section))
      plan.set(section, {
        code: section,
        title: r.section_name,
        isControlAccount: true,
        parentId: parents[r.section] || null,
      });
    const parent = r.parent_code
      ? items.find(
          (i) => i.item_code === r.parent_code || i.wbs_code === r.parent_code,
        )?.wbs_code
      : r.wbs_code.split(".").length > 3
        ? r.wbs_code.slice(0, r.wbs_code.lastIndexOf("."))
        : section;
    check(parent && parent !== r.wbs_code, 422, "Check sub-item parent");
    plan.set(r.wbs_code, { code: r.wbs_code, title: r.title, parent });
  }
  const result = [],
    pending = [...plan.values()];
  while (pending.length) {
    const i = pending.findIndex(
      (r) => !r.parent || result.some((p) => p.code === r.parent),
    );
    check(i !== -1, 422, "Check item hierarchy");
    result.push(...pending.splice(i, 1));
  }
  return result;
}
export function mapItems(g, id, mappings) {
  check(
    g.approvedMapping || permitted(g, "proj.boq.map"),
    403,
    "Mapping denied",
  );
  editable(g, id);
  const { s, projectId } = g,
    items = itemsFor(g, id),
    nodes = list(g, "proj_wbs"),
    lines = list(g, "proj_boq_lines").filter((l) => l.record_id === id);
  const input =
    mappings ??
    items
      .filter((i) => !i.line_id)
      .map((i) => ({
        lineId: i.id,
        wbsId: nodes.find((w) => w.code === i.wbs_code)?.id,
      }))
      .filter((r) => r.wbsId);
  check(
    Array.isArray(input) &&
      input.length <= 2000 &&
      new Set(input.map((r) => r?.lineId)).size === input.length,
    422,
    "Check mappings",
  );
  for (const m of input) {
    const item = items.find(
      (i) => i.id === m?.lineId || (i.line_id && i.line_id === m?.lineId),
    );
    const line = lines.find((r) => r.id === (item?.line_id || m?.lineId));
    const splits = m?.splits ?? [
      { wbsId: m?.wbsId, siteId: m?.siteId, percent: m?.percent ?? 100 },
    ];
    check(
      Array.isArray(splits) &&
        splits.length &&
        splits.length <= 200 &&
        splits.every(
          (a) =>
            a &&
            Number.isFinite(a.percent) &&
            a.percent > 0 &&
            Math.round(a.percent * 100) / 100 === a.percent &&
            nodes.some((n) => n.id === a.wbsId),
        ) &&
        splits.reduce((n, a) => n + Math.round(a.percent * 100), 0) === 10000,
      422,
      "Mapping must add up to 100 %",
    );
    const node = nodes.find((n) => n.id === splits[0].wbsId);
    for (const a of splits) if (a.siteId) own(g, "proj_sites", a.siteId);
    check(
      (item || line) &&
        node &&
        (!m.percent || m.percent === 100) &&
        !lines.some((l) => l.wbs_id === node.id && l.id !== line?.id),
      422,
      "Check mapping and WBS code",
    );

    const fields = item
      ? {
          project_id: projectId,
          record_id: id,
          quantity_milli: item.quantity_milli,
          rate_paise: item.rate_paise,
          unit: item.unit,
          wbs_code: item.wbs_code,
          item_code: item.item_code,
          item_title: item.title,
          section: item.section,
          parent_code: item.parent_code,
        }
      : {};
    const lineId = s.save(
      "proj_boq_lines",
      { ...fields, wbs_id: node.id },
      line,
    );
    if (!line) lines.push({ id: lineId, wbs_id: node.id });
    if (item && !item.line_id)
      s.save("proj_boq_items", { line_id: lineId }, item);
    if (splits[0].siteId || m.splits)
      locate(s, projectId, lineId, splits[0].siteId);
    if (line)
      for (const old of list(g, "proj_boq_allocations").filter(
        (r) => r.line_id === lineId,
      ))
        s.save("proj_boq_allocations", { deleted_at: instant(g.deps) }, old);
    if (splits.length > 1) {
      const value = amount(item || line);
      let previous = 0,
        total = 0;
      for (const a of splits) {
        const share_bp = Math.round(a.percent * 100);
        total += share_bp;
        const target = Number((BigInt(value) * BigInt(total) + 5000n) / 10000n);
        s.save("proj_boq_allocations", {
          project_id: projectId,
          line_id: lineId,
          site_id: a.siteId || null,
          wbs_id: a.wbsId,
          amount_paise: target - previous,
          share_bp,
        });
        previous = target;
      }
    }
  }
  return {
    mapped: input.length,
    unmapped: itemsFor(g, id).filter((i) => !i.line_id).length,
  };
}
export function weighted(wbs, lines, splits = []) {
  const values = new Map();
  for (const l of lines) {
    const parts = splits.filter((x) => x.line_id === l.id);
    for (const r of parts.length ? parts : [l])
      values.set(
        r.wbs_id,
        (values.get(r.wbs_id) || 0) + (r.amount_paise ?? amount(r)),
      );
  }
  const children = new Map();
  for (const r of wbs) {
    const key = r.parentId || "";
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(r);
  }
  function visit(parent) {
    const group = children.get(parent) || [];
    if (!group.length) return 0;
    let total = 0;
    for (const r of group) {
      r.itemCount = children.get(r.id)?.length || 0;
      r.amountPaise = visit(r.id) + (values.get(r.id) || 0);
      total += r.amountPaise;
    }
    let used = 0,
      cumulative = 0;
    group.forEach((r, i) => {
      cumulative += r.amountPaise;
      const target = Math.round(
        10000 * (total ? cumulative / total : (i + 1) / group.length),
      );
      r.share = (target - used) / 100;
      used = target;
    });
    return total;
  }
  visit("");
  return wbs;
}
function normalise(g, id) {
  const details = list(g, "proj_wbs_details");
  const nodes = list(g, "proj_wbs").map((w) => ({
    ...w,
    detail: details.find((d) => d.wbs_id === w.id),
  }));
  const lines = id
    ? list(g, "proj_boq_lines").filter((l) => l.record_id === id)
    : [];
  for (const r of weighted(
    nodes.map((n) => ({ ...n, parentId: n.detail?.parent_id })),
    lines,
    list(g, "proj_boq_allocations"),
  )) {
    const weight_bp = Math.round(r.share * 100);
    if (r.detail?.weight_bp !== weight_bp)
      g.s.save(
        "proj_wbs_details",
        {
          project_id: g.projectId,
          wbs_id: r.id,
          drawing: r.detail?.drawing || "",
          weight_bp,
        },
        r.detail,
      );
  }
  return { count: nodes.length };
}
export function applyWbs(g, change) {
  const { ops, versionId, map } = change;
  // Operations only add nodes in parent-first order. Read existing project
  // rows once per transaction even when importing thousands of items.
  const creationBatch = {
    nodes: list(g, "proj_wbs"),
    details: list(g, "proj_wbs_details"),
  };
  const byCode = new Map(creationBatch.nodes.map((n) => [n.code, n.id]));
  for (const op of ops) {
    const parentId = op.parent ? byCode.get(op.parent) : op.parentId;
    check(!op.parent || parentId, 409, "Approve the parent group first");
    // Estimate approval can publish a code before it has a project hierarchy.
    if (op.linkId) {
      const node = own(g, "proj_wbs", op.linkId);
      check(
        node.code === op.code &&
          !creationBatch.details.some((d) => d.wbs_id === node.id),
        409,
        "WBS node already placed",
      );
      g.s.save("proj_wbs_details", {
        project_id: g.projectId,
        wbs_id: node.id,
        parent_id: parentId,
        drawing: "",
      });
      continue;
    }
    const result = structure(
      { ...g, creationBatch, page: { kind: "WBS" } },
      { ...op, parentId },
      null,
      true,
    );
    byCode.set(result.code, result.id);
  }
  const mapping = map
    ? mapItems({ ...g, approvedMapping: true }, versionId)
    : {};
  if (change.baseline)
    g.s.save("proj_wbs_baselines", {
      project_id: g.projectId,
      record_id: change.baseline,
      nodes: JSON.stringify(list(g, "proj_wbs_details")),
    });
  else normalise(g, versionId);
  return { ...mapping, count: ops.length };
}
export function wbsAction(g, b, action, key) {
  const id = b.versionId;
  if (id)
    check(
      own(g, "proj_records", id).kind === "VERSION",
      422,
      "Choose a BOQ version",
    );
  const baseline = hasWbsBaseline(g.s, g.projectId);
  if (action === "normalise") {
    check(!baseline, 409, "Request a WBS change");
    return normalise(g, id);
  }
  let ops = b.operations || [],
    skipped = [];
  if (action === "fromBoq") {
    check(permitted(g, "proj.version.view"), 403, "BOQ permission required");
    editable(g, id);
    const items = itemsFor(g, id);
    check(items.length, 422, "Choose an imported version");
    check(
      !b.layout || ["sections", "template", "boq"].includes(b.layout),
      422,
      "Choose WBS layout",
    );
    if (b.layout === "template")
      check(
        items.every((i) => b.templateParents?.[i.section]),
        422,
        "Select each parent",
      );
    const nodes = list(g, "proj_wbs");
    const details = list(g, "proj_wbs_details");
    ops = planWbs(g.projectId, items, b.templateParents).filter((r) => {
      const node = nodes.find((n) => n.code === r.code);
      if (!node) return true;
      skipped.push(r.code);
      if (
        r.parent &&
        node.id === g.s.c + ":" + node.code &&
        !details.some((d) => d.wbs_id === node.id)
      ) {
        r.linkId = node.id;
        return true;
      }
      return false;
    });
  } else if (action === "baselineWbs") {
    check(
      !baseline && list(g, "proj_wbs").length,
      409,
      "Check existing WBS baseline",
    );
    ops = [];
  } else
    check(
      baseline &&
        Array.isArray(ops) &&
        ops.length > 0 &&
        ops.length <= 200 &&
        ops.every((r) => isCode(r?.code) && valid(r.title || r.name)),
      422,
      "Supply up to 200 WBS changes",
    );
  for (const op of ops) if (op.parentId) own(g, "proj_wbs", op.parentId);
  if (action === "wbsChanges")
    ops = ops.map(
      ({
        code,
        title,
        name,
        parentId,
        discipline,
        isControlAccount,
        drawing,
        weight,
      }) => ({
        code,
        title: title || name,
        parentId,
        discipline,
        isControlAccount,
        drawing,
        weight,
      }),
    );
  const map = action === "fromBoq" && permitted(g, "proj.boq.map");
  const requests = baseline ? Math.ceil(ops.length / 200) : 0;
  if (b.preview) return { skipped, requests, ops };
  if (action === "fromBoq" && (!baseline || !ops.length))
    return { ...applyWbs(g, { ops, versionId: id, map }), skipped };
  const ids = [];
  for (let i = 0; i < Math.max(ops.length, 1); i += 200) {
    const change = { ops: ops.slice(i, i + 200), versionId: id, map };
    const record = randomUUID();
    if (action === "baselineWbs") change.baseline = record;
    g.s.save(
      "proj_records",
      {
        project_id: g.projectId,
        kind: "CHANGE",
        owner_id: g.s.me,
        state: "DRAFT",
        reference: "WBS-" + record.slice(0, 8),
        title: action === "baselineWbs" ? "WBS baseline" : "WBS change",
        description: change.ops.length + " operations",
        category: "WBS",
        setup: JSON.stringify(change),
        progress_state: "OPEN",
        due_on: today(g.deps),
        stage: 0,
        featured: 0,
      },
      null,
      record,
    );
    decision(
      { ...g, page: { kind: "CHANGE" } },
      { id: record, action: "submit", version: 1 },
      key + "-" + i,
    );
    ids.push(record);
  }
  return { ids, skipped, requests: ids.length };
}
export function makePack(g, b) {
  const source = own(g, "proj_records", b.versionId);
  check(
    source.kind === "VERSION" &&
      source.state === "APPROVED" &&
      list(g, "proj_contract_versions").some(
        (v) => v.record_id === source.id && v.vtype === "CONTRACT",
      ),
    422,
    "Freeze the contract BOQ first",
  );
  const pack = saveRecord(
    { ...g, page: { kind: "PACK" } },
    {
      sourceId: source.id,
      title: "Commercial baseline",
      description: source.reference,
      due: today(g.deps),
    },
  );
  writeClauses(g, pack.id, projectData(g).terms);
  g.s.save("proj_wbs_baselines", {
    project_id: g.projectId,
    record_id: pack.id,
    nodes: JSON.stringify(list(g, "proj_wbs_details")),
  });
  return pack;
}
