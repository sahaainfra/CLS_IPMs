// Method, path, right, answer and the status of a new record. Every part keeps
// its own list at the end of its file.
import { routes as copies } from "./copies.js";
import { routes as refs } from "./drawingRefs.js";
import { routes as home } from "./home.js";
import { routes as issue } from "./issue.js";
import { routes as settings } from "./options.js";
import { routes as queries } from "./queries.js";
import { routes as register } from "./register.js";
import { routes as submittals } from "./submittalPages.js";
import { routes as transmittals } from "./transmittals.js";
import { routes as uses } from "./uses.js";
export const enggRoutes = [
  ...settings,
  ...home,
  ...register,
  ...issue,
  ...refs,
  ...uses,
  ...transmittals,
  ...copies,
  ...queries,
  ...submittals,
];
