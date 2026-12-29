import { test, expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { designD } from "./design-measures";
import { inTelugu } from "./fin-review";
const clock = Date.parse("2026-12-18T06:30:00Z"),
  picture = "seeds/demo/challan.png",
  // Each width gives its own pieces out: 360 and 390 share one server.
  column = { 360: "C01", 390: "C02", 768: "C01", 1280: "C01" };
let code,
  now = clock;
test.use({
  actionTimeout: 25000,
  screenshot: "only-on-failure",
  timezoneId: "Asia/Kolkata",
});
usePersonalServer(
  () => {},
  () => now,
  (m) => {
    code = m.code ?? code;
  },
);
// Both densities at one width, then one picture.
const reviewer = (page, w) =>
  async function review(name, full = true) {
    for (const large of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
      await noOverflow(page);
      await bigEnough(page);
      const still = await page.addStyleTag({
        content: ".phoneAction,.enggActs{position:static!important}",
      });
      await noCutText(page);
      await still.evaluate((e) => e.remove());
      await designD(page);
    }
    await page.screenshot({
      path: "audit-reports/fresh-ui/ERP-389/" + name + "-" + w + ".png",
      ...(full && {
        fullPage: true,
        style: "nav[aria-label=Main]{position:static!important}",
      }),
    });
  };
async function open(page, who, path) {
  now += 300000;
  await projectSession(page, who, () => code);
  await page.goto("/#" + path);
  await expect(page.locator(".shutPage")).toBeVisible();
}
const press = (page, name) =>
  page
    .getByRole("button", { name, exact: true })
    .filter({ visible: true })
    .first()
    .click();
everySize(
  "The register of shuttering",
  async (page, w) => {
    const root = page.locator(".shutPage"),
      dialog = page.getByRole("dialog"),
      review = reviewer(page, w),
      at = async (path, title) => {
        await page.goto("/#" + path);
        await expect(page.locator("h1")).toHaveText(title);
      };
    await page.clock.setFixedTime(clock);
    await open(page, "naresh.p", "/shut/home?project=LVR-A");
    // Own and rented stand apart, and the idle props are named with the days.
    await expect(page.locator("h1")).toHaveText("Shuttering");
    await expect(root.locator('[data-owner="OWN"]')).toContainText("4,200 nos");
    await expect(root.locator('[data-owner="RENTED"]')).toContainText(
      "1,640 nos",
    );
    await expect(root.locator(".shutIdle")).toContainText("140 nos");
    await expect(root.locator(".shutIdle")).toContainText("12 days");
    await review("home");
    // The idle state opens the register there.
    await root
      .locator('[data-owner="RENTED"] .shutState', { hasText: "Ready, idle" })
      .click();
    await expect(page.locator("h1")).toHaveText("Shuttering register");
    await expect(root.locator(".shutTotals")).toContainText("140 nos");
    await expect(root.locator('[data-owner="OWN"]')).toHaveCount(0);
    await root.getByLabel("Own or rented").selectOption("");
    await root.getByLabel("Condition").selectOption("");
    await expect(root.locator('.enggCard[data-owner="OWN"]')).toBeVisible();
    await expect(root.locator(".shutTotals")).toContainText("4,200 nos");
    await review("stock");
    // An earlier day: before the hire of 1 Oct nothing was there.
    await root.getByLabel("At the end of").fill("2026-09-30");
    await expect(root).toContainText("Nothing here");
    await at("/shut/stock?project=LVR-A&tab=items", "Shuttering register");
    await expect(root).toContainText("Shuttering plate 600 × 1200");
    await expect(root).toContainText("Kurnool Equipment Hire");
    await review("items");
    await root.getByText("Cup-lock vertical 3 m, hired").click();
    await expect(page.locator("h1")).toHaveText("Cup-lock vertical 3 m, hired");
    await expect(root).toContainText("600 nos");
    await expect(root).toContainText("Per day");
    await review("item-rented");
    await at("/shut/stock?project=LVR-A&tab=items", "Shuttering register");
    await root.getByText("Shuttering plate 600 × 1200").click();
    await expect(page.locator("h1")).toHaveText("Shuttering plate 600 × 1200");
    await expect(root).toContainText("2,400 nos");
    await review("item-own");
    await at("/shut/stock?project=LVR-A&tab=areas", "Shuttering register");
    await expect(root).toContainText("Slab 14");
    await expect(root).toContainText("Current revision");
    await review("areas");
    await root.getByText("S14 · Slab 14").click();
    await expect(dialog).toContainText("A.03");
    await review("area", false);
    await dialog.getByRole("button", { name: "Close" }).first().click();
    await at("/shut/moves?project=LVR-A", "Shuttering movements");
    await expect(root).toContainText("SHM-0009");
    await review("moves");
    await root.getByText("SHM-0009").first().click();
    await expect(page.locator("h1")).toHaveText("SHM-0009");
    await expect(root).toContainText("Damaged beyond repair");
    await expect(root.locator(".shutPhotos img").first()).toBeVisible();
    await review("move-loss");
    await at("/shut/sets?project=LVR-A", "Formwork sets");
    await expect(root).toContainText("SHT-SLAB-A");
    await review("sets");
    await root.getByText("Slab shuttering set A").click();
    await expect(root).toContainText("Pieces of the set");
    await expect(root).toContainText("Full sets we have");
    await review("set");
    // The other project is refused, and shows nothing.
    const denied = await page.request.get("/api/v1/shut/home?projectId=NH44-B");
    expect(denied.status()).toBe(403);
    expect(await denied.text()).not.toContain("NH-44 shuttering yard");
    // The same pages in Telugu.
    await inTelugu(page);
    await page.goto("/#/shut/home?project=LVR-A");
    await page.reload();
    await expect(page.locator("h1")).toHaveText(say("te", "Shuttering"));
    await expect(root.locator(".shutIdle")).toContainText(
      say("te", "Idle rented pieces"),
    );
    await review("home-te");
    await page.goto("/#/shut/moves?project=LVR-A&q=new");
    await expect(page.locator("h1")).toHaveText(say("te", "New movement"));
    await review("new-te");
    // The next width starts in English again.
    await page.unroute("**/api/v1/auth/me");
  },
  240000,
);
everySize(
  "Shuttering goes to a pour area, and a damage waits for its approval",
  async (page, w) => {
    const root = page.locator(".shutPage"),
      dialog = page.getByRole("dialog"),
      review = reviewer(page, w);
    await page.clock.setFixedTime(clock);
    await open(page, "naresh.p", "/shut/moves?project=LVR-A");
    await press(page, "New movement");
    await expect(page.locator("h1")).toHaveText("New movement");
    // Full pieces only, and no more than lie there.
    await root.getByLabel("To", { exact: true }).selectOption({
      label: "Tower B, level 12",
    });
    await root
      .getByLabel("Component")
      .selectOption({ label: column[w] + " · Column " + column[w] });
    const plates = root.getByLabel("Shuttering plate 600 × 1200, Quantity");
    await plates.first().fill("16");
    await review("new-issue");
    await press(page, "Post movement");
    await expect(page.locator("h1")).toHaveText(/^SHM-00/);
    await expect(root).toContainText("Posted");
    await expect(root).toContainText("16 nos");
    await review("move-issue");
    // Two plates are beyond repair. Nothing is posted without the photo.
    await page.goto("/#/shut/moves?project=LVR-A&q=new~LOSS");
    await expect(root.getByLabel("Kind")).toHaveValue("LOSS");
    await root
      .getByLabel("Shuttering plate 600 × 1200, Quantity")
      .first()
      .fill("2");
    await root.getByLabel("Who answers for it").selectOption({ index: 1 });
    await root.getByLabel("What happened").fill("Bent under the slab beam");
    await root
      .locator(".storesPhotos > div", { hasText: "Photo of the damage" })
      .locator("input")
      .setInputFiles(picture);
    await expect(root.getByText("Photo added")).toBeVisible();
    await review("new-loss");
    await press(page, "Send for approval");
    await expect(page.locator("h1")).toHaveText(/^SHM-00/);
    await expect(root).toContainText("Waiting with Ramesh P");
    const url = page.url(),
      reference = await page.locator("h1").innerText();
    await review("move-waiting");
    await open(page, "ramesh.p", new URL(url).hash.slice(1));
    await expect(page.locator("h1")).toHaveText(reference);
    await root.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(root).not.toContainText("Waiting with Ramesh P");
    // The two switches, with the reason of a change.
    await page.goto("/#/shut/settings?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Shuttering settings");
    await expect(root.locator("[data-option]")).toHaveCount(2);
    await review("settings");
    // A new item, checked by the form before it is sent.
    await page.goto("/#/shut/stock?project=LVR-A&tab=items");
    await press(page, "Add item");
    await expect(dialog).toBeVisible();
    await review("item-form", false);
  },
  240000,
);
