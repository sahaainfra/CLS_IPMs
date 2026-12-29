import * as home from "./home.js";
import * as items from "./items.js";
import * as moves from "./moves.js";
import * as places from "./places.js";
import * as reports from "./reports.js";
import * as service from "./service.js";
import * as sets from "./sets.js";
export const shutRoutes = [home, items, places, sets, moves, service, reports].flatMap(
  (part) => part.routes,
);
