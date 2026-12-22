import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
const view = "est.estimate.view",
  cost = "est.estimate.cost",
  analysis = "mdm.analyse.view",
  review = "est.review.view";
const group = (name, chain, permission, entries) =>
  entries.map(([key, title, fields, extra = []]) => ({
    key,
    title,
    group: name,
    chain,
    permissions: [view, ...permission, ...extra],
    columns: fields.split("|").map((field) => {
      const [key, label, type = "text"] = field.split(":");
      return {
        key,
        label,
        type,
        width: ["title", "words", "note", "source"].includes(key)
          ? 32
          : ["wbs", "project", "estimate", "code", "name"].includes(key)
            ? 20
            : 15,
      };
    }),
  }));
const ref =
  "wbs:WBS code|code:Item|title:Description|unit:Unit|quantity:Quantity";
const id = "estimate:Estimate|project:Project|version:Version";
const resource =
  "project:Project|name:Resource|unit:Unit|quantity:Quantity|amount:Cost:money";
export const catalog = [
  ...group(
    "Estimates",
    "estimate",
    [],
    [
      [
        "estimate-register",
        "Estimate register",
        id +
          "|items:Items|selling:Selling:money|margin:Margin %|status:Status|owner:With",
      ],
      [
        "priced-boq",
        "Priced BOQ",
        ref + "|rate:Rate:money|amount:Amount:money",
      ],
      [
        "cost-abstract",
        "Abstract of cost by section",
        "wbs:WBS code|title:Section|items:Items|cost:Cost:money|selling:Selling:money",
        [cost],
      ],
      [
        "version-comparison",
        "Version comparison",
        "wbs:WBS code|code:Item|title:Description|before:Previous version|after:Version|oldQty:Previous qty|quantity:Quantity|oldRate:Previous rate:money|rate:Rate:money|delta:Change:money",
        [cost],
      ],
      [
        "bid-summary",
        "Bid price summary",
        id +
          "|cost:Cost:money|net:Selling:money|gst:GST:money|bid:Bid value:money|words:Bid value in words",
        [cost, review],
      ],
      [
        "assumptions",
        "Assumptions, inclusions and exclusions",
        id + "|kind:Type|note:Details",
        [review],
      ],
    ],
  ),
  ...group(
    "Client BOQ",
    "estimate",
    [],
    [
      [
        "client-comparison",
        "Client rate against our rate",
        ref +
          "|client:Client rate:money|rate:Our rate:money|percent:Difference %|word:Comparison|check:Band",
      ],
      [
        "pricing-gaps",
        "Items not priced or out of date",
        ref + "|status:Status|analysis:Analysis",
      ],
    ],
  ),
  ...group(
    "Rate analysis",
    "rates",
    [analysis, cost],
    [
      [
        "rate-analysis",
        "Rate analysis sheet",
        "code:Analysis|group:Group|name:Component|unit:Unit|quantity:Quantity|waste:Waste %|rate:Rate:money|amount:Amount:money|source:Source",
      ],
      [
        "analysis-register",
        "Rate analysis register",
        "code:Analysis|project:Project|version:Version|title:Work item|basis:Basis|day:Effective:date|cost:Direct:money|rate:Unit rate:money|status:Status",
      ],
      [
        "rate-impact",
        "Rate change impact",
        "project:Project|name:Resource|code:Analysis|estimate:Estimate|oldRate:Original rate:money|rate:Current rate:money|delta:Unit change:money|impact:BOQ change:money",
      ],
      [
        "schedule-comparison",
        "Analysis against schedule of rates",
        "project:Project|code:Analysis|title:Work item|edition:Edition and year|schedule:Schedule item|indexed:Indexed rate:money|rate:Our rate:money|percent:Difference %",
      ],
    ],
  ),
  ...group(
    "Resources",
    "estimate",
    [cost],
    [
      ["resource-summary", "Resource summary by type", "kind:Type|" + resource],
      [
        "material-gst",
        "Material requirement with GST by HSN",
        "project:Project|hsn:HSN|name:Material|quantity:Quantity|unit:Unit|taxable:Taxable:money|gst:GST %|cgst:CGST:money|sgst:SGST:money|igst:IGST:money|total:Total:money",
      ],
      ["machine-hours", "Machine hours and cost", resource],
      ["labour-days", "Labour mandays by trade", resource],
      [
        "plant-concrete",
        "Concrete by grade",
        "grade:Grade|plant:Plant|" + resource + "|rate:Cost per m³:money",
      ],
    ],
  ),
  ...group(
    "Rates",
    "rates",
    [analysis, cost],
    [
      [
        "rate-library",
        "Rate library with sources",
        "project:Project|code:Code|name:Resource|kind:Type|unit:Unit|rate:Rate:money|source:Source|day:Effective:date|level:Level",
      ],
      [
        "wage-rates",
        "Labour wage rates used",
        "project:Project|name:Trade|day:Effective:date|unit:Unit|rate:Wage rate:money|source:Source|quantity:Mandays",
        ["hr.worker.view"],
      ],
    ],
  ),
  ...group(
    "Take-off",
    "estimate",
    ["est.takeoff.view", "est.bb.view"],
    [
      [
        "takeoff-bbs",
        "Take-off and bar bending summary",
        "project:Project|wbs:WBS|code:Sheet|title:Member|diameter:Bar size (mm)|unit:Unit|quantity:Quantity|bars:Bars|kg:Weight (kg)",
      ],
    ],
  ),
];
export const estimatePermissions = Object.fromEntries(
  catalog.map((r) => [r.key, r.permissions.at(-1)]),
);
export function permitted(g, r) {
  const flags = ["ff.est.p0901"];
  if (r.chain === "rates") flags.push("ff.mdm.p0606", "ff.mdm.p0603");
  if (r.permissions.includes(review)) flags.push("ff.est.p0903");
  if (r.group === "Take-off") flags.push("ff.est.p0902");
  return (
    flags.every((k) => isEnabled(g.deps.db, k, g.deps.config.mode, g.s.c)) &&
    g.projects.every(({ code: projectId }) =>
      r.permissions.every((k) => can(g.actor, k, { projectId })),
    )
  );
}
