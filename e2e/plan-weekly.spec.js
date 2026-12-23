import { expect } from "@playwright/test";
import { everySize, updateView } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
usePersonalServer(undefined, () => Date.parse("2026-12-18T06:00:00Z"));
everySize(
  "Weekly field recording",
  async (page, w) => {
    await projectSession(page, "kiran.j");
    await page.goto("/#/plan/weekly?project=LVR-A");
    const desk = page.locator(".planPages"),
      cards = desk.locator(".promise");
    await expect(desk).toContainText("WP/00102");
    await desk.getByText("PPC · 82%").click();
    await expect(desk).toContainText("41 of 50");
    await desk.getByText("Weekly tasks").click();
    const action = (i, name) =>
      cards.nth(i).getByRole("button", { name, exact: true }).click();
    await action(0, "Done");
    await action(1, "Part done");
    await cards.nth(1).getByLabel("Part done %").fill("60");
    await action(1, "Labour");
    await action(2, "Not done");
    await action(2, "Material");
    await updateView(page, w, "plan", "record");
    if ([360, 390, 1280].includes(w)) {
      await cards.nth(1).scrollIntoViewIfNeeded();
      await page.screenshot({
        path: "audit-reports/fresh-ui/13-plan/weekly-record-" + w + ".png",
      });
    }
    if (w === 390) await page.context().setOffline(true);
    const sent = page.waitForResponse(
      (r) => r.url().includes("/plan/weekly/record") && r.status() === 200,
      { timeout: 30000 },
    );
    await desk.getByRole("button", { name: "Save · 3" }).click();
    if (w === 390) {
      await expect(desk).toContainText("Waiting to send");
      await page.context().setOffline(false);
    }
    await sent;
    await page.reload();
    await expect(cards.nth(1).getByLabel("Part done %")).toHaveValue("60");
    await expect(
      cards.nth(2).getByText("Material", { exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  },
  300000,
);
