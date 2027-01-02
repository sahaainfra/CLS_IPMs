import {scheduledLetters} from "./modules/ctr/balanceLetters.js";
import {scheduledReminders} from "./modules/bill/reminders.js";
import {withBill} from "./modules/bill/index.js";
import {scheduledFinance} from "./modules/ctr/financeAlerts.js";
import {scheduledDebitNotes} from "./modules/ctr/debitNotes.js";
import {withCtr} from "./modules/ctr/index.js";
import {scheduledRegistrations} from "./modules/ctr/registrationLife.js";
import {scheduledReleases} from "./modules/bill/moneyWithClient.js";
import {scheduledMilestones} from "./modules/proj/milestones.js";
import {scheduledRates} from "./modules/plant/rates.js";
import {withPlant} from "./modules/plant/service.js";
import {scheduledServices} from "./modules/plant/serviceBills.js";
import {scheduledOps} from "./modules/ops/index.js";
import {scheduledUpdates} from "./modules/updates/index.js";
import {scheduledInv} from "./modules/inv/reminders.js";
import {scheduledTests} from "./modules/qa/lots.js";
import { scheduledNotices } from "./modules/qa/witness.js";
import {scheduledSafety} from "./modules/hse/inspections.js";
import {modelReading} from "./modules/bim/reading.js";
import {scheduledPermits} from "./modules/hse/permitBoard.js";
import { escalate } from "./modules/qa/inspect.js";
import {scheduledCalendar} from "./modules/core/holidaySources.js";
import {scheduledTakeBack} from "./modules/fin/books/vouchers.js";
import {scheduledAccruals} from "./modules/fin/accruals.js";
import {scheduledPostings} from "./modules/fin/engine.js";
import {completeLinks} from "./modules/fin/documents.js";
import {scheduledCuring} from "./modules/qa/curing.js";
import {scheduledWeather} from "./modules/qa/weather.js";
import {scheduledPartyCheck} from "./modules/fin/parties/check.js";
import {scheduledPartyLetters} from "./modules/fin/parties/letters.js";
import {scheduledPayrollPlant} from "./modules/fin/payrollPlant.js";
import {scheduledGuarantees} from "./modules/fin/guarantees/alerts.js";
import {completeGuarantees} from "./modules/fin/guarantees/register.js";
import {completeAlerts,scheduledAlerts} from "./platform/notify/approval-alerts/queue.js";
import {scheduledAssets} from "./modules/fin/assets/months.js";
import {scheduledCharges} from "./modules/fin/centres/machines.js";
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
  // What the server does every minute, one job a line. A job that fails never stops
  // the next one.
  const jobs = [
    ["Debit notes failed", () => scheduledDebitNotes(withCtr({db,config}))],
    ["Balance confirmations failed", () => scheduledLetters(withCtr({db,config}))],
    ["Retention review failed", () => scheduledFinance({db,config})],
    ["Registration review failed", () => scheduledRegistrations({db,config})],
    ["Milestone review failed", () => scheduledMilestones({db,config})],
    ["Monthly machine rates failed", () => scheduledRates({db,config})],
    ["Service reminders failed", () => scheduledServices(withPlant({db,config}))],
    ["Retention of the client failed", () => scheduledReleases(withBill({db,config}))],
    ["IT operations failed", () => scheduledOps({db,config})],
    ["Monthly and leave updates failed", () => scheduledUpdates({db,config})],
    ["Reminders of Stores failed", () => scheduledInv({db,config})],
    ["Tests that are due by days failed", () => scheduledTests({db,config})],
    ["Curing days that were missed failed", () => scheduledCuring({db,config})],
    ["Weather of the pours failed", () => scheduledWeather({db,config})],
    ["Notices of tests to the client failed", () => scheduledNotices({db,config})],
    ["Safety equipment that is over failed", () => scheduledSafety({db,config})],
    ["Permits that end soon failed", () => scheduledPermits({db,config})],
    ["Requests that wait too long failed", () => escalate({db,config})],
    ["Calendar update failed", () => scheduledCalendar({db,config})],
    ["Monthly charge of own machines failed", () => scheduledCharges({db,config})],
    ["Employer share and concrete charge failed", () => scheduledPayrollPlant({db,config})],
    ["Depreciation of the month failed", () => scheduledAssets({db,config})],
    ["Accruals to take back failed", () => scheduledTakeBack({db,config})],
    ["Review of guarantees failed", () => scheduledGuarantees({db,config})],
    ["Accruals of the month failed", () => scheduledAccruals({db,config})],
    ["Postings failed", () => scheduledPostings({db,config})],
    ["Check of the party ledgers failed", () => scheduledPartyCheck({db,config})],
    ["Balance letters of Accounts failed", () => scheduledPartyLetters({db,config})],
    ["Approval alerts failed", () => scheduledAlerts({db,config})],
    ["Reminders to the client failed", () => scheduledReminders(withBill({db,config}))],
  ];
  // The papers that were saved before the chain was kept take their links once.
  try {
    completeLinks({ db, config });
  } catch (error) {
    console.error("Links of papers failed", error.message);
  }
  // The guarantees that were saved before the register of Accounts take their number.
  try {
    completeGuarantees({ db, config });
  } catch (error) {
    console.error("Register of guarantees failed", error.message);
  }
  // The groups of the chat, and the papers whose approval is told in them.
  try {
    completeAlerts({ db, config });
  } catch (error) {
    console.error("Groups of the approval alerts failed", error.message);
  }
  if (config.mode !== "test") {
    const tick = () => {
      for (const [words, run] of jobs)
        try {
          run();
        } catch (error) {
          console.error(words, error.message);
        }
    };
    tick();
    setInterval(tick, 60000).unref();
  }
  // Model files are read one by one, each in a process of its own.
  const bimReading = modelReading({ db, config });
  bimReading.wake();
  const server = createApp({ db, config, bimReading }).listen(
    config.port,
    config.host,
  );
  await once(server, "listening");
  console.log("CLS API listening on port", config.port);
  let vite;
  const close = async () => {
    await vite?.close();
    bimReading.stop();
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
