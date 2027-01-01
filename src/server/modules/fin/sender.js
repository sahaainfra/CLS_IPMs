import { can } from "../../platform/authz/index.js";
// Who sends a paper that the server makes from an approved one: the person who
// approved it, as long as that person still works on the project, else its Project
// Manager or the Accounts Manager. So a paper never waits for a person who left.
export function senderOf(s, userId, projectId) {
  const ids = [
    userId,
    ...["PM", "ACCMGR"].map((code) => s.role(code, projectId)?.id),
  ];
  for (const id of ids) {
    const person = s.person(id);
    if (person && can(person, "ui.home.view", { projectId })) return person;
  }
  return null;
}
