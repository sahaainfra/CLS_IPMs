// Method, path, right, answer and the status of a new record. Every part keeps
// its own list at the end of its file.
import { routes as approvals } from "./approvals.js";
import { routes as copies } from "./copyPages.js";
import { routes as refs } from "./drawingRefs.js";
import { routes as home } from "./home.js";
import { routes as settings } from "./options.js";
import { routes as queries } from "./queryPages.js";
import { routes as register } from "./registerRoutes.js";
import { routes as submittals } from "./submittalPages.js";
import { routes as transmittals } from "./transmittalPages.js";
import { routes as uses } from "./uses.js";
export const enggRoutes = [
  ...settings,
  ...home,
  ...register,
  ...refs,
  ...uses,
  ...transmittals,
  ...copies,
  ...queries,
  ...submittals,
  ...approvals,
];
