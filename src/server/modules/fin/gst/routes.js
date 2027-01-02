import { gstConfirm, gstEdit, gstFlag, gstView } from "../../../../shared/gstLedgers.js";
import { replay } from "../../../platform/http/idempotency.js";
import { today } from "../../updates/store.js";
import { finScope } from "../access.js";
import {
  acceptTds,
  askOverride,
  giveBackCommon,
  inStatementByHand,
  itcLines,
  outOfStatement,
  reverseCharge,
  runUnpaid,
} from "./moves.js";
import { cancelChallan, challanPaid, confirmMonth, prepareChallan } from "./months.js";
import { rulesPage } from "./rules.js";
import { ledgers, working } from "./working.js";
import { ctrOption } from "../../ctr/values.js";
import { blockedHead } from "../directBills.js";
import { can } from "../../../platform/authz/index.js";
import { expenseHeads } from "../../../../shared/payables.js";
/** GET /fin/gst/rules: the dated rules, and the heads whose credit is blocked. */
function rules(deps, a) {
  const s = finScope(deps, a, gstView, gstFlag),
    day = today(deps);
  return {
    day,
    rules: rulesPage(s, day),
    blocked: Object.keys(expenseHeads).filter((h) => blockedHead(s, h)),
    heads: Object.keys(expenseHeads),
    // Output GST on a debit note to a subcontractor is a setting of Subcontracts.
    recoveries: s
      .all("SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code", s.c)
      .filter((p) => can(a, gstView, { projectId: p.code }) && ctrOption(s, p.code, "ctr.tax.gst_on_recoveries"))
      .map((p) => p.code),
    canPropose: can(a, gstEdit) && can(a, "fin.change.create"),
  };
}
// The routes of GST. The third column is the right of the route.
export const gstRoutes = [
  ["get", "/fin/gst/working", gstView, (d, a, r) => working(d, a, r.query)],
  ["get", "/fin/gst/itc", gstView, (d, a, r) => itcLines(d, a, r.query)],
  ["get", "/fin/gst/reverse", gstView, (d, a, r) => reverseCharge(d, a, r.query)],
  ["get", "/fin/gst/ledgers", gstView, (d, a, r) => ledgers(d, a, r.query)],
  ["get", "/fin/gst/rules", gstView, (d, a) => rules(d, a)],
  ["post", "/fin/gst/itc/statement", gstEdit, (d, a, r) => inStatementByHand(d, a, r.body)],
  ["post", "/fin/gst/itc/statement/undo", gstEdit, (d, a, r) => outOfStatement(d, a, r.body)],
  ["post", "/fin/gst/itc/override", gstEdit, (d, a, r, key) => askOverride(d, a, r.body, key), 201],
  ["post", "/fin/gst/itc/unpaid", gstEdit, (d, a, r) => runUnpaid(d, a, r.body)],
  ["post", "/fin/gst/itc/common", gstEdit, (d, a, r) => giveBackCommon(d, a, r.body), 201],
  ["post", "/fin/gst/tds-credit", gstEdit, (d, a, r) => acceptTds(d, a, r.body), 201],
  ["post", "/fin/gst/confirm", gstConfirm, (d, a, r) => confirmMonth(d, a, r.body), 201],
  ["post", "/fin/gst/challans", gstEdit, (d, a, r, key) => prepareChallan(d, a, r.body, key), 201],
  ["post", "/fin/gst/challans/:id/paid", gstConfirm, (d, a, r) => challanPaid(d, a, r.params.id, r.body)],
  ["post", "/fin/gst/challans/:id/cancel", gstEdit, (d, a, r) => cancelChallan(d, a, r.params.id, r.body)],
];
export function mountGst(api, deps) {
  for (const [method, path, , run, status = 200] of gstRoutes)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") return res.json({ data: run(deps, req.actor, req) });
      const result = replay(deps, req, () => ({
        status,
        body: { data: run(deps, req.actor, req, req.get("Idempotency-Key")) },
      }));
      return res.status(result.status).json(result.body);
    });
}
