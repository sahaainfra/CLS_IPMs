import { expect } from "@playwright/test";
import { everySize, updateView, tileMatchesList } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { store, atomic } from "../src/server/modules/updates/store.js";
import { withUpdates } from "../src/server/modules/updates/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import {
  registerCloseItem,
  board,
  closeAct,
} from "../src/server/modules/updates/close.js";
usePersonalServer(
  (deps) => {
    const d = withUpdates({
      ...deps,
      clock: () => Date.parse("2026-12-01T06:00Z"),
    });
    const actor = (user) =>
        store(d, { companyId: "CLS" }).person("CLS:" + user),
      a = actor("mahesh.r");
    const data = board(d, a, { projectId: "LVR-A" });
    const reasons = Object.fromEntries(
      data.rows.flatMap((r) =>
        r.checks.lines.map((_, i) => [r.id + ":" + i, "No activity"]),
      ),
    );
    let p = atomic(d.db, () =>
      closeAct(
        d,
        a,
        { reasons },
        data.rows.find((row) => row.module === "hr").id,
        "finalise",
        crypto.randomUUID(),
      ),
    );
    for (const u of ["swathi.g", "suresh.k", "ramesh.p"])
      p = workflow(d).transition(
        actor(u),
        p.taskId,
        "act",
        { action: "approve" },
        crypto.randomUUID(),
      );
    registerCloseItem({
      department: "Stores",
      module: "stores",
      code: "stock",
      title: "Stock register",
      ownerDesignation: "SK",
      perProject: true,
      check: () => ["One stock count open"],
    });
  },
  () => Date.parse("2026-12-06T06:00Z"),
);
everySize("mis-close", async (page, w) => {
  await projectSession(page, "mahesh.r");
  await page.goto("/#/mis-close?project=LVR-A");
  const view = page.locator(".updates");
  await expect(view).toContainText("Final");
  await view.locator(".tiles button").filter({ hasText: "Stock register" }).click();
  await expect(view).toContainText("Late");
  // Stores closes both of its items together, each with its reason: this count and the
  // open hire bill of shuttering.
  const reasons = view.locator("textarea");
  await expect(reasons).toHaveCount(2);
  for (const reason of await reasons.all()) await expect(reason).toBeVisible();
  await updateView(page, w, "I", "mis-close");
  if (w !== 360) {
    for (const reason of await reasons.all()) await reason.fill("Awaiting signed stock register");
    await view.getByRole("button", { name: "Finalise" }).click();
    await expect(view.locator(".resultNote")).toContainText("Submitted");
  }
});
