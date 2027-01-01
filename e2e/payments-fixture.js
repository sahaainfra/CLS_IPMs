import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { Secret, TOTP } from "otpauth";
import { seedAccountsPeople } from "../seeds/demo/users.js";
import { seedPayables } from "../seeds/demo/payables.js";
import { seedPayments } from "../seeds/demo/payments.js";
import { seedPostings } from "../seeds/demo/postings.js";
import { bigEnough, noCutText, noOverflow } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { projectSession } from "./two-projects-fixture";
// What the two specs of payments share: the demo with its books, its bills and
// its payments, one session for each person, and the check of a page.
export const seedMoney = ({ db, config }) => {
  const { DEMO_PASSWORD: password } = parseEnv(
    readFileSync(".env.example", "utf8"),
  );
  seedAccountsPeople(db, { ...config, password });
  seedPostings(db, config);
  seedPayables(db, config);
  seedPayments(db, config);
};
export const button = (root, name) =>
  root.getByRole("button", { name, exact: true });
export function people(mail) {
  const sessions = new Map(),
    secrets = new Map();
  return {
    async as(page, user) {
      if (sessions.has(user)) {
        await page.goto("about:blank");
        await page.context().clearCookies();
        await page.context().addCookies(sessions.get(user));
        return;
      }
      await projectSession(page, user, mail);
      sessions.set(user, await page.context().cookies());
    },
    /** The next code of the person's authenticator, set up at the first use. */
    async code(page, user, clock) {
      const at = () => clock.now(),
        post = async (path, data = {}) => {
          const res = await page.request.post("/api/v1/auth/totp/" + path, {
            data,
            headers: { "Idempotency-Key": crypto.randomUUID() },
          });
          expect(res.ok()).toBe(true);
          return (await res.json()).data;
        };
      if (!secrets.has(user)) {
        const { secret } = await post("setup"),
          maker = new TOTP({ secret: Secret.fromBase32(secret) });
        secrets.set(user, maker);
        await post("confirm", { code: maker.generate({ timestamp: at() }) });
      }
      // One code works once, so the clock goes on.
      clock.pass(60000);
      return secrets.get(user).generate({ timestamp: at() });
    },
  };
}
export function reviewer(page, w, prompt = "ERP-166") {
  return async (name = null, full = true) => {
    for (const large of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
      await noOverflow(page);
      await bigEnough(page);
      const still = await page.addStyleTag({
        content: ".payPage .phoneAction{position:static!important}",
      });
      await noCutText(page);
      await still.evaluate((e) => e.remove());
      await designD(page);
    }
    if (full) await page.evaluate(() => scrollTo(0, 0));
    if (name)
      await page.screenshot({
        path: "audit-reports/fresh-ui/" + prompt + "/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main],.phoneAction{position:static!important}",
        }),
      });
  };
}
