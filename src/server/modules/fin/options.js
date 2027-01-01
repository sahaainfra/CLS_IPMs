import { can } from "../../platform/authz/index.js";
import { billOptions } from "../../../shared/billOptions.js";
import {
  accountOptions,
  optionFields,
  optionKind,
  optionOf,
  readRecordKey,
  recordKey,
  settingsFlag as flag,
  settingsRight as right,
} from "../../../shared/finOptions.js";
import { check, valid } from "../eng/validators.js";
import { only } from "../mdm/common.js";
import { instant } from "../updates/store.js";
import { finScope } from "./access.js";
// The options of Accounts. A value stands for the company, and under it a
// project or a GST registration may have its own. Nothing here saves a value:
// the kind below is written by an approved finance change request only.
const columnOf = { PROJECT: "project_id", GSTIN: "gstin" };
const savedRow = (s, key, level, place) =>
  s.one(
    `SELECT * FROM fin_options WHERE company_id=? AND key=? AND deleted_at IS NULL AND ${
      level ? columnOf[level] + "=?" : "? IS NULL AND project_id IS NULL AND gstin IS NULL"
    }`,
    s.c,
    key,
    place,
  );
const exists = {
  PROJECT: (s, code) =>
    s.one(
      "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      code,
    ),
  GSTIN: (s, gstin) =>
    s.one(
      "SELECT 1 FROM fin_gst_settings WHERE company_id=? AND gstin=? AND state='ACTIVE' AND deleted_at IS NULL",
      s.c,
      gstin,
    ),
};
// The option of a record key, where a change request may touch it.
function target(s, record) {
  const { key, place, level } = readRecordKey(record),
    option = optionOf.get(key);
  check(option, 422, "Choose an option");
  check(!option.from, 422, "This option is changed on its own page");
  check(
    !place || (option.levels.includes(level) && exists[level](s, place)),
    422,
    "This option has no value of its own there",
  );
  check(place !== "", 422, "This option has no value of its own there");
  return { option, place, level };
}
const most = { SHARE: 10000, DAYS: 3650 };
function checkField(name, v) {
  const { type, choices } = optionFields[name];
  if (type === "SWITCH") check(typeof v === "boolean", 422, "Choose On or Off");
  else if (type === "CHOICE")
    check(Object.hasOwn(choices, v ?? ""), 422, "Choose a value of the list");
  else
    check(
      Number.isSafeInteger(v) && v >= 0 && v <= (most[type] ?? 1e9),
      422,
      type === "SHARE"
        ? "A percentage is from 0 to 100, with two decimals"
        : type === "DAYS"
          ? "Check the number of days"
          : "Check the amount",
    );
}
export const accountsOption = {
  flag,
  right,
  // An option counts from the approval, so a request names no first day.
  undated: true,
  allowed(s, a, record) {
    const { place, level } = readRecordKey(record);
    check(
      level === "PROJECT" ? can(a, right, { projectId: place }) : wholeCompany(s, a),
      403,
      "Project access denied",
    );
  },
  read(s, record) {
    const { key, place, level } = readRecordKey(record),
      option = optionOf.get(key);
    if (!option || option.from || (place && !option.levels.includes(level)))
      return null;
    const row = savedRow(s, key, level, place);
    if (!place) return row ? JSON.parse(row.value) : option.standard;
    return row
      ? { follow: false, ...JSON.parse(row.value) }
      : { follow: true };
  },
  write(s, record, v) {
    const { option, place, level } = target(s, record),
      row = savedRow(s, option.key, level, place),
      fields = Object.keys(option.standard);
    only(v, ["follow", ...fields]);
    check(
      place ? typeof v.follow === "boolean" : v.follow === undefined,
      422,
      "This option has no value of its own there",
    );
    if (v.follow) {
      if (row) s.save("fin_options", { deleted_at: instant(s.deps) }, row);
      return;
    }
    for (const name of fields) checkField(name, v[name]);
    // Nothing is sent to a government portal before its connection is set up.
    check(
      option.key !== "fin.gov.mode" || !fields.some((f) => v[f] === "LIVE"),
      422,
      "Live opens when the connection of the portal is set up",
    );
    check(
      v.overBp === undefined ||
        (0 < v.watchBp && v.watchBp < v.warnBp && v.warnBp < v.overBp),
      422,
      "Each level is above the one before",
    );
    s.save(
      "fin_options",
      {
        key: option.key,
        project_id: level === "PROJECT" ? place : null,
        gstin: level === "GSTIN" ? place : null,
        value: JSON.stringify(Object.fromEntries(fields.map((f) => [f, v[f]]))),
      },
      row,
    );
  },
};
const projectsOf = (s) =>
  s.all(
    "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    s.c,
  );
export const visibleProjects = (s, a) =>
  projectsOf(s).filter((p) => can(a, right, { projectId: p.code }));
const wholeCompany = (s, a) =>
  projectsOf(s).every((p) => can(a, right, { projectId: p.code }));
// The value in force, for every service of Accounts: the project or the GST
// registration first, then the company, then the first value.
export function optionValue(s, key, place = {}) {
  return savedOption(s, key, place) ?? optionOf.get(key).standard;
}
/** The value that an approved request saved, or null while nobody changed it. */
export function savedOption(s, key, { projectId, gstin } = {}) {
  const option = optionOf.get(key);
  check(option && !option.from, 422, "Choose an option");
  const [level] = option.levels,
    place = level === "PROJECT" ? projectId : level && gstin,
    row =
      (place && savedRow(s, key, level, place)) || savedRow(s, key, null, null);
  return row ? JSON.parse(row.value) : null;
}
// Client billing keeps two options of this list. They are read, never copied.
function readElsewhere(s, option) {
  if (option.from === "PLATFORM") return option.standard;
  const own = s.one(
      "SELECT value FROM bill_options WHERE company_id=? AND key=? AND project_id IS NULL AND contract_id IS NULL AND deleted_at IS NULL",
      s.c,
      option.from,
    ),
    value = own
      ? JSON.parse(own.value)
      : billOptions.find((o) => o.key === option.from).standard;
  return typeof value === "boolean" ? { on: value } : { moment: value };
}
// Every request that touched an option, the newest first, with who and why.
function requests(s) {
  return s
    .all(
      `SELECT i.id,i.record_key,i.old_values,i.new_values,c.id AS request,c.reference,c.state,c.reason,c.created_at,c.approved_at,c.created_by,u.name
       FROM fin_change_items i JOIN fin_changes c ON c.id=i.change_id LEFT JOIN iam_users u ON u.company_id=c.company_id AND u.id=c.created_by
       WHERE i.company_id=? AND i.kind=? AND i.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY c.created_at DESC,c.rowid DESC,i.position`,
      s.c,
      optionKind,
    )
    .map((r) => ({
      id: r.id,
      requestId: r.request,
      reference: r.reference,
      ...readRecordKey(r.record_key),
      before: JSON.parse(r.old_values ?? "null"),
      after: JSON.parse(r.new_values),
      state: r.state,
      open: ["SUBMITTED", "RETURNED"].includes(r.state),
      own: r.created_by === s.me,
      by: r.name ?? "",
      reason: r.reason,
      at: r.approved_at ?? r.created_at,
    }));
}
export function getAccountSettings(deps, a, query = {}) {
  const s = finScope(deps, a, right, flag),
    all = visibleProjects(s, a),
    asked = query.projectId && query.projectId !== "all" ? query.projectId : null;
  check(!asked || all.some((p) => p.code === asked), 403, "Project access denied");
  const projects = asked ? all.filter((p) => p.code === asked) : all,
    seen = new Set(all.map((p) => p.code)),
    registrations = s.all(
      "SELECT gstin AS code,state_name AS name FROM fin_gst_settings WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY gstin",
      s.c,
    ),
    rows = s.all(
      "SELECT key,project_id,gstin,value FROM fin_options WHERE company_id=? AND deleted_at IS NULL",
      s.c,
    ),
    saved = (key, place) => {
      const r = rows.find(
        (x) => x.key === key && (x.project_id ?? x.gstin) === place,
      );
      return r && JSON.parse(r.value);
    },
    // A request on a project of somebody else is not shown.
    changes = requests(s).filter(
      (c) => c.level !== "PROJECT" || (seen.has(c.place) && (!asked || c.place === asked)),
    ),
    propose = can(a, "fin.change.create"),
    company = propose && wholeCompany(s, a);
  return {
    projects,
    registrations,
    options: accountOptions.map((o) => {
      const standard = o.from ? readElsewhere(s, o) : o.standard,
        value = (!o.from && saved(o.key, null)) || standard;
      return {
        ...o,
        standard,
        value,
        canChange: !o.from && company,
        places: o.levels.flatMap((level) =>
          (level === "PROJECT" ? projects : registrations).map((p) => {
            const own = saved(o.key, p.code);
            return {
              level,
              code: p.code,
              own: !!own,
              value: own ?? value,
              canChange:
                propose &&
                (level === "PROJECT"
                  ? can(a, "fin.change.create", { projectId: p.code })
                  : company),
            };
          }),
        ),
      };
    }),
    changes,
  };
}
// The request that a person sends from the settings page. The option keeps its
// value until the request is approved.
export function optionRequest(deps, a, key, b = {}) {
  const s = finScope(deps, a, right, flag);
  check(can(a, "fin.change.create"), 403, "You cannot propose this change");
  // A value without the words of a request would be a direct change.
  check(
    valid(b?.reason),
    403,
    "Send a change request with its reason. An option is not changed directly",
  );
  const { option, place } = target(s, recordKey(String(key), b.place ?? null));
  check(
    b.values && typeof b.values === "object" && !Array.isArray(b.values),
    422,
    "Choose the record and its new values",
  );
  const record = recordKey(option.key, place),
    { level } = readRecordKey(record),
    waits = requests(s).find(
      (c) => c.open && recordKey(c.key, c.place) === record,
    );
  check(!waits, 409, "A change of this option waits for approval");
  return {
    title: option.label + (place ? ", " + place : ""),
    reason: b.reason,
    projectId: level === "PROJECT" ? place : undefined,
    items: [
      {
        kind: optionKind,
        key: record,
        // What the request does not name stays as it is in force.
        values: !place
          ? b.values
          : b.values.follow
            ? { follow: true }
            : {
                follow: false,
                ...optionValue(s, option.key, { projectId: place, gstin: place }),
                ...b.values,
              },
      },
    ],
  };
}
