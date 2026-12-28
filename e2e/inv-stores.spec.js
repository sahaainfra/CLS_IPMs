import { expect, test } from "@playwright/test";
import { usePersonalServer } from "./personal-fixture";
import { identity } from "../src/server/platform/authz/index.js";
import { runClose } from "../src/server/modules/updates/close.js";
import { withInv } from "../src/server/modules/inv/index.js";
import { withUpdates } from "../src/server/modules/updates/index.js";
import { everySize, noCutText } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { inTelugu, review } from "./fin-review";

const now = "2027-01-04T06:00Z",
  root = ".storesPage",
  fresh = "NEW-C",
  codes = [];
let db;
// A third project with people and no store yet, a Quality Manager, and the
// month close of December.
function setup(fixture) {
  db = fixture.db;
  const one = (sql, ...v) => db.prepare(sql).get(...v);
  const copy = (table, where, change) => {
    const row = { ...one(`SELECT * FROM ${table} WHERE ${where}`), ...change };
    db.prepare(
      `INSERT INTO ${table}(${Object.keys(row).join()}) VALUES(${Object.keys(
        row,
      )
        .map(() => "?")
        .join()})`,
    ).run(...Object.values(row));
  };
  copy("proj_projects", "code='LVR-A'", {
    id: "e2e-" + fresh,
    code: fresh,
    number: "C-NEW",
    name: "Riverside homes",
  });
  const user = (login) => one("SELECT * FROM iam_users WHERE login=?", login);
  for (const [login, role, change] of [
    ["naresh.p", "SK", { project_id: fresh }],
    ["ramesh.p", "PM", { project_id: fresh }],
    ["kiran.j", "SE", { role_code: "QCMGR", project_id: "LVR-A" }],
  ])
    copy(
      "iam_assignments",
      `role_code='${role}' AND user_id='${user(login).id}' AND deleted_at IS NULL`,
      { id: "e2e-" + login + role, ...change },
    );
  const deps = withUpdates(
    withInv({ ...fixture, clock: () => Date.parse(now) }),
  );
  runClose(deps, identity(db, user("mahesh.r")), "2026-12");
}
usePersonalServer(
  setup,
  () => Date.parse(now),
  (m) => codes.push(m.code),
);
const code = () => codes.at(-1);
const shoot = (page, w) => (name) =>
  page.screenshot({
    path: "audit-reports/fresh-ui/ERP-072A/" + name + "-" + w + ".png",
    fullPage: true,
    style: ".frame{position:relative}.frame .bottom{position:absolute}",
  });
// What the owner measured: the logo of the heading, the words of a section bar
// on its centre line, and nothing cut.
async function measured(page) {
  await noCutText(page);
  const faults = await page.evaluate(() => {
    const list = [],
      box = (el) => el.getBoundingClientRect(),
      middle = (r) => r.top + r.height / 2;
    for (const el of document.querySelectorAll(".pageHeader svg"))
      if (el.checkVisibility() && box(el).width > 32)
        list.push("logo " + box(el).width);
    for (const bar of document.querySelectorAll(".deskToggle"))
      if (bar.checkVisibility()) {
        const words = bar.querySelector("span");
        if (Math.abs(middle(box(words)) - middle(box(bar))) > 2)
          list.push("bar " + words.textContent);
      }
    return list;
  });
  expect(faults).toEqual([]);
}
async function look(page, w, name, telugu = false) {
  await review(page, w, name, root);
  await measured(page);
  await shoot(page, w)(name + (telugu ? "-te" : ""));
}
const visible = (page, name) =>
  page.getByRole("button", { name, exact: true }).filter({ visible: true });
everySize(
  "Stores and bins: the first store of a project",
  async (page, w) => {
    const p = page.locator(root),
      sheet = page.locator("dialog[open]"),
      rows = p.locator(".treeRow");
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await page.unroute("**/api/v1/auth/me");
    // Both phone widths share a server, so each starts without a store.
    db.prepare(
      "UPDATE inv_stores SET deleted_at='2027-01-04T05:00:00Z',code=code||id WHERE project_id=?",
    ).run(fresh);
    await projectSession(page, "naresh.p", code);
    for (const path of ["/inv/grn", "/inv/opening-stock"]) {
      await page.goto("/#" + path + "?project=" + fresh);
      await expect(p.locator(".storesNone")).toContainText(
        "No store in this project yet",
      );
    }
    await look(page, w, "no-store");
    await p.getByRole("button", { name: "Add a store" }).first().click();
    await expect(sheet).toContainText("Add a store");
    await sheet.getByLabel("Name").fill("Riverside main store");
    await sheet.getByLabel("Code").fill("NEW-M" + w);
    await look(page, w, "store-add");
    await sheet.getByLabel("Storekeeper").selectOption({ label: "Naresh P" });
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Riverside main store");
    await rows.getByRole("button").first().click();
    await sheet.getByLabel("Bin code").fill("A-01");
    await sheet.getByLabel("Name of the bin").fill("Cement shed");
    await sheet.getByRole("button", { name: "Add a bin" }).click();
    await expect(sheet.locator(".storesBins li")).toContainText("Cement shed");
    await sheet.getByRole("button", { name: "Rename A-01" }).click();
    await sheet.locator(".storesBins li input").fill("Cement shed 1");
    await sheet
      .locator(".storesBins li")
      .getByRole("button", { name: "Save" })
      .click();
    await expect(sheet.locator(".storesBins li")).toContainText(
      "Cement shed 1",
    );
    await look(page, w, "store-edit");
    await sheet.getByRole("button", { name: "Close the store" }).click();
    await expect(rows).toContainText("Closed");
    await rows.getByRole("button").first().click();
    await sheet.getByRole("button", { name: "Open the store again" }).click();
    await expect(rows).toContainText("Active");
    // The stores of Lakeview.
    await page.goto("/#/inv/stores?project=LVR-A");
    await expect(rows.filter({ hasText: "LVR-MS" })).toContainText(
      "Main store",
    );
    await look(page, w, "stores");
    // Others read the same page.
    await projectSession(page, "ramesh.p", code);
    await page.goto("/#/inv/stores?project=LVR-A");
    await expect(rows.filter({ hasText: "LVR-MS" })).toBeVisible();
    await expect(visible(page, "Add a store")).toHaveCount(0);
    await inTelugu(page);
    await page.reload();
    await expect(p.locator("h1")).toHaveText("స్టోర్లు, బిన్‌లు");
    await look(page, w, "stores", true);
  },
  200000,
);
everySize(
  "A receipt in bags, kept in tonnes",
  async (page, w) => {
    const p = page.locator(root);
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await page.unroute("**/api/v1/auth/me");
    await projectSession(page, "naresh.p", code);
    await page.goto("/#/inv/grn?project=LVR-A");
    await p
      .getByRole("button", { name: /^Receive PO-0412/ })
      .first()
      .click();
    await p.getByLabel("Delivered (bag)").fill("16");
    await p.getByLabel("Accepted (bag)").fill("15");
    await p.getByLabel(/^The rest/).selectOption("REJECTED");
    await p.getByLabel("Reason").selectOption("Damaged");
    await expect(p).toContainText("In stock: 0.800 t");
    await expect(p).toContainText("In stock: 0.750 t");
    const made = p.getByLabel("Manufacture date");
    if (await made.count()) await made.fill("2026-12-28");
    await p.getByLabel("Challan no.").fill("DC-BAG" + w);
    const photo = p
      .locator(".storesPhotos > div", { hasText: "Challan" })
      .locator("input");
    await photo.setInputFiles("seeds/demo/challan.png");
    await expect(visible(page, "Post receipt")).toBeEnabled();
    // The bar with the buttons lies over the end of a long form until it is
    // scrolled there.
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await measured(page);
    await review(page, w, "receipt-bags-form", root);
    await shoot(page, w)("receipt-bags-form");
    await visible(page, "Post receipt").click();
    await expect(p.locator(".pageHeader .status")).toHaveText(
      "On quality hold",
    );
    const line = p.locator(".storesLines");
    for (const words of ["15.000 bag", "0.750 t", "1.000 bag", "0.050 t"])
      await expect(line).toContainText(words);
    await expect(line).toContainText("₹4,635.00");
    await look(page, w, "receipt-bags");
    await inTelugu(page);
    await page.reload();
    await expect(line).toContainText("0.750");
    await look(page, w, "receipt-bags", true);
  },
  200000,
);
everySize(
  "What needs a test, by the Quality Manager",
  async (page, w) => {
    const p = page.locator(root),
      marks = p.locator(".storesMarks"),
      sheet = page.locator("dialog[open]");
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await page.unroute("**/api/v1/auth/me");
    await projectSession(page, "kiran.j", code);
    await page.goto("/#/inv/settings/quality-hold?project=LVR-A");
    const first = marks.locator("li").first(),
      status = first.locator(".status");
    await expect(status).toHaveText(/Needs a test|No test needed|Not decided/);
    await look(page, w, "needs-test");
    const was = await status.innerText(),
      next = was === "Needs a test" ? "No test needed" : "Needs a test";
    await first.getByRole("button", { name: /^Change/ }).click();
    await sheet.getByLabel("Test before use").selectOption({ label: next });
    await sheet.getByLabel("Reason").fill("The client asks for this at " + w);
    await look(page, w, "needs-test-change");
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(status).toHaveText(next);
    await marks.getByLabel("Find an item to mark").fill("cement");
    await expect(
      marks.locator("li", { hasText: /cement/i }).last(),
    ).toBeVisible();
    // Others see the marks without the buttons.
    await projectSession(page, "naresh.p", code);
    await page.goto("/#/inv/settings/quality-hold?project=LVR-A");
    await expect(status).toHaveText(next);
    await expect(marks.getByRole("button", { name: /^Change/ })).toHaveCount(0);
    await inTelugu(page);
    await page.reload();
    await expect(marks).toContainText("టెస్ట్");
    await look(page, w, "needs-test", true);
  },
  200000,
);
everySize(
  "Stores in the month close",
  async (page, w) => {
    const close = page.locator(".closeDetails");
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await page.unroute("**/api/v1/auth/me");
    await projectSession(page, "ramesh.p", code);
    await page.goto("/#/inv?project=LVR-A");
    await expect(close.locator("summary")).toContainText("Month close");
    await close.locator("summary").click();
    await expect(close).toContainText("No stock count in the month");
    await review(page, w, "month-close", ".storesHome");
    await shoot(page, w)("month-close");
    await inTelugu(page);
    await page.reload();
    await close.locator("summary").click();
    await expect(close).toContainText("ఈ నెలలో స్టాక్ లెక్కించలేదు");
    await review(page, w, "month-close-te", ".storesHome");
    await shoot(page, w)("month-close-te");
  },
  150000,
);

test("A store that is in use refuses a used code and its closing", async ({
  page,
}) => {
  const rows = page.locator(root + " .treeRow"),
    sheet = page.locator("dialog[open]");
  await page.clock.setFixedTime(now);
  await projectSession(page, "naresh.p", code);
  await page.goto("/#/inv/stores?project=LVR-A&q=new");
  await sheet.getByLabel("Name").fill("A second main store");
  await sheet.getByLabel("Code").fill("lvr-ms");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByRole("alert")).toContainText("LVR-MS is the code of");
  await page.keyboard.press("Escape");
  await rows.filter({ hasText: "LVR-MS" }).getByRole("button").first().click();
  await expect(sheet.getByLabel("Code", { exact: true })).toBeDisabled();
  await sheet.getByRole("button", { name: "Close the store" }).click();
  await expect(sheet.getByRole("alert")).toHaveText(
    "The store has stock. Finish it before you close the store",
  );
  await measured(page);
});
