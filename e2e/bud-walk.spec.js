import { test, expect } from "@playwright/test";
import { projectServer } from "./two-projects-fixture";
import { seedDemo } from "../seeds/demo/index.js";
import { seedBudRows } from "../seeds/demo/bud.js";
test("Budget module phone review with return, resubmission and Director", async ({
  page,
}, info) => {
  test.setTimeout(240000);
  let code, config;
  const password = crypto.randomUUID();
  const fixture = await projectServer(
    password,
    (m) => (code = m.code),
    (db, password, fileRoot) => {
      config = { password, fileRoot, mode: "test", demo: true };
      seedDemo(db, { ...config, baselineOnly: true });
    },
  );
  try {
    const { base, db } = fixture,
      post = async (path, data) => {
        const r = await page.request.post(base + "/api/v1/" + path, {
          data,
          headers: { "Idempotency-Key": crypto.randomUUID() },
        });
        expect(r.status(), path).toBe(200);
        return (await r.json()).data;
      };
    const sessions = new Map();
    const login = async (user) => {
      await page.goto("about:blank");
      await page.context().clearCookies();
      if (sessions.has(user))
        return page.context().addCookies(sessions.get(user));
      const session = await post("auth/login", { user, password });
      if (session.challenge)
        await post("auth/otp/verify", { challenge: session.challenge, code });
      sessions.set(user, await page.context().cookies());
    };
    const desk = page.locator(".budDesk"),
      button = (name) =>
        desk
          .getByRole("button", { name, exact: true })
          .and(desk.locator("button:visible"));
    const projectId = "NH44-B";
    await login("kavitha.n");
    await post("bud/generate/preview", { projectId });
    const d = await post("bud/generate", { projectId });
    const url = base + "/#/bud/budget?project=" + projectId + "&id=" + d.id;
    await post("bud/budgets/" + d.id + "/phasing/generate", {
      projectId,
      profile: "SCURVE",
    });
    await page.goto(url);
    await button("Send for approval").click();
    await expect(desk).toContainText("Waiting for Sravani T");
    async function decide(user, target, remark = "") {
      await login(user);
      await page.goto(target);
      await button("Approvals").click();
      const r = page.waitForResponse(
        (r) => r.url().endsWith("/act") && r.request().method() === "POST",
      );
      if (remark) {
        const more = desk.locator(
          ".protocol .phoneAction > .sheetToggle:visible",
        );
        await expect(button("Send back").or(more)).toBeVisible();
        if (await more.isVisible()) await more.click();
        await button("Send back").click();
        const dialog = desk.getByRole("dialog");
        await dialog.locator("textarea").fill(remark);
        await dialog.getByRole("button", { name: "Send back" }).click();
      } else await button("Approve").click();
      expect((await r).status()).toBe(200);
    }
    const chain = ["sravani.t", "venkat.s", "lakshmi.v", "mahesh.r", "ravi.s"];
    const remark = "Add the rate basis for the pile concrete";
    for (const user of chain.slice(0, 3))
      await decide(user, url, user === "lakshmi.v" ? remark : "");
    await login("kavitha.n");
    await page.goto(url);
    await button("Approvals").click();
    await expect(desk).toContainText(remark);
    await desk.getByRole("button", { name: /Fix and resend/ }).click();
    await button("Send for approval").click();
    await expect(desk).toContainText("Waiting for Sravani T");
    for (const user of chain) await decide(user, url);
    await expect(desk.locator(".pageHeader")).toContainText(
      "Approved (locked)",
    );
    seedBudRows(db, config);
    const row = db
      .prepare(
        "SELECT id FROM bud_documents WHERE project_id='LVR-A' AND kind='BUDGET' AND revision=1",
      )
      .get();
    const rev = base + "/#/bud/budget?project=LVR-A&id=" + row.id;
    for (const user of chain.slice(-2)) await decide(user, rev);
    await expect(desk.locator(".pageHeader")).toContainText(
      "Approved (locked)",
    );
    await button("Approvals").click();
    await expect(desk.locator(".protocol")).toContainText("Ravi S");
    if (info.project.name === "mobile")
      await page.screenshot({
        path: "audit-reports/fresh-ui/12-bud/approved-390.png",
        fullPage: true,
      });
  } finally {
    fixture.close();
  }
});
