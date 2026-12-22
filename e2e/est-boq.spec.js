import { expect } from "@playwright/test";
import { usePersonalServer } from "./personal-fixture";

import { estimateSession } from "./estimate-session";
import { everySize } from "./cls-page-helpers";
usePersonalServer(undefined, () => Date.parse("2026-12-22T06:00:00Z"));
everySize(
  "Estimates BOQ",
  async (page, w) => {
    const { root, open, id } = await estimateSession(page, w);
    await open("import", "est/import?project=NH44-B", "Paste BOQ");
    await root
      .locator("textarea")
      .fill(
        [1, 2, 3, 4, 5]
          .map(
            (n) =>
              "09\tBridge\t09." +
              w.toString().slice(0, 2) +
              n +
              "\tPile\tm\t" +
              (n === 5 ? "bad" : "2") +
              "\t100",
          )
          .join("\n"),
      );
    await root.getByRole("button", { name: "Check", exact: true }).click();
    await expect(root).toContainText("1 Problem rows");
    await root.getByRole("button", { name: "Add", exact: true }).click();
    await expect(root).toContainText("Items added");
    const path = "est/estimate?project=LVR-A&id=" + id;
    await open("items", path + "&q=LVR-A.03.004", "6,651.56");
    await expect(root).toContainText("Not priced (14)");
  },
  420000,
);
