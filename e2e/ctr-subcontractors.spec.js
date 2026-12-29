import { expect, test } from "@playwright/test";
import { everySize, bigEnough, noOverflow } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
let code;
const sessions = {};
test.use({ actionTimeout: 15000 });
usePersonalServer(
  undefined,
  () => Date.parse("2026-12-18T06:30:00Z"),
  (m) => (code = m.code),
);
everySize("Subcontractor registration", async (page, w) => {
  const list = "/#/ctr/subcontractors",
    lake = "?project=LVR-A",
    main = page.locator(".scrPage");
  const btn = (name) => main.getByRole("button", { name, exact: true });
  const open = async (path) => {
    await page.goto(path);
    await expect(main).toBeVisible();
  };
  const as = async (user, path) => {
    await page.goto("about:blank");
    await page.context().clearCookies();
    if (sessions[user]) await page.context().addCookies(sessions[user]);
    else {
      await projectSession(page, user, () => code);
      sessions[user] = await page.context().cookies();
    }
    await open(path);
  };
  const review = async (name) => {
    for (const value of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((el, v) => el.classList.toggle("comfortable", v), value);
      await noOverflow(page);
      await bigEnough(page);
    }
    if (w === 360 || w === 1280)
      await page.screenshot({
        path:
          "audit-reports/fresh-ui/17-subcontracts/" + name + "-" + w + ".png",
        fullPage: w === 1280,
      });
  };
  await as("sunil.t", list + lake);
  await expect(main).toContainText("Bhavani Constructions");
  await review("sub-register");
  await open("/#/ctr/subcontractor-changes" + lake);
  // The change that came from the partner master is approved. None waits.
  await expect(main).toContainText("SCR-0006");
  await btn("Waiting").click();
  await expect(main).toContainText("No matching registrations");
  await open(list + "/new" + lake);
  await expect(main).toContainText("Legal name");
  await review("sub-entry");
  if (w === 390) {
    const fill = (name, v) => main.getByLabel(name, { exact: true }).fill(v);
    const next = () => btn("Next").click();
    await fill("Legal name *", "Demo Electrical Works");
    await btn("Individual (proprietor)").click();
    await fill("Registered address *", "Site 3");
    await fill("State *", "Telangana");
    await fill("PIN *", "500072");
    await next();
    for (const [n, value] of ["P Sai", "K Rao"].entries()) {
      await main.getByLabel("Name *", { exact: true }).nth(n).fill(value);
      await main
        .getByLabel("Mobile *", { exact: true })
        .nth(n)
        .fill("000000014" + n);
    }
    await next();
    await fill("PAN *", "DEMOF0007A");
    await expect(main.getByRole("alert")).toContainText(
      "Bhavani Constructions",
    );
    await fill("PAN *", "DEMOP9123A");
    await fill("Name on PAN *", "P Sai");
    await btn("Not registered").click();
    await expect(main.getByRole("alert")).toHaveCount(0);
    const proof = async (text) => {
      const row = main.locator(".scrProof").filter({ hasText: text });
      await row
        .locator("input[type=file]")
        .last()
        .setInputFiles({
          name: "document.png",
          mimeType: "image/png",
          buffer: await page.screenshot(),
        });
      await expect(row).toContainText("Attached");
    };
    await proof("PAN card");
    await next();
    await fill("Account name *", "P Sai");
    await fill("Account number *", "000099334400");
    await fill("IFSC *", "DEMO0000012");
    await fill("Bank *", "Demo Bank");
    await fill("Branch *", "Lakeview");
    await proof("Cancelled cheque");
    await next();
    await fill("Licence valid to", "2027-12-31");
    await fill("Policy valid to", "2027-12-31");
    await proof("Insurance policy");
    await next();
    await btn("Electrical").click();
    await next();
    await next();
    await btn("B").click();
    await btn("Electrical").click();
    await btn("Submit for approval").click();
    await expect(main.getByRole("alert")).toContainText(
      "Labour licence missing",
    );
    await proof("Labour licence");
    await next();
    await next();
    await next();
    await btn("Submit for approval").click();
    await expect(main.locator(".scrSummary")).toContainText(
      "Waiting for approval",
      { timeout: 20000 },
    );
  }
  await as("lakshmi.v", list + "?project=NH44-B");
  await main.locator(".scrRow").filter({ hasText: "Krishna Piling" }).click();
  await expect(main.locator(".scrDanger")).toContainText("Padma L");
  await review("sub-hold");
  await open(list + lake);
  await main.locator(".scrRow").filter({ hasText: "SCR-0005" }).click();
  await expect(main).toContainText("Sri Sai Electricals");
  await expect(main).toContainText("TDS 2 %");
  await expect(main.locator(".protocol")).toContainText("Gopal R");
  await review("sub-approval");
  if (w === 390) {
    await btn("Approve").first().click();
    await expect(main).toContainText("CS-0023 · Ready to send");
  }
  await btn("Details").click();
  await expect(main).toContainText("₹4,800.00");
  await review("sub-record");
  await btn("Documents").click();
  await expect(main).toContainText("31 Aug 2027");
});
