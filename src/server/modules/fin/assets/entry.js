import { centreCodes } from "../centres/places.js";
import { machineOption } from "../../../../shared/finCentres.js";
import { dimensionFields, newBook, PostingFault } from "../engine.js";
import { optionValue } from "../options.js";
import { check } from "../../eng/validators.js";
// The lines of an entry of the register: each account and its dimensions as they
// are in force on the day. What an account asks for and the register does not know
// stops the entry with its reason. Nothing is guessed.
export function bookLines(s, day, lines) {
  const b = newBook(s);
  try {
    return lines
      .filter((l) => l.debitPaise || l.creditPaise)
      .map(({ account, ...l }) => {
        const rules = b.dimensions(account, day),
          line = { ...l, accountId: b.account(account, day) };
        for (const [dimension, field] of Object.entries(dimensionFields)) {
          check(
            rules[dimension] !== "MANDATORY" || line[field],
            409,
            "Account " + account + " needs a dimension that this entry does not have",
          );
          if (rules[dimension] === "NOT_ALLOWED") line[field] = null;
        }
        return line;
      });
  } catch (e) {
    if (e instanceof PostingFault)
      check(false, 409, e.message + " " + (e.facts.account ?? ""));
    throw e;
  }
}
/** The wear of an own machine is a cost of the machine while the projects pay its
 * hire, so a project never carries it twice. Otherwise the project carries it.
 * The line keeps the project where the machine worked in both cases. */
export function wearCentre(s, { machine, project }) {
  const m = machine && s.find("plant_machines", machine);
  if (!m || m.hired || !optionValue(s, machineOption, { projectId: project }).on)
    return {};
  const code = centreCodes.machine(m.code);
  return { costCentre: code, profitCentre: code };
}
/** The entry of some parts of wear of one project on one day. */
export function wearLines(s, day, parts) {
  const less = new Map();
  for (const p of parts)
    less.set(p.wearAccount, (less.get(p.wearAccount) ?? 0) + p.paise);
  return bookLines(s, day, [
    ...parts.map((p) => ({
      account: p.account,
      debitPaise: p.paise,
      project: p.project,
      machine: p.machine,
      reference: p.reference,
      ...wearCentre(s, p),
    })),
    ...[...less].map(([account, paise]) => ({
      account,
      creditPaise: paise,
      project: parts[0].project,
    })),
  ]);
}
