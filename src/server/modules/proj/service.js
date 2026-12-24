import { particulars } from "./coordination.js";
import { randomUUID } from "node:crypto";
import { issueNumber, validateCode } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { can } from "../../platform/authz/index.js";
import { steps } from "../../../shared/projectPages.js";
import { rows, own, track, writers, hasWbsBaseline } from "./provision.js";
import { placeFields } from "../core/calendar.js";

const positive = (n) => Number.isSafeInteger(n) && n > 0;
export function structure(g, b, reference = null, approved = false) {
  const { s, actor, projectId, page } = g,
    wbs = page.kind === "WBS";
  if (wbs) {
    check(
      approved || !hasWbsBaseline(s, projectId),
      409,
      "Request a WBS change",
    );
    b = { ...b, title: b.title || b.name };
    check(
      !b.code || /^[A-Za-z0-9._/-]{1,40}$/.test(b.code),
      422,
      "Check WBS code",
    );
    check(
      b.weight == null ||
        (Number.isFinite(b.weight) && b.weight >= 0 && b.weight <= 100),
      422,
      "Check weight",
    );
  }
  const table = wbs ? "proj_wbs" : "proj_sites";
  const old = b.id ? own(g, table, b.id) : null;
  check(valid(b.title), 422, "Enter a name");
  check(!old || b.version === old.version, 409, "Record changed");
  const id = old?.id ?? randomUUID();
  const all = g.creationBatch?.nodes ?? rows(s, table, projectId);
  const code =
    old?.code ??
    (wbs ? b.code || null : null) ??
    (wbs
      ? validateCode(
          "wbs",
          reference ||
            projectId + "." + String(all.length + 1).padStart(2, "0"),
          { projectId },
        )
      : projectId + "-SITE-" + (all.length + 1));
  check(
    !all.some(
      (r) =>
        r.id !== id &&
        (r.code === code ||
          (!approved && r.name.toLowerCase() === b.title.trim().toLowerCase())),
    ),
    409,
    "Name or code exists",
  );
  const fields = {
    project_id: projectId,
    code,
    name: b.title.trim(),
    ...(wbs ? {} : placeFields(g.deps.db, b, old ?? {})),
  };
  if (!old && wbs)
    fields.number = issueNumber(g.deps.db, {
      companyId: s.c,
      actor,
      series: "WBS",
      projectId,
      requestKey: id,
    });
  s.save(table, fields, old, id);
  if (wbs) {
    check(!b.drawing || valid(b.drawing), 422, "Invalid drawing reference");
    const details =
      g.creationBatch?.details ?? rows(s, "proj_wbs_details", projectId);
    let parent = b.parentId;
    if (parent) own(g, table, parent);
    const seen = new Set([id]);
    while (parent) {
      check(!seen.has(parent), 422, "WBS hierarchy cycle");
      seen.add(parent);
      parent = details.find((d) => d.wbs_id === parent)?.parent_id;
    }
    s.save(
      "proj_wbs_details",
      {
        project_id: projectId,
        wbs_id: id,
        parent_id: b.parentId || null,
        drawing: b.drawing || "",
        ...(b.weight != null ? { weight_bp: Math.round(100 * b.weight) } : {}),
        ...(b.discipline ? { discipline: b.discipline } : {}),
        ...(b.isControlAccount != null
          ? { control_account: +!!b.isControlAccount }
          : {}),
      },
      details.find((d) => d.wbs_id === id),
    );
  }
  if (g.creationBatch) g.creationBatch.nodes.push({ id, ...fields });
  return { id, code };
}
function pricedLines(g, items) {
  check(
    Array.isArray(items) &&
      items.length > 0 &&
      items.length <= 200 &&
      new Set(items.map((x) => x?.wbsId)).size === items.length,
    422,
    "Enter distinct WBS lines",
  );
  return items.map((i) => {
    const w = own(g, "proj_wbs", i?.wbsId);
    check(
      positive(i.quantityMilli) &&
        positive(i.ratePaise) &&
        Number.isSafeInteger(i.quantityMilli * i.ratePaise) &&
        valid(i.unit),
      422,
      "Check quantities and rates",
    );
    const amount = Math.round((i.quantityMilli * i.ratePaise) / 1000);
    check(positive(amount), 422, "Price out of range");
    return {
      siteId: i.siteId ? own(g, "proj_sites", i.siteId).id : null,
      wbs_id: w.id,
      unit: i.unit,
      quantity_milli: i.quantityMilli,
      rate_paise: i.ratePaise,
      amount,
    };
  });
}
function approved(g, id, kind) {
  const source = own(g, "proj_records", id);
  check(
    source.kind === kind && source.state === "APPROVED",
    422,
    "Choose an approved source",
  );
  return source;
}
const prefixes = {
  ISSUE: "IS",
  LAYER: "GIS",
  TEAM: "TM",
  STAKEHOLDER: "SH",
  MEETING: "MOM",
  ACTION: "ACT",
  SETUP: "SET",
  AWARD: "LOA",
  PACK: "BL",
  PACKAGE: "WP",
  MILESTONE: "M",
  RISK: "R",
  CHANGE: "CR",
};
export function saveRecord(g, b, imported = false, externalReference = null) {
  const { s, page, actor, projectId, projects } = g,
    kind = page.kind;
  check(can(actor, writers[kind], { projectId }), 403, "Write denied");
  if (["SITE", "WBS"].includes(kind)) return structure(g, b, externalReference);
  const old = b.id ? own(g, "proj_records", b.id) : null;
  check(
    !old ||
      !(
        ((kind === "PACK" || kind === "CHANGE") && old.setup) ||
        (kind === "VERSION" &&
          rows(s, "proj_boq_items", projectId).some(
            (i) => i.record_id === old.id,
          ))
      ),
    409,
    "Use the dedicated revision action",
  );
  check(!old || old.kind === kind, 422, "Wrong record");
  check(!old || old.created_by === s.me, 403, "Maker only");
  check(
    !old ||
      (old.version === b.version && ["DRAFT", "RETURNED"].includes(old.state)),
    409,
    "Record locked or changed",
  );
  check(
    valid(b.title) && date(b.due) && valid(b.description),
    422,
    "Enter title, description and due date",
  );
  const id = old?.id ?? randomUUID();
  const featured = ["MILESTONE", "CHANGE", "RISK"].includes(kind);
  const owner =
    featured ||
    ["TEAM", "STAKEHOLDER", "MEETING", "ACTION", "ISSUE"].includes(kind)
      ? b.ownerId || actor.userId
      : actor.userId;
  check(
    valid(owner) && can(s.person(owner), "proj.project.view", { projectId }),
    422,
    "Select a project owner",
  );
  const record = {
    project_id: projectId,
    kind,
    owner_id: owner,
    title: b.title.trim(),
    description: b.description,
    due_on: b.due,
    stage: b.stage ?? 0,
    category: b.category || kind,
    progress_state: "OPEN",
    featured: featured ? 1 : 0,
    state: old?.state ?? "DRAFT",
  };
  check(
    Number.isInteger(record.stage) &&
      steps[record.stage] &&
      valid(record.category),
    422,
    "Check stage",
  );
  particulars(g, b, record);
  if (kind === "LAYER") {
    const { fromM, toM, percent, visible } = b;
    check(
      [fromM, toM, percent].every(Number.isSafeInteger) &&
        fromM >= 0 &&
        toM > fromM &&
        percent >= 0 &&
        percent <= 100 &&
        typeof visible === "boolean",
      422,
      "Check chainage and progress",
    );
    record.site_id = own(g, "proj_sites", b.siteId).id;
    record.setup = JSON.stringify({ fromM, toM, percent, visible });
  }
  if (imported) {
    record.state = "ACTIVE";
    record.featured = +b.featured;
    record.progress_state = b.progress;
  }
  let lines;
  if (kind === "AWARD") {
    check(positive(b.amountPaise), 422, "Enter the awarded value");
    record.amount_paise = b.amountPaise;
  }
  if (kind === "SETUP") {
    const { planned, billed, weightMilli, done, asOf } = b;
    check(
      [planned, billed, done].every(
        (n) => Number.isInteger(n) && n >= 0 && n <= 100,
      ) &&
        positive(weightMilli) &&
        date(asOf),
      422,
      "Check progress",
    );
    const current = rows(s, "proj_progress", projectId)[0];
    check(
      !current || current.as_of <= asOf,
      422,
      "Choose a current reporting date",
    );
    record.source_id = b.sourceId ? approved(g, b.sourceId, "AWARD").id : null;
    record.setup = JSON.stringify({
      planned,
      billed,
      done,
      weightMilli,
      asOf,
      progressVersion: current?.version ?? 0,
      projectVersion: projects[0].version,
    });
  }
  if (kind === "VERSION") {
    lines = pricedLines(g, b.lines);
    record.amount_paise = lines.reduce((n, l) => n + l.amount, 0);
    check(positive(record.amount_paise), 422, "Check BOQ total");
  }
  if (kind === "PACK") {
    const source = approved(g, b.sourceId, "VERSION");
    record.source_id = source.id;
    record.amount_paise = source.amount_paise;
  }
  if (kind === "PACKAGE") {
    record.wbs_id = own(g, "proj_wbs", b.wbsId).id;
    record.site_id = own(g, "proj_sites", b.siteId).id;
    check(
      positive(b.quantityMilli) && valid(b.unit),
      422,
      "Enter the quantity and unit",
    );
    record.quantity_milli = b.quantityMilli;
    record.unit = b.unit;
  }
  let reference = old?.reference;
  if (!reference) {
    if (kind === "VERSION")
      reference = issueNumber(g.deps.db, {
        companyId: s.c,
        actor,
        series: "BOQ",
        projectId,
        requestKey: id,
      });
    else {
      const used = new Set(
        rows(s, "proj_records", projectId).map((r) => r.reference),
      );
      let next = 1;
      do {
        reference = prefixes[kind] + "-" + String(next++).padStart(2, "0");
      } while (used.has(reference));
      if (imported) reference = b.reference;
      else if (externalReference) reference = externalReference;
      check(
        valid(reference) && !used.has(reference),
        409,
        "Duplicate reference",
      );
    }
  }
  record.reference = reference;
  s.save("proj_records", record, old, id);
  if (lines) {
    const prior = s.all(
      "SELECT * FROM proj_boq_lines WHERE company_id=? AND project_id=? AND record_id=?",
      s.c,
      projectId,
      id,
    );
    for (const { amount, siteId, ...fields } of lines) {
      const lineId = s.save(
        "proj_boq_lines",
        { project_id: projectId, record_id: id, ...fields, deleted_at: null },
        prior.find((p) => p.wbs_id === fields.wbs_id),
      );
      locate(s, projectId, lineId, siteId);
    }
    for (const p of prior)
      if (!p.deleted_at && !lines.some((l) => l.wbs_id === p.wbs_id))
        s.save("proj_boq_lines", { deleted_at: new Date().toISOString() }, p);
  }
  if (imported) track(s, { ...record, id });
  return { id, reference };
}

export function locate(s, code, lineId, siteId) {
  const old = s.one(
    "SELECT * FROM proj_boq_locations WHERE company_id=? AND project_id=? AND line_id=?",
    s.c,
    code,
    lineId,
  );
  if (siteId && (!old || old.deleted_at || old.site_id !== siteId))
    s.save(
      "proj_boq_locations",
      { project_id: code, line_id: lineId, site_id: siteId, deleted_at: null },
      old,
    );
  if (!siteId && old && !old.deleted_at)
    s.save("proj_boq_locations", { deleted_at: new Date().toISOString() }, old);
}
