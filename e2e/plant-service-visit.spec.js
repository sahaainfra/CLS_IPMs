import { say } from "../src/shared/words/say.js";
import { expect, test } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
usePersonalServer();
const register = "/#/plant/service-visits";
const root = (page) => page.locator(".visits:visible").last();
async function checkPage(page, w, name) {
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, x) => el.classList.toggle("comfortable", x), comfortable);
    await noOverflow(page);
    await bigEnough(page);
    const clipped = await root(page).evaluate((el) =>
      [...el.querySelectorAll("button,label,h1,h2,.status,dd,select,p")]
        .filter(
          (e) =>
            // The one-line page title: density.spec.js checks its tooltip.
            !e.matches(".pageTitle[title] > h1") &&
            e.checkVisibility() &&
            e.clientWidth > 0 &&
            getComputedStyle(e).overflowX !== "visible" &&
            e.scrollWidth > e.clientWidth + 2,
        )
        .map((e) => e.textContent.slice(0, 40)),
    );
    expect(clipped, name + " " + w + " " + comfortable).toEqual([]);
  }
  if (process.env.VISIT_SHOTS && [360, 1280].includes(w))
    await page.screenshot({
      path: "audit-reports/fresh-ui/SVC-A/" + name + "-" + w + ".png",
    });
}
async function openVisit(page, number) {
  await root(page)
    .locator(".workRow,.visitTable tbody tr")
    .filter({ hasText: number })
    .first()
    .evaluate((el) =>
      (el.matches("tr") ? el.querySelector("button") : el).click(),
    );
  await expect(root(page).locator(".pageHeader h1")).toContainText(number);
}
const decide = async (page, user, visit, name = "Approve") => {
  await projectSession(page, user);
  await page.goto(register + "?id=" + visit + "&project=LVR-A");
  await page.getByRole("button", { name, exact: true }).first().click();
};
everySize("Service engineer visits", async (page, w) => {
  const phone = w < 768;
  await projectSession(page, "anitha.r");
  await page.goto(register + "?project=LVR-A");
  await expect(root(page).locator(".pageHeader h1")).toHaveText(
    "Service engineer visits",
  );
  await expect(root(page)).toContainText("MSV-0001");
  await expect(root(page)).not.toContainText("MSV-0002");
  await checkPage(page, w, "register");
  await openVisit(page, "MSV-0001");
  await expect(root(page)).toContainText("Deccan Pump Service");
  await expect(root(page).locator(".visitPictures img").first()).toBeVisible();
  await checkPage(page, w, "certified");
  await page.goto(register + "?project=LVR-A");
  await openVisit(page, "MSV-0004");
  if (phone) {
    for (const [i, part] of [
      "Call",
      "Arrived",
      "Work and photos",
      "Finished?",
    ].entries()) {
      await page.getByRole("button", { name: part, exact: true }).click();
      await checkPage(page, w, "entry-" + (i + 1));
    }
  } else await checkPage(page, w, "entry");
  // Telugu labels fit as well.
  await page.route("**/api/v1/auth/me", async (r) => {
    const res = await r.fetch(),
      body = await res.json();
    (body.data ?? body).language = "te";
    await r.fulfill({ response: res, json: body });
  });
  await page.reload();
  await expect(root(page)).toContainText(say("te", "Waiting for"));
  await checkPage(page, w, "entry-te");
  await page.goto(register + "?project=LVR-A");
  await expect(root(page).locator(".pageHeader h1")).toHaveText(
    say("te", "Service engineer visits"),
  );
  await checkPage(page, w, "register-te");
  await page.unroute("**/api/v1/auth/me");
});
test("a visit is recorded without network and certified on a phone", async ({
  page,
  context,
}) => {
  test.skip(page.viewportSize().width > 390, "The phone flow");
  test.setTimeout(150000);
  await projectSession(page, "anitha.r");
  await page.goto(register + "?project=LVR-A&tab=new");
  const save = async () => {
    const button = page
      .getByRole("button", { name: "Save", exact: true })
      .locator("visible=true");
    await button.click();
    await expect(button).toBeEnabled();
  };
  await page.locator("[name=machineId]").selectOption({ index: 1 });
  await page.locator("[name=reason]").selectOption("BREAKDOWN");
  await page.locator("[name=faultGroup]").selectOption("ENGINE");
  await page.locator("[name=fault]").fill("Engine stops");
  await page.locator("[name=firmName]").fill("Demo Engine Service");
  await page.locator("[name=urgent]").selectOption("Yes");
  await page.locator("[name=urgentReason]").fill("Pour is waiting");
  await save();
  await expect(root(page).locator(".pageHeader h1")).toContainText("MSV-");
  const visit = new URL(page.url().replace("/#", "")).searchParams.get("id");
  const today = (time) =>
    new Date(Date.now() + 19800000 - 86400000).toISOString().slice(0, 11) +
    time;
  const step = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await step("Arrived");
  await page.locator("[name=arrivedAt]").fill(today("10:00"));
  await page.locator("[name=leftAt]").fill(today("12:00"));
  // The signal goes while the page reads the saved visit again: the form stays.
  const reread = "**/plant/service-visits/" + visit + "*";
  let lost = 0;
  await page.route(reread, (r) =>
    r.request().method() === "GET" ? (lost++, r.abort()) : r.fallback(),
  );
  await save();
  await expect.poll(() => lost).toBeGreaterThan(0);
  // No network at the machine: the work and the photos wait on the phone.
  await context.setOffline(true);
  await page.unroute(reread);
  await step("Work and photos");
  await page.locator("[name=workDone]").fill("Fuel filter changed");
  await save();
  const kinds = ["Before", "After", "Engineer's report"];
  for (const kind of kinds)
    await page
      .locator(".visitPhoto")
      .filter({ has: page.getByText(kind, { exact: true }) })
      .locator("input[type=file]")
      .first()
      .setInputFiles("seeds/demo/service-before.png");
  await step("Finished?");
  await step("Completed");
  await save();
  await expect(page.getByText("Queued for sync")).toHaveCount(5);
  await context.setOffline(false);
  await expect(page.getByText("Queued for sync")).toHaveCount(0, {
    timeout: 30000,
  });
  await step("Work and photos");
  await expect(page.locator(".visitPictures img")).toHaveCount(3);
  // The operator says that the machine works.
  await projectSession(page, "harish.m");
  await page.goto(register + "?id=" + visit + "&project=LVR-A");
  await step("It works");
  await projectSession(page, "anitha.r");
  await page.goto(register + "?id=" + visit + "&project=LVR-A");
  await step("Finished?");
  await step("Submit for certificate");
  await expect(root(page)).toContainText("Waiting for");
  for (const user of ["ganesh.p", "ramesh.p"]) {
    await decide(page, user, visit);
    await expect(
      page.getByRole("button", { name: "Approve", exact: true }),
    ).toHaveCount(0);
  }
  await expect(root(page).locator(".status").first()).toHaveText("Certified");
});
