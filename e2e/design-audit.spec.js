import { test, expect } from "@playwright/test";
import { appendFileSync, mkdirSync } from "node:fs";
import { designFaults } from "./design-audit";
import { targetFaults } from "./target-size";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";

// Every registered path with its first record, its header actions and its
// pop-ups, against the approved screen. The parts run side by side.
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
const parts = 24;
const heights = { 360: 740, 390: 844, 768: 1024, 1280: 800 };
const out = process.env.DESIGN_OUT;
const only = process.env.DESIGN_PATHS;
const messages = [];
const controls =
  'a[href],button,input,textarea,select,summary,[role=button],[role=link],[tabindex="0"]';

test.describe("Design D audit", () => {
  test.describe.configure({ mode: "parallel" });
  usePersonalServer(undefined, Date.now, (m) => messages.push(m));
  for (let part = 0; part < parts; part++)
    test(`every path matches the approved screen, part ${part + 1} of ${parts}`, async ({
      page,
    }, info) => {
      test.setTimeout(3600000);
      const widths =
        info.project.name === "mobile"
          ? [360, 390]
          : [page.viewportSize().width];
      if (out) mkdirSync(out + "/shots", { recursive: true });
      const faults = [];
      const seen = new Set();
      let visited = 0;
      const settle = async () => {
        await page.waitForLoadState("networkidle");
        await page
          .locator(
            ".skeleton:visible,.setupLoading:visible,.paySkeleton:visible,.setupSkeleton:visible,.iamLoading:visible",
          )
          .first()
          .waitFor({ state: "hidden", timeout: 15000 })
          .catch(() => {});
        // Some pages show only a word while their first answer is on its way.
        await page
          .locator(".frame .content .deskHeader, .frame .content h1")
          .first()
          .waitFor({ timeout: 15000 })
          .catch(() => {});
      };
      const measure = async (path, state) => {
        for (const width of widths) {
          await page.setViewportSize({ width, height: heights[width] });
          await page.evaluate(
            () =>
              new Promise((r) =>
                requestAnimationFrame(() => requestAnimationFrame(r)),
              ),
          );
          const found = await designFaults(page);
          for (const [words, kind, ...value] of await targetFaults(
            page.locator(controls),
          ))
            found.push(["control " + kind, words, value.join(" ")]);
          const name = [path.slice(1).replace(/[^\w-]+/g, "-"), state, width]
            .filter(Boolean)
            .join("-");
          for (const [kind, words, value] of found) {
            const line = { path, state, width, kind, words, value };
            faults.push(line);
            if (out)
              appendFileSync(
                out + "/faults.jsonl",
                JSON.stringify(line) + "\n",
              );
          }
          if (out && process.env.DESIGN_SHOTS && width !== 390) {
            const { default: sharp } = await import("sharp");
            await sharp(await page.screenshot({ animations: "disabled" }))
              .webp({ quality: 55 })
              .toFile(`${out}/shots/${name}.webp`);
          }
        }
      };
      for (const user of users) {
        await projectSession(page, user, () => messages.at(-1).code);
        const response = await page.request.get(
          "/api/v1/ui/navigation/registry",
        );
        expect(response.ok()).toBeTruthy();
        const paths = [];
        for (const { path } of (await response.json()).data.entries)
          if (!seen.has(path)) {
            seen.add(path);
            if (
              seen.size % parts === part &&
              (!only || new RegExp(only).test(path))
            )
              paths.push(path);
          }
        for (const path of paths) {
          visited++;
          const open = async () => {
            await page.goto("about:blank");
            await page.setViewportSize({
              width: widths[0],
              height: heights[widths[0]],
            });
            await page.goto("/#" + path);
            await expect(page.locator(".frame .content")).toBeVisible();
            await settle();
          };
          await open();
          await measure(path, "");
          // The first record, then whatever the header offers.
          const steps = [
            [
              "record",
              page
                .locator(
                  ".content :is(.workRow,.treeLeaf,.deskRecord,article>button):visible",
                )
                .first(),
            ],
            [
              "action",
              page
                .locator(
                  ".content .deskHeader button:not(.pageBack):not(.sheetToggle):visible",
                )
                .first(),
            ],
            [
              "sheet",
              page.locator(".content [aria-haspopup=dialog]:visible").first(),
            ],
          ];
          for (const [state, target] of steps) {
            if (!(await target.count())) continue;
            const before = page.url();
            await target.click({ timeout: 4000 }).catch(() => {});
            await settle();
            const popup = await page.locator("dialog[open]").count();
            if (popup || page.url() !== before || state === "record")
              await measure(path, state);
            await open();
          }
        }
      }
      if (out)
        appendFileSync(
          out + "/visited.jsonl",
          JSON.stringify({
            project: info.project.name,
            part,
            visited,
            total: seen.size,
          }) + "\n",
        );
      if (!only) expect(seen.size).toBeGreaterThanOrEqual(404);
      const summary = new Map();
      for (const f of faults) {
        const key =
          f.kind +
          " · " +
          f.path +
          (f.state ? " (" + f.state + ")" : "") +
          " · " +
          f.words +
          " · " +
          f.value;
        summary.set(key, [...(summary.get(key) ?? []), f.width]);
      }
      expect([...summary].map(([key, w]) => key + " · " + w.join("/"))).toEqual(
        [],
      );
    });
});
