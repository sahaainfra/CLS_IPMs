import { test, expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { review } from "./rmc-review";
import { sitePhoto } from "../seeds/demo/site-photo";
usePersonalServer();
everySize("Online and offline concrete receipt", async (page, w) => {
  test.setTimeout(330000);
  await projectSession(page, "gopal.k");
  const control = "/#/rmc/control?project=NH44-B",
    lanes = page.locator(".rmcLanes section"),
    code = w === 390 ? "DT-0399" : "DT-0398";
  await page.goto(control);
  await expect(lanes).toHaveCount(5);
  await expect(lanes.nth(0)).toContainText("DT-0400");
  await expect(lanes.nth(1)).toContainText("DT-0401");
  if (w !== 390) {
    await expect(lanes.nth(2).locator(".overdue")).toContainText("no photo");
    await expect(lanes.nth(2).locator(".overdue")).toHaveCSS(
      "border-left-width",
      "2px",
    );
  }
  await expect(lanes.nth(3)).toContainText("DT-0399");
  await review(page, w, "094/board", ".rmcBoard");
  await page.locator(".rmcTruck").filter({ hasText: code }).click();
  const detail = page.locator(".rmcDetail");
  await expect(detail).toContainText(code);
  await review(page, w, "094/receive", ".rmcDetail");
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 17.43, longitude: 78.39 });
  await detail.getByLabel("Slump").fill("95");
  await detail.getByLabel("Cubes cast").fill("3");
  if (w === 360) await page.context().setOffline(true);
  for (const input of await detail.locator("input[capture]").all())
    await input.setInputFiles({
      name: "delivery.jpg",
      mimeType: "image/jpeg",
      buffer: await sitePhoto(),
    });
  await expect(detail.getByText(/Photo ready/)).toHaveCount(2);
  await review(page, w, "094/photos", ".rmcProof");
  await detail.getByRole("button", { name: "Received", exact: true }).click();
  if (w === 360) {
    await expect(page.locator(".rmcOps")).toContainText("Waiting to send");
    await page.context().setOffline(false);
  }
  await expect(detail.locator(".proofThumb")).toHaveCount(2, {
    timeout: 15000,
  });
  await page.goto(control);
  await expect(lanes.nth(4)).toContainText(code);
  await review(page, w, "094/received", ".rmcBoard");
  await page.goto("/#/rmc/receipt?project=NH44-B");
  const root = page.locator(".rmcOps");
  await root.getByRole("button", { name: "Scan · Photo", exact: true }).click();
  await root.getByLabel("Record code").fill(code);
  await root.getByText("Use code").click();
  await expect(detail).toContainText(code);
  await expect(detail.locator(".proofThumb")).toHaveCount(2);
  await detail.locator("summary").filter({ hasText: "Ticket QR" }).click();
  await expect(detail.locator("details svg").first()).toBeVisible();
  await review(page, w, "094/ticket-qr", ".rmcDetail details");
  if (w === 1280) {
    await projectSession(page, "kiran.b");
    await page.goto("/#/rmc/reports?project=NH44-B");
    await root
      .getByRole("button", { name: "Received at site, with photos" })
      .click();
    // The eighteen loads of pile cap P7 stand before this one.
    await root.getByRole("button", { name: /^Show more/ }).click();
    await expect(root.locator("table img")).toHaveCount(2);
    await review(page, w, "097/received-proofs");
    for (const [format, ext] of [
      ["Excel", "xlsx"],
      ["PDF", "pdf"],
    ]) {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 20000 }),
        root.getByRole("button", { name: format, exact: true }).click(),
      ]);
      expect(await file.failure()).toBeNull();
      if (process.env.RMC98_SHOTS)
        await file.saveAs(process.env.RMC98_SHOTS + "/received." + ext);
    }
  }
});

test("Compare a queued receipt after a second device records arrival", async ({
  page,
}) => {
  test.setTimeout(160000);
  await projectSession(page, "kiran.j");
  const projectId = "LVR-A";
  await page.goto("/#/rmc/home?project=LVR-A");
  const homeCard = page.locator(".rmcTruck").filter({ hasText: "DT-0412" });
  await expect(homeCard).toBeVisible();
  await page.context().setOffline(true);
  await homeCard.click();
  const detail = page.locator(".rmcDetail");
  await expect(detail.getByText("Mark arrival")).toBeVisible();
  const id = new URLSearchParams(page.url().split("?").at(-1)).get("id");
  const read = await page.request.get(
    "/api/v1/rmc/receipt/" + id + "?projectId=" + projectId,
  );
  const { version } = (await read.json()).data;
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 17.43, longitude: 78.39 });
  const remote = await page.request.post(
    "/api/v1/rmc/tickets/" + id + "/events",
    {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { kind: "ARRIVED", version, projectId },
    },
  );
  expect(remote.ok()).toBe(true);
  await detail.getByLabel("Slump").fill("100");
  await detail.getByLabel("Cubes cast").fill("4");
  for (const input of await detail.locator("input[capture]").all())
    await input.setInputFiles({
      name: "receipt.jpg",
      mimeType: "image/jpeg",
      buffer: await sitePhoto(),
    });
  await expect(detail.getByText(/Photo ready/)).toHaveCount(2);
  await detail.getByRole("button", { name: "Received", exact: true }).click();
  await expect(page.locator(".rmcOps")).toContainText("Waiting to send");
  await page.context().setOffline(false);
  await expect(page.getByText(/On phone.*100 mm/)).toBeVisible();
  await expect(page.getByText(/On server.*At site/)).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByText("Use server version")).toBeVisible();
  await page.getByText("Send phone version").click();
  await expect(detail.locator(".proofThumb")).toHaveCount(2, {
    timeout: 15000,
  });
});
