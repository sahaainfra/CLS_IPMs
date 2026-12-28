import { scope } from "./access.js";
import { itemBaseline } from "./revisions.js";
import { randomUUID } from "node:crypto";
import { itemTypes } from "../../../shared/mdmPages.js";
import { workflow } from "../../platform/workflow/service.js";
import { files } from "../core/files/service.js";
import {
  ensureSeries,
  issueNumber,
  itemPreview,
} from "../core/numbering/service.js";
import { emit, eventTypes } from "../../platform/events/index.js";
import { check, valid } from "../eng/validators.js";
import { fillGst } from "./tax.js";
import { store, today } from "../updates/store.js";
import { template } from "./catalog.js";
import { requestFacts, scrapOf, writeFacts } from "./itemFacts.js";
import { factorFrom } from "./units.js";

export function itemOptions(s, p) {
  return s
    .all(
      "SELECT id,project_id AS projectId,details FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='categories' AND state='APPROVED' AND deleted_at IS NULL ORDER BY name",
      s.c,
      p,
    )
    .map(({ id, projectId, details }) => {
      const f = JSON.parse(details);
      return {
        id,
        projectId,
        ...f,
        stewardName: s.person(f.steward)?.name,
        attributes: template(f.template),
      };
    });
}
function category(s, p, id, approved = true) {
  check(valid(id), 422, "Choose a category");
  const row = s.find("mdm_catalog", id);
  check(
    row?.page === "categories" &&
      row.project_id === p &&
      (!approved || row.state === "APPROVED"),
    422,
    "Choose an approved project category",
  );
  return JSON.parse(row.details);
}
export function nextCode(deps, a, { categoryId, projectId }) {
  const { projects } = scope(deps, a, "items", projectId);
  check(valid(categoryId), 422, "Choose a category");
  const s = store(deps, a),
    p = s.find("mdm_catalog", categoryId)?.project_id;
  check(
    projects.some((x) => x.code === p),
    404,
    "Category not found",
  );
  const { code } = category(s, p, categoryId);
  return { next: itemPreview(deps, a, p, code), prefix: code, reserved: false };
}

function field(ok, key, message) {
  if (!ok)
    throw Object.assign(Error(message), {
      status: 422,
      fieldErrors: { [key]: message },
    });
}
const qty = (v) => typeof v === "string" && /^\d{1,10}(\.\d{1,3})?$/.test(v);
const milli = (v) => (v ? Math.round(Number(v) * 1000) : null);
export function validateRequest(s, p, f) {
  const cat = category(s, p, f.categoryId, false);
  const master = (page, code) =>
    valid(code) &&
    s.one(
      "SELECT 1 FROM mdm_changes WHERE company_id=? AND project_id=? AND page=? AND state='APPROVED' AND code=? AND deleted_at IS NULL",
      s.c,
      p,
      page,
      code,
    );
  field(
    itemTypes.includes(f.itemType) &&
      (!cat.allowedTypes || cat.allowedTypes.split(",").includes(f.itemType)),
    "itemType",
    "Choose an item type",
  );
  field(valid(f.name), "name", "Enter an item name");
  field(valid(f.reason), "reason", "Enter a reason");
  field(master("uom", f.unit), "unit", "Choose an approved unit");
  field(
    !f.hsn || master("hsn-sac", f.hsn),
    "hsn",
    "Choose an approved HSN or SAC",
  );
  field(
    !f.gst || master("gst-rates", f.gst),
    "gst",
    "Choose an approved GST code",
  );
  const attrs = template(cat.template);
  check(
    f.attributes &&
      typeof f.attributes === "object" &&
      !Array.isArray(f.attributes) &&
      Object.keys(f.attributes).every((k) => attrs.some((x) => x.name === k)),
    422,
    "Unknown attribute",
  );
  for (const { name, unit, values, required } of attrs) {
    const entry = f.attributes[name];
    if (!required && (!entry || entry.value === "")) continue;
    field(
      valid(entry?.value) &&
        entry.unit === unit &&
        (!values.length || values.includes(entry.value)) &&
        (!unit || (qty(entry.value) && Number(entry.value) > 0)),
      name,
      "Check " + name + (unit ? " (" + unit + ")" : ""),
    );
  }
  field(
    Array.isArray(f.conversions) && f.conversions.length <= 20,
    "conversions",
    "Check conversions",
  );
  const units = new Set([f.unit]);
  for (const x of f.conversions) {
    field(
      master("uom", x?.unit) &&
        !units.has(x.unit) &&
        !!factorFrom(x.factor),
      "conversions",
      "Choose different units and positive conversions",
    );
    units.add(x.unit);
  }
  field(f.brands === "" || valid(f.brands), "brands", "Check preferred brands");
  field(
    ["None", "Batch", "Serial"].includes(f.tracking) &&
      typeof f.stock === "boolean",
    "tracking",
    "Check tracking",
  );
  field(
    f.shelfLife === "" ||
      (typeof f.shelfLife === "string" && /^\d{1,5}$/.test(f.shelfLife)),
    "shelfLife",
    "Use whole days",
  );
  if (f.scrapItem)
    try {
      scrapOf(s, p, f.scrapItem);
    } catch (e) {
      field(false, "scrapItem", e.message);
    }
  for (const k of ["reorderLevel", "reorderQuantity"])
    field(
      f[k] === "" || qty(f[k]),
      k,
      "Use a positive quantity with up to three decimal places",
    );
  return cat;
}

// Compare whole words independent of order and spacing around dimensions.
function normalized(value) {
  return (value.toLowerCase().match(/[\p{L}\p{M}]+|\d+/gu) || [])
    .filter((x) => x !== "grade")
    .sort()
    .join(" ");
}
function similar(a, b) {
  if (a === b) return true;
  const limit = Math.floor(Math.max(a.length, b.length) / 10);
  if (!limit || Math.abs(a.length - b.length) > limit) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let min = i;
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(
        next[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + Number(a[i - 1] !== b[j - 1]),
      );
      min = Math.min(min, next[j]);
    }
    if (min > limit) return false;
    prev = next;
  }
  return prev[b.length] <= limit;
}
function matches(s, p, b) {
  check(valid(b.name) && normalized(b.name), 422, "Enter a name");
  const name = normalized(b.name);
  const rows = s.all(
    `SELECT i.id,i.name,i.code,i.hsn,c.details FROM mdm_items i
 LEFT JOIN mdm_item_specs x ON x.company_id=i.company_id AND x.item_id=i.id AND x.deleted_at IS NULL
 LEFT JOIN mdm_changes c ON c.id=x.id AND c.company_id=i.company_id
 WHERE i.company_id=? AND i.project_id=? AND i.in_use=1 AND i.deleted_at IS NULL`,
    s.c,
    p,
  );
  const result = [];
  for (const row of rows) {
    const f = row.details && JSON.parse(row.details);
    const brand = b.brands || b.brand;
    const exact =
      f &&
      f.categoryId === b.categoryId &&
      (!b.hsn || row.hsn === b.hsn) &&
      (!brand || f.brands.toLowerCase() === brand.toLowerCase()) &&
      Object.keys(f.attributes).some((k) => f.attributes[k].value) &&
      Object.keys(f.attributes).every(
        (k) =>
          f.attributes[k].value === b.attributes?.[k]?.value &&
          f.attributes[k].unit === b.attributes?.[k]?.unit,
      );
    if (exact || similar(name, normalized(row.name)))
      result.push({
        id: row.id,
        code: row.code,
        name: row.name,
        reason: exact ? "Same specification" : "Similar name",
      });
  }
  return result.sort((a, b) => a.code.localeCompare(b.code)).slice(0, 10);
}
export function checkItem(deps, a, b) {
  const p = b?.projectId;
  scope(deps, a, "items", p);
  check(p && p !== "all", 422, "Choose a project");
  const s = store(deps, a);
  if (b.categoryId) category(s, p, b.categoryId);
  for (const v of [b.brand, b.brands, b.hsn])
    check(!v || valid(v), 422, "Invalid item details");
  const errors = {};
  if (b.categoryId) {
    try {
      validateRequest(s, p, parseRequest(b));
    } catch (e) {
      if (!e.fieldErrors) throw e;
      Object.assign(errors, e.fieldErrors);
    }
  }
  return { matches: matches(s, p, b), errors };
}
function parseRequest(b) {
  const {
    categoryId,
    itemType,
    name,
    reason,
    unit,
    hsn = "",
    gst = "",
    brands = "",
    stock = true,
    tracking = "None",
    shelfLife = "",
    scrapItem = "",
    reorderLevel = "",
    reorderQuantity = "",
  } = b;
  check(
    typeof scrapItem === "string" && scrapItem.length <= 40,
    422,
    "Check the scrap item",
  );
  check(
    typeof hsn === "string" && typeof gst === "string",
    422,
    "Invalid tax data",
  );
  const raw = b.attributes ?? {};
  check(
    typeof raw === "object" &&
      !Array.isArray(raw) &&
      Array.isArray(b.conversions ?? []),
    422,
    "Check item details",
  );
  const attributes = Object.fromEntries(
    Object.entries(raw)
      .filter(([, entry]) => entry?.value !== "")
      .map(([key, entry]) => [key, { value: entry?.value, unit: entry?.unit }]),
  );
  const conversions = (b.conversions ?? []).map((x) => ({
    unit: x?.unit,
    factor: x?.factor,
  }));
  return {
    categoryId,
    itemType,
    name,
    reason,
    unit,
    hsn,
    gst,
    attributes,
    conversions,
    brands,
    stock,
    tracking,
    shelfLife,
    ...(scrapItem.trim() && { scrapItem: scrapItem.trim() }),
    reorderLevel,
    reorderQuantity,
  };
}
export function requestItem(deps, a, b) {
  const p = b?.projectId;
  scope(deps, a, "items", p);
  check(
    p && p !== "all" && b.code === undefined,
    422,
    "Choose a project and leave the code to the steward",
  );
  const s = store(deps, a),
    f = parseRequest(b),
    cat = category(s, p, f.categoryId);
  fillGst(s, p, f, today(deps));
  validateRequest(s, p, f);
  check(
    cat.steward !== s.me,
    422,
    "The category steward cannot approve their own request",
  );
  const duplicates = matches(s, p, f);
  if (duplicates.length && b.acknowledgeDuplicates !== true)
    throw Object.assign(Error("Review possible duplicates"), {
      status: 409,
      duplicateWarning: true,
      iamDetails: { matches: duplicates },
    });
  check(b.id === undefined || valid(b.id), 422, "Invalid item request");
  check(
    b.draft === undefined || typeof b.draft === "boolean",
    422,
    "Invalid draft option",
  );
  const old = b.id ? s.find("mdm_changes", b.id) : null;
  if (b.id) {
    check(
      old?.page === "items" &&
        old.project_id === p &&
        old.created_by === s.me &&
        s.find("mdm_item_specs", b.id),
      403,
      "Cannot change request",
    );
    check(
      old.version === b.version && ["RETURNED", "DRAFT"].includes(old.state),
      409,
      "Request changed",
    );
  }
  const id = old?.id || randomUUID();
  ensureSeries(deps.db, {
    companyId: s.c,
    series: "MCR",
    createPermission: "mdm.item.create",
    userId: s.me,
  });
  const requestNo =
    old?.code ||
    issueNumber(deps.db, {
      companyId: s.c,
      series: "MCR",
      projectId: p,
      requestKey: id,
    });
  s.save(
    "mdm_changes",
    {
      project_id: p,
      page: "items",
      code: requestNo,
      name: f.name,
      details: JSON.stringify({
        ...f,
        category: cat.category,
        categoryName: cat.name,
        acknowledgeDuplicates: duplicates.length > 0,
      }),
    },
    old,
    id,
  );
  s.save(
    "mdm_item_specs",
    {
      category_id: f.categoryId,
      steward_id: cat.steward,
      reorder_level_milli: milli(f.reorderLevel),
      reorder_quantity_milli: milli(f.reorderQuantity),
    },
    s.find("mdm_item_specs", id),
    id,
  );
  if (b.photoId)
    files(deps).attach(
      a,
      {
        entityType: "mdm_change",
        entityId: id,
        fileId: b.photoId,
        kind: "ITEM_PHOTO",
        purpose: "OTHER",
      },
      id + "-" + (old?.version ?? 0),
    );
  if (b.draft === true)
    return { id, projectId: p, status: old?.state || "DRAFT", requestNo };
  const preview = itemPreview(deps, a, p, cat.code);
  const protocol = workflow(deps);
  const flow =
    old?.state === "RETURNED"
      ? protocol.transition(
          a,
          protocol.protocol(a, { docType: "MDM_CHANGE", docId: id }).instanceId,
          "resubmit",
          {},
          randomUUID(),
        )
      : protocol.submit(
          a,
          {
            projectId: p,
            docType: "MDM_CHANGE",
            docId: id,
            docNo: requestNo,
            amount: 0,
          },
          id,
        );
  check(flow.waitingWith?.names.length, 422, "Category steward unavailable");
  return {
    id,
    requestNo,
    preview,
    code: null,
    status: flow.status,
    steward: flow.waitingWith.names.join(", "),
    taskId: flow.taskId,
    projectId: p,
  };
}
eventTypes.define("mdm.item.approved", {
  module: "mdm",
  fields: ["projectId", "requestId", "itemId", "code", "name"],
});
const itemApproved = (deps, a, r, itemId) =>
  emit(deps, a, "mdm.item.approved", {
    projectId: r.project_id,
    requestId: r.id,
    itemId,
    code: r.code,
    name: r.name,
  });
// A request of the item register has a name and a reserved code. Its category
// gives the rest. The tax fields stay open, so the item is listed as one
// without tax data.
export function approveListed(deps, a, s, r) {
  const { details } =
    s.one(
      "SELECT details FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='categories' AND state='APPROVED' AND deleted_at IS NULL AND code=?",
      s.c,
      r.project_id,
      r.code.split("-")[0],
    ) ?? {};
  check(details, 409, "Item category unavailable");
  check(
    !s.one(
      "SELECT id FROM mdm_items WHERE company_id=? AND code=?",
      s.c,
      r.code,
    ),
    409,
    "Item code in use",
  );
  const { category: group, unit } = JSON.parse(details),
    name = requestName(r.title);
  const item = s.save("mdm_items", {
    project_id: r.project_id,
    name,
    code: r.code,
    in_use: 1,
  });
  s.save("mdm_item_profiles", { category: group, unit }, null, item);
  itemApproved(deps, a, { ...r, name }, item);
}
export function requestName(title) {
  const name = title.replace(/^New item: /, "");
  return name[0].toUpperCase() + name.slice(1);
}
export function approveRequest(deps, a, s, r, spec, f, decision) {
  const cat = category(s, r.project_id, spec.category_id, false);
  const code = issueNumber(deps.db, {
    actor: a,
    companyId: s.c,
    series: "item:" + cat.code,
    projectId: r.project_id,
    requestKey: r.id,
  });
  check(
    !s.one("SELECT id FROM mdm_items WHERE company_id=? AND code=?", s.c, code),
    409,
    "Item code in use",
  );
  const item = s.save("mdm_items", {
    project_id: r.project_id,
    name: f.name,
    code,
    hsn: f.hsn || null,
    gst_code: f.gst || null,
    in_use: 1,
  });
  s.save(
    "mdm_item_profiles",
    { category: cat.category, unit: f.unit },
    null,
    item,
  );
  writeFacts(deps, s, item, requestFacts(s, r.project_id, f));
  s.save("mdm_item_specs", { item_id: item }, spec);
  itemBaseline(deps, a, item, decision);
  itemApproved(deps, a, { ...r, code, name: f.name }, item);
  return code;
}
// The page of a live item shows the facts in force, not those of its request.
const withoutFacts = ({
  stock: _stock,
  shelfLife: _life,
  conversions: _units,
  scrapItem: _scrap,
  ...rest
}) => rest;
export function describeItem(s, id, live) {
  const spec = live
    ? s.one(
        "SELECT * FROM mdm_item_specs WHERE company_id=? AND item_id=? AND deleted_at IS NULL",
        s.c,
        id,
      )
    : s.find("mdm_item_specs", id);
  if (!spec) return { step: live ? 4 : 1 };
  const request = s.find("mdm_changes", spec.id);
  return {
    step: spec.item_id ? 4 : 0,
    requestId: spec.id,
    steward: s.person(spec.steward_id).name,
    specification: live
      ? withoutFacts(JSON.parse(request.details))
      : JSON.parse(request.details),
  };
}
