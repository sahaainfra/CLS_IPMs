import { stepsOfChain } from "../../platform/workflow/paperFacts.js";
import { bdPapers } from "../../../shared/bd.js";
// Who approves the papers of the step, as the approval definitions say now, with
// the people who hold each role. ERP-238 checks every module; until then this
// checks the papers of tenders. A gap is a paper without steps. A vacant step has
// steps, but nobody holds its role, so a paper that needs it waits.
// A paper of the company is decided by a person who holds the role for the company
// or in every project, as the approval engine does.
const peopleOf = (s, role) =>
  s
    .all(
      `SELECT u.name FROM iam_users u WHERE u.company_id=? AND u.deleted_at IS NULL AND EXISTS(
         SELECT 1 FROM iam_assignments a WHERE a.user_id=u.id AND a.role_code=? AND a.deleted_at IS NULL
         AND (a.project_id IS NULL OR NOT EXISTS(SELECT 1 FROM proj_projects p WHERE p.company_id=u.company_id AND p.deleted_at IS NULL
           AND NOT EXISTS(SELECT 1 FROM iam_assignments b WHERE b.user_id=u.id AND b.role_code=a.role_code AND b.project_id=p.code AND b.deleted_at IS NULL))))
       ORDER BY u.name`,
      s.c,
      role,
    )
    .map((u) => u.name);
export function chainsOf(s, types = Object.keys(bdPapers)) {
  const names = new Map(),
    holders = (role) => {
      if (!names.has(role)) names.set(role, peopleOf(s, role));
      return names.get(role);
    };
  return types.map((docType) => ({
    docType,
    ...bdPapers[docType],
    steps: stepsOfChain(s, docType).map(({ role, label, when, reason }) => ({
      role,
      label,
      people: role.split(",").flatMap(holders),
      ...(when && { unless: reason }),
    })),
  }));
}
export function coverage(s) {
  const chains = chainsOf(s);
  return {
    papers: chains.length,
    gaps: chains.filter((c) => !c.steps.length).map((c) => c.docType),
    vacant: chains.flatMap((c) =>
      c.steps
        .filter((x) => !x.people.length)
        .map((x) => ({ docType: c.docType, role: x.role, label: x.label })),
    ),
  };
}
