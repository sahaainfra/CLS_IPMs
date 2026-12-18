import {
  people,
  projects,
  iamRows,
  coreRows,
} from "../../../../seeds/demo/two-projects.js";
export function records(path, person) {
  const key = path.split("/").pop();
  const list = [];
  function add(title, meta, label, project = "", status = "") {
    list.push({
      id: key + "-" + list.length,
      title,
      meta,
      label,
      project,
      status,
    });
  }
  const projectRows = (callback) =>
    projects.forEach((p, i) =>
      callback((...args) => add(args[0], args[1], args[2], p.code), p, i),
    );
  const staff = (callback) =>
    people.forEach(([name, role], i) =>
      callback(
        (...args) =>
          add(
            args[0],
            args[1],
            args[2],
            i === 0 ? "" : projects[(i - 1) % 2].code,
          ),
        name,
        role,
        i,
      ),
    );
  switch (key) {
    case "financial-years":
      add("2026-27", "01 Apr 2026 – 31 Mar 2027", "Open", "", "Done");
      add("2025-26", "01 Apr 2025 – 31 Mar 2026", "Closed");
      break;
    case "parameters":
      projectRows((row, p) => row("Default store", p.store, "Configured"));
      break;
    case "holidays":
      projectRows((row, p, i) =>
        row(
          "Republic Day",
          "26 Jan 2027",
          i ? "Site holiday" : "Public holiday",
        ),
      );
      break;
    case "users":
      staff((row, name, role, i) =>
        row(
          name,
          role + " · " + (i === 6 ? "MFA off" : "MFA on"),
          i > 5 ? "Unused · 60 days" : "Active",
        ),
      );
      break;
    case "roles":
      people.forEach(([, role], i) =>
        add(
          role,
          [
            "Manage company and access",
            "Update work and site diary",
            "Receive and issue material",
            "Maintain schedules",
            "Check site safety",
            "Review accounts",
            "Coordinate site teams",
            "Prepare purchase orders",
          ][i],
          "Project role",
        ),
      );
      break;
    case "effective-access":
      staff((row, name, role, i) =>
        row(
          name + " · " + role,
          [
            "All demo modules",
            "Planning, diary, quality and safety",
            "Procurement and inventory",
            "Project planning",
            "Site safety",
            "Finance",
            "Site diary",
            "Procurement",
          ][i],
          i < 3 ? "Demo role" : "Illustrative",
        ),
      );
      break;
    case "policy":
      add(
        "Two-step sign-in",
        "Password and six-digit verification code",
        "Demo",
      );
      add("Phone sign-in", "Four-digit PIN on the demo device", "Demo");
      break;
    case "organisation":
      projectRows((row, p) =>
        row(p.name, p.place + " · " + p.site, "Site office"),
      );
      break;
    case "projects":
      projectRows((row, p) =>
        row(
          p.name + " · " + p.code,
          p.place + " · " + p.work + " · ₹" + p.value + " Cr",
          p.done + "% complete",
        ),
      );
      break;
    case "org-chart":
      projectRows((row, p, i) => {
        row("Ravi S · Owner", p.site, "Project lead");
        people
          .slice(1)
          .filter((_, j) => j % 2 === i)
          .forEach(([name, role]) =>
            row("↳ " + name, role, "Reports to Ravi S"),
          );
      });
      break;
    case "cost-centres":
      projectRows((row, p) => {
        row(p.code + " · " + p.store, "Material and inventory", "Cost centre");
        row(p.name, "Contract revenue", "Profit centre");
      });
      break;
    case "login-history":
      staff((row, name, role, i) =>
        row(
          name,
          role + " · " + (18 - i) + " Dec · 09:30 IST",
          i === 3 ? "Failed" : "Signed in",
        ),
      );
      break;
    case "sessions":
      add(
        person[0],
        "This browser · Local workspace",
        "Current session",
        "",
        "Done",
      );
      break;
    case "security":
      add("Authenticator", "Six-digit verification code", "Demo only");
      add("Password", "Changes apply to the local sign-in demo", "Demo only");
      break;
  }
  return [...coreRows, ...iamRows].filter((r) => r.to === path).concat(list);
}
