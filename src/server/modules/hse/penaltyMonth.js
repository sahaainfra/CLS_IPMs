// The month of violations and penalties: the tiles, each party with its rules and its
// money, the violations, the removal list and the penalties of the client on us.
import { penaltyFlag, penaltyView, penaltyPropose, settingsEdit } from "../../../shared/hse.js";
import { check } from "../eng/validators.js";
import { may } from "../site/service.js";
import { clientPenaltiesOf } from "./client.js";
import { option } from "./options.js";
import { hseProjects, hseScope } from "./service.js";
import { penaltiesOf, sums } from "./violations.js";
import { removalsOf } from "./warnings.js";
function partiesIn(project, rows) {
  const by = new Map();
  for (const r of rows) by.set(r.partyId, [...(by.get(r.partyId) ?? []), r]);
  return [...by]
    .map(([partyId, own]) => {
      const rules = new Map(),
        notes = {};
      for (const r of own) {
        const x = rules.get(r.ruleCode) ?? { code: r.ruleCode, words: r.rule, te: r.te, count: 0 };
        rules.set(r.ruleCode, { ...x, count: x.count + 1 });
        if (r.debitNoteState) notes[r.debitNoteState] = (notes[r.debitNoteState] ?? 0) + 1;
      }
      return {
        partyId,
        party: own[0].party,
        projectId: project.code,
        project: project.name,
        rules: [...rules.values()].sort((a, b) => a.code.localeCompare(b.code)),
        notes,
        ...sums(own),
      };
    })
    .sort((a, b) => b.approvedPaise - a.approvedPaise || b.instances - a.instances || a.party.localeCompare(b.party));
}
export function listPenalties(deps, { actor, query: q }) {
  const projects = hseProjects(deps, actor, q?.projectId, penaltyView, penaltyFlag),
    month = q?.month;
  check(month === undefined || /^\d{4}-(0[1-9]|1[0-2])$/.test(month), 422, "Check the month");
  const answers = projects.map((p) => {
    const g = hseScope(deps, actor, p.code, penaltyView, penaltyFlag),
      asked = month ?? g.day.slice(0, 7),
      found = penaltiesOf(g, asked),
      all = clientPenaltiesOf(g);
    return {
      p,
      month: asked,
      found: found.rows.map((r) => ({ ...r, project: p.name })),
      client: all
        // What waits for a decision stands here until it is decided.
        .filter((x) => x.noticeOn.startsWith(asked) || (x.backState === "WAITING" && x.noticeOn < asked + "-32"))
        .map((x) => ({ ...x, project: p.name, inMonth: x.noticeOn.startsWith(asked) })),
      removals: removalsOf(g).map((x) => ({ ...x, projectId: p.code, project: p.name })),
      on: !!option(g, "penalties"),
      can: { propose: may(g, penaltyPropose), settings: may(g, settingsEdit) },
    };
  });
  const rows = answers.flatMap((a) => a.found),
    client = answers.flatMap((a) => a.client);
  return {
    month: answers[0].month,
    on: answers.some((a) => a.on),
    projects: answers.map(({ p, on, can }) => ({ code: p.code, name: p.name, on, can })),
    ...sums(rows),
    // What the client took back costs us nothing.
    clientPaise: client.filter((x) => x.inMonth && x.state !== "WAIVED").reduce((n, x) => n + x.amountPaise, 0),
    parties: answers.flatMap((a) => partiesIn(a.p, a.found)),
    rows,
    removals: answers.flatMap((a) => a.removals),
    client,
  };
}
export const routes = [["get", "/hse/penalties", penaltyView, listPenalties]];
