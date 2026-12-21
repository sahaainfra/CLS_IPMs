export const pages = [
  [
    "control",
    "Plant control room",
    "ప్లాంట్ నియంత్రణ గది",
    "rmc.requisition.view",
    "ff.rmc.p2002",
  ],
  [
    "plants",
    "Batching Plants",
    "కాంక్రీట్ ప్లాంట్లు",
    "rmc.register.view",
    "ff.rmc.p2003",
  ],
  [
    "mix-designs",
    "Mix Designs",
    "మిశ్రమ నమూనాలు",
    "rmc.register.view",
    "ff.rmc.p2003",
  ],
  [
    "requisitions",
    "Concrete Requisitions",
    "కాంక్రీట్ అభ్యర్థనలు",
    "rmc.requisition.view",
    "ff.rmc.p2002",
  ],
  [
    "production",
    "Production Schedule",
    "ఉత్పత్తి ప్రణాళిక",
    "rmc.register.view",
    "ff.rmc.p2003",
  ],
  [
    "batches",
    "Batch Records",
    "బ్యాచ్ రికార్డులు",
    "rmc.register.view",
    "ff.rmc.p2002",
  ],
  [
    "delivery-tickets",
    "Delivery Tickets",
    "డెలివరీ టికెట్లు",
    "rmc.register.view",
    "ff.rmc.p2002",
  ],
  [
    "receipt",
    "Ticket Receipt at Site",
    "సైట్‌లో స్వీకరణ",
    "rmc.ticket.view",
    "ff.rmc.p2005",
  ],
  [
    "consumption",
    "Theoretical vs Actual Consumption",
    "అంచనా, వాస్తవ వినియోగం",
    "rmc.register.view",
    "ff.rmc.p2002",
  ],
  [
    "costing",
    "Batching Plant Costing",
    "ప్లాంట్ ఖర్చులు",
    "rmc.cost.view",
    "ff.rmc.p2004",
  ],
  [
    "cost-report",
    "Cost per m³ by Grade",
    "గ్రేడ్ వారీగా ఘన మీటరు ఖర్చు",
    "rmc.cost.view",
    "ff.rmc.p2004",
  ],
  [
    "transfer-rates",
    "Internal Transfer Rates",
    "అంతర్గత బదిలీ ధరలు",
    "rmc.cost.view",
    "ff.rmc.p2004",
  ],
].map(([key, label, te, permission, flag]) => ({
  key,
  label,
  te,
  permission,
  flag,
  path: "/rmc/" + key,
}));
export const pageFor = (k) => pages.find((p) => p.key === k);
export const materials = {
  cement: "Cement",
  stone20: "20 mm",
  stone10: "10 mm",
  sand: "M-sand",
  admixture: "Admixture",
};
export const rmcReports = Object.fromEntries(
  pages.map((p) => ["rmc-" + p.key, p.permission]),
);
