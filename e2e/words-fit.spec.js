import { test, expect } from "@playwright/test";
import { appendFileSync, mkdirSync } from "node:fs";
import { noCutText, noOverflow, bigEnough } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { texts, say } from "../src/shared/words/say.js";
for (const [name, html, reason] of [
  [
    "cut button",
    '<button style="overflow:hidden;white-space:nowrap;width:36px">Confirm delivery</button>',
    "cut horizontally",
  ],
  [
    "overlap",
    '<span style="position:absolute">Balance</span><span style="position:absolute">Amount</span>',
    "overlap",
  ],
  [
    "broken word",
    '<div style="width:40px;word-break:break-all">Equipment</div>',
    "broken word",
  ],
])
  test("noCutText rejects " + name, async ({ page }) => {
    await page.setContent(html);
    await expect(noCutText(page)).rejects.toThrow(reason);
  });
test("scrolling text stops at the scrollport above a fixed footer", async ({
  page,
}) => {
  await page.setContent(
    '<body style="margin:0;font:20px/24px sans-serif"><div style="height:10px;overflow:auto">Scrolled row</div><footer style="position:fixed;top:10px">Visible footer</footer></body>',
  );
  await noCutText(page);
});
const messages = [];
const users = [
  "admin.cls",
  "sridhar.v",
  "it.admin",
  "mahesh.r",
  "sravani.t",
  "naresh.p",
  "rajesh.b",
  "lakshmi.k",
  "swathi.g",
  "suresh.k",
  "gopal.r",
  "naveen.k",
  "kiran.j",
  "ravi.s",
  "ganesh.p",
  "ravi.t",
  "srinu.m",
  "ramesh.p",
  "mounika.s",
];
test.describe("translated text measurements", () => {
  usePersonalServer(undefined, Date.now, (m) => messages.push(m));
  test("walk selected pages and open dialogs", async ({ page }, info) => {
    test.setTimeout(0);
    // One module, or several with commas between them in one walk.
    const modules = (process.env.WORDS_MODULE || "").split(",").filter(Boolean);
    const prefixes = modules.map((name) => (name === "stores" ? "inv" : name));
    const reached = new Set();
    const inModule = (entry, prefix) =>
      entry.path.split("/")[1] === prefix ||
      entry.path === "/" + prefix ||
      entry.title.toLowerCase() === prefix;
    const widths =
      info.project.name === "mobile" ? [360, 390] : [page.viewportSize().width];
    const out = process.env.WORDS_MEASURE;
    if (out) mkdirSync(out, { recursive: true });
    const faults = [],
      seen = new Set();
    const keys = new Map();
    for (const [key, entry] of texts)
      for (const language of ["te", "hi", "en"]) {
        const label = say(language, key);
        const id = entry.term || "text:" + key;
        if (!keys.has(label)) keys.set(label, new Set());
        keys.get(label).add(id);
      }
    for (const user of users) {
      await projectSession(page, user, () => messages.at(-1).code);
      const response = await page.request.get("/api/v1/ui/navigation/registry");
      expect(response.ok()).toBeTruthy();
      const paths = (await response.json()).data.entries.filter(
        (entry) =>
          !seen.has(entry.path) &&
          (!prefixes.length || prefixes.some((prefix) => inModule(entry, prefix))),
      );
      for (const entry of paths)
        for (const prefix of prefixes)
          if (inModule(entry, prefix)) reached.add(prefix);
      if (!paths.length) continue;
      for (const entry of paths) seen.add(entry.path);
      for (const language of ["en", "te", "hi"]) {
        expect(
          (
            await page.request.put("/api/v1/iam/me/language", {
              data: { language },
            })
          ).ok(),
        ).toBeTruthy();
        for (const { path } of paths) {
          await page.goto("about:blank");
          await page.goto("/#" + path);
          await expect(page.locator("html")).toHaveAttribute("lang", language);
          await expect(page.locator(".content")).toBeVisible();
          await page.waitForLoadState("networkidle");
          for (const w of widths) {
            await page.setViewportSize({
              width: w,
              height: { 360: 740, 390: 844, 768: 1024, 1280: 800 }[w],
            });
            for (const comfortable of [false, true]) {
              await page
                .locator(".frame")
                .evaluate(
                  (el, v) => el.classList.toggle("comfortable", v),
                  comfortable,
                );
              async function measure() {
                let measured = [];
                try {
                  await noOverflow(page);
                  await bigEnough(page);
                  measured = await noCutText(page);
                } catch (error) {
                  measured = error.result?.measurements || [];
                  const name = [
                    path.replaceAll("/", "-"),
                    language,
                    w,
                    comfortable ? "large" : "compact",
                    faults.length,
                  ].join("-");
                  faults.push({
                    name,
                    path,
                    w,
                    language,
                    comfortable,
                    error: error.message,
                  });
                  if (out)
                    await page.screenshot({ path: out + "/" + name + ".png" });
                }
                if (out && w === 360)
                  for (const { text, ...box } of measured)
                    for (const id of keys.get(text) || []) {
                      appendFileSync(
                        out + "/widths.jsonl",
                        JSON.stringify({
                          id,
                          ...box,
                          place: path + " · " + box.place.split(" · ").at(-1),
                        }) + "\n",
                      );
                    }
              }
              await measure();
              // Match both disclosure states so opening Scan does not shift the
              // live locator indices for the remaining dialog triggers.
              for (const trigger of await page
                .locator(
                  ".content [aria-haspopup=dialog]:visible,.content .pageHeader button[aria-expanded]:visible",
                )
                .all()) {
                if (await page.locator("dialog[open]").count()) break;
                const expanded = await trigger.getAttribute("aria-expanded");
                if (expanded === "true" && !(await trigger.getAttribute("aria-haspopup"))) continue;
                await trigger.click({ timeout: 3000 });
                if (await page.locator("dialog[open]").count()) {
                  await measure();
                  await page.keyboard.press("Escape");
                  await expect(page.locator("dialog[open]")).toHaveCount(0);
                } else if (expanded === "false" && (await trigger.getAttribute("aria-expanded")) === "true") {
                  await measure();
                  await trigger.click({ timeout: 3000 });
                  await expect(trigger).toHaveAttribute("aria-expanded", "false");
                }
              }
            }
          }
        }
      }
      if (prefixes.length === 1 && prefixes[0] === "settings/words" && seen.size) break;
    }
    expect(seen.size).toBeGreaterThan(0);
    expect([...reached].sort()).toEqual([...new Set(prefixes)].sort());
    if (!prefixes.length) {
      expect(seen).toContain("/ctr/work-orders/new");
      expect(seen).toContain("/ctr/sub-bills/new");
      expect(seen.size).toBeGreaterThanOrEqual(404);
    }
    if (out)
      appendFileSync(
        out + "/results.jsonl",
        JSON.stringify({ paths: [...seen], widths, faults }) + "\n",
      );
    expect(faults).toEqual([]);
  });
});
