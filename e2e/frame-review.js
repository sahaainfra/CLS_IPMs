import { checkTargets } from "./target-size";
import { expect } from "@playwright/test";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
export async function signIn(page, user, otp = null) {
  const password = parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD;
  const auth = await page.request.post("/api/v1/auth/login", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { user, password, language:"en" },
  });
  expect(auth.ok(), user + " HTTP " + auth.status()).toBeTruthy();
  if (otp) {
    const { challenge } = (await auth.json()).data;
    if (challenge) {
      const verified = await page.request.post("/api/v1/auth/otp/verify", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { challenge, code: otp(), language:"en" },
      });
      expect(verified.ok()).toBeTruthy();
    }
  }
}
export async function review(page, w, name, selector) {
  await page.evaluate(() => document.fonts.ready);
  for (const comfortable of [true, false]) {
    const issues = await page.evaluate(
      ({ comfortable, selector }) => {
        document.querySelector(".frame").classList.toggle("comfortable", comfortable);
        return [
          document.documentElement.scrollWidth > innerWidth,
          ...Array.from(document.querySelectorAll(selector))
            .filter(
              (el) =>
                el.offsetWidth &&
                (el.scrollWidth > el.clientWidth + 2),
            )
            .map((el) => el.innerText || el.title || el.tagName),
        ];
      },
      { comfortable, selector },
    );
    await checkTargets(page.locator(selector),name);
    expect(issues, name + " " + w + " comfortable=" + comfortable).toEqual([false]);
  }
  if (process.env.FRAME_REVIEW)
    await page.screenshot({
      path: "audit-reports/fresh-ui/step-02-frame/" + name + "-" + w + ".png",
    });
}
