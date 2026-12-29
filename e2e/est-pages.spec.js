import { test, expect } from "@playwright/test";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { everySize, bigEnough, noOverflow } from "./cls-page-helpers";
import { zip } from "../src/client/platform/print/toXlsx.js";
import sharp from "sharp";
import { sitePhoto } from "../seeds/demo/site-photo.js";
// A plan and a site image must remain visually distinct in the two viewers.
function demoPlan() {
  return sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
 <rect width="800" height="600" fill="white"/>
 <g fill="none" stroke="#274a71" stroke-width="3">
 <rect x="40" y="40" width="720" height="500"/>
 <path d="M40 450H760M90 140H710M150 85V405M650 85V405M90 355H710" stroke-dasharray="12 6"/>
 <path d="M150 110H650M125 140V355M146 117l9-14m490 14 9-14m-536 42 14-9m-14 224 14-9"/>
 <path fill="#e5f1fa" stroke-width="7" d="M150 140H650V355H150Z"/>
 <path d="M400 140V355M150 248H650" stroke-width="7"/>
 <path fill="#274a71" d="M137 127h26v26h-26zM387 127h26v26h-26zM637 127h26v26h-26zM137 342h26v26h-26zM387 342h26v26h-26zM637 342h26v26h-26z"/>
 </g>
 <g font-family="sans-serif" fill="#183657" font-size="25" text-anchor="middle">
 <text x="400" y="93">10 000</text><text transform="translate(104 248) rotate(-90)">4 300</text>
 <text x="275" y="204">S1</text><text x="525" y="204">S2</text>
 <text x="275" y="313">S3</text><text x="525" y="313">S4</text>
 <text x="400" y="490" font-weight="bold" font-size="29">TOWER A · SLAB PLAN</text>
 <text x="400" y="525">DEMO · Rev 02 · Dimensions in mm</text>
 </g></svg>`),
  )
    .jpeg()
    .toBuffer();
}
usePersonalServer(undefined, () => Date.parse("2026-12-22T06:00Z"));
async function review(page, w, key) {
  const root = page.locator(".estPages");
  await expect(root.locator("h1").first()).toBeVisible();
  await expect(root.locator(".setupLoading")).toHaveCount(0);
  await expect(root.locator("[role=alert]")).toHaveCount(0);
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, on) => el.classList.toggle("comfortable", on), comfortable);
    await noOverflow(page);
    await bigEnough(page);
    const clipped = await root
      .locator("h1,h2,summary,button,.status,li,td,th,label")
      .evaluateAll((list) =>
        list
          .filter(
            (el) =>
              // The one-line page title: density.spec.js checks its tooltip.
              !el.matches(".pageTitle[title] > h1") &&
              el.checkVisibility() &&
              el.clientWidth &&
              el.scrollWidth > el.clientWidth + 2 &&
              getComputedStyle(el).overflowX !== "visible",
          )
          .map((el) => el.textContent.slice(0, 50)),
      );
    expect(clipped, key).toEqual([]);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  if ((process.env.EST_MODULE_SHOTS || process.env.EST_PAGE_SHOTS))
    await page.screenshot({
      path: (process.env.EST_MODULE_SHOTS ? "audit-reports/fresh-ui/09-est/109-page-" : "audit-reports/fresh-ui/09-est-pages/") + key + "-" + w + ".png",
    });
}
everySize("Estimates pages 1 to 15", async (page, w) => {
  test.setTimeout(420000);
  await projectSession(page, "lakshmi.k");
  const root = page.locator(".estPages");
  const get = async (path) =>
    (await (await page.request.get("/api/v1/est/" + path)).json()).data;
  const estimate = (await get("estimates?projectId=LVR-A")).rows.find(
    (r) => r.code === "EST-0012",
  );
  const draft = (await get("estimates?projectId=NH44-B")).rows.find(
    (r) => r.code === "EST-0015",
  );
  const open = async (path, selector, project = "LVR-A", id = "") => {
    await page.goto(
      "/#/est/" + path + "?project=" + project + (id ? "&id=" + id : ""),
    );
    await expect(root.locator(selector).first(), path).toBeVisible();
    await review(page, w, path.replace("/", "-"));
  };
  await open("estimates", ".workRow");
  await root.locator(".workRow").filter({ hasText: "EST-0012" }).click();
  if (w >= 1024)
    await root.locator(".detail").getByText("Open", { exact: true }).click();
  const estimateTabs = root.locator(".estTabs").filter({
    has: page.getByRole("button", { name: "Approvals", exact: true }),
  });
  await expect(estimateTabs).toBeVisible();
  await open("estimate", ".estTabs", "LVR-A", estimate.id);
  for (const tab of [
    "Sections",
    "Indirects",
    "Risks",
    "Versions",
    "Approvals",
    "Items",
  ]) {
    await estimateTabs.getByRole("button", { name: tab, exact: true }).click();
    expect(page.url()).toContain("tab=" + tab.toLowerCase());
  }
  await open("estimate/new", "[name=title]");
  await open("import", "textarea", "NH44-B", draft.id);
  if (w === 1280) {
    const sheet = zip({
      "xl/worksheets/sheet1.xml":
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>K1</t></is></c><c r="B1" t="inlineStr"><is><t>Kerb</t></is></c><c r="C1" t="inlineStr"><is><t>m</t></is></c><c r="D1"><v>18.75</v></c><c r="E1"><v>110</v></c></row></sheetData></worksheet>',
    });
    await root.locator("input[type=file]").setInputFiles({
      name: "kerb.xlsx",
      mimeType: sheet.type,
      buffer: Buffer.from(await sheet.arrayBuffer()),
    });
    await expect(root.locator("textarea")).toHaveValue(/Kerb/);
  } else await root.locator("textarea").fill("K" + w + "\tKerb\tm\t18.75\t110");
  await root.getByText("Check", { exact: true }).last().click();
  await expect(root).toContainText("Kerb");
  await root.getByRole("button", { name: "Add", exact: true }).click();
  await expect(root).toContainText("Items added");
  await open("compare", ".estLine");
  await open("resources", "article");
  await open("takeoffs", ".workRow");
  await open("takeoff", ".estSheet");
  if (w < 768)
    await root.getByRole("button", { name: "Drawing", exact: true }).click();
  await expect(root.locator(".estDrawing")).toBeVisible();
  await review(page, w, "drawing");
  if (w === 390 || w === 1280) {
    await page.context().grantPermissions(["geolocation"]);
    await page.context().setGeolocation({ latitude: 17.4, longitude: 78.3 });
    await root.getByRole("button", { name: "Photo", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("input[capture]").setInputFiles({
      name: "measurement.jpg",
      mimeType: "image/jpeg",
      buffer: await sitePhoto(),
    });
    await dialog.getByText("Save photo", { exact: true }).click();
    const files = root.locator(".estDrawing .proofs");
    await expect(files.last().locator(".proofThumb")).toBeVisible();
    await files.first().getByText("Add photo or file").click();
    await dialog
      .locator("input[type=file]")
      .last()
      .setInputFiles({
        name: "drawing-page.jpg",
        mimeType: "image/jpeg",
        buffer: await demoPlan(),
      });
    await dialog.getByLabel("Caption").fill("WBS drawing page");
    await expect(dialog.locator("img")).toBeVisible();
    await dialog.getByText("Save proof").click();
    await expect(files.first()).toContainText("WBS drawing page");
    await expect(files.last()).not.toContainText("WBS drawing page");
    await review(page, w, "drawing");
  }
  await open("bbs", ".workRow");
  await open("bbs/sheet", ".estSheet");
  await root.getByRole("button", { name: "Edit", exact: true }).first().click();
  const editor = page.getByRole("dialog");
  await editor.locator("[name=count]").fill("27");
  await expect(editor).toContainText("Weight");
  await review(page, w, "edit-bar");
  await editor.getByText("Apply").click();
  await root.getByRole("button", { name: "Save sheet" }).click();
  await expect(root).toContainText("Sheet saved");
  await open("bbs-summary", "tfoot");
  for (const path of ["mto-delta", "mto-explosion"]) {
    await open(path, "article");
    await root.getByRole("button", { name: /Changed/ }).click();
    await expect(root.locator("article")).toHaveCount(1);
  }
  await open("review", ".estCheck","NH44-B",draft.id);
  await expect(root.locator(".estCheck")).toHaveCount(5);
  await root.locator(".estCheck").nth(1).click();
  await root.getByRole("button", { name: "Save review" }).click();
  await expect(root).toContainText("Review saved");
  await open("bid-price", ".estTotal");
  const before = await root.locator(".estTotal").innerText();
  await root.locator("[name=discount]").fill("2.5");
  await expect(root.locator(".estTotal")).not.toHaveText(before);
  await projectSession(page, "ramesh.p");
  await page.goto("/#/est/review?project=LVR-A");
  await expect(root.locator("input[type=checkbox]").first()).toBeDisabled();
  await expect(root).not.toContainText("₹");
});
