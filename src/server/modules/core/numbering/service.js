import { financialYear } from "../../../../shared/numbering.js";
import { can } from "../../../platform/authz/index.js";
import { isEnabled } from "../flags.js";
import { check, valid } from "../../eng/validators.js";
import { repository, codeRows } from "./repository.js";
import {
  assertCategoryPrefixChange,
  definition,
  parsePreview,
  validateCode,
} from "./validators.js";
import baseline from "../../../../../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };

function requireSave(tx) {
  if (!tx.isTransaction)
    throw Error(
      "Numbering requires the owning save transaction (BEGIN IMMEDIATE)",
    );
}
// Called by trusted module setup and demo seeds. Re-seeding never rewinds a counter.
export function ensureSeries(
  tx,
  {
    companyId,
    createPermission,
    previousSeedPermission,
    userId = "seed",
    ...input
  },
) {
  requireSave(tx);
  const values = definition(input);
  check(
    valid(companyId) &&
      valid(createPermission) &&
      createPermission.endsWith(".create") &&
      Object.hasOwn(baseline, createPermission),
    422,
    "Registered create permission required",
  );
  if (values.series.includes(":")) {
    const permission = values.series.startsWith("item:")
      ? "mdm.item.create"
      : "plant.machine.create";
    check(createPermission === permission, 422, "Incorrect series owner");
  }
  const repo = repository(tx, { companyId, userId }, new Date().toISOString());
  const existing = repo.series(values.series);
  if (existing) {
    if (
      previousSeedPermission &&
      userId === "seed" &&
      existing.created_by === "seed" &&
      existing.prefix === values.prefix &&
      existing.create_permission === previousSeedPermission &&
      createPermission !== previousSeedPermission
    )
      return repo.updateOwner(existing, createPermission);

    check(
      existing.create_permission === createPermission &&
        existing.prefix === values.prefix,
      409,
      "Series definition conflicts with its owner",
    );
    return existing;
  }
  check(!repo.prefix(values.prefix), 409, "Prefix is already assigned");
  return repo.addSeries({ ...values, create_permission: createPermission });
}
// The category owner checks for imported items in its own tables in this same save.
export function changeCategoryPrefix(tx, actor, { prefix, next, hasItems }) {
  requireSave(tx);
  check(can(actor, "mdm.item.create"), 403, "Item create permission required");
  check(typeof hasItems === "boolean", 422, "Category usage check required");
  const repo = repository(tx, actor, new Date().toISOString());
  const row = readSeries(repo, "item:" + prefix);
  assertCategoryPrefixChange(prefix, next, hasItems || repo.hasIssues(row.id));
  if (prefix === next) return row;
  check(!repo.prefix(next), 409, "Prefix is already assigned");
  return repo.renameCategory(row, next);
}
function readSeries(repo, series) {
  const row = repo.series(series);
  check(row, 404, "Number series not found");
  return row;
}
function candidate(repo, row, projectId, at) {
  const fy = financialYear(at);
  if (row.create_permission === "core.numbering.create")
    check(
      projectId && repo.approvedAssignment(row.id, projectId, fy),
      403,
      "Approved project series required",
    );
  const scoped = row.format.includes("{PROJECT}");
  check(!scoped || projectId, 422, "Project is required for this series");
  const scope = {
    series_id: row.id,
    project_scope: scoped ? projectId : "",
    fy_scope: row.reset === "YEARLY" ? fy : "",
  };
  const counter = repo.counter(row.id, scope.project_scope, scope.fy_scope);
  const seq = counter?.next_no ?? row.next_no;
  const type = row.series.split(":")[0];
  check(
    seq < 2147483647 && (!row.series.includes(":") || seq <= 99999),
    409,
    "Number series exhausted",
  );
  const number = row.format
    .replaceAll("{PREFIX}", row.prefix)
    .replaceAll("{PROJECT}", projectId ?? "")
    .replaceAll("{FY}", fy)
    .replaceAll("{YY}", fy.slice(2))
    .replace(
      "{SEQ:" + row.padding + "}",
      String(seq).padStart(row.padding, "0"),
    );
  if (row.series.includes(":")) validateCode(type, number);
  check(!repo.issued(number), 409, "Number conflicts with another series");
  return { counter, scope, seq, number, fy };
}
// Internal primitive. The owning module authorizes the save before calling this.
// SQLite serializes writers in transaction(). A PostgreSQL adapter must lock
// the series row with SELECT FOR UPDATE before reading or creating its counter.
export function issueNumber(
  tx,
  { companyId, series, projectId, actor, requestKey, at = new Date() },
) {
  requireSave(tx);
  parsePreview({ series, projectId });
  check(
    valid(companyId) && (requestKey === undefined || valid(requestKey)),
    422,
    "Invalid company or request key",
  );
  const owner = actor ?? { companyId, userId: "system" };
  const repo = repository(tx, owner, new Date(at).toISOString());
  check(owner.companyId === companyId, 403, "Company access denied");
  const row = readSeries(repo, series);
  if (actor)
    check(
      can(actor, row.create_permission, { projectId }),
      403,
      "Create permission required",
    );
  if (requestKey) {
    const old = repo.replay(row.id, requestKey);
    if (old) {
      check(
        old.project_id === (projectId ?? null),
        409,
        "Request key already used for another project",
      );
      return old.number;
    }
  }
  const { counter, scope, seq, number, fy } = candidate(
    repo,
    row,
    projectId,
    at,
  );
  tx.exec("SAVEPOINT issue_number");
  try {
    const next = repo.advanceCounter(counter, scope, seq + 1);
    if (!scope.project_scope && !scope.fy_scope)
      repo.advanceSeries(row, seq + 1);
    repo.addIssue({
      series_id: row.id,
      counter_id: next.id,
      project_id: projectId ?? null,
      fy,
      sequence_no: seq,
      number,
      request_key: requestKey ?? null,
    });
    tx.exec("RELEASE issue_number");
    return number;
  } catch (e) {
    tx.exec("ROLLBACK TO issue_number; RELEASE issue_number");
    throw e;
  }
}
export function numbering({
  db,
  config,
  clock = Date.now,
  activityMaskForProject,
}) {
  function preview(actor, query) {
    check(actor, 401, "Sign in required");
    check(
      isEnabled(db, "ff.core.numbering", config.mode, actor.companyId),
      404,
      "Numbering disabled",
    );
    const { series, projectId } = parsePreview({
      ...query,
      series:
        typeof query.series === "string"
          ? query.series.replace(/^equipment:/, "machine:")
          : query.series,
    });
    const at = new Date(clock());
    const repo = repository(db, actor, at.toISOString());
    const row = repo.series(series);
    if (!row && /^machine:[A-Z]{3}$/.test(series)) {
      check(
        can(actor, "plant.machine.create", { projectId }),
        403,
        "Create permission required",
      );
      check(
        db
          .prepare(
            "SELECT id FROM mdm_items WHERE company_id=? AND machine_type=? AND deleted_at IS NULL AND in_use=1 AND (? IS NULL OR project_id=?)",
          )
          .get(
            actor.companyId,
            series.slice(8),
            projectId ?? null,
            projectId ?? null,
          ),
        404,
        "Number series not found",
      );
      return { next: series.slice(8) + "-00001", note: "Checked when saving" };
    }
    check(row, 404, "Number series not found");
    check(
      can(actor, row.create_permission, { projectId }),
      403,
      "Create permission required",
    );
    const { number } = candidate(repo, row, projectId, at);
    return {
      next: number,
      note: "Given when you send; may change if someone sends first",
    };
  }
  function validateActivity(actor, projectId, code) {
    check(actor, 401, "Sign in required");
    check(
      isEnabled(db, "ff.core.numbering", config.mode, actor.companyId),
      404,
      "Numbering disabled",
    );
    parsePreview({ series: "ACT", projectId });
    check(projectId, 422, "Project required");
    check(
      can(actor, "plan.schedule.create", { projectId }),
      403,
      "Project access denied",
    );
    const mask = activityMaskForProject?.(actor.companyId, projectId);
    check(mask, 422, "Project activity mask required");
    return validateCode("activity", code, { mask });
  }
  return { preview, validateActivity };
}
export function codeOptions(db, config, actor) {
  if (!isEnabled(db, "ff.core.numbering", config.mode, actor.companyId))
    return [];
  return codeRows(db, actor.companyId)
    .filter((r) => can(actor, r.create_permission))
    .map((r) => r.series);
}

// Internal, read-only preview for a scoped request. Issuance still needs the steward.
export function itemPreview(
  { db, config, clock = Date.now },
  actor,
  projectId,
  prefix,
) {
  check(
    can(actor, "mdm.record.view", { projectId }),
    403,
    "Project access denied",
  );
  check(
    isEnabled(db, "ff.core.numbering", config.mode, actor.companyId),
    404,
    "Numbering disabled",
  );
  const at = new Date(clock()),
    repo = repository(db, actor, at.toISOString());
  const row = readSeries(repo, "item:" + prefix);
  return candidate(repo, row, projectId, at).number;
}

// Approved legacy codes stay intact. A later issue must never reuse their suffix.
export function includeLegacyItem(tx, actor, code) {
  requireSave(tx);
  validateCode("item", code);
  const [prefix, suffix] = code.split("-");
  const repo = repository(tx, actor, new Date().toISOString());
  const row = repo.series("item:" + prefix);
  // For prefixes without a category, the first category approval reads the import maximum.
  if (!row) return;
  const counter = repo.counter(row.id, "", "");
  const next = Number(suffix) + 1;
  if (next > (counter?.next_no ?? row.next_no)) {
    if (counter) repo.advanceCounter(counter, {}, next);
    repo.advanceSeries(row, next);
  }
}
