import { execFileSync } from "node:child_process";
import sharp from "sharp";
import { test, expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { liftPermit } from "../tests/helpers/liftPermit.js";
import { operations, formKind } from "../src/shared/plantPages";
usePersonalServer();
async function checkPage(page, w, key, group) {
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, x) => el.classList.toggle("comfortable", x), comfortable);
    await noOverflow(page);
    await bigEnough(page);
    const clipped = await page
      .locator(".plantRegister:visible,.plantHome:visible")
      .last()
      .evaluate((root) =>
        [
          ...root.querySelectorAll(
            "button,summary,label,h1,h2,.status,.facts dd,select",
          ),
        ]
          .filter(
            (el) =>
              // The one-line page title: density.spec.js checks its tooltip.
              !el.matches(".pageTitle[title] > h1") &&
              el.checkVisibility() &&
              el.clientWidth > 0 &&
              ((getComputedStyle(el).overflowX !== "visible" &&
                el.scrollWidth > el.clientWidth + 2) ||
                (getComputedStyle(el).overflowY !== "visible" &&
                  el.scrollHeight > el.clientHeight + 2)),
          )
          .map((el) => el.textContent.slice(0, 40)),
      );
    expect(clipped, key + " " + w + " XL=" + comfortable).toEqual([]);
  }
  if (process.env.MODULE_SHOTS && [360, 390, 1280].includes(w))
    await page.screenshot({
      path: "audit-reports/fresh-ui/17-plant/" + key + "-" + w + ".png",
    });
  if (
    (process.env.PLANT_SHOTS ||
      (process.env.RENT_SHOTS && ["084", "085"].includes(group)) ||
      (process.env.METER_SHOTS && ["081", "082", "083"].includes(group))) &&
    group
  )
    await page.screenshot({
      path: "audit-reports/fresh-ui/" + group + "/" + key + "-" + w + ".png",
    });
}
everySize("Machinery operations", async (page, w) => {
  await projectSession(page, "ganesh.p");
  await page.goto("/#/plant/home?project=LVR-A");
  await expect(page.getByRole("button", { name: "Log a shift" })).toBeVisible();
  await expect(page.locator(".plantHome .workRow")).toHaveCount(3);
  await checkPage(page, w, "shift-action", "075");
  await page
    .getByRole("button", { name: "Log a shift" })
    .click({ timeout: 10000 });
  await expect(page.locator("h1")).toHaveText("Daily Equipment Log");
  const root = page.locator(".plantRegister:visible").last();
  for (const [i, o] of [
    { key: "dashboard", label: "Plant Dashboard", path: "/plant/dashboard" },
    ...operations,
  ].entries()) {
    await page.goto("/#" + o.path + "?project=LVR-A");
    await expect(root.locator("h1")).toHaveText(o.label);
    const form = formKind(o.key);
    await expect(
      root
        .locator(
          form ? "form select" : o.key === "gantt" ? "tbody tr" : ".workRow",
        )
        .first(),
    ).toBeVisible();
    await checkPage(
      page,
      w,
      o.key.replace("/", "-"),
      "07" + (5 + Math.floor(i / 6)),
    );
    if (["fuel-dip", "fuel-issue"].includes(o.key))
      await checkPage(page, w, o.key, "082");
    if (["fuel-reports", "utilisation"].includes(o.key) && w === 1280) {
      for (const [name, ext] of [
        ["Excel", ".xlsx"],
        ["PDF", ".pdf"],
      ]) {
        const [file] = await Promise.all([
          page.waitForEvent("download", { timeout: 15000 }),
          root.getByRole("button", { name, exact: true }).click(),
        ]);
        expect(file.suggestedFilename()).toContain(ext);
        expect(await file.failure()).toBeNull();
      }
    }
    if (["log-verification", "fuel-anomalies", "allocations"].includes(o.key)) {
      await root.locator(".workRow").first().click();
      await expect(root.locator(".detail")).toBeVisible();
      await checkPage(page, w, o.key + "-detail");
    }
  }
  if (w === 360 || w === 1280) {
    await page.goto("/#/plant/log-entry?project=LVR-A");
    await root.locator("[name=machineId]").selectOption({ index: 4 });
    await root.locator("[name=day]").fill("2026-12-28");
    await root.locator("[name=shift]").selectOption("Night");
    for (const [name, value] of Object.entries({
      opening: "322",
      closing: "327",
      available: "8",
      note: "Night test",
    }))
      await root.locator("[name=" + name + "]").fill(value);
    await root
      .locator(".plantPhotos input")
      .first()
      .setInputFiles("seeds/demo/meter-4612.png");
    await expect(root.getByText("Photo ready")).toBeVisible();
    await root.getByRole("button", { name: "Save draft", exact: true }).click();
    await expect(root.getByText(/LOG-.*DRAFT/).first()).toBeVisible();
    await root
      .getByRole("button", { name: "Submit shift to foreman", exact: true })
      .click();
    await expect(root.locator(".detail")).toContainText("Night test");
    await expect(root.locator(".detail")).toContainText("SUBMITTED");
    if (w === 360) {
      await page.goto("/#/plant/requisitions/new?project=LVR-A");
      await root.locator("[name=note]").fill("Offline hoist");
      await root.locator("[name=day]").fill("2027-06-02");
      await root.locator("[name=through]").fill("2027-06-05");
      await page.context().setOffline(true);
      await root
        .getByRole("button", { name: "Save draft", exact: true })
        .click();
      await expect(root.getByText(/Queued as draft/)).toBeVisible();
      await page.context().setOffline(false);
      await expect(
        root.getByRole("button", { name: /Offline hoist/ }),
      ).toBeVisible();
    }
  }
});

import { fleetPages } from "../src/shared/fleet";
everySize("Machinery fleet and Equipment 360", async (page, w) => {
  await projectSession(page, "ganesh.p");
  const root = page.locator(".plantRegister:visible").last();
  for (const [i, p] of [
    { key: "maintenance", label: "Maintenance Dashboard" },
    ...fleetPages,
  ].entries()) {
    await page.goto("/#/plant/" + p.key + "?project=LVR-A");
    await expect(root.locator("h1")).toHaveText(p.label);
    await expect(
      root.locator(p.key === "capacity" ? "tbody tr" : ".workRow").first(),
    ).toBeVisible();
    await checkPage(page, w, p.key, i < 6 ? "078" : "079");
    if (p.series && p.key !== "hire-bill") {
      await root.getByRole("button", { name: "New", exact: true }).click();
      await expect(root.locator("[name=machineId]")).toBeVisible();
      await checkPage(page, w, p.key + "-entry", i < 6 ? "078" : "079");
      if (["owning-cost", "hire-agreements"].includes(p.key))
        await checkPage(page, w, p.key + "-entry", "083");
      if (p.key === "pm-schedule" && w === 1280) {
        await root.locator("[name=machineId]").selectOption({ index: 1 });
        await root.locator("[name=note]").fill("Check belts");
        await root.getByRole("button", { name: "Save draft" }).click();
        await expect(root.locator(".detail")).toContainText("Check belts");
        await root
          .locator(".detail")
          .getByRole("button", { name: "Submit" })
          .click();
        await expect(root.locator(".detail")).toContainText(
          /SUBMITTED|Submitted/,
        );
      }
    } else if (w === 1280 && p.key === "capacity") {
      for (const name of ["Excel", "PDF"]) {
        const [file] = await Promise.all([
          page.waitForEvent("download", { timeout: 15000 }),
          root.getByRole("button", { name, exact: true }).click(),
        ]);
        expect(await file.failure()).toBeNull();
      }
    }
  }
  await page.goto("/#/plant/equipment?project=LVR-A");
  await root.locator(".workRow").filter({ hasText: "TC-2" }).click();
  await expect(root.locator("h1")).toHaveText("Equipment 360");
  await expect(root.locator(".equipmentTabs button")).toHaveCount(8);
  for (const [key, name] of Object.entries({
    details: "Details",
    documents: "Papers",
    deployment: "Deployment",
    logs: "Shift logs",
    diesel: "Diesel",
    maintenance: "Service",
    cost: "Cost and rate",
    history: "History",
  })) {
    const button = root
      .locator(".equipmentTabs")
      .getByRole("button", { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(root.locator(".detail").first()).toBeVisible();
    if (key === "details") await expect(root.locator("dd")).toHaveCount(25);
    if (key === "documents") {
      const response = await page.request.get(
        await root.locator("a[download]").first().getAttribute("href"),
      );
      expect(response.status()).toBe(200);
      expect((await response.body()).toString("ascii", 0, 5)).toBe("%PDF-");
    }
    await checkPage(page, w, "tc2-" + key, "080");
  }
  if (w === 390 || w === 1280) {
    const tag = await root
      .locator("header.panel svg:not(.machineBadge svg)")
      .evaluate((el) => new XMLSerializer().serializeToString(el));
    const png = await sharp(Buffer.from(tag), { density: 360 })
      .png()
      .toBuffer();
    await page
      .locator(".capture:visible,.scanShortcut:visible")
      .click({ timeout: 8000 });
    if (w === 390) {
      await expect(root.locator("[name=validTo]")).toBeVisible();
      await page.locator(".capture:visible,.scanShortcut:visible").click();
    }
    const sheet = page.getByRole("dialog");
    await sheet.getByText("Scan code", { exact: true }).click();
    await sheet.locator("input[type=file]").setInputFiles({
      name: "equipment.png",
      mimeType: "image/png",
      buffer: png,
    });
    await expect(sheet).toHaveCount(0);
    await expect(root.locator(".equipmentTabs [aria-pressed=true]")).toHaveText(
      "Details",
    );
    await expect(root.locator("header.panel")).toContainText("TC-2");
  }
  await projectSession(page, "srinu.m");
  await page.goto("/#/plant/equipment?project=NH44-B");
  await root.locator(".workRow").filter({ hasText: "TP-08" }).click();
  await expect(root.getByRole("alert")).toContainText("Fitness ends 20 Dec");
  await checkPage(page, w, "tp08-expiry", "080");
  await root.getByRole("button", { name: "Add or renew" }).click();
  await root.getByRole("button", { name: "Renew", exact: true }).click();
  await expect(root.locator("[name=validTo]")).toBeVisible();
  await checkPage(page, w, "tp08-renew", "080");
  if (w === 360) {
    await root.locator("[name=validTo]").fill("2027-12-20");
    await root.locator("[name=issued]").fill("2026-12-21");
    await root
      .locator("input[type=file]")
      .last()
      .setInputFiles({
        name: "fitness.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4\n%%EOF"),
      });
    await expect(root.getByText("fitness.pdf")).toBeVisible();
    await page.context().setOffline(true);
    await root.getByRole("button", { name: "Submit", exact: true }).click();
    await expect(root.getByText(/Queued for sync/)).toBeVisible();
    await page.context().setOffline(false);
    await expect(root.locator("article")).toHaveCount(2, { timeout: 12000 });
    await expect(root.getByRole("alert").first()).toContainText(
      "Fitness ends 20 Dec",
    );
  }
  await page.goto("/#/plant/allocations/new?project=NH44-B");
  await root
    .locator("[name=machineId]")
    .selectOption({ value: "CLS:NH44-B:machine:TP-08" });
  await expect(root.locator(".plantWarning")).toHaveText(
    "Check before sending to site",
  );
  await checkPage(page, w, "tp08-allocation", "080");
});

// The shifts are of December and the rates of November, the last month that is closed
// then: this server stands at the end of December, whatever day the test runs on.
const shifted = Date.now() - Date.parse("2026-12-30T05:00:00Z");
test.describe(() => {
  // The tower crane of these shifts lifts under a permit (ERP-118).
  usePersonalServer(
    ({ db }) => liftPermit(db, "LVR-A", "CLS:LVR-A:machine:TC-2", "2026-12-25", "2026-12-26"),
    () => Date.now() - shifted,
  );
everySize(
  "Shift evidence, diesel limits and machine rates",
  async (page, w) => {
    const root = page.locator(".plantRegister:visible").last();
    await projectSession(page, "harish.m");
    await page.goto("/#/plant/log-entry?project=LVR-A");
    const machine = root.locator("[name=machineId]");
    const id = await machine
      .locator("option")
      .filter({ hasText: "TC-2" })
      .getAttribute("value");
    await machine.selectOption(id);
    for (const [name, v] of Object.entries({
      day: w === 390 ? "2026-12-26" : "2026-12-25",
      opening: w === 390 ? "4626" : "4620",
      closing: w === 390 ? "4632" : "4626",
      idle: "1",
      idleReason: "Rain",
      diesel: "64",
      idleDiesel: "1",
      slip: "TC-" + w,
      note: "Pour " + w,
    }))
      await root.locator("[name=" + name + "]").fill(v);
    await root
      .locator(".plantPhotos input")
      .first()
      .setInputFiles("seeds/demo/meter-4612.png");
    await expect(root.getByText("Photo ready")).toBeVisible();
    await checkPage(page, w, "shift", "081");
    if (w === 360) {
      await page.context().setOffline(true);
      await root.getByRole("button", { name: "Save draft" }).click();
      await expect(root.getByText(/Queued as draft/)).toBeVisible();
      await page.context().setOffline(false);
      await root.getByRole("button", { name: /Pour 360/ }).click();
      await expect(root.getByText(/Photo saved/)).toBeVisible();
    }
    await root.getByRole("button", { name: "Submit shift to foreman" }).click();
    await expect(root.locator(".detail")).toContainText("Operator attested");
    await projectSession(page, "anitha.r");
    await page.goto("/#/plant/log-verification?project=LVR-A");
    await root.locator(".workRow").filter({ hasText: "TC-2" }).first().click();
    await expect(root.locator(".detail")).toContainText("Foreman verifies");
    await expect(
      root.getByRole("button", { name: "Verify", exact: true }),
    ).toBeVisible();
    await checkPage(page, w, "sign-off", "081");
    await projectSession(page, "srinu.m");
    await page.goto("/#/plant/fuel-reports?project=NH44-B");
    const ex = root.locator(".plantMetric").filter({ hasText: "EX-4" }).first();
    await expect(ex).toContainText("14.2 L/h · Limit 12");
    await expect(ex).toContainText("Over limit");
    // The store side of the diesel of 17 Dec.
    await expect(
      root.locator(".plantMetric").filter({ hasText: "ISS-0066" }),
    ).toContainText("180 L · Yadagiri M");
    await checkPage(page, w, "diesel", "082");
    await ex.getByRole("button").click();
    await expect(
      root.getByRole("button", { name: "Explain", exact: true }),
    ).toBeVisible();
    await checkPage(page, w, "anomaly", "082");
    await page.goto("/#/plant/fuel-tanks?project=NH44-B");
    await expect(root.getByText(/-2 L/).first()).toBeVisible();
    await checkPage(page, w, "tank", "082");
    await page.goto("/#/plant/machine-rates?project=NH44-B");
    await expect(ex).toContainText("₹1,960");
    await expect(
      root.getByText("Ask the estimator to send these rates"),
    ).toBeVisible();
    await checkPage(page, w, "rates", "083");
    await root
      .locator(".plantRateFilters select")
      .first()
      .selectOption("average");
    await expect(ex).toContainText("₹1,920");
    await projectSession(page, "gopal.r");
    await page.goto("/#/plant/machine-rates?project=NH44-B");
    await root.getByRole("checkbox", { name: /EX-4/ }).check();
    await root.getByRole("button", { name: /Send to rate library/ }).click();
    await expect(root.getByText(/Sent to rate library/)).toBeVisible();
    await checkPage(page, w, "library", "083");
    await projectSession(page, "sridhar.v");
    await page.goto("/#/admin/approval-matrix?project=LVR-A");
    await expect(root.getByText(/Equipment log verification/)).toBeVisible();
    await checkPage(page, w, "matrix", "081");
  },
);
});

everySize("Certified monthly rent", async (page, w) => {
  await projectSession(page, "srinu.m");
  const root = page.locator(".plantRegister:visible").last();
  await page.goto("/#/plant/hire-agreements?project=NH44-B");
  await root.locator(".workRow").first().click();
  await expect(root.locator(".detail")).toContainText("10,200");
  await checkPage(page, w, "agreements", "084");
  await root.getByRole("button", { name: "New", exact: true }).click();
  await expect(root.locator("[name=minimum]")).toBeVisible();
  await checkPage(page, w, "terms", "084");
  await page.goto("/#/plant/hire-bill?project=NH44-B");
  const card = root.locator(".rentCards article");
  await expect(card).toContainText("PR-2");
  await expect(card).toContainText("Not counted, not certified");
  await expect(card).toContainText("24,485");
  await expect(card.locator("dd").first()).toHaveText("2");
  await checkPage(page, w, "rent", "084");
  await card
    .getByRole("button", { name: w === 390 ? /Open draft/ : /Save draft/ })
    .click();
  // The preview card also contains the rent total. Wait for the saved record.
  await expect(page).toHaveURL(/#\/plant\/hire-bill\?project=NH44-B&id=[^&]+$/);
  const detail = root.locator("article.detail").filter({
    has: page.getByRole("button", { name: "Close", exact: true }),
  });
  await expect(detail).toContainText("24,485");
  const address = page.url();
  await checkPage(page, w, "saved", "084");
  await detail.getByRole("button", { name: "Close" }).click();
  await card.getByRole("button", { name: /Open draft/ }).click();
  await expect(page).toHaveURL(address);
  // The 390 px pass reopens the record submitted at 360 px in the same project.
  if (w !== 390)
    await detail.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(detail).toContainText("Project Manager");
  await checkPage(page, w, "approval", "084");
});

everySize("Machinery report library", async (page, w) => {
  await projectSession(page, "srinu.m");
  const root = page.locator(".machineryReports");
  await page.goto("/#/plant/reports?project=NH44-B");
  await expect(root.locator(".reportGroup button")).toHaveCount(19);
  await expect(root.locator(".reportStats")).toContainText("265.2");
  await checkPage(page, w, "reports", "085");
  await root.getByRole("button", { name: /Monthly hours by machine/ }).click();
  await expect(root.locator(".reportResult")).toContainText("PR-2");
  await checkPage(page, w, "monthly", "085");
  for (const name of ["Excel", "PDF"]) {
    const [file] = await Promise.all([
      page.waitForEvent("download", { timeout: 25000 }),
      root.getByRole("button", { name, exact: true }).click(),
    ]);
    expect(await file.failure()).toBeNull();
    const path = await file.path();
    const text =
      name === "PDF"
        ? execFileSync("pdftotext", ["-layout", path, "-"], {
            encoding: "utf8",
          })
            .split("\f")
            .filter((s) => s.trim())
            .at(-1)
        : execFileSync(
            "python3",
            [
              "-c",
              "from zipfile import ZipFile;import sys;print(ZipFile(sys.argv[1]).read('xl/worksheets/sheet1.xml').decode())",
              path,
            ],
            { encoding: "utf8" },
          );
    for (const label of [
      "Generated by",
      "Approved by",
      "Authorised by",
      "PR-2",
    ])
      expect(text).toContain(label);
    if (process.env.RENT_SHOTS && w === 1280)
      await file.saveAs(
        "../085-monthly-hours." + (name === "Excel" ? "xlsx" : "pdf"),
      );
  }
  await root
    .getByRole("combobox", { name: "Owner", exact: true })
    .selectOption("hired");
  await expect(root.locator(".reportResult article")).toHaveCount(1);
  await root
    .getByRole("combobox", { name: "Period", exact: true })
    .selectOption("Last month");
  await expect(root.locator(".reportResult")).toContainText("2026-11");
  await checkPage(page, w, "filtered", "085");
});
everySize("Machine Master and paper exports", async (page, w) => {
  await projectSession(page, "srinu.m");
  await page.goto("/#/plant/equipment?project=NH44-B");
  await page.locator(".masterList .kitToolbar .sheetToggle").click();
  await page.getByRole("button", { name: /EXC · 1/ }).click();
  await page.keyboard.press("Escape");
  const machine = page.locator(".workRow").filter({ hasText: "EXC-00004" });
  await expect(machine).toContainText("62 h left");
  await checkPage(page, w, "master-excavator", "087");
  await machine.click();
  const panel = page.locator(".plantRegister").last();
  await expect(panel).toContainText("62 h left");
  await panel
    .locator(".equipmentTabs")
    .getByText("Papers", { exact: true })
    .click();
  await expect(
    panel
      .locator(".heading")
      .filter({ hasText: "Warranty" })
      .filter({ hasText: "Ended" }),
  ).toBeVisible();
  await checkPage(page, w, "excavator-papers", "087");
  await panel
    .locator(".equipmentTabs")
    .getByText("Service", { exact: true })
    .click();
  await expect(panel).toContainText("62 h left");
  await checkPage(page, w, "service", "087");
  await panel.getByRole("button", { name: "Change the plan" }).click();
  await expect(page.locator(".plantRegister select").first()).toHaveValue(
    "CLS:NH44-B:machine:EX-4",
  );
  await checkPage(page, w, "service-plan", "087");
  await page.goto("/#/plant/equipment/new?project=NH44-B");
  await page.locator("[name=classId]").selectOption("CLS:ITM-05981");
  await expect(page.locator(".codeCard")).toContainText(/EXC-\d{5}/);
  await checkPage(page, w, "class-preview", "087");
  await page.goto("/#/plant/reports?project=NH44-B");
  await page.getByRole("button", { name: /Machine papers/ }).click();
  await expect(page.locator(".paperTable")).toContainText("Ended");
  await page.getByRole("button", { name: "Needs action", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Needs action", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await checkPage(page, w, "machine-papers-report", "087");
  for (const name of ["Excel", "PDF"]) {
    const [file] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      page.getByRole("button", { name, exact: true }).click(),
    ]);
    expect(await file.failure()).toBeNull();
    if (w === 1280 && process.env.PLANT_EXPORT_DIR)
      await file.saveAs(
        process.env.PLANT_EXPORT_DIR +
          "/087-papers." +
          (name === "PDF" ? "pdf" : "xlsx"),
      );
  }
});
