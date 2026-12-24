import { can } from "../../platform/authz/index.js";
import { replay } from "../../platform/http/idempotency.js";
import { check, valid } from "../eng/validators.js";
import { pinStates, readCalendar } from "./calendar.js";
import { board, declare, saveDrafts, submitDrafts } from "./companyHolidays.js";
import { isEnabled } from "./flags.js";
import { checkSource, yearsToCheck } from "./holidaySources.js";
import {
  canEdit,
  importRows,
  listEdit,
  listView,
  saveHoliday,
  savePins,
  savePlace,
  saveSettings,
  saveSource,
  stateLists,
} from "./stateHolidays.js";
import { store, today } from "../updates/store.js";

const view = "core.calendar.view";
export const calendarRoutes = [
  ["get", "/core/calendar", view, readCalendar],
  ["get", "/core/pincodes/:pin", view, null],
  ["get", "/core/company-holidays", declare, board],
  ["post", "/core/company-holidays", declare, saveDrafts],
  ["post", "/core/company-holidays/submit", declare, null],
  ["get", "/core/state-holidays", listView, stateLists],
  ["post", "/core/state-holidays", listEdit, saveHoliday],
  ["post", "/core/state-holidays/import", listEdit, importRows],
  ["post", "/core/state-holidays/settings", listEdit, saveSettings],
  ["post", "/core/holiday-sources", listEdit, saveSource],
  ["post", "/core/holiday-sources/check", listEdit, null],
  ["post", "/core/pincodes", listEdit, savePins],
  ["post", "/core/calendar-places", listEdit, savePlace],
];
export function mountCalendar(api, deps) {
  const { db, config } = deps;
  for (const [method, path, permission, run] of calendarRoutes)
    api[method](path, async (req, res) => {
      const { actor } = req;
      check(actor, 401, "Sign in required");
      check(can(actor, permission), 403, "Access denied");
      check(
        isEnabled(db, "ff.core.calendar", config.mode, actor.companyId),
        404,
        "Page disabled",
      );
      res.set("Cache-Control", "private, no-store");
      if (method === "get") {
        if (run) return res.json({ data: run(deps, actor, req.query) });
        check(/^[1-9]\d{5}$/.test(req.params.pin), 422, "Check the PIN code");
        return res.json({
          data: {
            states: pinStates(db, req.params.pin),
            all: db
              .prepare(
                "SELECT code,name FROM core_states WHERE deleted_at IS NULL ORDER BY position",
              )
              .all(),
          },
        });
      }
      check(
        req.body &&
          req.is("application/json") &&
          req.get("sec-fetch-site") !== "cross-site",
        403,
        "Invalid request",
      );
      // The state lists serve every project, so one project's role is not enough.
      if (permission === listEdit)
        check(canEdit(store(deps, actor), actor), 403, "Access denied");
      if (path.endsWith("/check")) {
        const { state, kind } = req.body;
        check(
          valid(state) && ["SERVICE", "OFFICIAL_PAGE"].includes(kind),
          422,
          "Invalid source",
        );
        const result = await checkSource(
          deps,
          actor,
          state,
          kind,
          yearsToCheck(today(deps)),
        );
        return res.json({ data: { result } });
      }
      const answer = replay(deps, req, () => ({
        status: 200,
        body: {
          data: run
            ? run(deps, actor, req.body)
            : submitDrafts(deps, actor, req.get("Idempotency-Key")),
        },
      }));
      res.status(answer.status).json(answer.body);
    });
}
