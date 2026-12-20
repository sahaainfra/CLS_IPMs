import { expect } from "@playwright/test";
import { everySize, updateView, tileMatchesList } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { propose } from "../src/server/modules/updates/cover.js";
import { store, atomic, today } from "../src/server/modules/updates/store.js";
usePersonalServer((d) => {
  const a = store(d, { companyId: "CLS" }).person("CLS:ramesh.p");
  atomic(d.db, () =>
    propose(d, a, "LVR-A", a.userId, "fixture", today(d), today(d), {
      cover: "CLS:kiran.j",
    }),
  );
});
everySize("hr-cover", async (page, w) => {
  await projectSession(page, "kiran.j");
  await page.goto("/#/hr/cover?project=LVR-A");
  const view = page.locator(".updates");
  await expect(view).toContainText("Ramesh P");
  await updateView(page, w, "H", "hr-cover");
  if (w !== 360) {
    await view.getByRole("button", { name: "Accept cover" }).click();
    await expect(view).toContainText("Accepted");
  }
  await projectSession(page, "suresh.k");
  await page.goto("/#/leave/apply?project=LVR-A");
  await page.locator(".requestForm select[name=person]").selectOption("E1015");
  await expect(page.locator(".requestForm select[name=cover]")).toHaveAttribute(
    "required",
    "",
  );
  await updateView(page, w, "H", "leave-request");
});
