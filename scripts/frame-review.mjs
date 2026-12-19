import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import { chromium, expect } from "@playwright/test";
import { loadConfig } from "../src/server/platform/config/index.js";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import { createApp } from "../src/server/app.js";
import { seedDemo } from "../seeds/demo/index.js";
import { sitePhoto } from "../seeds/demo/site-photo.js";
import { scanTargets } from "../src/client/platform/workdesk/scanTargets.js";
import { flags, isEnabled } from "../src/server/modules/core/flags.js";

const folder = mkdtempDisposableSync(join(tmpdir(), "cls-review-"));
const db = openDatabase(":memory:");
const config = {
  ...loadConfig({
    NODE_ENV: "test",
    ERP_DEMO_SEED: "true",
    DEMO_PASSWORD: randomUUID(),
  }),
  fileRoot: folder.path,
};
const errors = [];
let browser, server;
try {
  assert.ok(existsSync("dist/index.html"), "Build the application first");
  migrateUp(db);
  seedDemo(db, config);
  assert.equal(seedDemo(db, config), 0);
  for (const flag of flags)
    for (const mode of ["development", "test"]) {
      assert.ok(isEnabled(db, flag, mode));
      assert.ok(isEnabled(db, flag, mode, "CLS"));
    }
  console.log("Enabled flags", flags.join(", "));
  // A private delivery sink for the real test server's second factor.
  let otp;
  const app = express();
  app.use(express.static("dist"));
  app.use(
    createApp({
      db,
      config,
      deliver: (m) => {
        otp = m.code;
      },
    }),
  );
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseURL = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({
    executablePath: existsSync("/usr/bin/chromium")
      ? "/usr/bin/chromium"
      : undefined,
  });
  for (const [user, role, targets] of [
    ["kiran.j", "SE", ["gate", "inspection", "progress"]],
    ["raju.k", "SK", ["grn"]],
    ["ravi.s", "DIR", ["identity", "gate", "inspection", "progress"]],
  ]) {
    const context = await browser.newContext({
      baseURL,
      permissions: ["geolocation"],
      geolocation: { latitude: 17.43, longitude: 78.39 },
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("response", (r) => {
      if (r.status() >= 400)
        errors.push(r.status() + " " + new URL(r.url()).pathname);
    });
    async function api(path, data, method = data ? "POST" : "GET") {
      const res = await context.request.fetch("/api/v1/" + path, {
        data,
        method,
        headers: { "Idempotency-Key": randomUUID() },
      });
      assert.equal(res.status(), 200, path);
      return (await res.json()).data;
    }
    const grant = await api("auth/login", { user, password: config.password });
    if (role === "DIR") {
      assert.equal(grant.next, "otp");
      await api("auth/otp/verify", { challenge: grant.challenge, code: otp });
    }
    const me = await api("auth/me");
    assert.equal(me.user, user);
    const nav = await api("ui/navigation");
    assert.deepEqual(
      nav.compactBar.map((p) => p.path),
      ["/home", "/work", "/collab/messages", "/my-day", "menu"],
    );
    const groups = nav.groups.filter((g) => g.id >= 3 || g.pages.length > 1);
    const labels = scanTargets
      .filter((t) => targets.includes(t.id))
      .map((t) => t.labelKey);
    console.log(
      "ROLE",
      role,
      "|",
      groups.map((g) => g.title).join(", "),
      "|",
      labels.join(", "),
    );
    for (const [width, height] of [
      [360, 740],
      [390, 844],
      [768, 1024],
      [1280, 800],
    ]) {
      const phone = width < 768,
        drawer = width < 1024;
      await page.setViewportSize({ width, height });
      await page.goto("/?width=" + width + "#/home?project=LVR-A");
      await expect(page.locator(".summary")).toBeVisible();
      const bar = page.locator(".bottom button:visible");
      if (phone)
        await expect(bar).toHaveText([
          "Home",
          "My Work",
          "Chat",
          "My Day",
          "More",
        ]);
      else await expect(bar).toHaveCount(0);
      const capture = async (name, selector) => {
        await page.evaluate(() => document.fonts.ready);
        for (const dark of [false, true]) {
          await page.emulateMedia({ colorScheme: dark ? "dark" : "light" });
          await page
            .locator(".frame")
            .evaluate((el, x) => el.classList.toggle("xl", x), dark);
          const problems = await page.evaluate((selector) => {
            const issues = [];
            if (document.documentElement.scrollWidth > innerWidth)
              issues.push("page overflow");
            for (const b of document.querySelectorAll(selector)) {
              if (!b.offsetWidth) continue;
              if (
                b.offsetWidth < 44 ||
                b.offsetHeight < 44 ||
                b.scrollWidth > b.clientWidth + 2 ||
                b.scrollHeight > b.clientHeight + 2
              )
                issues.push([
                  b.textContent || b.ariaLabel,
                  b.offsetWidth,
                  b.offsetHeight,
                  b.scrollWidth,
                  b.scrollHeight,
                ]);
            }
            return issues;
          }, selector);
          assert.deepEqual(problems, [], [role, width, name, dark].join(" "));
          if (role === "DIR" || (!dark && name === "scan"))
            await page.screenshot({
              path:
                "audit-reports/fresh-ui/step-02-frame/check-" +
                role +
                "-" +
                name +
                (dark ? "-dark-xl" : "") +
                "-" +
                width +
                ".png",
            });
        }
        await page.emulateMedia({ colorScheme: "light" });
        await page
          .locator(".frame")
          .evaluate((el) => el.classList.remove("xl"));
      };
      await capture(
        "home",
        ".top button,.bottom button,.homeStats button,.homeList button,.columns button",
      );
      if (drawer)
        await page
          .locator(phone ? ".bottom button:last-child" : ".drawerToggle")
          .click();
      const menu = page.locator(drawer ? "dialog .menuList" : ".rail");
      await expect(menu.locator(".groupTitle")).toHaveCount(groups.length);
      for (const [i, g] of groups.entries())
        await expect(menu.locator(".groupTitle").nth(i)).toContainText(g.title);
      if (drawer) {
        await capture("menu", "dialog button");
        await page.keyboard.press("Escape");
      }
      const camera = page.locator(".tools .capture");
      await camera.focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      await expect(camera).toBeFocused();
      assert.notEqual(
        await camera.evaluate((el) => getComputedStyle(el).outlineStyle),
        "none",
      );
      await camera.click();
      await expect(page.locator("dialog .target b")).toHaveText(labels);
      await capture("scan", "dialog button");
      await page.keyboard.press("Escape");
      await page
        .locator(phone ? ".bottom .chatShortcut" : ".tools [aria-label=Chat]")
        .click();
      await expect(page.locator(".chatTitle")).toContainText("people");
      if (role === "DIR" && width === 360) {
        const sent = page.waitForResponse(
          (r) =>
            r.url().includes("msg/media?") && r.request().method() === "POST",
        );
        await page
          .locator(".composer input")
          .setInputFiles({
            name: "site.jpg",
            mimeType: "image/jpeg",
            buffer: await sitePhoto(),
          });
        const { fileId } = (await (await sent).json()).data;
        await api("core/record-files", {
          fileId,
          entityType: "core_projects",
          entityId: "LVR-A",
          kind: "PROOF",
        });
        await page.reload();
      }
      if (role === "DIR") {
        await expect(page.locator(".mediaBubble .Done")).toBeVisible();
        await page.locator(".mediaBubble img").evaluate((img) => img.decode());
      }
      await capture(
        "chat",
        ".chatTitle button,.composer button,.mediaBubble button,.bottom button",
      );
      console.log("PASS", role, width);
    }
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS production client and test server, no console or HTTP errors",
  );
} finally {
  await browser?.close();
  server?.close();
  db.close();
  folder.remove();
}
