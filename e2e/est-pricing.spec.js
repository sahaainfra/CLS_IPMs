import { expect } from "@playwright/test";

import { usePersonalServer } from "./personal-fixture";

import { estimateSession } from "./estimate-session";
import { everySize } from "./cls-page-helpers";
usePersonalServer(undefined, () => Date.parse("2026-12-22T06:00:00Z"));
everySize(
  "Estimates cost build-up",
  async (page, w) => {
    const { root, open, ra, id } = await estimateSession(page, w);
    await open(
      "builder",
      "admin/rate-analyses/analysis?project=LVR-A&id=" + ra.id,
      "New version",
    );
    await expect(root).toContainText("5,834.70");
    await expect(root).toContainText("4,957.20");
    const path = "est/estimate?project=LVR-A&id=" + id;
    for (const [tab, label] of Object.entries({
      summary: "Below target",
      indirects: "Site establishment",
      risks: "Programme delay",
      approvals: "View full estimate",
    }))
      await open(tab, path + "&tab=" + tab, label);
    await open("review", "est/review?project=LVR-A&id=" + id, "Checklist");
    await open("bid", "est/bid-price?project=LVR-A&id=" + id, "Bid value");
  },
  420000,
);
