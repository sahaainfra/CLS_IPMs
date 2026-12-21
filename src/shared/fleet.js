export const fleetPages = [
  [
    "pm-schedule",
    "PM Schedule",
    "నివారణ నిర్వహణ షెడ్యూల్",
    "plant.register.view",
    "ff.plant.p1705",
    "MPS",
  ],
  [
    "job-cards",
    "Job Cards",
    "పని కార్డులు",
    "plant.register.view",
    "ff.plant.p1705",
    "MJC",
  ],
  [
    "hire-agreements",
    "Hire Agreements",
    "అద్దె ఒప్పందాలు",
    "plant.fleet.costs",
    "ff.plant.p1706",
    "MHA",
  ],
  [
    "hire-bill",
    "Compute Hire Bill",
    "అద్దె బిల్లు లెక్కింపు",
    "plant.fleet.costs",
    "ff.plant.p1706",
    "MHB",
  ],
  [
    "hire-comparison",
    "Hire Cost vs Owned Cost",
    "అద్దె, సొంత ఖర్చుల పోలిక",
    "plant.fleet.costs",
    "ff.plant.p1706",
    "",
  ],
  [
    "fleet-tower",
    "Fleet Control Tower",
    "యంత్రాల నియంత్రణ కేంద్రం",
    "plant.register.view",
    "ff.plant.p1707",
    "",
  ],
  [
    "owning-cost",
    "Owning and Operating Cost",
    "యాజమాన్య, నిర్వహణ ఖర్చు",
    "plant.fleet.costs",
    "ff.plant.p1707",
    "MOC",
  ],
  [
    "replacement",
    "Replacement Candidates",
    "మార్చవలసిన యంత్రాలు",
    "plant.fleet.costs",
    "ff.plant.p1707",
    "",
  ],
  [
    "capacity",
    "Resource Capacity Heat-map",
    "వనరుల సామర్థ్య పటం",
    "plant.allocation.view",
    "ff.plant.p1707",
    "",
  ],
  [
    "shortage-surplus",
    "Shortage and Surplus",
    "కొరత, మిగులు",
    "plant.allocation.view",
    "ff.plant.p1707",
    "",
  ],
  [
    "resource-plans",
    "Resource Plan Scenario",
    "వనరుల ప్రణాళిక",
    "plant.allocation.view",
    "ff.plant.p1707",
    "MRP",
  ],
].map(([key, label, te, permission, flag, series]) => ({
  key,
  label,
  te,
  permission,
  flag,
  series,
  path: "/plant/" + key,
}));
export const fleetPage = (k) => fleetPages.find((p) => p.key === k);
export const fleetReports = Object.fromEntries(
  fleetPages
    .filter((p) => !p.series || ["owning-cost", "hire-bill"].includes(p.key))
    .map((p) => ["plant-" + p.key, p.permission]),
);
export const equipmentLink = (project, id, tab = "details") =>
  "/plant/equipment?" + new URLSearchParams({ project, id, tab });
