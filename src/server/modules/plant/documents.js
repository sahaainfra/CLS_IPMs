import { checklist } from "./master.js";
import { projectRegister } from "./service.js";
import { actions } from "./actions.js";
import { isEnabled } from "../core/flags.js";
import { field } from "./entries.js";
import { randomUUID } from "node:crypto";
import { equipmentLink } from "../../../shared/fleet.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { offset, store } from "../updates/store.js";
import { homeEnabled, plantView } from "./service.js";

const legacy = {
  insurance: "INSURANCE",
  fitness: "FITNESS",
  RC: "RC",
  PUC: "PUC",
  permit: "ROAD_PERMIT",
  "load test": "LOAD_TEST",
};
const expiry = (day, end) =>
  end < day ? "Expired" : end <= offset(day, 30) ? "Due" : "Valid";
export function registerPapers(s, p, day, machines, observations) {
  const current = s.all(
    `SELECT d.*,t.label,f.name AS file_name FROM plant_documents d JOIN core_files f ON f.id=d.file_id AND f.company_id=d.company_id JOIN plant_paper_types t ON t.id=d.type
 WHERE d.company_id=? AND d.project_id=? AND d.deleted_at IS NULL AND d.current_paper=1`,
    s.c,
    p,
  );
  const papers = observations
    .filter(
      (o) =>
        Object.hasOwn(legacy, o.kind) &&
        !current.some((d) => d.source_id === o.id),
    )
    .map((o) => ({ ...o, type: legacy[o.kind] }));
  for (const r of current) {
    const m = machines.get(r.machine_id);
    if (!m) continue;
    const end = new Date(r.valid_to).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
    papers.push({
      ...m,
      id: r.id,
      machineId: m.id,
      number: r.number,
      fileName: r.file_name,
      kind: r.label.toLowerCase(),
      type: r.type,
      sourceId: r.source_id,
      renewal: !!r.prior_id,
      due: r.valid_to,
      reference: r.label + " ends " + end,
    });
  }
  return papers
    .map((r) => ({
      ...r,
      state: expiry(day, r.due),
      link: equipmentLink(p, r.machineId, "documents"),
    }))
    .sort((a, b) => a.due.localeCompare(b.due));
}
export const warning = (g, id) =>
  g.papers.some(
    (r) =>
      r.machineId === id &&
      r.state === "Expired" &&
      ["FITNESS", "INSURANCE"].includes(r.type),
  )
    ? "Check before sending to site"
    : null;
const accessible = (deps, a, p) =>
  homeEnabled(deps, a) && can(a, plantView, { projectId: p });
export const canAdd = (a, projectId) =>
  ["plant.machine.create", "core.file.attach"].every((k) =>
    can(a, k, { projectId }),
  );
export function fileRules(deps) {
  function rule(a, id, paper) {
    const s = store(deps, a),
      d = paper ? s.find("plant_documents", id) : null;
    if (paper && !d) return null;
    const m = s.find("plant_machines", d?.machine_id || id);
    if (!m) return null;
    const projectId = m.project_id;
    return {
      projectId,
      name: m.name + " " + m.site_tag,
      link: equipmentLink(projectId, m.id, paper ? "documents" : "details"),
      canView: accessible(deps, a, projectId),
      canRemove: false,
      attachmentKinds: ["PAPER"],
      canAttach:
        paper &&
        canAdd(a, projectId) &&
        d.created_by === s.me &&
        !d.current_paper &&
        !s.one(
          "SELECT id FROM wf_instances WHERE company_id=? AND doc_id=?",
          s.c,
          id,
        ),
    };
  }
  function proof(a, id, job) {
    const s = store(deps, a),
      record = s.find(job ? "plant_actions" : "plant_entries", id);
    if (record?.kind !== (job ? "job-cards" : "equipment")) return null;
    const projectId = record.project_id;
    const allowed =
      accessible(deps, a, projectId) &&
      isEnabled(
        deps.db,
        job ? "ff.plant.p1705" : "ff.plant.p1702",
        deps.config.mode,
        s.c,
      );
    const status = s.one(
      "SELECT status FROM wf_instances WHERE company_id=? AND doc_id=? AND deleted_at IS NULL",
      s.c,
      id,
    )?.status;
    const own = s.me === record.created_by;
    return {
      projectId,
      name: record.note,
      canView: allowed && (own || !!status),
      canAttach:
        allowed &&
        canAdd(a, projectId) &&
        (job ? own || status === "APPROVED" : own && !status),
      canRemove: false,
      attachmentKinds: job ? ["BILL"] : ["PHOTO", "PAPER"],
    };
  }
  return {
    plant_asset: (a, id) => proof(a, id, false),
    plant_job: (a, id) => proof(a, id, true),
    plant_machine: (a, id) => rule(a, id, false),
    plant_document: (a, id) => rule(a, id, true),
  };
}
export function paperResolver(deps) {
  return {
    chain: "STANDARD_PROJECT_NO_MONEY",
    canView(a, id, p) {
      return (
        accessible(deps, a, p) &&
        store(deps, a).find("plant_documents", id)?.project_id === p
      );
    },
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        r = s.find("plant_documents", d.doc_id);
      return {
        plant: [
          s.find("plant_machines", r.machine_id).site_tag,
          r.type,
          r.number,
          r.issuer,
          r.issued,
          r.valid_to,
        ],
      };
    },
    onDecision(a, d) {
      if (d.status !== "APPROVED") return;
      const s = store(deps, a),
        r = s.find("plant_documents", d.doc_id);
      if (r.prior_id) {
        const prior = s.find("plant_documents", r.prior_id);
        check(prior?.current_paper, 409, "Document already renewed");
        s.save("plant_documents", { current_paper: 0 }, prior);
        if (prior.source_id) s.finish(prior.source_id);
      }
      s.save("plant_documents", { current_paper: 1 }, r);
    },
  };
}
export function savePaper(deps, a, m, b, key, source = null) {
  const s = store(deps, a),
    p = m.project_id;
  check(accessible(deps, a, p) && canAdd(a, p), 403, "Document access denied");
  check(
    valid(b?.type) &&
      s.one(
        "SELECT id FROM plant_paper_types WHERE id=? AND deleted_at IS NULL",
        b.type,
      ) &&
      valid(b.number) &&
      valid(b.issuer) &&
      valid(b.fileId) &&
      date(b.issued),
    422,
    "Check paper type, number, issuer, dates and file",
  );
  field(
    date(b.validTo) && b.issued <= b.validTo,
    "validTo",
    "Expiry must be on or after issue",
  );
  const prior = valid(b.priorId) && s.find("plant_documents", b.priorId);
  if (b.priorId)
    field(
      prior?.current_paper &&
        prior.machine_id === m.id &&
        prior.type === b.type &&
        prior.valid_to < b.validTo,
      "validTo",
      "Renew the current document with a later expiry",
    );
  const file = files(deps),
    f = file.get(a, b.fileId);
  check(
    f.meta.purpose === "OTHER" &&
      (f.mime === "application/pdf" || f.mime.startsWith("image/")),
    422,
    "Choose a photo or PDF",
  );
  check(
    !s.one("SELECT id FROM core_record_files WHERE file_id=?", f.id),
    409,
    "File already linked",
  );
  const id = randomUUID();
  s.save(
    "plant_documents",
    {
      project_id: p,
      machine_id: m.id,
      type: b.type,
      number: b.number.trim(),
      issuer: b.issuer.trim(),
      issued: b.issued,
      valid_to: b.validTo,
      file_id: f.id,
      prior_id: prior?.id || null,
      source_id: prior?.source_id || source,
    },
    null,
    id,
  );
  file.attach(
    a,
    {
      entityType: "plant_document",
      entityId: id,
      fileId: f.id,
      kind: "PAPER",
      purpose: "OTHER",
    },
    id,
  );
  const extra = b.extraFileIds ?? [];
  check(
    Array.isArray(extra) && extra.length <= 11,
    422,
    "Up to 12 pages per paper",
  );
  for (const [index, fileId] of extra.entries()) {
    check(valid(fileId), 422, "Check attachment");
    const page = file.get(a, fileId);
    check(
      page.meta.purpose === "OTHER" &&
        (page.mime === "application/pdf" || page.mime.startsWith("image/")),
      422,
      "Choose a photo or PDF",
    );
    file.attach(
      a,
      {
        entityType: "plant_document",
        entityId: id,
        fileId,
        kind: "PAPER",
        purpose: "OTHER",
      },
      id + "-" + index,
    );
  }
  workflow(deps).submit(
    a,
    {
      projectId: p,
      docType: "PLANT_PAPER",
      docId: id,
      docNo: b.number.trim(),
      amount: 0,
    },
    key,
  );
  return { id, state: "SUBMITTED" };
}
export function documents(deps, a, s, m, day) {
  const list = s.all(
    `SELECT d.*,t.label,w.status FROM plant_documents d JOIN plant_paper_types t ON t.id=d.type
 LEFT JOIN wf_instances w ON w.company_id=d.company_id AND w.doc_type='PLANT_PAPER' AND w.doc_id=d.id
 WHERE d.company_id=? AND d.machine_id=? AND d.deleted_at IS NULL ORDER BY d.current_paper DESC,d.valid_to`,
    s.c,
    m.id,
  );
  const g = projectRegister(deps, s, { code: m.project_id }),
    machine = g.lists.machinesOnSite.find((x) => x.id === m.id);
  const file = files(deps);
  const jobs = isEnabled(deps.db, "ff.plant.p1705", deps.config.mode, s.c)
    ? actions(s, m.project_id).filter(
        (x) =>
          x.kind === "job-cards" &&
          x.machine_id === m.id &&
          (x.state === "APPROVED" || x.created_by === s.me),
      )
    : [];
  return {
    checklist: machine ? checklist(s, g, machine) : [],
    photos: s.find("plant_master_details", m.id)
      ? file.listFiles(a, "plant_asset", m.id).filter((x) => x.kind === "PHOTO")
      : [],
    bills: jobs.flatMap((j) => file.listFiles(a, "plant_job", j.id)),
    types: s.all(
      "SELECT id,label FROM plant_paper_types WHERE deleted_at IS NULL ORDER BY label",
    ),
    canAdd: canAdd(a, m.project_id),
    rows: list.map((r) => ({
      id: r.id,
      type: r.type,
      title: r.label,
      number: r.number,
      issuer: r.issuer,
      issued: r.issued,
      validTo: r.valid_to,
      current: !!r.current_paper,
      state: r.current_paper
        ? expiry(day, r.valid_to)
        : r.status === "APPROVED"
          ? "Replaced"
          : r.status,
      download: file.get(a, r.file_id).downloadUrl,
      pages: r.status
        ? file
            .listFiles(a, "plant_document", r.id)
            .filter((x) => x.id !== r.file_id)
        : [],
    })),
  };
}
