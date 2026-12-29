import { test, expect } from "@playwright/test";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code;
test.use({
  actionTimeout: 25000,
  screenshot: "only-on-failure",
  timezoneId: "Asia/Kolkata",
  permissions: ["geolocation"],
  geolocation: { latitude: 17.4, longitude: 78.48 },
});
usePersonalServer(
  (d) => {
    seedMaterial(d);
    expect(seedMaterial(d)).toBe(0);
  },
  () => clock,
  (m) => {
    code = m.code;
  },
);
// The measures of Design D that a new page can break.
export async function designD(page) {
  await page.evaluate(() => document.fonts.ready);
  const faults = await page.evaluate(() => {
    const found = [],
      shown = (e) => e.getClientRects().length > 0,
      box = (e) => e.getBoundingClientRect(),
      middle = (e) => box(e).top + box(e).height / 2;
    for (const logo of [...document.querySelectorAll(".deskGlyph")].filter(
      shown,
    ))
      if (box(logo).width > 32.5 || box(logo).height > 32.5)
        found.push("logo " + box(logo).width);
    for (const bar of [
      ...document.querySelectorAll(".notePage .deskToggle"),
    ].filter(shown))
      for (const part of bar.children)
        if (Math.abs(middle(part) - middle(bar)) > 2)
          found.push("section bar " + bar.textContent);
    for (const cell of [...document.querySelectorAll(".notePage .num")].filter(
      shown,
    ))
      if (!["right", "end"].includes(getComputedStyle(cell).textAlign))
        found.push("figure " + cell.textContent);
    return found;
  });
  expect(faults).toEqual([]);
}
const disputed = "/#/ctr/debit-notes/SDN-0003?project=LVR-A",
  reason = "Shared fault: slump 60 mm on the ticket";
everySize(
  "Debit notes to subcontractors",
  async (page, w) => {
    const root = page.locator(".notePage"),
      dialog = page.getByRole("dialog"),
      button = (name, place = root) =>
        place.getByRole("button", { name, exact: true }),
      tab = (name) => button(name).click();
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        // The bar of the decision follows the page. Read every text beside it.
        const still = await page.addStyleTag({
          content: ".notePage>.phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-074/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
    }
    await projectSession(page, "ramesh.p", () => code);
    await page.goto("/#/ctr/debit-notes?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Debit notes");
    const rows = root.locator(".noteTable tbody tr");
    // On a phone the notes of the bills before stay below the disputed one.
    if (w !== 390) {
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).toContainText("₹18,600.00");
      await expect(rows.first()).toContainText("Disputed");
      await expect(rows.nth(1)).toContainText("On SRA-0001");
    }
    await review("list", false);
    // On a phone the note that was entered at 360 px waits here as well.
    const mine = w === 390 ? 2 : 1;
    await tab("Waiting with me " + mine);
    await expect(rows).toHaveCount(mine);
    await tab("On bill 1");
    await expect(rows).toContainText("SDN-0002");
    await tab("All");
    await button("Review dispute").click();
    await expect(root).toContainText("“Concrete came stiff from your plant”");
    await expect(root).toContainText("LAB-SKL");
    await expect(root).toContainText("After approval");
    await expect(root).toContainText("Ramesh P");
    await review("disputed", false);
    await tab("Evidence");
    await expect(root).toContainText("NCR-LVR-014");
    await expect(root).toContainText("60 mm");
    await expect(root.locator(".notePhotos img")).toHaveCount(1);
    await review("evidence");
    await tab("Approvals");
    await expect(root.locator(".protocol")).toContainText("Ramesh P");
    await review("approvals");
    await button("Review dispute").click();
    await expect(button("Uphold")).toBeFocused();
    await button("More").click();
    await expect(button("Cancel the note", dialog)).toBeVisible();
    await expect(button("Send back", dialog)).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await button("Reduce").click();
    await dialog.getByLabel("New amount ₹").fill("9300");
    await expect(dialog).toContainText("₹9,300.00");
    await dialog.getByLabel("Reason").fill(reason);
    await review("reduce", false);
    if (w === 360) {
      await button("Close", dialog).first().click();
      await entry(page, w, { root, button, review });
      return;
    }
    await button("Reduce", dialog).click();
    await expect(dialog).toHaveCount(0);
    for (const again of [false, true]) {
      if (again) await page.reload();
      await expect(root.locator(".noteBand")).toContainText("Approved");
      await expect(root).toContainText(reason);
      await expect(root).toContainText("₹18,600.00 → ₹9,300.00");
      await expect(root).toContainText("The next bill");
    }
    await expect(button("Uphold")).toHaveCount(0);
    await review("reduced");
    // Offered to the next bill of Bhavani, at the reduced amount.
    await projectSession(page, "pavan.r", () => code);
    const read = async (path, body) => {
      const res = body
        ? await page.request.post("/api/v1/" + path, {
            headers: { "Idempotency-Key": crypto.randomUUID() },
            data: body,
          })
        : await page.request.get("/api/v1/" + path);
      expect(res.ok(), path).toBeTruthy();
      return (await res.json()).data;
    };
    const bill = await read("ctr/sub-bills/SRA-0001");
    expect(
      bill.figures.rows
        .filter((x) => x.code === "DEBIT")
        .map((x) => [x.source, x.amount]),
    ).toEqual([["SDN-0002", 450000]]);
    const note = await read("ctr/debit-notes/SDN-0003");
    expect([note.status, note.amount, note.asked]).toEqual([
      "Approved",
      930000,
      1860000,
    ]);
    // The note of a project where this person does not work.
    const denied = await page.request.get("/api/v1/ctr/debit-notes/SDN-0001");
    expect([403, 404]).toContain(denied.status());
    expect(await denied.text()).not.toContain("Krishna");
  },
  300000,
);
// A Site Engineer makes a note at the work, sends it, and the representative
// answers on the same phone.
async function entry(page, w, { root, button, review }) {
  await projectSession(page, "kiran.j", () => code);
  await page.goto("/#/ctr/debit-notes/new?project=LVR-A");
  await root.getByLabel("Work order").selectOption({ index: 1 });
  await button("Our labour").click();
  await root.getByLabel("Gang").fill("Helpers");
  await root.getByLabel("People", { exact: true }).fill("4");
  await root.getByLabel("Days", { exact: true }).fill("1.5");
  await root.getByLabel("Rate per person per day ₹").fill("750");
  await root.getByLabel("What happened").fill("Cleared shuttering waste");
  await expect(root.locator(".noteTotal")).toContainText("₹4,500.00");
  await review("new");
  await button("Send to the subcontractor").click();
  await expect(root).toContainText("Code sent to Srinivas B");
  await review("answer");
  await root.getByLabel("Code from the SMS").fill(code);
  await button("Acknowledge").click();
  await expect(root.locator(".noteBand")).toContainText("Acknowledged");
  await expect(root).toContainText("Ramesh P");
  await button("Print").click();
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Download" }),
  ).toBeEnabled();
}
