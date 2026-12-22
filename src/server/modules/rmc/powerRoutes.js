import { replay } from "../../platform/http/idempotency.js";
import { check } from "../eng/validators.js";
import { access } from "./operations.js";
import {
  costView,
  saveReading,
  periodAction,
  sendPlant,
  chosen,
  staff,
  power,
  loads,
  sum,
  range,
  powerFlag,
} from "./energy.js";
export const energyRoutes = [
  ["get", "/rmc/power-staff"],
  ["get", "/rmc/plants/:id/staff"],
  ["get", "/hse/esg/readings"],
  ["post", "/hse/esg/readings"],
  ["get", "/rmc/cost-periods"],
  ["get", "/rmc/cost-periods/lines"],
  ...["collect", "lines", "close", "reopen"].map((k) => [
    "post",
    "/rmc/cost-periods/" + k,
  ]),
  ["post", "/rmc/cost-report/send-to-library"],
];
export function mountEnergy(api, deps, hse = false) {
  for (const [method, path] of energyRoutes.filter(
    ([, path]) => path.startsWith("/hse/") === hse,
  ))
    api[method](path, (req, res) => {
      const read = method === "get",
        b = read ? req.query : req.body,
        send = path.endsWith("send-to-library");
      const g = access(
        deps,
        req.actor,
        "cost-report",
        b?.projectId,
        read ? undefined : send ? "rmc.cost.view" : "rmc.cost.create",
      );
      check(powerFlag(deps, g.s.c), 404, "Power and staff unavailable");
      res.set("Cache-Control", "private, no-store");
      if (read) {
        if (path.endsWith("/staff"))
          return res.json({
            data: staff(g, chosen(g, req.params.id), b.month),
          });
        if (path.endsWith("/readings")) {
          const p = chosen(g, b.plantId),
            { from, to } = range(b.month);
          return res.json({
            data: power(
              g,
              p,
              from,
              to,
              sum(loads(g.s, p, from, to), "quantity_milli"),
            ),
          });
        }
        return res.json({ data: costView(g, b) });
      }
      const owner = req.get("X-Upload-Owner");
      check(
        (!owner ||
          owner ===
            encodeURIComponent(
              JSON.stringify([req.actor.companyId, req.actor.userId]),
            )) &&
          req.get("sec-fetch-site") !== "cross-site",
        403,
        "Session unavailable",
      );
      const r = replay(deps, req, () => ({
        status: 200,
        body: {
          data: send
            ? sendPlant(g, b)
            : path.endsWith("/readings")
              ? saveReading(g, b, req.get("Idempotency-Key"))
              : periodAction(g, b, path.split("/").pop()),
        },
      }));
      res.status(r.status).json(r.body);
    });
}
