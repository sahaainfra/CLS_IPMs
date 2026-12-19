import { assignments, iamRows } from "./catalog.js";
const userId = (name) => "CLS:" + name.toLowerCase().replace(" ", ".");
const details = {
  "IAM-2": { kind: "removal" },
  "IAM-4": { durationDays: 30 },
  "IAM-5": { kind: "review" },
  "IAM-6": { subject: userId("Naveen K"), limitPaise: 100_000_000 },
};
// An observed project account need not be a sign-in credential on this server.
export const accessProjects = [
  ["LVR-A", "A", 52, 4, 49, "ramesh.p"],
  ["NH44-B", "B", 34, 3, 30, "venkat.s"],
].map(([projectId, scope, count, unused, protectedCount, manager]) => {
  const users = assignments
    .filter(([, , s]) => s.includes(scope) || s.includes("C"))
    .map(([name]) => userId(name));
  return {
    projectId,
    manager,
    accounts: Array.from({ length: count }, (_, i) => ({
      code: "ACCOUNT-" + String(i + 1).padStart(3, "0"),
      user: users[i] ?? null,
      asOf: "2026-12-18",
      lastSignIn: i >= count - unused ? "2026-10-19" : "2026-12-17",
      twoStep: i < protectedCount,
    })),
    requests: iamRows
      .filter((r) => r.project === projectId)
      .map((r) => ({
        code: r.id,
        title: r.title,
        reference: r.meta,
        kind: "grant",
        stage: r.step,
        due: "2026-12-" + r.date.slice(0, 2),
        owner: userId(r.owner === "Admin" ? "Admin CLS" : r.owner),
        ...details[r.id],
      })),
  };
});
