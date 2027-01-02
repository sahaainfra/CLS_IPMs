import { guaranteesCreate, guaranteesView, letterType, limitsEdit, moneyType } from "../../../../shared/finGuarantees.js";
import { can } from "../../../platform/authz/index.js";
import { replay } from "../../../platform/http/idempotency.js";
import { filedUnder } from "../../../platform/workflow/companyPapers.js";
import { paperKind } from "../../bill/service.js";
import { sendPaper } from "../../core/documentFormats.js";
import { store } from "../../updates/store.js";
import { changeLetter, draftLetter, letterAnswer, letterResolver, letterSent, printLetter, submitLetter, withdrawLetter } from "./letters.js";
import { changeMoney, enterMoney, moneyResolver, withdrawMoney } from "./money.js";
import { actOnGuarantee, enterGuarantee, enterLimit, guaranteeChoices, listGuarantees, listLimits, readGuarantee } from "./pages.js";
import "../../../../shared/words/finGuarantees.js";
import "./alerts.js";
// The routes of guarantees, earnest money and margin money (ERP-171). The third column is
// the right of the route.
export const guaranteeRoutes = [
  ["get", "/fin/guarantees", guaranteesView, (d, a, r) => listGuarantees(d, a, r.query)],
  ["get", "/fin/guarantees/limits", guaranteesView, (d, a, r) => listLimits(d, a, r.query)],
  ["post", "/fin/guarantees/limits", limitsEdit, (d, a, r, key) => enterLimit(d, a, r.body, key), 201],
  ["get", "/fin/guarantees/choices", guaranteesCreate, (d, a) => guaranteeChoices(d, a)],
  ["post", "/fin/guarantees", guaranteesCreate, (d, a, r, key) => enterGuarantee(d, a, r.body, key), 201],
  ["get", "/fin/guarantees/:id", guaranteesView, (d, a, r) => readGuarantee(d, a, r.params.id)],
  ["post", "/fin/guarantees/:id/money", guaranteesCreate, (d, a, r, key) => enterMoney(d, a, r.params.id, r.body, key), 201],
  ["post", "/fin/guarantees/:id/letters", guaranteesCreate, (d, a, r, key) => draftLetter(d, a, r.params.id, r.body, key), 201],
  ...["over", "claim", "claim-end", "copy"].map((act) => ["post", "/fin/guarantees/:id/" + act, guaranteesCreate, (d, a, r, key) => actOnGuarantee(d, a, r.params.id, act, r.body, key)]),
  ["put", "/fin/guarantee-money/:id", guaranteesCreate, (d, a, r, key) => changeMoney(d, a, r.params.id, r.body, key)],
  ["post", "/fin/guarantee-money/:id/withdraw", guaranteesCreate, (d, a, r, key) => withdrawMoney(d, a, r.params.id, r.body, key)],
  ["put", "/fin/guarantee-letters/:id", guaranteesCreate, (d, a, r) => changeLetter(d, a, r.params.id, r.body)],
  ["post", "/fin/guarantee-letters/:id/submit", guaranteesCreate, (d, a, r, key) => submitLetter(d, a, r.params.id, r.body, key)],
  ["post", "/fin/guarantee-letters/:id/withdraw", guaranteesCreate, (d, a, r, key) => withdrawLetter(d, a, r.params.id, r.body, key)],
  ["post", "/fin/guarantee-letters/:id/sent", guaranteesCreate, (d, a, r) => letterSent(d, a, r.params.id, r.body)],
  ["post", "/fin/guarantee-letters/:id/answer", guaranteesCreate, (d, a, r, key) => letterAnswer(d, a, r.params.id, r.body, key)],
  ["get", "/fin/guarantee-letters/:id/print", guaranteesView, (d, a, r) => printLetter(d, a, r.params.id, r.query), 200, true],
];
export function mountGuarantees(api, deps) {
  for (const [method, path, , run, status = 200, paper] of guaranteeRoutes)
    api[method](path, async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") {
        const data = await run(deps, req.actor, req);
        return paper ? sendPaper(res, data) : res.json({ data });
      }
      const result = replay(deps, req, () => ({ status, body: { data: run(deps, req.actor, req, req.get("Idempotency-Key")) } }));
      return res.status(result.status).json(result.body);
    });
}
export const guaranteeResolvers = (deps) => ({ [moneyType]: moneyResolver(deps), [letterType]: letterResolver(deps) });
// Each paper is opened by who sees the guarantee, and stays with it.
const columns = { fin_guarantees: ["file_id", "claim_file_id"], fin_guarantee_money: ["file_id"], fin_guarantee_letters: ["answer_file_id"], fin_guarantee_limits: ["file_id"] };
export const guaranteeFiles = (deps) =>
  Object.fromEntries(
    Object.entries(columns).map(([table, names]) => [
      table,
      (a, id) => {
        const s = store(deps, a),
          row = s.find(table, id);
        if (!row) return null;
        const at = { projectId: row.project_id ?? filedUnder(s) };
        return {
          ...at,
          canView: table === "fin_guarantee_limits" ? can(a, limitsEdit) : can(a, guaranteesView, at),
          canAttach: table === "fin_guarantee_limits" ? can(a, limitsEdit) : can(a, guaranteesCreate, at),
          canRemove: false,
          attachmentKinds: [paperKind],
          entity: Object.fromEntries(names.map((n) => [n, row[n]])),
        };
      },
    ]),
  );
