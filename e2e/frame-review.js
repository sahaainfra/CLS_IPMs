import { expect } from "@playwright/test";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
export async function signIn(page, user, otp = null) {
  const password = parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD;
  const auth = await page.request.post("/api/v1/auth/login", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { user, password },
  });
  expect(auth.ok(), user + " HTTP " + auth.status()).toBeTruthy();
  if (otp) {
    const { challenge } = (await auth.json()).data;
    if (challenge) {
      const verified = await page.request.post("/api/v1/auth/otp/verify", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { challenge, code: otp() },
      });
      expect(verified.ok()).toBeTruthy();
    }
  }
}
export async function review(page, w, name, selector) {
  await page.evaluate(() => document.fonts.ready);
  for (const xl of [true, false]) {
    const issues = await page.evaluate(
      ({ xl, selector }) => {
        document.querySelector(".frame").classList.toggle("xl", xl);
        return [
          document.documentElement.scrollWidth > innerWidth,
          ...Array.from(document.querySelectorAll(selector))
            .filter(
              (el) =>
                el.offsetWidth &&
                (el.offsetWidth < 44 ||
                  el.offsetHeight < 44 ||
                  el.scrollWidth > el.clientWidth + 2),
            )
            .map((el) => el.innerText || el.title || el.tagName),
        ];
      },
      { xl, selector },
    );
    expect(issues, name + " " + w + " xl=" + xl).toEqual([false]);
  }
  if (process.env.FRAME_REVIEW)
    await page.screenshot({
      path: "audit-reports/fresh-ui/step-02-frame/" + name + "-" + w + ".png",
    });
}
