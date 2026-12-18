import { loadDemo } from "../seeds/demo/index.js";
export const demo = loadDemo({ ERP_DEMO_SEED: "true", NODE_ENV: "test" });
