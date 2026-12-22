import { expect } from "@playwright/test";
import { usePersonalServer } from "./personal-fixture";

import { estimateSession } from "./estimate-session";
import { everySize } from "./cls-page-helpers";
usePersonalServer(undefined, () => Date.parse("2026-12-22T06:00:00Z"));
everySize(
  "Estimates rates",
  async (page, w) => {
    const { root, open } = await estimateSession(page, w);
    await open("machines", "est/rates?project=all&tab=machines", "Changed");
    await expect(root).toContainText("1,960.00");
    await open("materials", "est/rates?project=LVR-A&tab=materials", "212.40");
    await open(
      "plant",
      "est/rates?project=LVR-A&tab=plant&period=2026-11",
      "Plant cost received",
    );
    await open("labour", "est/rates?project=LVR-A&tab=labour", "Ask HR");
  },
  420000,
);
