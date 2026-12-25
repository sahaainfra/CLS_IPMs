import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { workflow } from "../../platform/workflow/service.js";
import { replay } from "../../platform/http/idempotency.js";
import { check, valid } from "../eng/validators.js";
import { workspace } from "../ui/navigation.js";
import { store, today } from "./store.js";
import { removeLeavers } from "../core/signatures.js";
import { signatureOption, signatureStepUp } from "../../../shared/signatures.js";
import { profile, layout } from "./profile.js";
import { coverBoard, coverAct, returnCovers } from "./cover.js";
import {
  closeResolver,
  closeAct,
  board,
  runClose,
  calendar,
  previous,
} from "./close.js";
import { turnaround } from "./dashboard.js";
const keys = [
  'plant.rates.auto_send',
  'plant.service.need_before',
  'plant.service.need_after',
  'plant.service.need_report',
  ...[
    "line_approval",
    "clarify",
    "cycle_diff",
    "submit_checklist",
    "seen",
    "rich_remarks",
    "step_up",
    "turnaround",
  ].map((x) => "wf.opt." + x),
  ...[
    "approvals",
    "compare",
    "changes",
    "explain",
    "budget",
    "alerts",
    "stale",
    "snapshot",
    "close",
  ].map((x) => "ui.opt.dash_" + x),
  ...[
    "identity",
    "modules",
    "agentic",
    "approvals",
    "week",
    "hr",
    "budget",
    "numbers",
    "cover",
  ].map((x) => "ui.opt.profile_" + x),
  ...[
    "leave_cover",
    "handover_note",
    "return_summary",
    "absence",
    "dashboard",
  ].map((x) => "hr.opt." + x),
  "core.opt.calendar_auto_update",
  signatureOption,
  signatureStepUp,
  "inv.opt.no_po_receipt",
  "inv.opt.use_before_po",
  "mis.opt.escalation",
  "mis.opt.auto_close",
];
const rateParameters = {"plant.log.available_hours_per_day":"available_hours_per_day","plant.rates.working_days":"working_days","plant.service.came_again_days":"came_again_days","plant.service.bill_after_days":"bill_after_days","plant.service.step_hours":"bill_step_hours","plant.service.due_days":"bill_due_days"}
function options(deps, a) {
  const { option } = store(deps, a);
  const fast = Object.keys(deps.workflowResolvers || {})
    .filter((k) => deps.workflowResolvers[k].fastLane)
    .map((k) => "wf.opt.fast_lane." + k);
  const s=store(deps,a)
  const current=s.one("SELECT * FROM plant_rate_settings WHERE company_id=? AND deleted_at IS NULL",s.c)
  const result=Object.fromEntries([...keys, ...fast].map((k) => [k, option(k)]))
  result["plant.rates.auto_send"]=!!s.one("SELECT enabled FROM ui_options WHERE company_id=? AND code='plant.rates.auto_send' AND deleted_at IS NULL",s.c)?.enabled
  for(const [key,field] of Object.entries(rateParameters))result[key]=String(current?.[field]??"")
  return result
}
function calendarOrder(deps, a, code, value) {
  const settings = {
    ...calendar(deps, a, previous(today(deps))).settings,
    [code.slice(10)]: value,
  };
  check(
    +settings.dept_day < +settings.final_day,
    422,
    "Department day must precede MIS close",
  );
}
function changePolicy(deps, a, b, key) {
  const { one, save } = store(deps, a),
    p = b.projectId;
  check(
    can(a, "ui.agentic.team", { projectId: p }) &&
      workspace(deps, a, p).scope.some((r) => r.code === p),
    403,
    "Manager required",
  );
  const setting = one("SELECT 1 FROM mis_defaults WHERE code=?", b.code);
  if(Object.hasOwn(rateParameters,b.code)){
    check(typeof b.value==="string"&&/^[1-9]\d?$/.test(b.value)&&+b.value<=(b.code.startsWith("plant.service.")?99:b.code==="plant.rates.working_days"?31:24),422,"Check the number of days or hours")
  }else if (setting) {
    check(valid(b.value));
    calendarOrder(deps, a, b.code, b.value);
    check(
      b.code.endsWith("holiday_rule")
        ? ["next", "previous"].includes(b.value)
        : b.value.split(",").every((x) => /^([1-9]|1\d|2[0-8])$/.test(x)) &&
            (b.code.endsWith("reminders") || !b.value.includes(",")),
    );
  } else
    check(
      Object.hasOwn(options(deps, a), b.code) && typeof b.value === "boolean",
    );
  const docId = save("wf_policy_changes", {
    code: b.code,
    setting: JSON.stringify(b.value),
    project_id: p,
  });
  return workflow(deps).submit(
    a,
    {
      docType: "WF_POLICY",
      docId,
      docNo: b.code + " · " + String(b.value),
      projectId: p,
      amount: 0,
    },
    key,
  );
}
export function withUpdates(deps) {
  const out = {
    ...deps,
    workflowResolvers: { ...deps.workflowResolvers },
    fileResolvers: { ...deps.fileResolvers },
  };
  out.workflowResolvers.MIS_DEPT_CLOSE = closeResolver(out);
  out.workflowResolvers.MIS_ADJUSTMENT = closeResolver(out, true);
  out.workflowResolvers.WF_POLICY = {
    chain: "HR_PAY",
    companyWide: true,
    canView: (a, id, p) =>
      can(a, "ui.agentic.team", { projectId: p }) &&
      !!store(deps, a).find("wf_policy_changes", id),
    details: (d) =>
      store(deps, { companyId: d.company_id }).find(
        "wf_policy_changes",
        d.doc_id,
      ),
    onDecision(a, d) {
      if (d.status !== "APPROVED") return;
      check(
        can(a, "core.misclose.admin", { projectId: d.project_id }),
        403,
        "Director required",
      );
      const { save, one, find, c, all } = store(deps, a),
        row = find("wf_policy_changes", d.doc_id),
        code = row.code,
        value = JSON.parse(row.setting);
      if(Object.hasOwn(rateParameters,code)){
        save("plant_rate_settings",{[rateParameters[code]]:Number(value)},one("SELECT * FROM plant_rate_settings WHERE company_id=?",c),c)
      }else if (code.startsWith("mis.close.")) {
        calendarOrder(deps, a, code, value);
        for (const p of all(
          "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
          c,
        ))
          save(
            "core_parameters",
            { project_id: p.code, code, setting_value: value, state: "Live" },
            one(
              "SELECT * FROM core_parameters WHERE company_id=? AND project_id=? AND code=?",
              c,
              p.code,
              code,
            ),
          );
      } else
        save(
          "ui_options",
          { code, enabled: Number(value) },
          one(
            "SELECT * FROM ui_options WHERE company_id=? AND code=?",
            c,
            code,
          ),
        );
    },
  };
  out.fileResolvers.wf_instance = (a, id) => {
    const { find, option } = store(out, a),
      d = find("wf_instances", id);
    if (!d || !option("wf.opt.rich_remarks")) return null;
    const x = workflow(out).describe(a, id);
    return {
      projectId: d.project_id,
      canView: true,
      canAttach:
        !!x.canAct.length ||
        x.canResubmit ||
        x.review.queries.some((r) => r.recipient === a.userId && !r.answer),
      canRemove: false,
    };
  };
  out.fileResolvers.hr_cover = (a, id) => {
    const s = store(out, a);
    if (!s.option("hr.opt.handover_note")) return null;
    const r = s.find("hr_covers", id);
    return (
      r && {
        projectId: r.project_id,
        canView: [r.person, r.substitute, r.created_by].includes(a.userId),
        canAttach:
          [r.person, r.created_by].includes(a.userId) && r.state !== "Returned",
        canRemove: false,
      }
    );
  };
  return out;
}
const home = "ui.home.view",
  mis = "core.misclose.view",
  wf = "workflow.protocol.view";
export const updateRoutes = [
  ["get", "/ui/me/profile", home, "profile", "ff.ui.p0313"],
  ["put", "/ui/me/profile/layout", home, "layout", "ff.ui.p0313"],
  ["get", "/hr/cover", home, "cover", "ff.hr.p0702"],
  ["post", "/hr/cover", home, "coverAct", "ff.hr.p0702"],
  ["get", "/workflow/turnaround", wf, "report", "ff.workflow.protocol"],
  [
    "get",
    "/workflow/options",
    "ui.agentic.team",
    "options",
    "ff.workflow.protocol",
  ],
  [
    "post",
    "/workflow/options",
    "ui.agentic.team",
    "policy",
    "ff.workflow.protocol",
  ],
  ...[
    ["get", "", "board"],
    ["get", "/history", "history"],
    ["post", "/items/:id/finalise", "finalise"],
    ["post", "/items/:id/adjust", "adjust"],
    ["post", "/alerts/:id/read", "read"],
  ].map(([method, path, op]) => [
    method,
    "/core/mis-close" + path,
    op === "read" ? home : mis,
    op,
    "ff.core.p0104",
  ]),
];
export function mountUpdates(api, deps) {
  for (const [method, path, permission, op, flag] of updateRoutes)
    api[method](path, (req, res) => {
      const a = req.actor,
        q = req.query,
        b = req.body;
      check(a, 401, "Sign in required");
      check(can(a, permission), 403, "Access denied");
      check(
        isEnabled(deps.db, flag, deps.config.mode, a.companyId),
        404,
        "Feature disabled",
      );
      res.set("Cache-Control", "no-store");
      if (method === "get") {
        let data;
        if (op === "profile") data = profile(deps, a, q);
        if (op === "cover") data = coverBoard(deps, a, q);
        if (op === "report") {
          check(
            store(deps, a).option("wf.opt.turnaround"),
            404,
            "Report disabled",
          );
          data = turnaround(
            deps,
            a,
            workspace(deps, a, q.projectId || "all").scope.map((p) => p.code),
            q.module,
          );
        }
        if (op === "options") data = options(deps, a);
        if (op === "board" || op === "history")
          data = board(deps, a, q, op === "history");
        return res.json({ data });
      }
      check(
        b &&
          req.is("application/json") &&
          req.get("sec-fetch-site") !== "cross-site",
        403,
        "Invalid request",
      );
      const result = replay(deps, req, () => {
        const key = req.get("Idempotency-Key");
        const data =
          op === "layout"
            ? layout(deps, a, b)
            : op === "coverAct"
              ? coverAct(deps, a, b)
              : op === "policy"
                ? changePolicy(deps, a, b, key)
                : closeAct(deps, a, b, req.params.id, op, key);
        return { status: 200, body: { data } };
      });
      res.status(result.status).json(result.body);
    });
}
export function scheduledUpdates(deps) {
  const { db, config } = deps;
  for (const { id } of db
    .prepare("SELECT id FROM core_companies WHERE deleted_at IS NULL")
    .all()) {
    const a = { companyId: id, userId: "scheduler" };
    if (isEnabled(db, "ff.hr.p0702", config.mode, id)) returnCovers(deps, a);
    if (isEnabled(db, "ff.core.p0104", config.mode, id)) runClose(deps, a);
    removeLeavers(deps, a);
  }
}
