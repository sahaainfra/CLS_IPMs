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
  ["LVR-A", "A", 52, 4, 49, "ramesh.p", 28, 16],
  ["NH44-B", "B", 34, 3, 30, "venkat.s", 23, 8],
].map(
  ([
    projectId,
    scope,
    count,
    unused,
    protectedCount,
    manager,
    site,
    office,
  ]) => {
    // Keep the original account order on upgrades. Company-only assignments
    // belong to Office, then fill the remaining groups with observed accounts.
    const users = assignments.filter(
      ([, , s]) => s.includes(scope) || s.includes("C"),
    );
    const groups = users.map(([, , s]) => (s === "C" ? "Office" : "Site"));
    const siteCount = groups.filter((g) => g === "Site").length;
    const officeCount = groups.length - siteCount;
    groups.push(
      ...Array(site - siteCount).fill("Site"),
      ...Array(office - officeCount).fill("Office"),
    );
    return {
      projectId,
      manager,
      directory: {
        director: userId("Ravi S"),
        cost: "Material and inventory",
        profit: "Contract revenue",
      },
      accounts: Array.from({ length: count }, (_, i) => ({
        code: "ACCOUNT-" + String(i + 1).padStart(3, "0"),
        user: users[i] ? userId(users[i][0]) : null,
        roleGroup: groups[i] ?? "Partners",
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
  },
);
