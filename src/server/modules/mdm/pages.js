import { protectPrefix, issued } from "./categories.js";
import { taxFields, fillGst, saveTerms, taxBook } from "./tax.js";
import {
  versioned,
  revise as editRevision,
  revisionInfo,
  submitVersion,
} from "./revisions.js";
import {
  carryStatutory,
  conflict,
  detailsOf,
  pageFields,
  partnerRows,
} from "./partnerMaster.js";
import { randomUUID } from "node:crypto";
import { lastRatesPath, ratesView } from "../../../shared/procurement.js";
import { can } from "../../platform/authz/index.js";
import { active, scope } from "./access.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  categories,
  optionalField,
  filters,
  pageFor,
  recordLink,
} from "../../../shared/mdmPages.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";

import { ensureSeries, issueNumber } from "../core/numbering/service.js";
import { store, today, offset } from "../updates/store.js";

import {
  tableFor,
  change,
  writer,
  catalogOptions,
  validateCatalog,
  approveCatalog,
} from "./catalog.js";
import { markOnApproval } from "./testMarks.js";
import { unitsOf } from "./units.js";
import { factFields, factsOf, readFacts, writeFacts } from "./itemFacts.js";
import {
  approveRequest,
  describeItem,
  validateRequest,
  itemOptions,
} from "./items.js";
export const workPage = (kind) =>
  kind === "duplicate" ? "duplicates" : "change-requests";
export function assignWork(deps, a, id) {
  const s = store(deps, a),
    row = s.find("mdm_work", id),
    key = workPage(row.kind);
  s.assign(
    id,
    row.owner_id,
    row.project_id,
    "mdm",
    row.title,
    row.reference,
    row.due_on,
    recordLink(key, row.project_id, id),
    pageFor(key).permission,
  );
  const status = s.one(
    "SELECT status FROM wf_instances WHERE company_id=? AND doc_type='MDM_WORK' AND doc_id=?",
    s.c,
    id,
  )?.status;
  if (closed(status)) s.finish(id);
}
export const closed = (status) =>
  ["APPROVED", "WITHDRAWN", "REJECTED"].includes(status);
const masters = [
  "gst-rates",
  "states",
  "hsn-sac",
  "uom",
  "partners",
  "categories",
  "rates",
];
const open = "('SUBMITTED','RETURNED')";
function source(key, filter, record) {
  const changes = `SELECT id,project_id,code,name,state,version,created_by,details,'MDM_CHANGE' AS type,updated_at FROM ${tableFor(key)} WHERE company_id=? AND deleted_at IS NULL AND page='${filter === "requests" ? "items" : key}' ${record ? "" : "AND state!='SUPERSEDED'"} `;
  const parts = [];
  if (key === "items") {
    parts.push(
      `SELECT i.id,i.project_id,i.code,i.name,'Live' AS state,i.version,i.created_by,NULL AS details,'ITEM' AS type,i.updated_at FROM mdm_items i WHERE i.company_id=? AND i.in_use=1 AND i.deleted_at IS NULL` +
        (filter === "missingTax"
          ? " AND (i.hsn IS NULL OR i.gst_code IS NULL)"
          : ""),
    );
  } else if (key === "approvals" && !record) {
    parts.push(
      "SELECT id,project_id,code,name,state,version,created_by,details,'MDM_CHANGE' AS type,updated_at FROM mdm_catalog WHERE company_id=? AND page='partners' AND state IN ('SUBMITTED','RETURNED') AND deleted_at IS NULL",
    );
  } else if (!masters.includes(key) && tableFor(key) === "mdm_changes") {
    parts.push(
      `SELECT m.id,m.project_id,m.code,m.title AS name,w.status AS state,m.version,m.created_by,NULL AS details,'MDM_WORK' AS type,m.updated_at
 FROM mdm_work m JOIN wf_instances w ON w.company_id=m.company_id AND w.doc_id=m.id AND w.doc_type='MDM_WORK' AND w.deleted_at IS NULL
 WHERE m.company_id=? AND m.deleted_at IS NULL AND m.kind ${key === "duplicates" ? "='duplicate'" : filter ? "='request'" : "!='duplicate'"}` +
        (filter ? " AND w.status IN " + open : ""),
    );
  }
  if (!filter || filter === "duplicates" || filter === "requests")
    parts.push(
      changes +
        (key === "items" && !record
          ? " AND state!='APPROVED'"
          : filter
            ? " AND state IN " +
              open +
              (filter === "requests" ? " AND source_id IS NULL" : "")
            : ""),
    );
  return parts;
}
export function readPage(
  deps,
  a,
  key,
  { projectId, filter = "", page = "1", search = "", sort = "recent", id },
  record = false,
  countOnly = false,
) {
  const { projects, available } = scope(deps, a, key, projectId);
  check(
    ["recent", "name", "code"].includes(sort) &&
      (!filter || filters[filter]?.[0] === key) &&
      typeof filter === "string" &&
      typeof search === "string" &&
      search.length <= 100 &&
      typeof page === "string" &&
      /^[1-9]\d{0,5}$/.test(page) &&
      (!record || (valid(id) && !filter && !search && page === "1")),
    422,
    "Invalid list query",
  );
  const s = store(deps, a),
    parts = source(key, filter, record);
  let query =
    " FROM (" +
    parts.join(" UNION ALL ") +
    ") AS records WHERE project_id IN (" +
    projects.map(() => "?").join() +
    ")";
  const args = [...parts.map(() => s.c), ...projects.map((x) => x.code)];
  if (record) {
    query += " AND id=?";
    args.push(id);
  }
  if (search) {
    query += " AND (lower(name) LIKE ? OR lower(code) LIKE ?)";
    const q = "%" + search.trim().toLowerCase() + "%";
    args.push(q, q);
  }
  const total = record
    ? null
    : s.one("SELECT count(*) AS n" + query, ...args).n;
  if (countOnly) return { total };
  const order = {
    recent: "CASE WHEN state='DRAFT' THEN 0 ELSE 1 END, updated_at DESC,code",
    code: "code",
    name: "lower(name)",
  }[sort];
  const rows = s.all(
    "SELECT *" + query + " ORDER BY " + order + ",id LIMIT 20 OFFSET ?",
    ...args,
    (+page - 1) * 20,
  );
  function describe(r) {
    const { id, project_id: projectId, code, name, state, version, type } = r;
    const table = tableFor(key);
    const spec =
      key === "items" && type === "MDM_CHANGE" && s.find("mdm_item_specs", id);
    const editable = spec
      ? r.created_by === a.userId && ["DRAFT", "RETURNED"].includes(state)
      : can(a, writer(key), { projectId }) &&
        (type === "ITEM" ||
          (type === "MDM_CHANGE" &&
            ((masters.includes(key) && state === "APPROVED") ||
              (r.created_by === a.userId &&
                ["DRAFT", "RETURNED"].includes(state)))));
    const data = { id, projectId, code, name, state, version, type, editable };
    if (!record)
      return {
        ...data,
        page:
          key === "approvals" && !JSON.parse(r.details).partner
            ? "partners"
            : filter === "requests" && type === "MDM_CHANGE"
              ? "items"
              : key,
      };
    if (type === "ITEM") {
      const item = s.find("mdm_items", id),
        profile = s.find("mdm_item_profiles", id);
      return {
        ...data,
        ...revisionInfo(deps, a, item),
        ...describeItem(s, id, true),
        fields: {
          name,
          category: profile?.category,
          unit: profile?.unit,
          hsn: item.hsn,
          gst: item.gst_code,
          ...factsOf(s, id),
        },
      };
    }
    if (type === "MDM_WORK") {
      const m = s.find("mdm_work", id);
      return {
        ...data,
        fields: {
          code,
          duplicate: m.duplicate_code,
          reason: m.reference,
          due: m.due_on,
          owner: s.person(m.owner_id)?.name,
        },
      };
    }
    return {
      ...data,
      ...(key === "items" ? describeItem(s, id, false) : {}),
      ...(key === "categories"
        ? {
            ...issued(s, projectId, code),
            stewardName: s.person(JSON.parse(r.details).steward)?.name,
          }
        : {}),
      ...(key === "partners" && can(a, "mdm.partner.queue", { projectId })
        ? {
            bankChanges: s
              .all(
                "SELECT id,state,details,updated_at FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='approvals' AND deleted_at IS NULL ORDER BY updated_at DESC",
                s.c,
                projectId,
              )
              .filter((x) => JSON.parse(x.details).partner === code)
              .map((x) => ({
                ...JSON.parse(x.details),
                state: x.state,
                id: x.id,
              })),
          }
        : {}),
      ...(versioned(key) && (!spec || spec.item_id)
        ? revisionInfo(deps, a, s.find(table, id))
        : {}),
      fields: pageFields(r.details),
    };
  }
  if (record) {
    check(rows.length === 1, 404, "Record not found");
    return describe(rows[0]);
  }
  const options = projects.flatMap(({ code }) => {
    const { current, hsn } = taxBook(s, code, today(deps));
    return s
      .all(
        "SELECT page,project_id AS projectId,code,name FROM mdm_changes WHERE company_id=? AND project_id=? AND page='uom' AND state='APPROVED' AND deleted_at IS NULL ORDER BY code,effective_on DESC",
        s.c,
        code,
      )
      .concat(
        [...current.values()]
          .filter((r) => !r.closed)
          .map((r) => ({
            page: "gst-rates",
            projectId: code,
            code: r.code,
            name: r.rate + "%",
          })),
        [...hsn.values()].map((r) => ({
          page: "hsn-sac",
          projectId: code,
          code: r.code,
          name: r.name,
        })),
      );
  });
  return {
    available,
    projects,
    options: [
      ...options,
      ...projects.flatMap((x) => catalogOptions(s, x.code, key)),
    ],
    ...(key === "items"
      ? { categories: projects.flatMap((x) => itemOptions(s, x.code)) }
      : {}),
    canCreate:
      key === "items" ||
      projects.some((x) => can(a, writer(key), { projectId: x.code })),
    rows: rows.map(describe),
    total,
    page: +page,
  };
}

// An approved unit of the project, or one that the item has already.
const unitOk = (s, p, itemId) => (code) =>
  unitsNow(s, itemId).includes(code) ||
  !!s.one(
    "SELECT 1 FROM mdm_changes WHERE company_id=? AND project_id=? AND page='uom' AND code=? AND state='APPROVED' AND deleted_at IS NULL",
    s.c,
    p,
    code,
  );
function unitsNow(s, itemId) {
  const profile = itemId && s.find("mdm_item_profiles", itemId);
  return profile
    ? [
        profile.unit,
        profile.stock_unit,
        ...unitsOf(s, itemId).map((u) => u.unit),
      ]
    : [];
}
// A change that does not name a Stores fact leaves it as it is.
const withFacts = (s, old, fields) => {
  const now = !old
    ? {}
    : old.page
      ? JSON.parse(old.details)
      : factsOf(s, old.id);
  return {
    ...Object.fromEntries(
      factFields.filter((k) => now[k] !== undefined).map((k) => [k, now[k]]),
    ),
    ...fields,
  };
};
function validate(s, key, p, fields, day, itemId = "") {
  check(fields && typeof fields === "object", 422, "Enter the record details");
  const f = {};
  for (const k of pageFor(key).fields) {
    const v = fields[k] ?? "";
    check(valid(v) || (optionalField(key, k) && v === ""), 422, "Check " + k);
    f[k] = v.trim();
  }
  const master = (page, code) =>
    s.one(
      "SELECT id FROM mdm_changes WHERE company_id=? AND project_id=? AND page=? AND code=? AND state='APPROVED' AND deleted_at IS NULL",
      s.c,
      p,
      page,
      code,
    );
  if (f.code)
    check(
      /^[A-Z0-9][A-Z0-9_-]{0,30}$/.test(f.code),
      422,
      "Use an uppercase code",
    );
  if (f.due) check(date(f.due), 422, "Invalid due date");
  if (key === "duplicates") {
    check(
      f.code !== f.duplicate &&
        s.one(
          "SELECT count(*) AS n FROM mdm_items WHERE company_id=? AND project_id=? AND in_use=1 AND deleted_at IS NULL AND code IN (?,?)",
          s.c,
          p,
          f.code,
          f.duplicate,
        ).n === 2,
      422,
      "Choose two different active item codes",
    );
  }
  if (key === "gst-rates")
    check(
      date(f.effective) &&
        /^\d{1,3}(\.\d{1,3})?$/.test(f.rate) &&
        Number(f.rate) <= 100,
      422,
      "Check the GST rate and effective date",
    );
  if (key === "hsn-sac")
    check(/^\d{4}(\d{2}){0,2}$/.test(f.code), 422, "Enter 4, 6 or 8 digits");
  taxFields(key, f);
  if (["items", "migration"].includes(key)) fillGst(s, p, f, day);
  if (f.gst)
    check(master("gst-rates", f.gst), 422, "Choose an approved GST code");
  if (key === "items") {
    check(
      categories.includes(f.category) && unitOk(s, p, itemId)(f.unit),
      422,
      "Choose a category and an approved unit",
    );
    if (f.hsn)
      check(master("hsn-sac", f.hsn), 422, "Choose an approved HSN/SAC code");
    readFacts(s, p, f, unitOk(s, p, itemId), itemId);
  }
  validateCatalog(s, key, p, f, master);
  return f;
}
// A GSTIN belongs to one partner. Once the partner is on the master its GSTIN
// changes with its tax details, which have their own approval.
function ownGstin(s, r) {
  const gstin = detailsOf(r).gstin || "",
    [live] = partnerRows(s, r.code),
    clash = conflict(null, s, r.code, { gstins: [gstin] });
  check(!clash, 409, clash);
  check(
    !live ||
      gstin === (detailsOf(live).gstin || "") ||
      (!r.source_id && !gstin),
    422,
    "Change the GSTIN under the tax details of the partner",
  );
}
function ensureUnique(s, r) {
  protectPrefix(s, r);
  if (r.page === "states") {
    const f = JSON.parse(r.details);
    const others = s.all(
      "SELECT details FROM mdm_states WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND state='APPROVED' AND id<>?",
      s.c,
      r.project_id,
      r.source_id || "",
    );
    check(
      !others.some((x) => {
        const o = JSON.parse(x.details);
        return (
          o.gstState === f.gstState || (f.site === "Yes" && o.site === "Yes")
        );
      }),
      409,
      "GST state number or project place already assigned",
    );
  }
  if (r.page === "partners") ownGstin(s, r);
  if (masters.includes(r.page))
    check(
      !s.one(
        "SELECT id FROM " +
          tableFor(r.page) +
          " WHERE company_id=? AND project_id=? AND page=? AND code=? AND effective_on=? AND state='APPROVED' AND deleted_at IS NULL AND id<>?",
        s.c,
        r.project_id,
        r.page,
        r.code,
        r.effective_on,
        r.source_id || "",
      ),
      409,
      "Code already in use",
    );
}
export function writePage(deps, a, key, body, action, id = randomUUID()) {
  const table = tableFor(key);
  const { projectId: p, version } = body;
  scope(deps, a, key, p, true);
  const s = store(deps, a);
  let old = null;
  if (action !== "create") {
    check(
      valid(body.id) && Number.isInteger(version),
      422,
      "Record and version required",
    );
    old = s.find(table, body.id);
    if (key === "items" && !old) old = s.find("mdm_items", body.id);
    check(
      old && old.project_id === p && (!old.page || old.page === key),
      404,
      "Record not found",
    );
    if(old.page)check(!JSON.parse(old.details).registration,403,"Use subcontractor registration");
    check(!s.find("mdm_item_specs", body.id), 403, "Use the item request");
    check(old.version === version, 409, "Record changed");
  }
  if (action === "submit") {
    check(
      old.created_by === s.me && old.state === "DRAFT",
      403,
      "Cannot submit",
    );
    validate(
      s,
      key,
      p,
      JSON.parse(old.details),
      today(deps),
      key === "items" ? old.source_id : "",
    );
    ensureUnique(s, old);
    if (versioned(key)) return submitVersion(deps, a, old);
    return workflow(deps).submit(
      a,
      {
        docType: "MDM_CHANGE",
        projectId: p,
        docId: old.id,
        docNo: old.code,
        amount: 0,
      },
      old.id,
    );
  }
  check(
    body.fields && typeof body.fields === "object",
    422,
    "Enter the record details",
  );
  const f = validate(
    s,
    key,
    p,
    key === "items" ? withFacts(s, old, body.fields) : body.fields,
    today(deps),
    key === "items" && old ? (old.page ? old.source_id : old.id) : "",
  );
  const revise =
    old &&
    ((!old.page && old.in_use) ||
      (masters.includes(key) && old.state === "APPROVED"));
  if (revise)
    check(
      !s.one(
        "SELECT 1 FROM " +
          table +
          " WHERE company_id=? AND project_id=? AND source_id=? AND state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL",
        s.c,
        p,
        old.id,
      ),
      409,
      "A revision is already open",
    );
  if (old && !revise) {
    check(
      old.created_by === s.me && ["DRAFT", "RETURNED"].includes(old.state),
      403,
      "Cannot edit",
    );
    id = old.id;
  }
  let code = f.code || old?.code;
  if (!code) {
    const series = key === "items" ? "item:ITM" : "MCR";
    ensureSeries(deps.db, {
      companyId: s.c,
      series,
      createPermission: "mdm.item.create",
      userId: a.userId,
    });
    code = issueNumber(deps.db, {
      companyId: s.c,
      actor: a,
      series,
      projectId: p,
      requestKey: id,
    });
  }
  if (old && key === "categories" && old.code !== code)
    check(
      !issued(s, p, old.code).count,
      409,
      "Codes already given with " + old.code + "; make a new category",
    );
  if (old && masters.includes(key) && key !== "categories")
    check(
      old.code === code && old.effective_on === (f.effective || ""),
      422,
      "Create a new code or effective date separately",
    );
  const row = {
    project_id: p,
    page: key,
    code,
    name:
      f.name ||
      (key === "duplicates"
        ? f.code + " and " + f.duplicate
        : f.rate + "% · " + f.effective),
    details: JSON.stringify(f),
    effective_on: f.effective || "",
    ...(table === "mdm_catalog"
      ? { rate_paise: f.price ? Math.round(Number(f.price) * 100) : null }
      : key === "states"
        ? {}
        : { rate_milli: f.rate ? Math.round(Number(f.rate) * 1000) : null }),
    source_id: revise ? old.id : (old?.source_id ?? null),
    source_version: revise ? old.version : (old?.source_version ?? null),
  };
  ensureUnique(s, row);
  s.save(table, row, revise ? null : old, id);
  saveTerms(s, key, f, id);
  if (row.source_id) editRevision(deps, a, s.find(table, id), old, body);
  return readPage(deps, a, key, { projectId: p, id }, true);
}
// A new library rate that another module proposes. The approval of the rate
// decides, and until then the rate in force stays. One that was sent back is
// sent again with the figures of today.
export function proposeRate(deps, a, projectId, fields, key) {
  check(active(deps, a), 404, "Page unavailable");
  const s = store(deps, a),
    unit = s.one(
      "SELECT code FROM mdm_changes WHERE company_id=? AND project_id=? AND page='uom' AND code=? COLLATE NOCASE AND state='APPROVED' AND deleted_at IS NULL",
      s.c,
      projectId,
      fields.unit,
    )?.code;
  const f = validate(
      s,
      "rates",
      projectId,
      { ...fields, unit: unit ?? fields.unit },
      today(deps),
    ),
    old = openRate(s, projectId, f.code),
    row = {
      project_id: projectId,
      page: "rates",
      code: f.code,
      name: f.name,
      details: JSON.stringify(f),
      effective_on: f.effective,
      rate_paise: Math.round(Number(f.price) * 100),
    };
  check(
    !old || (old.state === "RETURNED" && old.created_by === s.me),
    409,
    "A new rate of this item is waiting already",
  );
  ensureUnique(s, row);
  const id = s.save("mdm_catalog", row, old),
    flow = workflow(deps),
    document = { docType: "MDM_CHANGE", docId: id };
  if (old)
    flow.transition(
      a,
      flow.protocol(a, document).instanceId,
      "resubmit",
      {},
      key,
    );
  else
    flow.submit(a, { ...document, projectId, docNo: f.code, amount: 0 }, key);
  return id;
}
export const openRate = (s, projectId, code) =>
  s.one(
    "SELECT * FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='rates' AND code=? AND state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL",
    s.c,
    projectId,
    code,
  );
// A buyer who proposed a rate may read it without the rest of the library.
const proposer = (a, r) =>
  r.page === "rates" &&
  r.created_by === a.userId &&
  can(a, ratesView, { projectId: r.project_id });
function publish(deps, s, r, f) {
  const table = tableFor(r.page);
  const p = r.project_id;
  if (r.page === "duplicates") {
    const duplicate = s.one(
      "SELECT * FROM mdm_items WHERE company_id=? AND project_id=? AND code=? AND in_use=1 AND deleted_at IS NULL",
      s.c,
      p,
      f.duplicate,
    );
    s.save("mdm_items", { in_use: 0 }, duplicate);
    return;
  }
  const items = r.page === "items";
  const old = r.source_id
    ? s.find(items ? "mdm_items" : table, r.source_id)
    : null;
  check(
    !r.source_id || old?.version === r.source_version,
    409,
    "Source changed since submission",
  );
  if (items) {
    const item = s.save(
      "mdm_items",
      {
        project_id: p,
        name: f.name,
        code: r.code,
        hsn: f.hsn || null,
        gst_code: f.gst || null,
        in_use: 1,
      },
      old,
    );
    s.save(
      "mdm_item_profiles",
      { category: f.category, unit: f.unit },
      s.find("mdm_item_profiles", item),
      item,
    );
    // A change that was sent before these fields came leaves them as they are.
    if (factFields.every((k) => f[k] !== undefined))
      writeFacts(
        deps,
        s,
        item,
        readFacts(s, p, f, unitOk(s, p, old && item), old ? item : ""),
      );
  } else if (old) s.save(table, { state: "SUPERSEDED" }, old);
  if (r.page === "partners")
    carryStatutory({ deps, actor: { companyId: s.c, userId: s.me }, s }, r, old);
  if (r.page === "categories") {
    const now = s.find(table, r.id),
      needs_test = markOnApproval(r.code, old);
    if (now.needs_test !== needs_test) s.save(table, { needs_test }, now);
  }
}
export function changeResolver(deps) {
  return {
    chain: ({ docId }) =>
      deps.db.prepare("SELECT 1 FROM mdm_item_specs WHERE id=?").get(docId)
        ? "MDM_STEWARD"
        : "FIN_MASTER",
    assignee: (d) =>
      store(deps, { companyId: d.company_id }).find("mdm_item_specs", d.doc_id)
        ?.steward_id,
    canView(a, id, projectId) {
      const r = change(store(deps, a), id);
      return (
        active(deps, a) &&
        r?.project_id === projectId &&
        (can(a, pageFor(r.page).permission, { projectId }) || proposer(a, r))
      );
    },
    details(d) {
      const r = change(store(deps, { companyId: d.company_id }), d.doc_id);
      return {
        mdm: [
          pageFor(r.page).label,
          r.code,
          ...(JSON.parse(r.details).hsnDefault
            ? ["Changed from the HSN rate"]
            : []),
          ...Object.entries(pageFields(r.details)).map(
            ([k, v]) =>
              k + " · " + (typeof v === "object" ? JSON.stringify(v) : v),
          ),
        ],
      };
    },
    onDecision(a, d) {
      const s = store(deps, a),
        r = change(s, d.doc_id),
        table = tableFor(r.page),
        spec = s.find("mdm_item_specs", r.id),
        p = r.project_id,
        f = JSON.parse(r.details);
      if (["APPROVED", "SUBMITTED"].includes(d.status)) {
        if (spec) {
          fillGst(s, p, f, today(deps));
          validateRequest(s, p, f);
        } else
          validate(
            s,
            r.page,
            p,
            f,
            today(deps),
            r.page === "items" ? r.source_id : "",
          );
        ensureUnique(s, r);
      }
      if (d.status === "APPROVED") {
        if (spec) r.code = approveRequest(deps, a, s, r, spec, f, d);
        else {
          approveCatalog(deps, a, s, r, f);
          publish(deps, s, r, f);
        }
      }
      s.save(
        table,
        { state: d.status, ...(spec ? { code: r.code } : {}) },
        s.find(table, r.id),
      );
      if (closed(d.status)) s.finish(r.id);
      else {
        const own = pageFor(r.page).permission,
          maker = s.person(r.created_by),
          bought =
            maker && !can(maker, own, { projectId: p }) && proposer(maker, r);
        s.assign(
          r.id,
          spec && d.status === "SUBMITTED" ? spec.steward_id : r.created_by,
          p,
          "mdm",
          r.name,
          r.code,
          f.due || offset(today(deps), 3),
          bought
            ? lastRatesPath + "?project=" + p
            : recordLink(r.page, p, r.id),
          bought ? ratesView : own,
        );
      }
    },
  };
}
