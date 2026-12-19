import { rowToItem } from "../home/homeConfig";

const format = (n) => n.toLocaleString("en-IN");
function details(view, r, t) {
  switch (view) {
    case "assignments":
    case "effective-access": {
      const roles = [...new Set(r.roles.map((role) => role.code))].join(", ");
      return {
        title: r.name,
        meta: r.designation,
        label: roles,
        status: "Progress",
        facts: [
          ["Roles", roles],
          [
            "Scope",
            t(
              r.roles.some((a) => a.projectId === null) ? "Company" : "Project",
            ),
          ],
        ],
        permissions: r.permissions,
      };
    }
    case "organisation":
    case "projects":
      return {
        title: r.name,
        meta: r.code + " · " + r.place,
        label: format(r.done) + "% " + t("complete"),
        status: "Progress",
        facts: [
          ["Sites", r.sites.map((s) => s.name).join(", ") || "—"],
          ["Stores", r.stores.map((s) => s.name).join(", ") || "—"],
          ["Client", r.client],
          ["Work", r.work],
          ["Contract value", "₹" + format(r.valuePaise / 100)],
          ["Project number", r.number],
          ["Start date", r.startDate],
          ["End date", r.endDate],
          ["Work breakdown", r.wbs.map((s) => s.name).join(", ") || "—"],
        ],
      };
    case "org-chart":
      return {
        title: r.name,
        meta: r.designation,
        label: t(r.lead ? "Project lead" : "Team member"),
        status: r.lead ? "Progress" : "Waiting",
        facts: [
          ["Designation", r.designation],
          ["Reports to", r.reportsTo || "—"],
        ],
      };
    case "cost-centres":
      return {
        title: r.name,
        meta: r.description,
        label: t(r.kind === "cost" ? "Cost centre" : "Profit centre"),
        status: r.kind === "cost" ? "Waiting" : "Progress",
        facts: [
          ["Source code", r.code],
          ["Purpose", r.description],
        ],
      };
    case "login-history": {
      const label = t(
        {
          session: "Signed in",
          failed: "Failed",
          lock: "Locked",
          logout: "Signed out",
          observed: "Last sign-in",
        }[r.event],
      );
      const at = new Date(r.at).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        ...(r.event === "observed" ? {} : { timeStyle: "short" }),
      });
      return {
        title: r.name,
        meta: at,
        label,
        status: ["failed", "lock"].includes(r.event)
          ? "Late"
          : r.event === "session"
            ? "Done"
            : "Waiting",
        facts: [
          ["Account", r.account],
          ["Event", label],
          ["Time", at],
          [
            "Source",
            t(
              r.event === "observed" ? "Account observation" : "Security audit",
            ),
          ],
        ],
      };
    }
  }
}

export function adminRows(view, data, t) {
  if (data.work)
    return data.work.map((r) => {
      const item = rowToItem(r, t);
      return {
        ...item,
        meta: r.number + " · " + r.meta,
        facts: [
          ["Owner", r.owner],
          ["Due", item.date],
          ["Status", item.label],
          ["Request number", r.number],
        ],
      };
    });
  return data.rows.map((r) => ({
    id: r.id,
    project: r.project,
    ...details(view, r, t),
  }));
}
