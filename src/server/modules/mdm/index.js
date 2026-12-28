import { mount } from "./routes.js";
export { register, master, withMdm } from "./service.js";
export const mdm = {
  code: "mdm",
  routePrefix: "/mdm",
  tables: [
    "ra_sor_books",
    "ra_sor_items",
    "mdm_items",
    "mdm_work",
    "mdm_item_profiles",
    "mdm_changes",
    "mdm_catalog",
    "mdm_states",
    "mdm_label_settings",
    "mdm_tax_terms",
    "mdm_item_specs",
    "mdm_item_units",
    "mdm_tds_sections",
    "mdm_tds_forms",
    "mdm_currencies",
    "mdm_exchange_rates",
    "mdm_banks",
    "mdm_payment_terms",
  ],
  mount,
};
