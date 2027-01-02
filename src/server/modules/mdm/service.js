import { partnerChange } from "../../../shared/partners.js";
import { partnerFiles, partnerResolver } from "./partnerChanges.js";
import { scheduleResolver } from "./schedules.js";
import "./events.js";
import { editionResolver } from "./releases.js";
import { circularFiles } from "./circulars.js";
import { importFiles } from "./sorImports.js";
import { ownRateResolver } from "./ownRates.js";
import { profileResolver } from "./ohpProfiles.js";
import { active } from "./access.js";
import { revisionOwner } from "./revisions.js";
import { changeResolver, closed, workPage } from "./pages.js";
import { pageFor } from "../../../shared/mdmPages.js";
import { approveListed } from "./items.js";
import { store } from "../updates/store.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { validateCode } from "../core/numbering/validators.js";
import { issueNumber } from "../core/numbering/service.js";
import { check, valid } from "../eng/validators.js";
import { recordChange, stamp } from "../hr/repository.js";

const enabled = ({ db, config }, actor) =>
  isEnabled(db, "ff.mdm.register", config.mode, actor.companyId);
const view = (actor, projectId) =>
  can(actor, "mdm.register.view", { projectId });
export function withMdm(deps) {
  return {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      ...partnerFiles(deps),
      ...circularFiles(deps),
      ...importFiles(deps),
      mdm_change: (a, id) => {
        const s = store(deps, a),
          r = s.find("mdm_changes", id);
        if (!r || !s.find("mdm_item_specs", id)) return null;
        return {
          projectId: r.project_id,
          canView:
            active(deps, a) &&
            can(a, "mdm.record.view", { projectId: r.project_id }),
          canAttach:
            r.created_by === a.userId &&
            ["DRAFT", "RETURNED"].includes(r.state),
          attachmentKinds: ["ITEM_PHOTO"],
          purpose: "OTHER",
        };
      },
    },
    revisionResolvers: {
      ...deps.revisionResolvers,
      MDM_CHANGE: revisionOwner(deps),
    },
    workflowResolvers: {
      ...deps.workflowResolvers,
      [partnerChange]: partnerResolver(deps),
      MDM_SOR: scheduleResolver(deps),
      SOR_EDITION: editionResolver(deps),
      OWN_RATE: ownRateResolver(deps),
      OH_PROFIT_PROFILE: profileResolver(deps),
      MDM_CHANGE: changeResolver(deps),
      MDM_WORK: {
        chain: "FIN_MASTER",
        canView(a, id, projectId) {
          const row = store(deps, a).find("mdm_work", id);
          return (
            row?.project_id === projectId &&
            active(deps, a) &&
            can(a, pageFor(workPage(row.kind)).permission, { projectId })
          );
        },
        details(d) {
          const r = store(deps, { companyId: d.company_id }).find(
            "mdm_work",
            d.doc_id,
          );
          return { mdm: [r.title, r.reference, r.due_on] };
        },
        onDecision(a, d) {
          const s = store(deps, a),
            r = s.find("mdm_work", d.doc_id);
          if (closed(d.status)) s.finish(r.id);
          if (d.status === "APPROVED" && r.kind === "request")
            approveListed(deps, a, s, r);
          if (d.status === "APPROVED" && r.kind === "duplicate") {
            const pair = s.all(
              "SELECT * FROM mdm_items WHERE company_id=? AND project_id=? AND code IN (?,?) AND in_use=1 AND deleted_at IS NULL",
              s.c,
              r.project_id,
              r.code,
              r.duplicate_code,
            );
            check(pair.length === 2, 409, "Candidate changed");
            s.save(
              "mdm_items",
              { in_use: 0 },
              pair.find((x) => x.code === r.duplicate_code),
            );
          }
        },
      },
    },
  };
}
export function register(deps, actor, projectId) {
  check(actor, 401);
  check(enabled(deps, actor), 404);
  check(
    projectId === undefined || (valid(projectId) && /^[\w-]+$/.test(projectId)),
    422,
    "Invalid project",
  );
  const { db } = deps;
  const projects = db
    .prepare(
      "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    )
    .all(actor.companyId)
    .filter(
      (r) =>
        (!projectId || projectId === "all" || r.code === projectId) &&
        view(actor, r.code),
    );
  check(projects.length, 403);
  return projects.map(({ code }) => {
    const counts = db
      .prepare(
        "SELECT count(*) AS inUse,count(*) FILTER(WHERE hsn IS NULL OR gst_code IS NULL) AS missingTax FROM mdm_items WHERE company_id=? AND project_id=? AND in_use=1 AND deleted_at IS NULL",
      )
      .get(actor.companyId, code);
    const rows = db
      .prepare(
        `SELECT m.kind,m.title,m.reference,m.due_on AS due,u.name AS owner,m.code,m.duplicate_code AS duplicateCode,m.rate_paise AS ratePaise,m.effective_on AS effectiveOn,m.gst_checked AS gstChecked,m.bank_checked AS bankChecked,m.checks_required AS checksRequired,
 CASE WHEN w.status='APPROVED' THEN 'approved' WHEN w.status IN ('WITHDRAWN','REJECTED') THEN 'closed' WHEN w.status='RETURNED' THEN 'on hold' WHEN m.kind='duplicate' THEN 'merge needed' ELSE 'checking' END AS state,
 CASE WHEN w.status!='APPROVED' THEN 'Checked' WHEN m.kind='rate' THEN 'Live' ELSE 'Approved' END AS step
 FROM mdm_work m JOIN iam_users u ON u.id=m.owner_id AND u.company_id=m.company_id
 JOIN wf_instances w ON w.doc_id=m.id AND w.company_id=m.company_id AND w.doc_type='MDM_WORK' AND w.deleted_at IS NULL
 WHERE m.company_id=? AND m.project_id=? AND m.deleted_at IS NULL ORDER BY m.due_on,m.id`,
      )
      .all(actor.companyId, code);
    const pending = (kind) =>
      rows.filter(
        (r) =>
          r.kind === kind && r.state !== "approved" && r.state !== "closed",
      ).length;
    return {
      projectId: code,
      counts: {
        ...counts,
        requests: pending("request"),
        duplicates: pending("duplicate"),
      },
      rows,
    };
  });
}
export function master(deps, actor, projectId) {
  const { db } = deps,
    { companyId } = actor;
  check(
    db.isTransaction &&
      enabled(deps, actor) &&
      can(actor, "mdm.item.create", { projectId }),
    403,
  );
  const add = db.prepare(
    "INSERT INTO mdm_items(id,company_id,project_id,code,name,hsn,gst_code,in_use,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,1,?,?,?,?) ON CONFLICT(company_id,code) DO NOTHING",
  );
  return {
    importItem({
      code,
      name,
      hsn,
      gst,
      category,
      unit,
      machineType,
      previousDemoName,
    }) {
      check(
        can(actor, "mdm.item.migrate", { projectId }),
        403,
        "Migration permission required",
      );
      validateCode("item", code);
      check(
        valid(name) && (!hsn || /^\d{4,8}$/.test(hsn)) && (!gst || valid(gst)),
      );
      const id = companyId + ":" + code;
      if (
        add.run(id, companyId, projectId, code, name, hsn, gst, ...stamp(actor))
          .changes
      )
        recordChange(db, actor, "mdm_items", id);
      const s = store(deps, actor);
      // Update only the untouched demo fixture. Never replace a user revision.
      if (previousDemoName && deps.config.demo && companyId === "CLS") {
        const existing = s.find("mdm_items", id);
        if (
          existing?.project_id === projectId &&
          existing.created_by === actor.userId &&
          existing.version === 1 &&
          existing.name === previousDemoName
        ) {
          s.save("mdm_items", { name }, existing);
          const profile = s.find("mdm_item_profiles", id);
          if (profile?.version === 1 && profile.unit === "NOS" && unit === "KG")
            s.save("mdm_item_profiles", { unit }, profile);
        }
      }
      if (machineType) {
        const item = s.find("mdm_items", id);
        if (
          item?.project_id === projectId &&
          item.name === name &&
          !item.machine_type
        )
          s.save("mdm_items", { machine_type: machineType }, item);
      }
      if (category && unit && !s.find("mdm_item_profiles", id))
        s.save("mdm_item_profiles", { category, unit }, null, id);
    },
    submit({
      key,
      kind,
      title,
      reference,
      due,
      owner,
      series,
      code = null,
      duplicate = null,
      gstChecked = null,
      bankChecked = null,
      checks = null,
      rate = null,
      effective = null,
    }) {
      check(
        valid(key) &&
          valid(title) &&
          valid(reference) &&
          Number.isFinite(Date.parse(due)) &&
          owner.companyId === companyId &&
          view(owner, projectId),
      );
      const id = [companyId, projectId, key].join(":");
      if (db.prepare("SELECT 1 FROM mdm_work WHERE id=?").get(id)) return;
      if (["supplier", "bank"].includes(kind))
        check(can(actor, "mdm.vendor.create", { projectId }), 403);
      if (kind === "supplier") check(gstChecked === 1 && bankChecked === 1);
      if (kind === "bank") check(checks === 2);
      if (kind === "rate")
        check(
          Number.isSafeInteger(rate) &&
            rate > 0 &&
            Number.isFinite(Date.parse(effective)),
        );
      if (kind === "duplicate")
        check(
          code !== duplicate &&
            db
              .prepare(
                "SELECT count(*) AS n FROM mdm_items WHERE company_id=? AND project_id=? AND code IN (?,?) AND deleted_at IS NULL",
              )
              .get(companyId, projectId, code, duplicate).n === 2,
        );
      if (kind === "request") {
        code = issueNumber(db, {
          companyId,
          series,
          actor,
          projectId,
          requestKey: id,
        });
        validateCode("item", code);
        reference = "Code " + code + " · " + reference;
      }
      db.prepare(
        `INSERT INTO mdm_work(id,company_id,project_id,kind,title,reference,due_on,owner_id,code,duplicate_code,gst_checked,bank_checked,checks_required,rate_paise,effective_on,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(
        id,
        companyId,
        projectId,
        kind,
        title,
        reference,
        due,
        owner.userId,
        code,
        duplicate,
        gstChecked,
        bankChecked,
        checks,
        rate,
        effective,
        ...stamp(actor),
      );
      recordChange(db, actor, "mdm_work", id);
      return workflow(deps).submit(
        actor,
        {
          projectId,
          docType: "MDM_WORK",
          docId: id,
          docNo: code || id,
          amount: rate || 0,
        },
        id,
      );
    },
  };
}
