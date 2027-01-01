// The billing types that this ERP has, one a line. A new type is a folder beside these
// with the functions of adapter.js, and its line here. Mixed is no type: it is a contract
// whose parts carry different types.
import { registerBillingType } from "./adapter.js";
import { boq } from "./boq/index.js";
import { stage } from "./stage/index.js";
import { milestone } from "./milestone/index.js";
registerBillingType(boq);
registerBillingType(stage);
registerBillingType(milestone);
export * from "./adapter.js";
