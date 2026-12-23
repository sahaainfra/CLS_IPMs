import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { reviewProjects } from "./proj-review";
usePersonalServer();
everySize(
  "Project setup from contract",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    const code = "BR-" + w,
      root = page.locator(".projPage"),
      button = (name) => root.getByRole("button", { name, exact: true });
    const field = (name) => root.locator('[name="' + name + '"]');
    const fill = async (values) => {
      for (const [name, value] of Object.entries(values))
        await field(name).fill(String(value));
    };
    const next = () => button("Next").click();
    const shot = (n) => reviewProjects(page, w, "118-step-" + n);
    await page.goto("/#/proj/wizard?project=all");
    await expect(root.locator("h1")).toHaveText("Project Setup Wizard");
    await expect(root).not.toContainText("Fill from an awarded tender");
    await fill({
      code,
      name: "NH-44 Bridge Package",
      location: "Kurnool",
      sector: "Bridges",
    });
    await field("type").selectOption("BRIDGE");
    await field("branch").selectOption("Kurnool");
    await shot(1);
    await next();
    await next();
    await expect(root.getByRole("alert")).toHaveText("Choose a client");
    await field("client").selectOption("CL-NHAI");
    await field("consultant").selectOption("PMC-KNL");
    await root.getByRole("button", { name: /^EPC/ }).click();
    await fill({
      contractNo: "NHAI/PIU-KNL/NH44/BR/2025/03",
      value: 860000000,
      agreementDate: "2025-06-12",
      loaNo: "NHAI/PIU-KNL/LOA/2025/07",
      loaDate: "2025-06-05",
    });
    await field("startRule").selectOption("LOA");
    await expect(field("start")).toHaveValue("2025-06-15");
    await fill({ completion: "2025-05-15" });
    await next();
    await expect(root.getByRole("alert")).toContainText(
      "Completion must be on or after start",
    );
    await fill({ completion: "2027-12-31" });
    await page.reload();
    await expect(root).toContainText("Rupees eighty-six crore only");
    await expect(root).toContainText("30 months 16 days");
    await shot(2);
    await next();
    await fill({
      "Performance guarantee-0-Percent": 3,
      "Performance guarantee-0-Form": "Bank guarantee",
      "Performance guarantee-0-Validity": "2027-09-30",
      "Performance guarantee-0-Days after LOA": 15,
      "Security deposit-0-Percent": 2.5,
      "Retention-0-Percent": 5,
      "Mobilisation advance-0-Percent": 10,
    });
    await field("GST on the sale value-0-Percent").selectOption("18");
    await root
      .locator("section.compareLine")
      .filter({ hasText: "Secured advance" })
      .getByRole("checkbox")
      .check();
    await expect(root).toContainText("Ends 92 days before completion");
    await expect(root).toContainText("₹2,58,00,000.00");
    await expect(button("Choose a stage template")).toBeVisible();
    await shot(3);
    await root.getByRole("button", { name: "Add · Part" }).first().click();
    await fill({
      "Defect liability-0-item": "Whole bridge",
      "Defect liability-0-Months": 48,
    });
    await root.getByRole("button", { name: "Add · Part" }).last().click();
    await fill({ "Billing basis-0-item": "Bridge works" });
    await field("Billing basis-0-Basis").selectOption("Stage-wise % of work");
    await field("Billing basis-0-Template").selectOption("Bridge");
    await expect(root).toContainText("100%");
    await next();
    await button("Add the usual milestones").click();
    for (const i of [1, 2, 3, 4]) {
      await root.getByLabel("Withholding · Not in contract").nth(i).uncheck();
      await field("withheldPct" + i).fill(i === 1 ? "1.00" : "1.25");
    }
    await shot(4);
    await next();
    await fill({ name0: "NH-44 site", lat0: 15.83, lng0: 78.05, radius0: 250 });
    await field("manager").selectOption("CLS:venkat.s");
    await field("director").selectOption("CLS:ravi.s");
    await shot(5);
    await next();
    await expect(root.getByText("Activation checklist")).toBeVisible();
    await button("Add point").click();
    await shot(6);
    await root.locator(".phoneAction > .sheetToggle").click();
    await button("Save as draft").click();
    await expect(root.locator("h1")).toContainText(code);
    await expect(root).toContainText("₹101,48,00,000.00");
    await button("Edit draft").click();
    for (let i = 0; i < 5; i++) await next();
    await expect(root.getByText("Activation checklist")).toBeVisible();
    for (const tick of await root.getByRole("checkbox").all())
      await tick.check();
    await button("Send for approval").click();
    await expect(root).toContainText("Waiting for approval");
    if (w === 1280) {
      const post = async (data) => {
        const response = await page.request.post("/api/v1/proj/from-award", {
          data: { projectId: "LVR-A", ...data },
          headers: { "Idempotency-Key": crypto.randomUUID() },
        });
        expect(response.ok()).toBeTruthy();
        return (await response.json()).data;
      };
      const { id } = await post({
        category: "Tender",
        title: "Road approach works",
        amountPaise: 150000000,
        description: "District works",
        due: "2026-12-22",
      });
      await post({ action: "submit", id, version: 1 });
      for (const login of ["ramesh.p", "mahesh.r"]) {
        await projectSession(page, login);
        const result = await page.request.get(
          "/api/v1/proj/from-award?projectId=LVR-A&id=" + id,
        );
        const { version } = (await result.json()).data.rows[0];
        await post({ id, version, action: "approve" });
      }
      await projectSession(page, "sravani.t");
      await page.goto("/#/proj/wizard?project=all");
      await button("Fill from an awarded tender").click();
      await button("Set up project").click();
      await expect(field("name")).toHaveValue("Road approach works");
    }
    await projectSession(page, "kiran.j");
    expect(
      (await (await page.request.get("/api/v1/ui/navigation")).json()).data
        .paths,
    ).not.toContain("/proj/wizard");
    await page.goto("/#/proj/wizard?project=LVR-A");
    await expect(page.locator(".projSetup")).toHaveCount(0);
  },
  480000,
);
