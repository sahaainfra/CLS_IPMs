// Method, path, right, answer and the status of a new record. Every part keeps
// its own list at the end of its file.
import { routes as identity } from "./identity.js";
import { routes as models } from "./models.js";
import { routes as settings } from "./options.js";
import { routes as reading } from "./reading.js";
import { routes as report } from "./report.js";
import { routes as release } from "./release.js";
import { routes as requirements } from "./requirements.js";
import { routes as uploads } from "./uploads.js";
export const bimRoutes = [
  ...settings,
  ...models,
  ...identity,
  ...release,
  ...requirements,
  ...uploads,
  ...reading,
  ...report,
];
