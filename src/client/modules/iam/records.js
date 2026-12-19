import {
  people,
  assignments,
  titles,
  projects,
  iamRows,
  coreRows,
} from "../../../../seeds/demo/catalog.js";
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
  const scopeOf = (name) => assignments.find((a) => a[0] === name)[2];
  const staff = (callback) =>
    people.forEach(([name, role], i) =>
      callback(
        (...args) =>
          add(
            args[0],
            args[1],
            args[2],
            scopeOf(name) === "A"
              ? projects[0].code
              : scopeOf(name) === "B"
                ? projects[1].code
                : "",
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
      for (const code of new Set(assignments.map((a) => a[1])))
        add(titles[code], code, "Demo role");
      break;
    case "effective-access":
      staff((row, name, role) =>
        row(
          name + " · " + role,
          scopeOf(name).includes("C")
            ? "Company"
            : projects
                .filter((_, i) => scopeOf(name).includes(i ? "B" : "A"))
                .map((p) => p.name)
                .join(", "),
          "Demo role",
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
        row("Ravi S · Director", p.site, "Project lead");
        people
          .slice(1)
          .filter(([name]) => scopeOf(name).includes(i ? "B" : "A"))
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
          role + " · " + (28 - (i % 28)) + " Dec · 09:30 IST",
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
