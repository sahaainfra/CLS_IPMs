import { enableDemoFlags } from "../../src/server/modules/core/flags.js";
export function seedFlags(db, config) {
  enableDemoFlags(db, "CLS", config);
}
