import { readFileSync } from "node:fs";
import { loadConfig } from "../../src/server/platform/config/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
import { files } from "../../src/server/modules/core/files/service.js";
import {
  createAsset,
  createPaper,
} from "../../src/server/modules/fin/assets/papers.js";
import {
  confirmMonth,
  monthPage,
} from "../../src/server/modules/fin/assets/months.js";
import {
  createVoucher,
  submitVoucher,
} from "../../src/server/modules/fin/books/vouchers.js";
import {
  createChange,
  withFinance as withChanges,
} from "../../src/server/modules/fin/changes.js";
import { withFinance } from "../../src/server/modules/fin/index.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
import { assetPaper, blockKind, classKind, openingKind } from "../../src/shared/finAssets.js";
import { voucherEntity, voucherType } from "../../src/shared/finBooks.js";
import { changeType } from "../../src/shared/finance.js";
// The fixed assets of the demo, through the services. The lives and the rates are
// demo values: each row says so until the accountant confirms it. Naveen K enters,
// Lakshmi V and Suresh B approve. The machines are those of the Machine Master.
const picture = readFileSync(new URL("./challan.png", import.meta.url)),
  accounts = { assetAccount: "100003", wearAccount: "100009", costAccount: "550001" },
  block = "PM15",
  life = (name, years) => ({
    name,
    effectiveFrom: "2026-04-01",
    method: "SLM",
    lifeMonths: years * 12,
    residualBp: 500,
    secondShiftBp: 5000,
    ...accounts,
    taxBlock: block,
    confirmed: false,
    state: "ACTIVE",
  }),
  rows = [
    {
      kind: blockKind,
      key: block,
      values: {
        name: "Plant and machinery 15 %",
        effectiveFrom: "2026-04-01",
        rateBp: 1500,
        additionalBp: 0,
        shortDays: 180,
        shortBp: 5000,
        confirmed: false,
        state: "ACTIVE",
      },
    },
    { kind: openingKind, key: block, values: { year: 2026, amountPaise: 18400000000 } },
    { kind: classKind, key: "CONCRETING", values: life("Concreting machines", 12) },
    { kind: classKind, key: "EARTHMOVING", values: life("Earth-moving machines", 9) },
    { kind: classKind, key: "CRANES", values: life("Cranes", 15) },
  ],
  // What each was worth on 1 Nov 2026, so that the books show the demo figures.
  opened = [
    { key: "crane", name: "Tower crane", project: "LVR-A", tag: "TC-2", classCode: "CRANES", usedOn: "2023-01-10", costPaise: 2400000000, openingWearPaise: 525121735, taxOpeningPaise: 1473900000 },
    { key: "excavator", name: "Excavator", project: "NH44-B", tag: "EX-4", classCode: "EARTHMOVING", usedOn: "2023-08-01", costPaise: 920000000, openingWearPaise: 293710145, taxOpeningPaise: 540000000 },
    { key: "pump", name: "Concrete pump CP-0002", project: "LVR-A", tag: null, classCode: "CONCRETING", usedOn: "2017-06-15", costPaise: 280000000, openingWearPaise: 196508985, taxOpeningPaise: 62000000 },
  ];
export function seedAssets(db, config = loadConfig(process.env)) {
  if (!config.demo || !["development", "test"].includes(config.mode))
    throw Error("Demo seeding disabled");
  return atomic(db, () => {
    let at = "2026-12-18T06:25:00Z";
    const clock = () => Date.parse(at),
      deps = withFinance(withChanges({ db, config, clock })),
      s = store(deps, { companyId: "CLS", userId: "system" }),
      person = (login) => s.person("CLS:" + login),
      naveen = person("naveen.k"),
      count = () => s.one("SELECT total_changes() n").n,
      before = count();
    if (s.one("SELECT 1 FROM fin_assets WHERE company_id=? LIMIT 1", s.c)) return 0;
    const approve = (docType, docId, name, comment) => {
      for (const who of ["lakshmi.v", "suresh.b"]) {
        const f = workflow(deps),
          { taskId } = f.protocol(person(who), { docType, docId });
        f.transition(
          person(who),
          taskId,
          "act",
          { action: "approve", comment },
          "demo-" + name + "-" + who,
        );
      }
    };
    const change = createChange(
      deps,
      naveen,
      {
        reason: "Demo lives and rates, the accountant confirms them",
        items: rows,
      },
      "demo-FMC-assets",
    );
    approve(changeType, change.id, "FMC-assets", "Demo values, to be confirmed by the accountant");
    const service = files(deps);
    function voucher(name, body, caption) {
      const v = createVoucher(deps, naveen, body, "demo-voucher-" + name),
        photo = service.generatedSitePhoto(
          naveen,
          { projectId: body.projectId, name: name + ".png", purpose: "OTHER" },
          picture,
          "demo-voucher-photo-" + name,
        );
      service.attach(
        naveen,
        {
          entityType: voucherEntity,
          entityId: v.id,
          fileId: photo.id,
          kind: "PROOF",
          caption,
          purpose: "OTHER",
        },
        "demo-voucher-attach-" + name,
      );
      submitVoucher(deps, naveen, v.id, "demo-voucher-send-" + name);
      approve(voucherType, v.id, "voucher-" + name, "Checked with its papers");
    }
    for (const project of ["LVR-A", "NH44-B"]) {
      const own = opened.filter((x) => x.project === project),
        cost = own.reduce((n, x) => n + x.costPaise, 0),
        wear = own.reduce((n, x) => n + x.openingWearPaise, 0);
      voucher(
        "assets-" + project,
        {
          projectId: project,
          day: "2026-10-31",
          reason: "OPENING",
          narration: "Opening balance of the machines of the project on 31 Oct 2026",
          lines: [
            { account: "100003", debitPaise: cost },
            { account: "100009", creditPaise: wear },
            { account: "310001", creditPaise: cost - wear },
          ],
        },
        "Fixed asset list signed by the auditor",
      );
    }
    voucher(
      "mixers",
      {
        projectId: "LVR-A",
        day: "2026-11-20",
        reason: "OTHER",
        reasonWords: "Machines bought on an equipment loan",
        narration: "Two transit mixers bought for Lakeview, paid by the equipment loan",
        lines: [
          { account: "110001", debitPaise: 960000000 },
          { account: "200002", creditPaise: 960000000 },
        ],
      },
      "Invoice and delivery challan of two transit mixers",
    );
    const machine = (project, tag) =>
        s.one(
          "SELECT id FROM plant_machines WHERE company_id=? AND project_id=? AND site_tag=?",
          s.c,
          project,
          tag,
        ).id,
      made = (name, body) => {
        const { id } = createAsset(deps, naveen, body, "demo-asset-" + name);
        approve(assetPaper, paperOf(id).id, "asset-" + name, "Checked with its papers");
        return id;
      },
      paperOf = (id) =>
        s.one(
          "SELECT * FROM fin_asset_papers WHERE asset_id=? AND state='SUBMITTED'",
          id,
        ),
      ids = Object.fromEntries(
        opened.map(({ key, project, tag, ...x }) => [
          key,
          made(key, {
            ...x,
            projectId: project,
            origin: "OPENING",
            openingOn: "2026-11-01",
            machineId: tag && machine(project, tag),
            reason: "From the opening balances of 31 Oct 2026",
          }),
        ]),
      ),
      bought = s.one(
        `SELECT l.id FROM fin_journal_lines l JOIN fin_journals j ON j.id=l.journal_id JOIN fin_accounts a ON a.id=l.account_id
         WHERE l.company_id=? AND a.code='110001' AND l.debit_paise=960000000 AND j.source_type=?`,
        s.c,
        voucherType,
      ).id;
    for (const tag of ["EQ-10", "EQ-11"])
      made("mixer-" + tag, {
        projectId: "LVR-A",
        name: "Transit mixer",
        classCode: "CONCRETING",
        machineId: machine("LVR-A", tag),
        usedOn: "2026-11-20",
        costs: [{ lineId: bought, part: "PRICE", amountPaise: 480000000 }],
        reason: "Bought on the equipment loan, put to use on 20 Nov",
      });
    at = "2026-12-18T06:40:00Z";
    confirmMonth(deps, person("lakshmi.v"), {
      month: "2026-11",
      totalPaise: monthPage(deps, person("lakshmi.v"), { month: "2026-11" }).totalPaise,
      openRates: true,
    });
    const pump = s.find("fin_assets", ids.pump);
    createPaper(
      deps,
      naveen,
      pump.id,
      {
        kind: "OUT",
        version: pump.version,
        day: "2026-12-02",
        way: "SALE",
        moneyPaise: 65000000,
        gstCode: "GST18",
        partner: "KEH",
        reason: "The old concrete pump was sold after the new one came",
      },
      "demo-asset-pump-sale",
    );
    approve(assetPaper, paperOf(pump.id).id, "asset-pump-sale", "Checked with the sale note");
    return count() - before;
  });
}
