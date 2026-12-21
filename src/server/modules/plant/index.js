import "./close.js";
import { mount } from "./routes.js";
export { withPlant, readPlant } from "./service.js";
export const plant = {
  code: "plant",
  routePrefix: "/plant",
  tables: [
    "plant_rent_rules",
    "plant_hire_rates",
    "plant_rent_drafts",
    "plant_tank_receipts",
    "plant_machine_units",
    "plant_shift_details",
    "plant_meter_photos",
    "plant_fuel_receipts",
    "plant_fuel_reviews",
    "plant_rate_settings",
    "plant_cost_splits",
    "plant_hire_terms",
    "plant_library_rates",
    "plant_rate_runs",
    "plant_actions",
    "plant_paper_types",
    "plant_documents",
    "plant_profiles",
    "plant_entries",
    "plant_machines",
    "plant_records",
    "plant_weekly_use",
    "plant_checks",
    "plant_reconciliations",
  ],
  mount,
};
