import { reviewProjects } from "./proj-review";
export const button = (root, name) =>
  root.getByRole("button", { name, exact: true });
export const clock = () => Date.parse("2026-12-18T06:00:00Z");
export async function capture(page, w, name, focus) {
  await reviewProjects(page, w);
  if (!process.env.PROJ_SHOTS) return;
  await focus.evaluate((n) => {
    n.scrollIntoView({ block: "start" });
    window.scrollBy(0, -72);
  });
  await page.screenshot({
    path: "audit-reports/fresh-ui/11-proj/126/" + name + "-" + w + ".png",
  });
}
