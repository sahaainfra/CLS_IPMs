import { subtotal } from "../../src/server/modules/est/provision.js";
import { snapshot } from "../../src/server/modules/est/documents.js";
import {
  reviewEvidence,
  REVIEW_ITEMS,
  saveReview,
} from "../../src/server/modules/est/review.js";
import { saveSheet } from "../../src/server/modules/est/sheets.js";
import { linesOf } from "../../src/server/modules/est/provision.js";
export function seedEstimatePages(g, r) {
  const { s } = g,
    p = r.project_id,
    lake = p === "LVR-A";
  if (
    s.one(
      "SELECT id FROM est_versions WHERE company_id=? AND estimate_id=?",
      s.c,
      r.id,
    )
  )
    return;
  const prior = linesOf(r)
    .slice(0, -1)
    .map((l, i) =>
      i === 0 ? { ...l, quantity_milli: l.quantity_milli + 1000 } : l,
    );
  const { overhead = 0, contingency = 0, escalation = 0 } = r.settings;
  snapshot(
    s,
    {
      ...r,
      selling_paise: Math.round(
        (subtotal(prior) * (100000 + overhead + contingency + escalation)) /
          100000,
      ),
    },
    r.revision - 1,
    prior,
  );
  const review = {
    version: r.version,
    reviewVersion: 0,
    checks: lake ? REVIEW_ITEMS : ["Quantities", "Indirects"],
    sensitivity: 5000,
    assumptions: [
      lake
        ? "Slab work uses a single tower crane"
        : "Bored piles assume dry access",
    ],
  };
  if (r.state === "SUBMITTED") {
    // Lakeview is an existing submission. Load the evidence that accompanied it.
    s.save("est_reviews", {
      estimate_id: r.id,
      project_id: p,
      estimate_version: r.version,
      evidence: JSON.stringify(reviewEvidence(g, review)),
      checks: JSON.stringify(review.checks),
      assumptions: JSON.stringify(review.assumptions),
      sensitivity_milli: review.sensitivity,
      discount_milli: 0,
      state: "DRAFT",
    });
  } else saveReview(g, r, review, false);
  const common = {
    projectId: p,
    wbsId: s.one(
      "SELECT id FROM proj_wbs WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
      p,
    ).id,
  };
  const sheet = {
    ...common,
    code: lake ? "TO-001" : "TO-002",
    title: lake ? "Tower A · slab concrete" : "Pile cap · foundations",
  };
  const line = (mark, material, quantityMilli, factorMilli, materialUnit) => ({
    mark,
    material,
    quantityMilli,
    factorMilli,
    unit: "m³",
    materialUnit,
  });
  const firstLine = line(
    lake ? "S1" : "P1",
    lake ? "M30 concrete" : "M35 concrete",
    lake ? 186000 : 142000,
    1020,
    "m³",
  );
  const prev = saveSheet(g, "takeoff", {
    ...sheet,
    lines: [
      { ...firstLine, quantityMilli: firstLine.quantityMilli - 10000 },
      line("F1", "Formwork", 12000, 3000, "m²"),
    ],
  });
  saveSheet(g, "takeoff", {
    ...sheet,
    ...prev,
    lines: [
      firstLine,
      line("R1", "Reinforcement", firstLine.quantityMilli, 105000, "kg"),
    ],
  });
  saveSheet(g, "bbs", {
    ...common,
    code: lake ? "BBS-001" : "BBS-002",
    title: lake ? "Slab reinforcement" : "Pile cage reinforcement",
    lines: [8, 10, 12, 16, 20, 25, 32].map((diameter, i) => ({
      mark: (lake ? "S" : "P") + "-" + (i + 1),
      diameter,
      shape: ["Stirrup", "U", "L", "Straight"][i % 4],
      a: i ? 2400 : 650,
      b: 380,
      c: 300,
      count: (lake ? 36 : 48) + i * 2,
      allowance: i ? 0 : 80,
    })),
  });
}
