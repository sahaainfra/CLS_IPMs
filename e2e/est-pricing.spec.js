import { expect } from "@playwright/test";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { everySize, bigEnough, noOverflow } from "./cls-page-helpers";
usePersonalServer(undefined, () => Date.parse("2026-12-22T06:00:00Z"));
everySize(
  "Estimates pricing",
  async (page, w) => {
    await projectSession(page, "lakshmi.k");
    const read = async (path) =>
      (await (await page.request.get("/api/v1/" + path)).json()).data;
    const { id } = (await read("est/estimates?projectId=LVR-A")).rows.find(
      (x) => x.code === "EST-0012",
    );
    const ra = (await read("mdm/rate-analyses?projectId=LVR-A")).rows.find(
      (x) => x.code === "RA-0231",
    );
    const root = page.locator(".estRecords").first();
    async function open(name, path, label) {
      await page.goto("/#/" + path);
      await expect(root).toContainText(label);
      for (const xl of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((el, x) => el.classList.toggle("xl", x), xl);
        await noOverflow(page);
        await bigEnough(page);
      }
      await page.evaluate(() => scrollTo(0, 0));
      if (process.env.EST_SHOTS)
        await page.screenshot({
          path: "audit-reports/fresh-ui/09-pricing/" + name + "-" + w + ".png",
        });
    }
    await open("machines", "est/rates?project=all&tab=machines", "Changed");
    await expect(root).toContainText("1,960.00");
    await open("materials", "est/rates?project=LVR-A&tab=materials", "212.40");
    await open(
      "plant",
      "est/rates?project=LVR-A&tab=plant&period=2026-11",
      "Plant cost received",
    );
    await open("labour", "est/rates?project=LVR-A&tab=labour", "Ask HR");
    await open(
      "builder",
      "admin/rate-analyses/analysis?project=LVR-A&id=" + ra.id,
      "New version",
    );
    await expect(root).toContainText("5,834.70");
    await expect(root).toContainText("4,957.20");
    await open("import", "est/import?project=NH44-B", "Paste BOQ");
    await root
      .locator("textarea")
      .fill(
        [1, 2, 3, 4, 5]
          .map(
            (n) =>
              "09\tBridge\t09." +
              w.toString().slice(0, 2) +
              n +
              "\tPile\tm\t" +
              (n === 5 ? "bad" : "2") +
              "\t100",
          )
          .join("\n"),
      );
    await root.getByRole("button", { name: "Check", exact: true }).click();
    await expect(root).toContainText("1 Problem rows");
    await root.getByRole("button", { name: "Add", exact: true }).click();
    await expect(root).toContainText("Items added");
    const path = "est/estimate?project=LVR-A&id=" + id;
    await open("items", path + "&q=LVR-A.03.004", "6,651.56");
    await expect(root).toContainText("Not priced (14)");
    for (const [tab, label] of Object.entries({
      summary: "Below target",
      indirects: "Site establishment",
      risks: "Programme delay",
      approvals: "View full estimate",
    }))
      await open(tab, path + "&tab=" + tab, label);
    await open("review", "est/review?project=LVR-A&id=" + id, "Checklist");
    await open("bid", "est/bid-price?project=LVR-A&id=" + id, "Bid value");
    if (w === 390) {
      const post = async (path, data) => {
        const res = await page.request.post("/api/v1/" + path, {
          headers: { "Idempotency-Key": crypto.randomUUID() },
          data,
        });
        expect(res.ok(), await res.text()).toBeTruthy();
        return (await res.json()).data;
      };
      const projectId = "LVR-A";
      const draft = await post("est/estimates", {
        projectId,
        title: "Slabs",
        region: "TS",
        due: "2031-01-31",
        basisDay: "2026-12-01",
      });
      const url = "est/estimates/" + draft.id;
      await post(url + "/boq", {
        projectId,
        version: 1,
        commit: true,
        rows: [
          {
            code: "03.04",
            title: "RCC M30 slabs and beams",
            unit: "m³",
            quantity: 1000,
            rate: 710000,
          },
        ],
      });
      const detail = "/#/est/estimate?project=LVR-A&id=" + draft.id;
      await page.goto(detail);
      await root.getByRole("button", { name: "Price", exact: true }).click();
      const panel = page.getByRole("dialog");
      await expect(panel).toContainText("RA-0231");
      await panel.getByLabel("Markup %").fill("14");
      await panel.getByRole("button", { name: "Preview" }).click();
      await expect(panel).toContainText("6,651.56");
      await panel.getByRole("button", { name: "Save", exact: true }).click();
      await expect(panel).toHaveCount(0);
      await expect(root).toContainText("6,651.56");
      await page.goto("/#/est/review?project=LVR-A&id=" + draft.id);
      await expect(root.locator(".estCheck")).toHaveCount(5);
      for (const box of await root.locator(".estCheck").all())
        await box.click();
      await root.getByRole("button", { name: "Save review" }).click();
      await expect(root).toContainText("Review saved");
      await page.goto(detail + "&tab=approvals");
      await root.getByRole("button", { name: "Send for approval" }).click();
      await panel.getByRole("button", { name: "Submit" }).click();
      await expect(root).toContainText("In approval");
      await expect(panel).toHaveCount(0);
      await projectSession(page, "anil.m");
      await page.goto(detail + "&tab=approvals");
      await root.getByRole("button", { name: "Approve", exact: true }).click();
      await expect(root).toContainText("Mahesh");
      await projectSession(page, "ramesh.p");
      await page.goto(detail + "&tab=summary");
      await expect(root).toContainText("Bid value");
      await expect(root).not.toContainText("Margin");
      await page.goto("/#/est/rates?project=LVR-A&tab=plant");
      await expect(root).toContainText("Own plant");
      await expect(root).not.toContainText("Put in rate library");
    }
  },
  420000,
);
