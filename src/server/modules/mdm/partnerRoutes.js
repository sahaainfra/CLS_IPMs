import { replay } from "../../platform/http/idempotency.js";
import { check } from "../eng/validators.js";
import { partnerView } from "../../../shared/partners.js";
import { partnerProjects } from "./partnerAccess.js";
import {
  changeNumber,
  checkChange,
  createChange,
  listChanges,
  readChange,
  resendChange,
  withdrawChange,
} from "./partnerChanges.js";
import {
  bankNumber,
  checkAccount,
  ifscLookup,
  linkPartner,
  partnerRegister,
  partnerSettings,
  readBanks,
  readStatutory,
  savePartnerSetting,
} from "./partnerPages.js";
const key = (req) => req.get("Idempotency-Key"),
  root = "/mdm/partners",
  changes = "/mdm/partner-changes";
// Each route with what it answers. Every write needs an idempotency key and
// writes in the same transaction as its answer.
const handlers = [
  ["get", root, (d, r) => partnerRegister(d, r.actor, r.query)],
  [
    "get",
    root + "/:id/statutory",
    (d, r) => readStatutory(d, r.actor, r.params.id, r.query),
  ],
  [
    "put",
    root + "/:id/statutory",
    (d, r) =>
      createChange(
        d,
        r.actor,
        r.params.id,
        {
          projectId: r.body?.projectId,
          reason: r.body?.reason,
          statutory: r.body?.statutory,
        },
        key(r),
      ),
  ],
  [
    "get",
    root + "/:id/banks",
    (d, r) => readBanks(d, r.actor, r.params.id, r.query),
  ],
  [
    "post",
    root + "/:id/banks",
    (d, r) =>
      createChange(
        d,
        r.actor,
        r.params.id,
        {
          projectId: r.body?.projectId,
          reason: r.body?.reason,
          bank: r.body?.bank,
        },
        key(r),
      ),
    201,
  ],
  [
    "get",
    root + "/:id/banks/:bank/number",
    (d, r) => bankNumber(d, r.actor, r.params.id, r.params.bank),
  ],
  [
    "post",
    root + "/:id/banks/:bank/check",
    (d, r) => checkAccount(d, r.actor, r.params.id, r.params.bank, r.body),
  ],
  [
    "post",
    root + "/:id/changes",
    (d, r) => createChange(d, r.actor, r.params.id, r.body, key(r)),
    201,
  ],
  [
    "post",
    root + "/:id/group",
    (d, r) => linkPartner(d, r.actor, r.params.id, r.body),
    201,
  ],
  ["get", changes, (d, r) => listChanges(d, r.actor, r.query)],
  ["get", changes + "/:id", (d, r) => readChange(d, r.actor, r.params.id)],
  [
    "get",
    changes + "/:id/number",
    (d, r) => changeNumber(d, r.actor, r.params.id),
  ],
  [
    "put",
    changes + "/:id",
    (d, r) => resendChange(d, r.actor, r.params.id, r.body, key(r)),
  ],
  [
    "post",
    changes + "/:id/withdraw",
    (d, r) => withdrawChange(d, r.actor, r.params.id, r.body, key(r)),
  ],
  [
    "post",
    changes + "/:id/check",
    (d, r) => checkChange(d, r.actor, r.params.id, r.body),
  ],
  ["get", "/mdm/ifsc/:ifsc", (d, r) => ifscLookup(d, r.actor, r.params.ifsc)],
  ["get", "/mdm/partner-settings", (d, r) => partnerSettings(d, r.actor)],
  [
    "put",
    "/mdm/partner-settings",
    (d, r) => savePartnerSetting(d, r.actor, r.body),
  ],
];
export const partnerRoutes = handlers.map(([method, path]) => [
  method,
  path,
  partnerView,
]);
export function mountPartners(api, deps) {
  for (const [method, path, run, status = 200] of handlers)
    api[method](path, (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") return res.json({ data: run(deps, req) });
      // Rights come first, also for a request that is repeated.
      partnerProjects(deps, req.actor);
      check(
        req.is("application/json") &&
          req.body &&
          req.get("sec-fetch-site") !== "cross-site",
      );
      const result = replay(deps, req, () => ({
        status,
        body: { data: run(deps, req) },
      }));
      res.status(result.status).json(result.body);
    });
}
