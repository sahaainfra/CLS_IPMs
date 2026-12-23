import { everySize, updateView } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
export function planning(name, cb) {
  let code;
  usePersonalServer(
    undefined,
    () => Date.parse("2026-12-18T06:00:00Z"),
    (m) => {
      code = m.code;
    },
  );
  everySize(
    name,
    async (page, w) => {
      const open = async (user, path, project = "NH44-B") => {
        await projectSession(page, user, () => code);
        await page.goto("/#/plan/" + path + "?project=" + project);
      };
      const capture = async (key) => {
        await updateView(page, w, "plan", key);
        if (w === 360 || w === 1280) {
          // Keep fixed action bars below the content in long captures.
          const viewport = page.viewportSize();
          const height = await page.evaluate(
            () => document.documentElement.scrollHeight,
          );
          await page.setViewportSize({ width: w, height });
          await page.screenshot({
            path: "audit-reports/fresh-ui/13-plan/" + key + "-" + w + ".png",
          });
          await page.setViewportSize(viewport);
        }
      };
      await cb(page, w, open, capture);
    },
    360000,
  );
}
