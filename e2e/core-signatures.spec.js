import { say, languageNames } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { TOTP, Secret } from "otpauth";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
let db;
usePersonalServer((server) => {
  db = server.db;
});
const part = ".mySignature";
// The authenticator of the person, set up over the same session.
async function authenticator(page) {
  const post = async (path, data = {}) => {
    const res = await page.request.post("/api/v1/auth/totp/" + path, {
      data,
      headers: { "Idempotency-Key": crypto.randomUUID() },
    });
    expect(res.ok()).toBe(true);
    return (await res.json()).data;
  };
  const { secret } = await post("setup"),
    maker = new TOTP({ secret: Secret.fromBase32(secret) });
  await post("confirm", { code: maker.generate() });
  // The next code of the same authenticator. One code works once.
  return () => maker.generate({ timestamp: Date.now() + 30000 });
}
everySize("My signature", async (page, w) => {
  page.setDefaultTimeout(20000);
  const shot = (name) =>
    page.screenshot({
      path: "audit-reports/fresh-ui/00-core/" + name + "-" + w + ".png",
    });
  // The two phone sizes share one database: 390 px draws and approves.
  if (w === 360) {
    await projectSession(page, "rajesh.b");
    await page.goto("/#/me");
    const m = page.locator(part);
    await expect(m).toContainText("Your signature is kept");
    await m.getByText("Where my signature was used").click();
    await expect(m).toContainText("CS-0016");
    await m.scrollIntoViewIfNeeded();
    await review(page, w, "", part);
    await inTelugu(page);
    await page.reload();
    await expect(m).toContainText(say("te", "Your signature is kept"));
    await review(page, w, "", part);
    await page.unrouteAll();
    return;
  }
  await projectSession(page, "venkat.s");
  const code = await authenticator(page);
  await page.goto("/#/me");
  const m = page.locator(part);
  await m.getByRole("button", { name: "Add your signature" }).click();
  const pad = m.getByRole("img", { name: "Place to sign" });
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox(),
    at = (x, y) => [box.x + box.width * x, box.y + box.height * y];
  await page.mouse.move(...at(0.2, 0.6));
  await page.mouse.down();
  for (const [x, y] of [
    [0.3, 0.2],
    [0.4, 0.8],
    [0.55, 0.3],
    [0.7, 0.7],
  ])
    await page.mouse.move(...at(x, y), { steps: 4 });
  await page.mouse.up();
  await expect(m.locator(".signatureBox img")).toBeVisible();
  const save = m.getByRole("button", { name: "Save my signature" });
  await m.getByLabel("Authenticator code").fill(code());
  await expect(save).toBeDisabled();
  await m.getByRole("checkbox").check();
  await review(page, w, "", part);
  await shot("signature-draw");
  await save.click();
  await expect(m).toContainText("Your signature is kept");
  // The approve page says where it goes, and the paper shows it.
  await page.goto("/#/proc/comparisons?project=NH44-B");
  const proc = page.locator(".procPage");
  await proc
    .locator(".treeRow")
    .filter({ hasText: "CS-0021" })
    .getByRole("button")
    .click();
  await expect(page.locator(".wfSignature")).toHaveText(
    "Your signature goes into the box Approved by",
  );
  await shot("signature-approve");
  await page
    .locator(".protocol")
    .getByRole("button", { name: "Approve", exact: true })
    .first()
    .click();
  await expect(page.locator(".wfSignature")).toHaveCount(0);
  await proc.getByRole("button", { name: "Print" }).click();
  const sheet = page.getByRole("dialog", { name: "Print" }),
    paper = sheet.locator(".paperPages svg").last();
  await expect(paper).toContainText("Venkat S");
  await expect(paper.locator("image")).toHaveCount(2);
  await sheet.screenshot({
    path: "audit-reports/fresh-ui/00-core/signature-paper-" + w + ".png",
  });
  // The code of the paper opens its check page without a login.
  const { check_code } = db
    .prepare(
      "SELECT check_code FROM sig_signatures WHERE doc_no='CS-0021' LIMIT 1",
    )
    .get();
  await page.context().clearCookies();
  await page.goto("about:blank");
  await page.goto("/#check?" + check_code);
  const check = page.locator(".checkPaper");
  await expect(check).toContainText("Matches");
  await expect(check).toContainText("CS-0021");
  await expect(check).not.toContainText("Venkat");
  await check.getByRole("button", { name: languageNames.te }).click();
  await expect(check).toContainText(say("te", "Matches"));
  await shot("signature-check");
});
