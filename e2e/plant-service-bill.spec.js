import { say } from "../src/shared/words/say.js";
import { expect, test } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession as session } from "./two-projects-fixture";
// Accounts and the Director sign in with a code as well.
let code = "";
usePersonalServer(undefined, undefined, (message) => {
  code = message.code ?? code;
});
// A code can be asked for once a minute, so each person signs in only once.
const signedIn = new WeakMap();
async function projectSession(page, user) {
  const context = page.context(),
    kept = signedIn.get(context) ?? new Map();
  signedIn.set(context, kept);
  if (kept.has(user)) {
    await page.goto("about:blank");
    await context.clearCookies();
    return context.addCookies(kept.get(user));
  }
  await session(page, user, () => code);
  kept.set(user, await context.cookies());
}
const list = "/#/plant/service-bills",
  visits = "/#/plant/service-visits";
const root = (page) => page.locator(".visits:visible").last();
const title = (page) => root(page).locator(".pageHeader h1");
async function checkPage(page, w, name) {
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, x) => el.classList.toggle("comfortable", x), comfortable);
    await noOverflow(page);
    await bigEnough(page);
    const clipped = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          ".visits :is(button,label,h1,h2,.status,dd,select,p,li)",
        ),
      ]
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
  if (process.env.BILL_SHOTS && [360, 1280].includes(w))
    await page.screenshot({
      path: "audit-reports/fresh-ui/SVC-B/" + name + "-" + w + ".png",
      fullPage: w === 1280,
    });
}
async function open(page, number) {
  await root(page)
    .locator(".workRow,.visitTable tbody tr")
    .filter({ hasText: number })
    .first()
    .evaluate((el) =>
      (el.matches("tr") ? el.querySelector("button") : el).click(),
    );
  await expect(title(page)).toContainText(number);
}
const inTelugu = (page) =>
  page.route("**/api/v1/auth/me", async (r) => {
    const res = await r.fetch(),
      body = await res.json();
    (body.data ?? body).language = "te";
    await r.fulfill({ response: res, json: body });
  });
everySize("Service bills", async (page, w) => {
  await projectSession(page, "ganesh.p");
  await page.goto(list + "?project=LVR-A");
  await expect(title(page)).toHaveText("Service bills");
  await expect(root(page)).toContainText("MSB-0001");
  await expect(root(page)).not.toContainText("MSB-0002");
  await expect(root(page)).toContainText("Lakshmi V");
  await checkPage(page, w, "waiting");
  await open(page, "MSB-0001");
  await expect(root(page)).toContainText("₹35,990.00");
  await expect(root(page).locator("[data-row=APPROVED]")).toContainText(
    "Lakshmi V",
  );
  await expect(root(page).locator(".billFile img")).toBeVisible();
  await checkPage(page, w, "bill");
  await page.goto(list + "?project=LVR-A&tab=new");
  await page.locator("[name=machineId]").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Add machine line" }).click();
  await checkPage(page, w, "new");
  await page.goto(list + "?project=LVR-A&status=unbilled");
  await expect(root(page)).toContainText("MSV-0003");
  await checkPage(page, w, "unbilled");
  await page.goto("/#/plant/home?project=LVR-A");
  await expect(page.locator(".billsPanel")).toContainText("₹1,200.00");
  await page.locator(".billsPanel").scrollIntoViewIfNeeded();
  await checkPage(page, w, "home");
  await page.goto("/#/plant/equipment?project=LVR-A");
  await page
    .locator(".plantRegister .workRow:visible")
    .filter({ hasText: "CP-1" })
    .first()
    .click();
  await page
    .locator(".equipmentTabs")
    .getByRole("button", { name: "Service", exact: true })
    .click();
  await expect(page.locator(".machineCost")).toContainText("₹1,200.00");
  await expect(page.locator(".machineCost")).toContainText("MSB-0001");
  await expect(page.getByText("Service engineer visits ·")).toBeVisible();
  await page.locator(".machineCost").scrollIntoViewIfNeeded();
  await checkPage(page, w, "machine");
});
everySize("A held service bill", async (page, w) => {
  await projectSession(page, "prasad.n");
  await page.goto(list + "?project=NH44-B");
  await open(page, "MSB-0002");
  await expect(root(page).locator(".billState")).toContainText(
    "Work not certified",
  );
  await checkPage(page, w, "held");
  await inTelugu(page);
  await page.reload();
  await expect(root(page)).toContainText(say("te", "Work not certified"));
  await checkPage(page, w, "held-te");
  await page.goto(list + "?project=NH44-B");
  await expect(title(page)).toHaveText(say("te", "Service bills"));
  await checkPage(page, w, "waiting-te");
  await page.unroute("**/api/v1/auth/me");
});
test("the pump bill is entered, held, certified and approved on a phone", async ({
  page,
}) => {
  test.skip(page.viewportSize().width > 390, "The phone flow");
  test.setTimeout(150000);
  const project = "LVR-A",
    id = crypto.randomUUID();
  await projectSession(page, "anitha.r");
  await page.goto(visits + "?project=" + project);
  await expect(title(page)).toBeVisible();
  // The visit of the pump, sent for its certificate.
  await page.evaluate(
    async ({ id, projectId }) => {
      const send = async (path, body, method = "POST") => {
        const r = await fetch("/api/v1/plant/service-visits" + path, {
          method,
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": "pump-bill-" + Math.random(),
          },
          body: JSON.stringify(body),
        });
        if (!r.ok) throw Error(path + " " + (await r.text()));
      };
      const at = (h) => new Date(Date.now() - h * 3600000).toISOString();
      await send("", {
        id,
        projectId,
        machineId: "CLS:LVR-A:machine:CP-1",
        reason: "BREAKDOWN",
        faultGroup: "HYDRAULIC",
        fault: "Hydraulic leak",
        firmName: "Deccan Pump Service",
        urgent: true,
        urgentReason: "Pour is waiting",
        arrivedAt: at(30),
        leftAt: at(28),
        workDone: "Fuel filter changed",
        result: "COMPLETED",
      });
      await send("/" + id + "/call/submit", { projectId });
    },
    { id, projectId: project },
  );
  await page.goto(visits + "?id=" + id + "&project=" + project);
  await page
    .getByRole("button", { name: "Work and photos", exact: true })
    .click();
  for (const [i, kind] of ["Before", "After", "Engineer's report"].entries()) {
    await page
      .locator(".visitPhoto")
      .filter({ has: page.getByText(kind, { exact: true }) })
      .locator("input[type=file]")
      .first()
      .setInputFiles("seeds/demo/service-before.png");
    await expect(page.locator(".visitPictures img")).toHaveCount(i + 1);
  }
  const visible = (name) =>
    page.getByRole("button", { name, exact: true }).locator("visible=true");
  const approve = async (user, link, name = "Approve") => {
    await projectSession(page, user);
    await page.goto(link);
    await visible(name).first().click();
    await expect(visible(name)).toHaveCount(0);
    // The page reads the record again before the next person signs in.
    await page.waitForLoadState("networkidle");
  };
  const visit = visits + "?id=" + id + "&project=" + project;
  await approve("ramesh.p", visit);
  // The invoice comes before the work is certified.
  await projectSession(page, "ganesh.p");
  await page.goto(visit);
  await visible("Add invoice").click();
  await expect(page.locator("[name=visitId]")).toHaveValue(id);
  await page
    .locator(".billEntry input[type=file]")
    .first()
    .setInputFiles("seeds/demo/service-invoice-1.png");
  await expect(page.locator(".billPreview")).toBeVisible();
  const day = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  await expect(page.locator("[name=firmName]")).toHaveValue(
    "Deccan Pump Service",
  );
  for (const [name, value] of Object.entries({
    invoiceNo: "DPS/2299",
    invoiceDate: day,
    receivedOn: day,
    taxable: "3000",
    cgst: "270",
    sgst: "270",
    total: "3540",
    labour: "2000",
    parts: "900",
  }))
    await page.locator("[name=" + name + "]").fill(value);
  await expect(root(page)).toContainText("Still to split ₹100.00");
  await page.locator("[name=parts]").fill("1000");
  await visible("Save").click();
  await expect(title(page)).toContainText("MSB-");
  await expect(root(page).locator(".billState")).toContainText(
    "Work not certified",
  );
  await expect(visible("Submit for approval")).toHaveCount(0);
  const bill = page.url().slice(page.url().indexOf("/#"));
  await approve("harish.m", visit, "It works");
  await projectSession(page, "anitha.r");
  await page.goto(visit);
  await page.getByRole("button", { name: "Finished?", exact: true }).click();
  await visible("Submit for certificate").click();
  await expect(visible("Submit for certificate")).toHaveCount(0);
  for (const user of ["ganesh.p", "ramesh.p"]) await approve(user, visit);
  await projectSession(page, "ganesh.p");
  await page.goto(bill);
  await visible("Submit for approval").click();
  await expect(root(page).locator(".billState")).toContainText(
    "With the approvers",
  );
  // The card of the approver: paper, machine, result, spend and budget.
  await projectSession(page, "ramesh.p");
  await page.goto(bill);
  await expect(root(page).locator(".billFile img")).toBeVisible();
  for (const word of [
    "Concrete pump CP-1",
    "Completed",
    "Came again",
    "Paid on this machine this year",
    "No budget line",
  ])
    await expect(root(page)).toContainText(word);
  await expect(visible("Approve").first()).toBeVisible();
  await checkPage(page, 360, "approve");
  // Send back and Reject are under More, and both ask for the reason.
  await page
    .locator(".phoneAction:visible")
    .getByRole("button", { name: "More" })
    .click();
  await expect(visible("Send back").first()).toBeVisible();
  await visible("Reject").first().click();
  await expect(page.locator("dialog[open] textarea")).toBeVisible();
  await visible("Cancel").first().click();
  for (const user of ["ramesh.p", "lakshmi.v", "mahesh.r"])
    await approve(user, bill);
  await expect(root(page).locator(".billState")).toContainText("Approved");
  await expect(root(page).locator("[data-row=ACCOUNTS]")).toContainText("Done");
  await projectSession(page, "lakshmi.v");
  await page.goto(bill);
  await page.getByText("Mark as paid outside the ERP").click();
  await page.locator("[name=paidOn]").fill(day);
  await page.locator("[name=reference]").fill("UTR 100");
  await page
    .locator("details.panel")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(root(page).locator("[data-row=PAID]")).toContainText("Done");
});
