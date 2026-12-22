import { test, expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { review } from "./rmc-review";
import { sitePhoto } from "../seeds/demo/site-photo";
usePersonalServer();
everySize("Power, staff and approved plant rates", async (page, w) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(15000);
  await projectSession(page, "ravi.t");
  const root = page.locator(".rmcOps");
  await page.goto("/#/rmc/power-staff?project=LVR-A");
  await expect(root).toContainText("Payroll");
  await expect(root).toContainText("240 kWh");
  await expect(root).toContainText("M30");
  await review(page, w, "096/power-staff");
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 17.43, longitude: 78.39 });
  await root.locator("summary").click();
  await root
    .locator("input[capture]")
    .setInputFiles({
      name: "meter.jpg",
      mimeType: "image/jpeg",
      buffer: await sitePhoto(),
    });
  await expect(root).toContainText("Photo ready");
  const meter = w + 2300;
  await root.getByLabel("Meter reading").fill(String(meter));
  await review(page, w, "096/meter", "form.rmcPath");
  await root.getByRole("button", { name: "Save reading" }).click();
  await expect(root).toContainText("Reading saved");
  await expect(root).toContainText(meter.toLocaleString("en-IN") + " kWh");
  await root.getByLabel("Month", { exact: true }).fill("2026-11");
  await expect(root).toContainText("4,860.00");
  await review(page, w, "096/cost", ".energyLegend");
  await root
    .getByRole("button", { name: "Send rates to rate analysis" })
    .click();
  await expect(root).toContainText("Concrete M30 from own plant BP-1");
  await review(page, w, "096/rate-library");
  await projectSession(page, "anitha.r");
  await page.goto("/#/rmc/reports?project=LVR-A");
  await expect(root).toContainText("Transit mixer trips");
  await expect(page.getByText("Send rates to rate analysis")).toHaveCount(0);
  await expect(root.getByText("Cost for 1 m³ by grade")).toHaveCount(0);
});
