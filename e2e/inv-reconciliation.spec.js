import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
const now = "2026-12-18T06:00Z",
  root = ".storesPage",
  remark = "Two bags were wet",
  picture = "seeds/demo/challan.png";
usePersonalServer(undefined, () => Date.parse(now));
// The papers of one server go one way only: the first size of a project sends
// MRC-0001 to its approval, the others read the end of it.
everySize("Material reconciliation", async (page, w) => {
  page.setDefaultTimeout(15000);
  await page.clock.setFixedTime(now);
  await page.unroute("**/api/v1/auth/me").catch(() => {});
  const p = page.locator(root),
    first = w !== 390,
    sheet = page.locator("dialog[open]"),
    shot = (name) =>
      page.screenshot({
        path: "audit-reports/fresh-ui/16-stores/" + name + "-" + w + ".png",
        fullPage: true,
        style: ".frame{position:relative}.frame .bottom{position:absolute}",
      }),
    open = async (who, path) => {
      await projectSession(page, who);
      await page.goto("/#" + path);
      await page.reload();
    },
    press = (name) =>
      page
        .getByRole("button", { name, exact: true })
        .filter({ visible: true })
        .first()
        .click();
  const list = "/inv/reconciliations?project=LVR-A";
  await open("naresh.p", list);
  await expect(p).toContainText("MRC-0001");
  await review(page, w, "", root);
  await shot("reconciliations");
  const id = await page.evaluate(() =>
    fetch("/api/v1/inv/reconciliations/MRC-0001")
      .then((r) => r.json())
      .then((r) => r.data.id),
  );
  const paper = list + "&id=" + id,
    cement = p.locator(".storesRecon > li").first();
  if (first) {
    await press("Create material reconciliation");
    await sheet.getByRole("button", { name: "Chosen items" }).click();
    await sheet.getByLabel("M-sand").check();
    await review(page, w, "", root);
    await shot("reconciliation-new");
    await sheet.getByRole("button", { name: "Create draft" }).click();
    await expect(p.locator("h1")).toContainText("MRC-0002");
    await page.goto("/#" + paper);
    await page.reload();
    await expect(cement).toContainText("Over allowance");
    await expect(cement).toContainText("318.000 t");
    await expect(cement).toContainText(
      "STO-0001: 40.000 t on the way here, not counted",
    );
    await review(page, w, "", root);
    await shot("reconciliation-draft");
    await cement.getByLabel(/^Physical closing/).fill("93.6");
    await cement.locator("input[type=file]").first().setInputFiles(picture);
    await expect(cement).toContainText("Photo added");
    await cement.getByLabel("Remarks").fill(remark);
    await press("Save draft");
    await expect(cement).toContainText("−0.400 t (0.43 %)");
    await expect(
      cement.getByRole("button", { name: "Start a count adjustment" }),
    ).toBeVisible();
    await press("Submit");
    await expect(p).toContainText("Waiting with Harish M, Kiran J");
    await shot("reconciliation-sent");
    // The excess is above one lakh, so the Project Director is asked as well.
    for (const [who, next] of [
      ["kiran.j", "Waiting with Ramesh P"],
      ["ramesh.p", "Waiting with Mahesh R"],
      ["mahesh.r", "Approved on"],
    ]) {
      await open(who, paper);
      await press("Approve");
      const confirm = sheet.getByRole("button", { name: "Approve" });
      if (await confirm.isVisible().catch(() => false)) await confirm.click();
      await expect(p).toContainText(next);
    }
  }
  await open("naresh.p", paper);
  await expect(cement).toContainText(remark);
  await expect(p.locator(".storesProtocol")).toContainText("Mahesh R");
  if (w < 768) {
    await expect(cement).not.toContainText("Book closing");
    await cement.getByRole("button", { name: "Show all" }).click();
  }
  await expect(cement).toContainText("Book closing");
  await review(page, w, "", root);
  await shot("reconciliation");
  await press("Print");
  const print = page.getByRole("dialog", { name: "Print" });
  await expect(print.getByRole("img", { name: "Page 1" })).toBeVisible();
  for (const name of ["Naresh P", "Kiran J", "Ramesh P", "Mahesh R"])
    await expect(print).toContainText(name);
  await expect(print).not.toContainText("DRAFT");
  await shot("reconciliation-print");
  await print.getByRole("button", { name: "Close" }).click();
  // The difference goes on as a count, with its item and its quantity filled.
  if (first) {
    await cement
      .getByRole("button", { name: "Start a count adjustment" })
      .click();
    await expect(sheet.getByLabel("Store")).toBeVisible();
    await sheet.getByLabel("Store").selectOption("Lakeview main store");
    await expect(sheet.getByLabel("Cement OPC 53 grade")).toBeChecked();
    await sheet.getByRole("button", { name: "Start a count" }).click();
    await expect(p.getByLabel(/^Counted/)).toHaveValue("93.6");
  }
  // A Site Engineer reads quantities without a value.
  await open("harish.m", paper);
  await expect(cement).toContainText("318.000 t");
  await expect(p.locator(".storesRecon")).not.toContainText("₹");
  await open("naresh.p", paper);
  await inTelugu(page);
  await page.reload();
  await expect(cement).toContainText(say("te", "Allowed use"));
  await expect(cement).toContainText("66.728 t");
  await review(page, w, "", root);
  await shot("reconciliation-te");
});
