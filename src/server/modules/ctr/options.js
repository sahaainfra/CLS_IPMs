import { papers, tradeUnits } from "../../../shared/registration.js";
import { constitutions } from "../../../shared/subcontracts.js";
import { can } from "../../platform/authz/index.js";
import {
  ctrFlag as flag,
  optionsManage,
  settingsEdit,
  subHomeView,
  subOptions,
  subSettings,
} from "../../../shared/subcontracts.js";
import { check, valid } from "../eng/validators.js";
import { atomic } from "../updates/store.js";
import { chooseProject, ctrScope, everywhere } from "./service.js";
import { savedOf } from "./values.js";
const nameOf = (s, id) => s.find("iam_users", id)?.name ?? null;
// One switch or setting with the value of each level and the one in force.
function row(s, projectId, { key, label, standard, ...more }) {
  const saved = savedOf(s, projectId, key).map((r) => ({
      ...r,
      value: JSON.parse(r.value),
    })),
    own = saved.find((r) => r.project_id),
    company = saved.find((r) => !r.project_id),
    now = own ?? company;
  return {
    key,
    label,
    ...more,
    standard,
    company: company?.value ?? null,
    project: own?.value ?? null,
    value: now ? now.value : standard,
    level: own ? "PROJECT" : company ? "COMPANY" : "STANDARD",
    ...(now && {
      changedBy: nameOf(s, now.updated_by),
      changedAt: now.updated_at,
      reason: now.reason,
    }),
  };
}
export function listOptions(deps, actor, asked) {
  const { projects, project } = chooseProject(deps, actor, asked, subHomeView),
    { s } = ctrScope(deps, actor, project, subHomeView, flag),
    allowed = (right) => can(actor, right, { projectId: project });
  return {
    project,
    projects,
    canChange: allowed(optionsManage),
    canSet: allowed(settingsEdit),
    options: subOptions.map((o) => row(s, project, o)),
    settings: subSettings.map((o) => row(s, project, o)),
  };
}
const whole = (v, most) => Number.isSafeInteger(v) && v >= 0 && v <= most;
const accepted = {
  COUNT:v=>whole(v,20),
  BACK:v=>["WARN","BLOCK","OFF"].includes(v),
  SOURCE:v=>["PLAN","JMS"].includes(v),
  BARS:v=>v && typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length>0&&Object.entries(v).every(([k,n])=>/^[1-9]\d?$/.test(k)&&whole(n,99999)&&n>0),
  WEIGHTS: (v) =>
    !!v &&
    Object.keys(v).length === 4 &&
    ["progress", "quality", "safety", "compliance"].every((k) =>
      whole(v[k], 100),
    ) &&
    Object.values(v).reduce((a, b) => a + b, 0) === 100,
  MONTHS: (v) => whole(v, 1200) && v > 0,
  LIMITS: (v) =>
    whole(v?.B, Number.MAX_SAFE_INTEGER) && whole(v.C, v.B - 1) && v.C > 0,
  DOCUMENTS: (v) =>
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.entries(v).every(
      ([key, list]) =>
        (key === "*" ||
          Object.hasOwn(constitutions, key) ||
          Object.hasOwn(tradeUnits, key)) &&
        Array.isArray(list) &&
        list.every((k) => Object.hasOwn(papers, k)),
    ),
  PERCENT: (v) => whole(v, 10000),
  DAYS: (v) => whole(v, 3650),
  RUPEES: (v) => whole(v, 100000000000),
  SWITCH: (v) => v === 0 || v === 1,
};
// The section of a contractor stays one of the TDS master.
const section = (s, v) =>
  valid(v) &&
  !!s.one(
    "SELECT 1 FROM mdm_tds_sections WHERE company_id=? AND law='INCOME_TAX' AND state='ACTIVE' AND code=? AND deleted_at IS NULL",
    s.c,
    v,
  );
// Changes one value of the company, or of one project. An empty project value
// follows the company again.
export function changeOption(deps, actor, b) {
  const option = subOptions.find((o) => o.key === b?.key),
    setting = subSettings.find((o) => o.key === b?.key);
  check(option || setting, 422, "Choose an option");
  const right = option ? optionsManage : settingsEdit,
    g = ctrScope(
      deps,
      actor,
      chooseProject(deps, actor, b.projectId, right).project,
      right,
      flag,
    ),
    { s } = g,
    reason = String(b.reason ?? "").trim(),
    follow = b.value === null;
  check(["COMPANY", "PROJECT"].includes(b.level), 422, "Choose a level");
  check(
    b.level === "PROJECT" || everywhere(g, right),
    403,
    "Company access needed",
  );
  check(reason.length >= 5 && reason.length <= 300, 422, "Give a reason");
  check(
    follow ||
      (option
        ? typeof b.value === "boolean"
        : setting.unit === "SECTION"
          ? section(s, b.value)
          : accepted[setting.unit](b.value)),
    422,
    "Check the value",
  );
  return atomic(deps.db, () => {
    const old = savedOf(s, g.projectId, b.key).find(
      (r) => !!r.project_id === (b.level === "PROJECT"),
    );
    check(!follow || old, 422, "This level has no value of its own");
    s.save(
      "ctr_options",
      follow
        ? {
            deleted_at: new Date((deps.clock ?? Date.now)()).toISOString(),
            reason,
          }
        : {
            key: b.key,
            project_id: b.level === "PROJECT" ? g.projectId : null,
            value: JSON.stringify(b.value),
            reason,
          },
      old,
    );
    return row(s, g.projectId, option ?? setting);
  });
}
