// The protocol of a record that no one has sent for approval yet: who made it, and the
// steps that its paper will take. A module adds what it knows of its own records.
import { stepKind } from "../../../shared/stores.js";
import { applies } from "../../platform/workflow/chains.js";
import { peopleOf, stepsOfChain } from "../../platform/workflow/paperFacts.js";
import { signoffTitle } from "../hr/designations.js";
// maker    the person, as store.person answers
// context  what the steps of the chain ask of the record
// stepOf   (step) => what stands there instead of a pending step
// namesOf  (step) => the people of a step when they are not all who hold its role
export function draftProtocol(
  deps,
  s,
  {
    chain,
    card,
    docNo,
    maker,
    at,
    projectId,
    context = {},
    status = "DRAFT",
    stops,
    leastRemark,
    stepOf = (_x) => null,
    namesOf = (_x) => null,
  },
) {
  return {
    instanceId: null,
    taskId: null,
    docNo,
    card,
    generatedBy: {
      userId: maker?.userId ?? null,
      name: maker?.name ?? null,
      designation: maker
        ? signoffTitle(deps.db, s.c, maker.userId, projectId, maker.designation)
        : null,
      at,
    },
    status,
    cycle: 1,
    waitingWith: null,
    steps: stepsOfChain(s, chain).map((x, i) => {
      const base = {
        seq: i + 1,
        code: x.code,
        role: x.role,
        label: x.label,
        kind: stepKind(x),
      };
      if (!applies(x, { amount: 0, ...context }))
        return { ...base, state: "SKIPPED", reason: x.reason };
      return (
        (stepOf(x) && { ...base, ...stepOf(x) }) ?? {
          ...base,
          state: "PENDING",
          names: (
            namesOf(x) ??
            x.role.split(",").flatMap((role) => peopleOf(s, role, projectId))
          ).filter(
            (n, at, all) => n && n !== maker?.name && all.indexOf(n) === at,
          ),
        }
      );
    }),
    history: [],
    canAct: [],
    canResubmit: false,
    canWithdraw: false,
    blocked:
      status === "DRAFT"
        ? `${stops} until ${maker?.name ?? "The maker"} sends it`
        : null,
    leastRemark,
  };
}
