import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The form of a request for inspection: opened from the planned work with its picked
// elements, from the register, and at the site without signal.
const clock = Date.parse("2026-12-18T05:10:00Z");
let code, data;
usePersonalServer(
  ({ db }) => {
    data = db;
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-103/";
async function review(page, w, name) {
  await page.evaluate(() => scrollTo(0, 0));
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ".sitePage");
  }
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    fullPage: true,
    style: "nav[aria-label=Main]{position:static!important}",
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  item = (reference) =>
    data
      .prepare("SELECT * FROM site_work_items WHERE reference=?")
      .get(reference),
  requests = () =>
    data.prepare("SELECT count(*) n FROM qa_inspection_requests").get().n,
  picture = (name) => ({
    name: name + ".png",
    mimeType: "image/png",
    buffer: readFileSync("seeds/demo/service-" + name + ".png"),
  }),
  language = (page, l) =>
    page.evaluate(
      (l) =>
        fetch("/api/v1/iam/me/language", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({ language: l }),
        }),
      l,
    );
everySize(
  "Raise RFI",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      count = requests();
    await page.clock.setFixedTime(clock);
    await projectSession(page, "raju.b", () => code);
    // Tomorrow's work: the drawing, the columns, and where their inspections stand.
    await page.goto(
      "/#/site/planning?project=LVR-A&id=" + item("WI-0102").id + "&q=2026-12-19",
    );
    await expect(root.locator("[data-element]")).toHaveCount(6);
    for (const e of ["C1", "C2"]) {
      const chip = root.locator('[data-element="' + e + '"]');
      if ((await chip.getAttribute("aria-pressed")) === "false") await chip.click();
    }
    await root.locator('[data-view="rfi"]').click();
    const at = (purpose, e) =>
      root.locator('[data-purpose="' + purpose + '"] [data-at="' + e + '"]');
    await expect(at("STEEL", "C1")).toHaveText("Cleared");
    await expect(at("SHUTTERING", "C1")).toHaveText("Waiting");
    await expect(at("CONCRETE", "C2")).toHaveText("Later");
    await expect(root.locator('[data-rfi="RFI-0144"]')).toContainText("Sunitha K");
    await review(page, w, "planning-rfi");
    // The form knows the elements already, and says why nothing can be asked now.
    await root.locator("[data-open-rfi]").click();
    await expect(page.locator("h1")).toHaveText("Raise RFI");
    await expect(root.locator('[data-purpose="SHUTTERING"]')).toContainText("RFI-0144");
    // From the register: what is ready, then the filled form.
    await page.goto("/#/qa/inspection-requests/new?project=LVR-A");
    await root
      .locator('[data-place="Lift core walls, level 12 shuttering"]')
      .click();
    await expect(root.locator("[data-step]")).toContainText("ITP-RCC-01");
    await expect(root.locator("[data-step]")).toContainText("Hold point");
    await expect(root.locator("[data-work]")).toContainText("LVR-A.03.004");
    await expect(root.locator("[data-work]")).toContainText("Automatic on issue");
    await expect(root.locator("[data-drawings] [data-drawing]").first()).toBeVisible();
    await expect(root.locator("[data-check]")).toHaveCount(6);
    await expect(root.getByLabel("Time asked for")).toHaveValue("2026-12-18T15:00");
    await review(page, w, "form");
    // Less notice: a reason is asked for. Nothing was sent by looking at it.
    await root.getByLabel("Time asked for").fill("2026-12-18T12:00");
    await expect(root.getByLabel("Urgent: say why")).toBeVisible();
    await button(page.locator(".sitePage"), "Send for inspection").click();
    await expect(root.getByLabel("Urgent: say why")).toBeFocused();
    expect(requests()).toBe(count);
    await review(page, w, "form-urgent");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(root.locator("[data-place]").first()).toBeVisible();
      await root.locator('[data-place="Lift core walls, level 12 shuttering"]').click();
      await expect(root.locator("[data-step]")).toBeVisible();
      await review(page, w, "form-" + l);
    }
    await language(page, "en");
  },
  300000,
);
// Raju at the slab: two photos and no signal, then the signal is back. One request,
// with its number from the server and the drawing attached by itself.
test("An RFI without signal", async ({ page }) => {
  test.setTimeout(240000);
  if (page.viewportSize().width !== 390) return;
  const root = page.locator(".sitePage"),
    bar = page.locator(".phoneAction"),
    slab = item("WI-0101"),
    count = requests(),
    made = () =>
      data
        .prepare(
          "SELECT * FROM qa_inspection_requests WHERE work_item_id=? AND state='SUBMITTED'",
        )
        .get(slab.id);
  await page.clock.setFixedTime(clock);
  await projectSession(page, "raju.b", () => code);
  await page.goto("/#/site/desk?project=LVR-A&id=" + slab.id);
  await expect(root.locator("[data-item]")).toContainText("Slab 14 Tower B");
  await button(bar, "More").click();
  await button(page.getByRole("dialog"), "Raise RFI").click();
  await expect(page.locator("h1")).toHaveText("Raise RFI");
  await expect(root.locator("[data-step]")).toContainText("Slab 14 reinforcement");
  await expect(root.locator('[data-drawing="LVR-STR-TB-112"]')).toContainText("Rev C");
  await page.context().setOffline(true);
  await expect(root).toContainText("sends when online");
  for (const name of ["before", "after"]) {
    await root.locator("input[capture]").setInputFiles(picture(name));
    await expect(root.locator("[data-photos]")).toHaveAttribute(
      "data-photos",
      name === "before" ? "1" : "2",
    );
  }
  await root.getByLabel("Remark, if any").fill("Grid D to F is ready");
  await review(page, 390, "offline-form");
  await button(bar, "Send for inspection").click();
  await expect(root.locator(".siteQueue")).toContainText("Waiting to send");
  await review(page, 390, "offline-waiting");
  expect(requests()).toBe(count);
  await page.context().setOffline(false);
  await expect(root.locator(".siteQueue")).toHaveCount(0, { timeout: 30000 });
  expect(requests()).toBe(count + 1);
  await expect(page.locator("h1")).toHaveText("Requests for inspection");
  await page.goto("/#/qa/inspection-requests?project=LVR-A&id=" + made().id);
  await expect(page.locator("h1")).toHaveText(made().reference);
  await expect(root.locator('[data-drawing="LVR-STR-TB-112"]')).toContainText("Rev C");
  await expect(root.locator(".sitePhotos img")).toHaveCount(2);
  await expect(root).toContainText("Grid D to F is ready");
  await review(page, 390, "offline-sent");
  await page.goto("/#/qa/inspection-requests?project=LVR-A");
  await expect(root.locator('[data-rfi="RFI-0144"]')).toContainText("Sunitha K");
});
