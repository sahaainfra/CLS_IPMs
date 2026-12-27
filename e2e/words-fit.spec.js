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
];
test.describe("translated text measurements", () => {
  usePersonalServer(undefined, Date.now, (m) => messages.push(m));
  test("walk selected pages and open dialogs", async ({ page }, info) => {
    test.setTimeout(0);
    const module = process.env.WORDS_MODULE;
    const prefix = module === "stores" ? "inv" : module;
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
          (!prefix ||
            entry.path.split("/")[1] === prefix ||
            entry.path === "/" + prefix ||
            entry.title.toLowerCase() === prefix),
      );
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
            for (const comfortable of w === 360 ? [false, true] : [false]) {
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
              for (const trigger of await page
                .locator(
                  ".content [aria-haspopup=dialog]:visible,.content .pageHeader button[aria-expanded]:visible",
                )
                .all()) {
                if (await page.locator("dialog[open]").count()) break;
                // Keep the locator list stable when a header action expands inline.
                const expanded = await trigger.getAttribute("aria-expanded");
                if (
                  expanded === "true" &&
                  (await trigger.getAttribute("aria-haspopup")) !== "dialog"
                )
                  continue;
                await trigger.click({ timeout: 3000 });
                if (await page.locator("dialog[open]").count()) {
                  await measure();
                  await page.keyboard.press("Escape");
                  await expect(page.locator("dialog[open]")).toHaveCount(0);
                } else if (
                  expanded === "false" &&
                  (await trigger.getAttribute("aria-expanded")) === "true"
                ) {
                  await measure();
                  await trigger.click();
                  await expect(trigger).toHaveAttribute(
                    "aria-expanded",
                    "false",
                  );
                }
              }
            }
          }
        }
      }
      if (prefix === "settings/words" && seen.size) break;
    }
    expect(seen.size).toBeGreaterThan(0);
    if (out)
      appendFileSync(
        out + "/results.jsonl",
        JSON.stringify({ paths: [...seen], widths, faults }) + "\n",
      );
    expect(faults).toEqual([]);
  });
});
for (const opaque of [true, false]) {
  test(
    "phone action overlap with opaque background " + opaque,
    async ({ page }) => {
      await page.setContent(`<body style="margin:0;font:20px/24px sans-serif">
      <div style="position:absolute">Scrolled record</div>
      <div class="phoneAction" style="position:sticky;top:0;background:${opaque ? "white" : "transparent"}">
        <button style="font:inherit;border:none;background:transparent">Scan photo</button>
      </div></body>`);
      if (opaque) await noCutText(page);
      else await expect(noCutText(page)).rejects.toThrow("overlap");
    },
  );
}
test("closed content is not painted, expanded content is measured", async ({
  page,
}) => {
  await page.setContent(
    '<details><summary>Tasks</summary><div style="position:absolute;top:45px">Hidden</div></details><div style="position:absolute;top:45px">Visible</div>',
  );
  await noCutText(page);
  await page.locator("summary").click();
  await expect(noCutText(page)).rejects.toThrow("overlap");
});
test("closed summary remains visible", async ({ page }) => {
  await page.setContent(
    '<details><summary><b style="position:absolute">Title</b><b style="position:absolute">Count</b></summary></details>',
  );
  await expect(noCutText(page)).rejects.toThrow("overlap");
});
test("a collapsed list does not overlap the following paragraph", async ({
  page,
}) => {
  await page.setContent(
    "<details><summary>Tasks</summary><p>Waiting for approval</p></details><p>Other tasks</p>",
  );
  await noCutText(page);
  await page.locator("summary").click();
  await noCutText(page);
});
test("collapsed form content is measured when opened", async ({ page }) => {
  await page.setContent(
    '<details><summary>Tasks</summary><button style="overflow:hidden;width:40px;white-space:nowrap">Confirm delivery</button></details>',
  );
  await noCutText(page);
  await page.locator("summary").click();
  await expect(noCutText(page)).rejects.toThrow("cut horizontally");
});
test("screen reader table headings do not mask visible clipping", async ({
  page,
}) => {
  await page.setContent(
    '<table><thead style="position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden"><tr><th>Resources</th><th>Quantity</th></tr></thead><tbody><tr><td>Material</td><td>120</td></tr></tbody></table>',
  );
  await expect(page.getByRole("columnheader")).toHaveCount(2);
  await noCutText(page);
  await page.locator("thead").evaluate((el) => (el.style.clipPath = "none"));
  await expect(noCutText(page)).rejects.toThrow("cut");
});
