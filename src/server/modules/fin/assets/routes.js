import {
  assetsConfirm,
  assetsCreate,
  assetsVerify,
  assetsView,
} from "../../../../shared/finAssets.js";
import { replay } from "../../../platform/http/idempotency.js";
import { sendPaper } from "../../core/documentFormats.js";
import { registerFile } from "./files.js";
import { confirmMonth, monthPage } from "./months.js";
import {
  assetChoices,
  assetOfMachine,
  assetPage,
  assetRegister,
  machineReturn,
  taxPage,
} from "./pages.js";
import { checkAsset, createAsset, createPaper } from "./papers.js";
// The routes of fixed assets. The third column is the right of the route.
/** @type {any[]} */
export const assetRoutes = [
  ["get", "/fin/assets", assetsView, (d, a, r) => assetRegister(d, a, r.query)],
  ["get", "/fin/assets/choices", assetsCreate, (d, a, r) => assetChoices(d, a, r.query)],
  ["get", "/fin/assets/of-machine", assetsView, (d, a, r) => assetOfMachine(d, a, r.query)],
  ["get", "/fin/assets/machine-return", assetsView, (d, a, r) => machineReturn(d, a, r.query)],
  ["get", "/fin/assets/depreciation", assetsView, (d, a, r) => monthPage(d, a, r.query)],
  ["post", "/fin/assets/depreciation", assetsConfirm, (d, a, r) => confirmMonth(d, a, r.body), 201],
  ["get", "/fin/assets/tax", assetsView, (d, a, r) => taxPage(d, a, r.query), 200, registerFile],
  ["get", "/fin/assets/:id", assetsView, (d, a, r) => assetPage(d, a, r.params.id)],
  ["post", "/fin/assets", assetsCreate, (d, a, r, key) => createAsset(d, a, r.body, key), 201],
  ["post", "/fin/assets/:id/papers", assetsCreate, (d, a, r, key) => createPaper(d, a, r.params.id, r.body, key), 201],
  ["post", "/fin/assets/:id/checks", assetsVerify, (d, a, r) => checkAsset(d, a, r.params.id, r.body), 201],
];
export function mountAssets(api, deps) {
  for (const [method, path, , run, status = 200, file] of assetRoutes)
    api[method](path, async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      if (method === "get") {
        const { format, view } = req.query;
        if (file && (view || (format && format !== "json")))
          return sendPaper(
            res,
            await file(deps, req.actor, { format: "pdf", ...req.query }),
          );
        return res.json({ data: run(deps, req.actor, req) });
      }
      const result = replay(deps, req, () => ({
        status,
        body: { data: run(deps, req.actor, req, req.get("Idempotency-Key")) },
      }));
      return res.status(result.status).json(result.body);
    });
}
