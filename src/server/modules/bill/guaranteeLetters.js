// The letters about guarantees and released money (ERP-140), in the company letter format.
// The ERP writes and prints them. It sends nothing: a person sends the letter on paper or by
// mail and then records the day and the number.
import { guaranteeKinds, partLabels, requestType } from "../../../shared/billGuarantees.js";
import { rupees } from "../../../shared/billDeductions.js";
import { longDay, printPaper } from "../core/documentFormats.js";
import { partnerOf } from "../fin/posting/parts.js";
const clientName = (g, contract) => partnerOf(g.s, contract.client_code)?.name ?? contract.client_code;
// A guarantee that the register knows only by its name is called by that name.
const named = (x) =>
  (x.number.startsWith(guaranteeKinds[x.kind]) ? x.number[0].toLowerCase() + x.number.slice(1) : "bank guarantee " + x.number) + (x.bank ? " of " + x.bank : "") + " for " + rupees(x.amount_paise);
// r: { kind, amountPaise, untilOn, part, note }; x: the guarantee; given: the guarantee that
// we give for a release.
export function writeLetter(g, contract, r, { guarantee: x = null, given = null, before = null, outstandingPaise = null } = {}) {
  const client = clientName(g, contract),
    under = "contract " + contract.contract_no,
    work = g.projects[0].name,
    bank = { name: x?.bank ? "The Branch Manager, " + x.bank : "The Branch Manager" },
    completed = r.part && "The " + partLabels[r.part] + ".";
  const text = {
    RENEW: () => ({
      to: bank,
      subject: "Extension of " + named(x),
      paras: [
        `We gave ${client} the ${named(x)} under ${under} (${work}).${x.valid_to ? " It is valid to " + longDay(x.valid_to) + "." : ""}`,
        before && `The contract needs it longer: the ${before.what === "COMPLETION" ? "completion of the work is due" : "defects period ends"} on ${longDay(before.on)}.`,
        `Please extend it to ${longDay(r.untilOn)} for the same amount and send us the amendment.`,
      ],
    }),
    REDUCE: () => ({
      to: { name: client },
      subject: "Reduction of the mobilisation advance guarantee",
      paras: [
        `You hold the ${named(x)} against the mobilisation advance under ${under} (${work}).`,
        `The advance that is still to be recovered is ${rupees(outstandingPaise)}.`,
        `Please agree to reduce this guarantee to ${rupees(r.amountPaise)}, so that we can ask the bank for the amendment.`,
      ],
    }),
    RETURN: () => ({
      to: { name: client },
      subject: "Return of " + named(x),
      paras: [
        `You hold the ${named(x)} under ${under} (${work}).`,
        x.kind === "ADVANCE" ? "The mobilisation advance that it covers is recovered in full." : "The work is complete and its defects period is over.",
        "Please return the original guarantee with your letter of discharge.",
      ],
    }),
    ...Object.fromEntries(
      [
        ["RETENTION", "retention"],
        ["SECURITY", "security deposit"],
      ].map(([kind, name]) => [
        kind,
        () => ({
          to: { name: client },
          subject: `Release of the ${name}, ${contract.contract_no}`,
          paras: [
            `You hold ${name} deducted from our bills under ${under} (${work}).`,
            completed,
            given && `In exchange we give you the ${named(given)}${given.valid_to ? ", valid to " + longDay(given.valid_to) : ""}.`,
            `Please release ${rupees(r.amountPaise)}.`,
          ],
        }),
      ]),
    ),
  }[r.kind]();
  return { ...text, paras: [...text.paras, r.note].filter(Boolean) };
}
export const printLetter = async (deps, r, { g, row, contract }) => {
  // Loaded with the first print: the boxes of the signatures belong to Subcontracts.
  const { signPeople } = await import("../ctr/protocolPrint.js");
  const letter = JSON.parse(row.letter_json),
    issued = ["APPROVED", "SENT", "RELEASED", "CLOSED"].includes(row.state);
  return printPaper(deps, r.actor, {
    formatNo: "CLS/ADM/F-01",
    docType: requestType,
    docId: row.id,
    projectId: row.project_id,
    issued,
    q: r.query,
    data: {
      number: row.reference,
      date: longDay(row.sent_on ?? g.day),
      to: letter.to,
      details: [
        ["Number", row.reference],
        ["Date", longDay(row.sent_on ?? g.day)],
        ["Contract", contract.contract_no],
      ],
      subject: letter.subject,
      paras: letter.paras,
      people: issued || row.state === "IN_APPROVAL" ? signPeople(deps, r.actor, requestType, row.id) : [],
    },
  });
};
