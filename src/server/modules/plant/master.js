import { can } from "../../platform/authz/index.js";
import { machineTypes } from "../../../shared/machineTypes.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { files } from "../core/files/service.js";
import { offset, today } from "../updates/store.js";
import { field, milli, writeEntry, pageScope, partEnabled } from "./entries.js";
import { projectRegister } from "./service.js";
import { plansFor } from "./maintenance.js";
import { operation } from "../../../shared/plantPages.js";
import { fleetPage } from "../../../shared/fleet.js";
export function classFor(s, b) {
  const item = valid(b.classId) && s.find("mdm_items", b.classId);
  field(
    item?.project_id === b.projectId &&
      item.in_use &&
      Object.hasOwn(machineTypes, item.machine_type),
    "classId",
    "Choose an active equipment class",
  );
  return item;
}
export function rulesFor(s) {
  return s.all(
    "SELECT r.machine_type AS machineType,r.paper_type AS type,t.label,r.required,r.renew_days AS days FROM plant_paper_rules r JOIN plant_paper_types t ON t.id=r.paper_type WHERE r.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY t.label",
  );
}
export function checklist(s, g, m, rules = rulesFor(s)) {
  const documents = g.papers.filter((r) => r.machineId === m.id);
  const year = s.find("plant_profiles", m.id)?.built_year;
  return rules
    .filter((r) => r.machineType === m.machineType)
    .map((rule) => {
      const { type, label, days } = rule;
      const road = ["RC", "FITNESS", "PUC", "ROAD_PERMIT"].includes(type);
      const lifting = ["LOAD_TEST", "THIRD_PARTY_INSPECTION"].includes(type);
      const needed =
        type === "PURCHASE_INVOICE"
          ? !m.hired
          : type === "HIRE_AGREEMENT"
            ? m.hired
            : type === "WARRANTY"
              ? year >= Number(g.day.slice(0, 4)) - 1
              : road
                ? (m.road ?? rule.required)
                : lifting
                  ? (m.lifting ?? rule.required)
                  : rule.required;
      const doc = documents.filter((d) => d.type === type).at(-1);
      const status = !doc
        ? needed
          ? "Missing"
          : "Not needed"
        : !days
          ? "Kept"
          : doc.due < g.day
            ? "Ended"
            : doc.due <= offset(g.day, days)
              ? "Ends " +
                new Date(doc.due).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                })
              : "Valid";
      return {
        type,
        label,
        status,
        needed: !!needed,
        number: doc?.number,
        expiry: days ? doc?.due : null,
        fileName: doc?.fileName,
        action:
          ["Ended", "Missing"].includes(status) || status.startsWith("Ends "),
      };
    });
}
export function readMaster(deps, a, q, action) {
  check(
    q.equipmentId === undefined || valid(q.equipmentId),
    422,
    "Check machine",
  );
  const pm = action !== "master";
  const { s, projects } = pageScope(
    deps,
    a,
    pm ? fleetPage("pm-schedule") : operation("equipment"),
    q.projectId,
  );
  const rules = rulesFor(s),
    rows = [],
    classes = [],
    plans = [];
  for (const p of projects) {
    const g = projectRegister(deps, s, p);
    const due = partEnabled(deps, a, fleetPage("pm-schedule"))
      ? plansFor(s, g)
      : [];
    const matches = (m) => !q.equipmentId || m.id === q.equipmentId;
    plans.push(
      ...due.filter((r) => !q.equipmentId || r.machineId === q.equipmentId),
    );
    if (pm) continue;
    classes.push(
      ...s.all(
        "SELECT id,project_id AS projectId,code,name,machine_type AS machineType FROM mdm_items WHERE company_id=? AND project_id=? AND in_use=1 AND machine_type IS NOT NULL AND deleted_at IS NULL ORDER BY name",
        s.c,
        p.code,
      ),
    );
    for (const m of g.lists.machinesOnSite.filter(matches)) {
      const papers = checklist(s, g, m, rules),
        required = papers.filter((r) => r.needed || r.status !== "Not needed");
      const problem =
        required.find((r) => r.status === "Ended") ??
        required.find((r) => r.action);
      const next = due
        .filter((r) => r.machineId === m.id)
        .sort(
          (x, y) =>
            Number(y.overdue) - Number(x.overdue) ||
            Number(y.due) - Number(x.due) ||
            x.remaining - y.remaining,
        )[0];
      rows.push({
        ...m,
        project: p.name,
        papersDue: !!problem,
        paperWord: problem
          ? problem.label + " · " + problem.status
          : required.length + " of " + required.length,
        service: next?.label,
        overdue: next?.overdue,
      });
    }
  }
  if (q.equipmentId)
    check(
      projects.some(
        (p) => p.code === s.find("plant_machines", q.equipmentId)?.project_id,
      ),
      403,
      "Machine access denied",
    );
  if (pm) return { rows: plans, total: plans.length };
  check(!q.search || valid(q.search), 422, "Check search");
  const filtered = rows.filter((m) =>
    [m.title, m.code, m.className, m.tag]
      .join(" ")
      .toLowerCase()
      .includes((q.search ?? "").toLowerCase()),
  );
  return {
    rows: filtered,
    total: filtered.length,
    classes,
    projects,
    rules,
    plans,
  };
}
export function createMachine(deps, a, s, b, key) {
  const item = classFor(s, b),
    meter = b.meter ?? "HOUR";
  field(valid(b.fleetNo ?? b.tag), "fleetNo", "Enter the fleet number");
  field(
    b.owner == null || b.owner === "" || valid(b.owner),
    "owner",
    "Check owner",
  );
  const fleetNo = String(b.fleetNo ?? b.tag ?? "")
    .trim()
    .toUpperCase();
  field(["HOUR", "KM"].includes(meter), "meter", "Check meter");
  field(
    !b.year ||
      (/^\d{4}$/.test(b.year) &&
        +b.year >= 1900 &&
        +b.year <= +today(deps).slice(0, 4) + 1),
    "year",
    "Check year",
  );
  field(b.ownership !== "Hired" || valid(b.owner), "owner", "Enter owner");
  const profile = {
    meter,
    road_vehicle: b.road == null ? null : +!!b.road,
    lifting: b.lifting == null ? null : +!!b.lifting,
    built_year: b.year ? +b.year : null,
    owner_name: b.owner || null,
    opening_milli: b.opening ? milli(b, "opening", true) : 0,
    limit_milli: b.limit ? milli(b, "limit") : null,
  };
  for (const k of [
    "make",
    "model",
    "serial",
    "chassis",
    "engine",
    "registration",
    "capacity",
  ]) {
    field(!b[k] || valid(b[k]), k, "Check machine details");
    profile[k] = b[k] || null;
  }
  check(!b.owner || valid(b.owner), 422, "Check owner");
  check(
    !s.one(
      "SELECT id FROM plant_entries WHERE company_id=? AND project_id=? AND kind='equipment' AND site_tag=? AND deleted_at IS NULL",
      s.c,
      b.projectId,
      fleetNo,
    ),
    409,
    "Fleet number already reserved",
  );
  const input = {
    projectId: b.projectId,
    day: today(deps),
    classId: item.id,
    note: item.name,
    tag: fleetNo,
    ownership: b.ownership || "Owned",
  };
  const draft = writeEntry(deps, a, "equipment", input, "create", key);
  if (b.assetCode)
    check(
      b.assetCode === draft.number,
      409,
      "This asset code is already used or changed. Refresh the preview.",
    );
  const file = files(deps),
    papers = b.papers ?? [];
  check(
    Array.isArray(papers) &&
      papers.length <= 10 &&
      new Set(papers.map((d) => d?.type)).size === papers.length,
    422,
    "Check papers",
  );
  const attach = (fileId, kind) => {
    check(
      valid(fileId) && can(a, "core.file.attach", { projectId: b.projectId }),
      403,
      "Attachment denied",
    );
    const f = file.get(a, fileId);
    check(
      f.meta.purpose === "OTHER" &&
        (f.mime.startsWith("image/") ||
          (kind === "PAPER" && f.mime === "application/pdf")),
      422,
      "Check attachment",
    );
    file.attach(
      a,
      {
        entityType: "plant_asset",
        entityId: draft.id,
        fileId,
        kind,
        purpose: "OTHER",
      },
      draft.id + "-" + fileId,
    );
  };
  const types = rulesFor(s);
  for (const d of papers) {
    check(
      types.some((t) => t.type === d.type) &&
        valid(d.number) &&
        valid(d.issuer) &&
        date(d.issued) &&
        date(d.validTo) &&
        d.validTo >= d.issued,
      422,
      "Check paper details",
    );
    attach(d.fileId, "PAPER");
  }
  if (b.photoId) attach(b.photoId, "PHOTO");
  s.save(
    "plant_master_details",
    {
      class_id: item.id,
      profile: JSON.stringify(profile),
      papers: JSON.stringify(papers),
    },
    null,
    draft.id,
  );
  const result = writeEntry(
    deps,
    a,
    "equipment",
    { ...input, ...draft },
    "submit",
    key,
  );
  return { ...result, assetCode: draft.number, fleetNo };
}
export function activateMaster(s, r) {
  const data = s.find("plant_master_details", r.id);
  if (!data) return;
  const item = classFor(s, { classId: data.class_id, projectId: r.project_id });
  const { meter, road_vehicle, lifting, ...profile } = JSON.parse(data.profile);
  const owner = { machine_id: r.id, project_id: r.project_id };
  s.save("plant_machine_units", { class_item_id: item.id, meter }, null, r.id);
  s.save(
    "plant_profiles",
    { ...owner, ...profile, category: item.name },
    null,
    r.id,
  );
  s.save(
    "plant_machines",
    { road_vehicle, lifting },
    s.find("plant_machines", r.id),
  );
  for (const d of JSON.parse(data.papers))
    s.save("plant_documents", {
      ...owner,
      type: d.type,
      issuer: d.issuer,
      number: d.number,
      issued: d.issued,
      valid_to: d.validTo,
      current_paper: 1,
      file_id: d.fileId,
    });
}
