import { putItem } from "../../src/server/modules/ui/items.js";
import { identity } from "../../src/server/platform/authz/index.js";
export function seedHome(db, config) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  for (const [login, project, kind, title, detail, days] of [
    [
      "mahesh.r",
      "LVR-A",
      "task",
      "Review site progress",
      "Check the Lakeview project summary",
      1,
    ],
    [
      "mahesh.r",
      "NH44-B",
      "cost",
      "Cost alert",
      "Review the bridge package value",
      -1,
    ],
    [
      "ramesh.p",
      "LVR-A",
      "expiry",
      "Document expiry",
      "Review the site insurance renewal",
      3,
    ],
    [
      "venkat.s",
      "NH44-B",
      "task",
      "Review site progress",
      "Check the bridge project summary",
      2,
    ],
  ]) {
    const actor = identity(
      db,
      db
        .prepare("SELECT * FROM iam_users WHERE company_id='CLS' AND login=?")
        .get(login),
    );
    putItem(db, actor, {
      id: ["demo", login, project, kind].join(":"),
      module: "proj",
      kind,
      project,
      title,
      detail,
      permission: "proj.project.view",
      due: new Date(Date.now() + days * 86400000 + 19800000)
        .toISOString()
        .slice(0, 10),
      link: "/projects?project=" + project,
    });
  }
}
