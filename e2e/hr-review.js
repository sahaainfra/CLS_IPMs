import { review as check } from "./frame-review";
import { hr } from "../src/client/modules/hr/index";

const captured = new WeakMap();
export async function review(page, width, path, selector) {
  await check(page, width, path, selector);
  if (!process.env.HR_MODULE_SHOTS || width === 768) return;
  const entry = hr.find((row) => row.path === path);
  if (!entry) return;
  const viewed = captured.get(page) ?? new Set();
  const key = width + path;
  if (viewed.has(key)) return;
  viewed.add(key);
  captured.set(page, viewed);
  await page.screenshot({
    path:
      "audit-reports/fresh-ui/21-hr/050-" +
      String(entry.id).padStart(2, "0") +
      "-" +
      width +
      ".png",
  });
}
