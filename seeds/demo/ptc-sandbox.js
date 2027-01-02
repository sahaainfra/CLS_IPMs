// PTC Shivpuri NIT, a template test and not a live project (ERP-146, ERP-148): the contract
// NIT-PTC-T on the project SBX-PTC, paid by the stages of the tender. Its two schedules come
// from the templates through the protocol, like those of any contract. It is no part of the
// demo, whose totals are those of two projects: `npm run seed:demo -- --tender-sandbox`.
import { putSettings } from "../../src/server/modules/bill/options.js";
import { withBill } from "../../src/server/modules/bill/index.js";
import { getMaster, loadStageTemplate } from "../../src/server/modules/bill/stageMaster.js";
import { files } from "../../src/server/modules/core/files/service.js";
import { withMdm } from "../../src/server/modules/mdm/index.js";
import { withProjects } from "../../src/server/modules/proj/provision.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { stageChangeType } from "../../src/shared/billStages.js";
import { epcContract } from "./epc-contract.js";
import { pdfPage } from "./engg.js";
export const sandboxProject = "SBX-PTC";
// The quoted figures: the civil part is item 1.1 ₹31,13,28,357.00 and item 2.1 ₹7,16,09,715.00.
const civil = 31132835700 + 7160971500,
  services = 11527073600,
  // Short, because the project picker of a phone has one line for it.
  name = "PTC Shivpuri NIT (test)";
export function seedPtcSandbox({ db, config }) {
  if (!config.demo || !["development", "test"].includes(config.mode)) throw Error("Demo seeding disabled");
  const time = { now: Date.parse("2026-12-17T11:00:00+05:30") },
    deps = withBill(withProjects(withMdm({ db, config, clock: () => time.now }))),
    s = store(deps, { companyId: "CLS", userId: "seed" }),
    who = (login) => s.person("CLS:" + login);
  if (s.one("SELECT 1 FROM proj_projects WHERE company_id=? AND code=?", s.c, sandboxProject)) return 0;
  const start = s.one("SELECT total_changes() n").n;
  return atomic(db, () => {
    epcContract(
      deps,
      {
        contract: { contractNo: "NIT-PTC-T", valuePaise: civil + services },
        terms: {
          "Billing basis": [
            { item: "Civil works", Value: String(civil / 100), Basis: "Stage-wise % of work" },
            { item: "E&M works", Value: String(services / 100), Basis: "Stage-wise % of work" },
          ],
        },
      },
      { code: sandboxProject, number: 91, name },
    );
    putSettings(deps, {
      actor: who("venkat.s"),
      params: {},
      query: {},
      body: { key: "bill.opt.stage_part_claim", value: true, projectId: sandboxProject, reason: "The tender pays a stage pro rata to the work done" },
    });
    const maker = who("harish.n"),
      flow = workflow(deps),
      line = (y, size, text) => `BT /F1 ${size} Tf 60 ${y} Td (${text}) Tj ET\n`,
      { places } = getMaster(deps, { actor: maker, query: { projectId: sandboxProject } });
    for (const [i, key] of ["NIT-PTC-CIVIL", "NIT-PTC-EM"].entries()) {
      const fileId = files(deps).generatedPdf(
          maker,
          { projectId: sandboxProject, name: key + "-tender-page.pdf", purpose: "OTHER" },
          pdfPage(line(760, 15, "Stages of payment of the tender") + line(734, 11, "NIT 33/EEPCD/BPL/26-27, template " + key) + line(712, 10, "Demonstration paper of a template test. Not a live project."), 595, 842),
          "sandbox-paper-" + key,
        ).id,
        { id } = loadStageTemplate(deps, { actor: maker, body: { partId: places[0].parts[i].id, key, fileId, reason: "The schedule of the tender for this part" } }, "sandbox-" + key);
      for (const login of ["venkat.s", "mahesh.r"]) {
        time.now += 3600000;
        const { taskId } = flow.protocol(who(login), { docType: stageChangeType, docId: id });
        flow.transition(who(login), taskId, "act", { action: "approve" }, "sandbox-" + key + login);
      }
    }
    return s.one("SELECT total_changes() n").n - start;
  });
}
