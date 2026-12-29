import {scheduledLetters} from "./modules/ctr/balanceLetters.js";
import {scheduledFinance} from "./modules/ctr/financeAlerts.js";
import {scheduledDebitNotes} from "./modules/ctr/debitNotes.js";
import {withCtr} from "./modules/ctr/index.js";
import {scheduledRegistrations} from "./modules/ctr/registrationLife.js";
import {scheduledMilestones} from "./modules/proj/milestones.js";
import {scheduledRates} from "./modules/plant/rates.js";
import {withPlant} from "./modules/plant/service.js";
import {scheduledServices} from "./modules/plant/serviceBills.js";
import {scheduledOps} from "./modules/ops/index.js";
import {scheduledUpdates} from "./modules/updates/index.js";
import {scheduledInv} from "./modules/inv/reminders.js";
import {scheduledTests} from "./modules/qa/lots.js";
import {scheduledCalendar} from "./modules/core/holidaySources.js";
import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serverConfig } from "./platform/config/index.js";
import { openDatabase, migrateUp } from "./platform/db/index.js";
import { createApp } from "./app.js";
import { seedDemo } from "../../seeds/demo/index.js";
import { once } from "node:events";
const config = serverConfig();
if (config.mode === "test" && config.path === ":memory:") {
  const folder = mkdtempDisposableSync(join(tmpdir(), "cls-test-files-"));
  config.fileRoot = folder.path;
  process.once("exit", () => folder.remove());
}
const db = openDatabase(config.path);
try {
  if (["development", "test"].includes(config.mode)) migrateUp(db);
  if (config.demo) seedDemo(db, config);
  if(config.mode!=="test"){const tick=()=>{try{scheduledDebitNotes(withCtr({db,config}))}catch(error){console.error("Debit notes failed",error.message)}try{scheduledLetters(withCtr({db,config}))}catch(error){console.error("Balance confirmations failed",error.message)}try{scheduledFinance({db,config})}catch(error){console.error("Retention review failed",error.message)}try{scheduledRegistrations({db,config})}catch(error){console.error("Registration review failed",error.message)}try{scheduledMilestones({db,config})}catch(error){console.error("Milestone review failed",error.message)}try{scheduledRates({db,config})}catch(error){console.error("Monthly machine rates failed",error.message)}try{scheduledServices(withPlant({db,config}))}catch(error){console.error("Service reminders failed",error.message)}try{scheduledOps({db,config})}catch(error){console.error("IT operations failed",error.message)}try{scheduledUpdates({db,config})}catch(error){console.error("Monthly and leave updates failed",error.message)}try{scheduledInv({db,config})}catch(error){console.error("Reminders of Stores failed",error.message)}try{scheduledTests({db,config})}catch(error){console.error("Tests that are due by days failed",error.message)}try{scheduledCalendar({db,config})}catch(error){console.error("Calendar update failed",error.message)}}; tick();setInterval(tick,60000).unref()}
  const server = createApp({ db, config }).listen(
    config.port,
    config.host,
  );
  await once(server, "listening");
  console.log("CLS API listening on port", config.port);
  let vite;
  const close = async () => {
    await vite?.close();
    server.close(() => db.close());
  };
  process.once("SIGTERM", close);
  process.once("SIGINT", close);
  if (process.argv[2] === "--vite") {
    try {
      const { createServer } = await import("vite");
      const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
      vite = await createServer({
        server: {
          host: process.argv.includes("--host") ? arg("--host") : "127.0.0.1",
          port: process.argv.includes("--port") ? Number(arg("--port")) : 5173,
          strictPort: true,
          // Uploaded evidence and local databases are never Vite source files.
          watch: { ignored: ["**/data/files/**", "**/data/*.sqlite*"] },
        },
      });
      await vite.listen();
      vite.printUrls();
    } catch (error) {
      server.close();
      throw error;
    }
  }
} catch (error) {
  db.close();
  throw error;
}
