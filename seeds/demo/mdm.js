import { master, withMdm } from "../../src/server/modules/mdm/index.js";
import { ensureSeries } from "../../src/server/modules/core/numbering/service.js";
import { identity } from "../../src/server/platform/authz/index.js";
import { workflow } from "../../src/server/platform/workflow/service.js";
export function seedMdmRows(db, config) {
  if (!config.demo || !["test", "development"].includes(config.mode))
    throw Error("Demo seeding disabled");
  const deps = withMdm({ db, config }),
    protocol = workflow(deps);
  const actor = (login) =>
    identity(
      db,
      db
        .prepare("SELECT * FROM iam_users WHERE company_id='CLS' AND login=?")
        .get(login),
    );
  const [gopal, padma, admin, ravi, manager, cfo] = [
    "gopal.r",
    "padma.l",
    "admin.cls",
    "ravi.s",
    "lakshmi.v",
    "suresh.b",
  ].map(actor);
  for (const [prefix, next_no] of [
    ["BLK", 128],
    ["BRG", 12],
    ["ITM", 6421],
  ])
    ensureSeries(db, {
      companyId: "CLS",
      series: "item:" + prefix,
      createPermission: "mdm.item.create",
      next_no,
    });
  for (const a of [true, false]) {
    const projectId = a ? "LVR-A" : "NH44-B",
      items = master(deps, gopal, projectId),
      suppliers = master(deps, padma, projectId);
    const itemCode = (i) =>
      a && i <= 2
        ? i === 1
          ? "CEM-00004"
          : "CEM-00019"
        : "ITM-" + String((a ? 0 : 3980) + i).padStart(5, "0");
    for (let i = 1; i <= (a ? 3980 : 2440); i++) {
      const missing = i <= (a ? 15 : 8);
      items.importItem({
        code: itemCode(i),
        name:
          a && i <= 2
            ? "Cement OPC 53 grade"
            : "Precast unit " + (i <= (a ? 18 : 10) ? Math.ceil(i / 2) : i),
        hsn: missing && i % 2 ? null : a && i <= 2 ? "2523" : "6810",
        gst: missing && !(i % 2) ? null : "GST18",
      });
    }
    function add(service, entry) {
      const step = service.submit(entry);
      if (!step) return;
      const key = "mdm-" + projectId + entry.key;
      const checked = protocol.transition(
        manager,
        step.taskId,
        "act",
        { action: "approve" },
        key + "-check",
      );
      if (["supplier", "rate", "bank"].includes(entry.kind))
        protocol.transition(
          cfo,
          checked.taskId,
          "act",
          entry.kind === "bank"
            ? { action: "return", comment: entry.reference }
            : { action: "approve" },
          key + "-decision",
        );
    }
    for (let i = 0; i < (a ? 5 : 3); i++)
      add(items, {
        key: "new" + i,
        kind: "request",
        title:
          "New item: " +
          (i
            ? "Precast channel " + i
            : a
              ? "AAC block 600 × 200 × 150"
              : "elastomeric bearing 500 × 400"),
        series: a ? "item:BLK" : "item:BRG",
        reference: a ? "asked by stores" : "for MR-0207",
        due: i ? "2026-12-24" : a ? "2026-12-19" : "2026-12-20",
        owner: gopal,
      });
    for (let i = 0; i < (a ? 9 : 5); i++) {
      const code = itemCode(i * 2 + 1),
        duplicate = itemCode(i * 2 + 2);
      add(items, {
        key: "pair" + i,
        kind: "duplicate",
        title:
          "Duplicate: " +
          (a && !i ? "Cement OPC 53 grade" : "Precast unit " + (i + 1)),
        code,
        duplicate,
        reference: code + " and " + duplicate,
        due: i ? "2026-12-26" : "2026-12-15",
        owner: admin,
      });
    }
    if (a)
      add(suppliers, {
        key: "tiles",
        kind: "supplier",
        title: "Supplier: Sri Balaji Tiles",
        reference: "GST and bank checked",
        gstChecked: 1,
        bankChecked: 1,
        due: "2026-12-17",
        owner: padma,
      });
    else {
      add(suppliers, {
        key: "change",
        kind: "bank",
        title: "Supplier bank change: Krishna Piling",
        reference: "Needs 2 people to check",
        checks: 2,
        due: "2026-12-21",
        owner: padma,
      });
      add(items, {
        key: "steel",
        kind: "rate",
        title: "Rate update: Fe 550D steel",
        reference: "₹62,400 per t from 1 Jan · quotation",
        rate: 6240000,
        effective: "2027-01-01",
        due: "2026-12-16",
        owner: ravi,
      });
    }
  }
}
