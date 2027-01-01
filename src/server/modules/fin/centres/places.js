import { machineOption } from "../../../../shared/finCentres.js";
import { optionValue } from "../options.js";
// Where a line of the books belongs. Income and cost of a project are in the
// centre of the project. The own machines, the concrete plant and the head
// office are centres of their own.
// The accounts of the first chart that say it, with their names: a company may
// have one of them under another code.
const accounts = {
  machineCost: ["560006", "Machinery repairs and spares"],
  machineRecovery: ["560013", "Recovery of own machines"],
  plantCost: ["560010", "Cost of the concrete plant"],
  plantRecovery: ["560019", "Recovery of the concrete plant"],
  headOffice: ["560005", "Head office overheads"],
  share: ["560021", "Share of the head office cost"],
  shared: ["560022", "Head office cost shared with projects"],
  clearing: ["160011", "Clearing between projects"],
};
/** @returns {Record<keyof typeof accounts,string>} the code of each account in this company */
export function centreAccounts(s) {
  const own = s.all(
    "SELECT code,name FROM fin_accounts WHERE company_id=? AND level='ACCOUNT' AND name IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL",
    s.c,
    JSON.stringify(Object.values(accounts).map(([, name]) => name)),
  );
  return /** @type {any} */ (
    Object.fromEntries(
      Object.entries(accounts).map(([key, [code, name]]) => [
        key,
        own.find((a) => a.name === name && a.code.startsWith(code.slice(0, 4)))
          ?.code ?? code,
      ]),
    )
  );
}
export const centreCodes = {
  machine: (code) => "EQ." + code,
  plant: (project) => "RMC." + project,
  office: (department) => (department ? "HO." + department : "HO"),
};
/** Answers the cost centre and the profit centre of a line. A line of the
 * balance sheet has none. The journal keeps them, so a later change of an
 * option or a machine never moves a cost that is in the books.
 * @param {any} s */
export function centreBook(s) {
  const A = centreAccounts(s),
    same = (code) => ({ costCentre: code, profitCentre: code });
  return (/** @type {any} */ l) => {
    const { code, kind } = s.find("fin_accounts", l.accountId) ?? {};
    if (!["INCOME", "EXPENSE"].includes(kind)) return {};
    if (l.machine && [A.machineCost, A.machineRecovery].includes(code)) {
      const m = s.find("plant_machines", l.machine);
      if (
        m &&
        !m.hired &&
        // With the option off a repair stays a cost of the project.
        (code === A.machineRecovery ||
          optionValue(s, machineOption, { projectId: m.project_id }).on)
      )
        return same(centreCodes.machine(m.code));
    }
    if (l.project && [A.plantCost, A.plantRecovery].includes(code))
      return same(centreCodes.plant(l.project));
    if (!l.project || [A.headOffice, A.shared].includes(code))
      return {
        costCentre: centreCodes.office(l.department),
        profitCentre: centreCodes.office(),
        // Its cost comes to a project only as a share of a run.
        office: true,
      };
    return same(l.project);
  };
}
