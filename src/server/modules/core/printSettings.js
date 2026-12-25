import { createHash, randomUUID } from "node:crypto";
import { printDefaults } from "../../../shared/printDefaults.js";
import { readLayout } from "../../../shared/print/formats.js";
import { check, valid } from "../eng/validators.js";
import { can } from "../../platform/authz/index.js";
import { transaction } from "../../platform/db/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "./flags.js";
import { validDate } from "./setup.js";
import { files } from "./files/service.js";

const now = (deps) => new Date((deps.clock ?? Date.now)());
const today = (deps) =>
  now(deps).toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
const manager = (actor) =>
  can(actor, "core.company.manage", { projectId: null });
export function activeSettings(deps, companyId) {
  const row = deps.db
    .prepare(
      "SELECT * FROM core_print_settings WHERE company_id=? AND effective_from<=? AND deleted_at IS NULL ORDER BY effective_from DESC,version DESC LIMIT 1",
    )
    .get(companyId, today(deps));
  return row
    ? {
        paper: row.paper,
        margins: row.margins,
        font: row.font,
        headerColour: row.header_colour,
        footerText: row.footer_text,
        showGstin: !!row.show_gstin,
        showPan: !!row.show_pan,
        showCin: !!row.show_cin,
        logoFileId: row.logo_file_id,
        teluguLabels: !!row.telugu_labels,
        layout: JSON.parse(row.layout_json ?? "{}"),
        effectiveFrom: row.effective_from,
        version: row.version,
      }
    : { ...printDefaults, layout: {}, version: 0, effectiveFrom: null };
}
export function printedHeader(company, settings) {
  const result = {
    ...company,
    logoFileId: settings.logoFileId ?? company.logoFileId,
  };
  for (const field of ["gstin", "pan", "cin"])
    if (!settings["show" + field[0].toUpperCase() + field.slice(1)])
      result[field] = "";
  return result;
}
function directory(db, company) {
  const roles = db
    .prepare(
      "SELECT id AS code,designation AS name FROM iam_roles WHERE deleted_at IS NULL AND (company_id IS NULL OR company_id=?) ORDER BY designation",
    )
    .all(company);
  const people = db
    .prepare(
      "SELECT DISTINCT u.id,u.name,a.role_code AS role FROM iam_users u JOIN iam_assignments a ON a.company_id=u.company_id AND a.user_id=u.id WHERE u.company_id=? AND u.deleted_at IS NULL AND a.deleted_at IS NULL ORDER BY u.name",
    )
    .all(company);
  return { roles, people };
}
export function signoffResolver(deps) {
  const { db, config } = deps;
  return {
    chain: "CORE_SIGNOFF",
    companyWide: true,
    canView(actor, id, project) {
      const projects = db
        .prepare(
          "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
        )
        .all(actor.companyId);
      const director =
        projects.length &&
        projects.every((p) =>
          actor.roles.some((r) => r.code === "DIR" && r.projectId === p.code),
        );
      return (
        project === "COMPANY" &&
        isEnabled(db, "ff.core.p0103", config.mode, actor.companyId) &&
        isEnabled(db, "ff.core.setup", config.mode, actor.companyId) &&
        (director ||
          actor.roles.some(
            (r) => !r.projectId && ["SYSADM", "ITADM", "DIR"].includes(r.code),
          )) &&
        !!db
          .prepare(
            "SELECT 1 FROM core_signoff_versions WHERE id=? AND company_id=? AND deleted_at IS NULL",
          )
          .get(id, actor.companyId)
      );
    },
    details(d) {
      const v = db
        .prepare(
          "SELECT * FROM core_signoff_versions WHERE id=? AND company_id=?",
        )
        .get(d.doc_id, d.company_id);
      return {
        reportKey: v.report_key,
        boxes: JSON.parse(v.boxes_json),
        limitPaise: v.limit_paise,
        effectiveFrom: v.effective_from,
      };
    },
  };
}
export function applyVersions(deps, actor, chains) {
  const { companyId } = actor;
  const versions = deps.db
    .prepare(
      `SELECT v.*,w.status FROM core_signoff_versions v JOIN wf_instances w ON w.company_id=v.company_id AND w.doc_type='CORE_SIGNOFF' AND w.doc_id=v.id WHERE v.company_id=? AND v.deleted_at IS NULL AND w.deleted_at IS NULL ORDER BY v.effective_from,v.version`,
    )
    .all(companyId);
  for (const v of versions) {
    const c = chains[v.report_key];
    if (!c) continue;
    const boxes = JSON.parse(v.boxes_json);
    if (v.status === "APPROVED" && v.effective_from <= today(deps)) {
      c.roles = boxes.map((b) => b.role);
      c.designations = boxes.map((b) => b.designation);
      if (manager(actor) || can(actor, "core.settings.view"))
        Object.assign(c, {
          boxes,
          limitPaise: v.limit_paise,
          effectiveFrom: v.effective_from,
        });
    }
    if (can(actor, "core.settings.view")) {
      c.version = Math.max(c.version || 0, v.version);
      if (["SUBMITTED", "RETURNED"].includes(v.status))
        c.pending = { id: v.id, status: v.status };
      if (v.status === "APPROVED" && v.effective_from > today(deps))
        c.scheduled = v.effective_from;
    }
  }
  return chains;
}
export function printService(deps, actor) {
  const { db, config } = deps,
    { companyId, userId } = actor;
  const one = (sql, ...args) => db.prepare(sql).get(companyId, ...args);
  function authorize(write) {
    check(
      isEnabled(db, "ff.core.p0103", config.mode, companyId),
      404,
      "Page disabled",
    );
    check(
      can(actor, "core.settings.view") && (!write || manager(actor)),
      403,
      "Company settings access required",
    );
  }
  function read() {
    authorize(false);
    return {
      ...activeSettings(deps, companyId),
      today: today(deps),
      canManage: manager(actor),
      ...(manager(actor) ? directory(db, companyId) : {}),
    };
  }
  function settings(body, at) {
    const previous = activeSettings(deps, companyId);
    const p = { ...previous };
    for (const field of Object.keys(printDefaults))
      if (Object.hasOwn(body, field)) p[field] = body[field];
    if (Object.hasOwn(body, "layout")) p.layout = readLayout(body.layout ?? {});
    check(p.layout, 422, "Unknown layout choice");
    check(
      ["A4", "A3"].includes(p.paper) &&
        Number.isInteger(p.margins) &&
        p.margins >= 5 &&
        p.margins <= 25 &&
        p.font === "Noto Sans",
      422,
      "Invalid page setup",
    );
    check(
      typeof p.headerColour === "string" &&
        /^#[0-9a-f]{6}$/i.test(p.headerColour) &&
        typeof p.footerText === "string" &&
        p.footerText.length <= 120 &&
        ![p.showGstin, p.showPan, p.showCin, p.teluguLabels].some(
          (v) => typeof v !== "boolean",
        ),
      422,
      "Invalid print options",
    );
    if (p.logoFileId !== null) {
      check(valid(p.logoFileId));
      const file = files(deps).get(actor, p.logoFileId);
      check(
        ["image/png", "image/jpeg"].includes(file.mime) &&
          one(
            "SELECT 1 FROM core_files WHERE company_id=? AND id=? AND project_id IS NULL",
            p.logoFileId,
          ),
        422,
        "Company image required",
      );
    }
    const version = one(
      "SELECT coalesce(max(version),0)+1 AS n FROM core_print_settings WHERE company_id=?",
    ).n;
    if (body.version !== undefined)
      check(body.version === previous.version, 409, "Settings changed");
    const row = db
      .prepare(
        `INSERT INTO core_print_settings(id,company_id,paper,margins,font,header_colour,footer_text,show_gstin,show_pan,show_cin,logo_file_id,telugu_labels,layout_json,effective_from,created_at,created_by,updated_at,updated_by,version)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`,
      )
      .get(
        randomUUID(),
        companyId,
        p.paper,
        p.margins,
        p.font,
        p.headerColour,
        p.footerText,
        +p.showGstin,
        +p.showPan,
        +p.showCin,
        p.logoFileId,
        +p.teluguLabels,
        JSON.stringify(p.layout),
        body.effectiveFrom,
        at,
        userId,
        at,
        userId,
        version,
      );
    writeAudit(
      db,
      companyId,
      "core_print_settings",
      row.id,
      previous,
      row,
      userId,
    );
    return { ...p, version, effectiveFrom: body.effectiveFrom };
  }
  function propose(reportKey, b, at) {
    check(
      valid(reportKey) &&
        one(
          "SELECT 1 FROM core_signoff_chains WHERE (company_id=? OR company_id IS NULL) AND report_key=? AND deleted_at IS NULL",
          reportKey,
        ),
      422,
      "Unknown report",
    );
    check(
      Array.isArray(b.boxes) &&
        b.boxes.length === 3 &&
        Number.isSafeInteger(b.limitPaise) &&
        b.limitPaise >= 0,
      422,
      "Three roles and a valid amount are required",
    );
    const { roles, people } = directory(db, companyId);
    const boxes = b.boxes.map((box) => {
      const codes = Array.isArray(box?.role) ? box.role : [box?.role];
      check(
        codes.length >= 1 &&
          codes.length <= 2 &&
          codes.every((code) => roles.some((r) => r.code === code)),
        422,
        "Unknown role",
      );
      const personId = box.personId ?? null,
        deputyId = box.deputyId ?? null;
      check(
        (personId === null || valid(personId)) &&
          (deputyId === null || valid(deputyId)),
        422,
        "Invalid user ID",
      );
      const person = people.find(
          (p) => p.id === personId && codes.includes(p.role),
        ),
        deputy = people.find((p) => p.id === deputyId);
      check(
        (!personId || person) &&
          (!deputyId || (deputy && personId !== deputyId)),
        422,
        "Check person and deputy",
      );
      return {
        role: box.role,
        designation: codes
          .map((c) => roles.find((r) => r.code === c).name)
          .join(" or "),
        personId,
        deputyId,
        person: person?.name ?? "",
        deputy: deputy?.name ?? "",
      };
    });
    const prior = one(
      "SELECT * FROM core_signoff_versions WHERE company_id=? AND report_key=? ORDER BY version DESC LIMIT 1",
      reportKey,
    );
    const version = (prior?.version ?? 0) + 1;
    check(
      b.version === undefined || b.version === version - 1,
      409,
      "Chain changed",
    );
    if (prior)
      check(
        !one(
          "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type='CORE_SIGNOFF' AND doc_id=? AND status IN ('SUBMITTED','RETURNED')",
          prior.id,
        ),
        409,
        "Review already open",
      );
    const id = randomUUID();
    const row = db
      .prepare(
        "INSERT INTO core_signoff_versions(id,company_id,report_key,boxes_json,limit_paise,effective_from,created_at,created_by,updated_at,updated_by,version) VALUES(?,?,?,?,?,?,?,?,?,?,?) RETURNING *",
      )
      .get(
        id,
        companyId,
        reportKey,
        JSON.stringify(boxes),
        b.limitPaise,
        b.effectiveFrom,
        at,
        userId,
        at,
        userId,
        version,
      );
    writeAudit(
      db,
      companyId,
      "core_signoff_versions",
      id,
      prior ?? null,
      row,
      userId,
    );
    const protocol = workflow(deps).submit(
      actor,
      {
        docType: "CORE_SIGNOFF",
        docId: id,
        docNo: reportKey + " · Sign-off v" + version,
        projectId: "COMPANY",
        amount: 0,
      },
      "signoff:" + id,
    );
    return {
      id,
      version,
      status: protocol.status,
      instanceId: protocol.instanceId,
    };
  }
  function save(body, key, reportKey = null) {
    authorize(true);
    check(
      valid(key) &&
        body &&
        typeof body.effectiveFrom === "string" &&
        validDate(body.effectiveFrom),
      422,
      "Effective date and request key required",
    );
    return transaction(db, () => {
      const hash = createHash("sha256")
        .update(JSON.stringify(["print", reportKey, body]))
        .digest("hex");
      const old = one(
        "SELECT * FROM core_setup_requests WHERE company_id=? AND created_by=? AND request_key=?",
        userId,
        key,
      );
      if (old) {
        check(old.fingerprint === hash, 409, "Request key reused");
        return JSON.parse(old.result);
      }
      const at = now(deps).toISOString();
      const result =
        reportKey === null ? settings(body, at) : propose(reportKey, body, at);
      const row = db
        .prepare(
          "INSERT INTO core_setup_requests(id,company_id,request_key,fingerprint,result,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?) RETURNING *",
        )
        .get(
          randomUUID(),
          companyId,
          key,
          hash,
          JSON.stringify(result),
          at,
          userId,
          at,
          userId,
        );
      writeAudit(
        db,
        companyId,
        "core_setup_requests",
        row.id,
        null,
        row,
        userId,
      );
      return result;
    });
  }
  return { read, save };
}
