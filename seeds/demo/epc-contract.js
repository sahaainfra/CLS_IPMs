// A client contract that is no part of the demo of two projects: a government EPC of two
// parts (civil and E&M) without any advance, as in the NIT of the template of ERP-132. The
// server tests and the browser tests load the template into it, and ptc-sandbox.js makes the
// contract of the NIT from it.
import { demoContract } from "./proj-setup.js";
import { toClauses } from "../../src/client/modules/proj/contractTerms.js";
import { withMdm } from "../../src/server/modules/mdm/index.js";
import { access, rows, withProjects } from "../../src/server/modules/proj/provision.js";
import { baseline, saveSetup } from "../../src/server/modules/proj/setup.js";
import { atomic, store } from "../../src/server/modules/updates/store.js";
const absent = "Not in contract";
export const testProject = "TST-EPC";
export function epcContract(base, changes = {}, place = {}) {
  const deps = withProjects(withMdm(base)),
    s = store(deps, { companyId: "CLS", userId: "CLS:sravani.t" }),
    { code, number, name } = { code: testProject, number: 90, name: "Test EPC", ...place },
    valuePaise = changes.contract?.valuePaise ?? 60000000000;
  atomic(deps.db, () => {
    const { id, created_at, created_by, updated_at, updated_by, version, ...like } =
      s.one("SELECT * FROM proj_projects WHERE company_id=? AND code='NH44-B'", s.c);
    s.save("proj_projects", { ...like, number, code, name, value_paise: valuePaise });
    for (const [login, role] of [
      ["sravani.t", "PCMGR"],
      ["harish.n", "BILLMGR"],
      ["venkat.s", "PM"],
      ["mahesh.r", "PD"],
    ])
      if (
        !s.one(
          "SELECT 1 FROM iam_assignments WHERE company_id=? AND user_id=? AND role_code=? AND (project_id IS NULL OR project_id=?) AND deleted_at IS NULL",
          s.c,
          "CLS:" + login,
          role,
          code,
        )
      )
        s.save("iam_assignments", { project_id: code, user_id: "CLS:" + login, role_code: role });
    const p = demoContract(1, 18);
    p.basics = { ...p.basics, code, name };
    Object.assign(p.contract, {
      contractNo: "TST/EPC/2026/01",
      valuePaise,
      guaranteePct: 5,
      mobAdvancePct: null,
      advanceInterest: null,
      recoveryBand: null,
      retentionPct: null,
      retentionRelease: null,
      deviationPct: 30,
      ...changes.contract,
    });
    p.milestones = p.milestones.map((m) => ({ ...m, withheldPct: absent }));
    p.terms = {
      ...p.terms,
      "Performance guarantee": { Rule: "5 % of the contract value" },
      Retention: absent,
      "Mobilisation advance": absent,
      "Secured advance": absent,
      "Security deposit": { Percent: "2.5", Method: "Each part on its own" },
      "Minimum interim bill": { Amount: "8000000" },
      "Quantity variation": [
        { item: "Cement", Plus: "3", Minus: "3" },
        { item: "Bitumen", Plus: "2.5", Minus: "0" },
        { item: "Steel", Plus: "2", Minus: "2" },
      ],
      "Billing basis": [
        { item: "Civil works", Value: "480000000", Basis: "Stage-wise % of work" },
        { item: "E&M works", Value: "120000000", Basis: "Stage-wise % of work" },
      ],
      "Payment stages": [
        { item: "C1", Name: "Civil", Weight: "100", Part: "Civil works" },
        { item: "E1", Name: "Services", Weight: "100", Part: "E&M works" },
      ],
      "Points to raise": [],
      ...changes.terms,
    };
    const maker = s.person("CLS:sravani.t"),
      ctx = () => access(deps, maker, "project", code);
    saveSetup(ctx(), p, null, "Execution", "APPROVED");
    baseline(ctx(), toClauses(p.terms));
    const pack = rows(s, "proj_records", code).find((r) => r.kind === "PACK");
    s.save("proj_records", { state: "APPROVED" }, pack);
  });
  return s.one("SELECT * FROM proj_contracts WHERE company_id='CLS' AND project_id=?", code);
}
