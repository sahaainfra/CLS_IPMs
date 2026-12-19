import { HrPage } from "../../modules/hr/HrPage";
import { LocalForm } from "./LocalForm";
import { useState } from "react";
import { core } from "../../modules/core";
import { iam } from "../../modules/iam";
import { Suspense } from "react";
import { IamHomePage } from "../../modules/iam/home/IamHomePage";
import { records } from "../../modules/iam/records";
import { projects } from "../../modules/ui/home/homeConfig";
import { allowed } from "./workFilters";
import { Status } from "./WorkList";
import { CompanySettings } from "../../modules/core/CompanySettings";
import "./admin.css";

export function adminPages(role, authenticated = false) {
  const access = [...role];
  for (const [key, pages] of Object.entries({ company: core, users: iam })) {
    if (!authenticated && role.includes(key))
      for (const page of pages) {
        access.push(page.permission, page.flag);
      }
  }
  return { access, pages: [...core, ...iam].filter((p) => allowed(p, access)) };
}
function Register({ route, person, go }) {
  const { path, project, id, q } = route;
  const key = "cls:series";
  const [series, set] = useState(() =>
    path === "/admin/numbering"
      ? JSON.parse(localStorage.getItem(key) || "[]")
      : [],
  );
  const [create, toggle] = useState(false);
  const rows = [...series, ...records(path, person)].filter(
    (r) =>
      (!project || !r.project || r.project === project) &&
      [r.title, r.meta, r.label]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  function search(value) {
    go(path, "All", "", project, value ? { q: value } : {}, true);
  }
  const select = (item) =>
    go(path, "All", id === item ? "" : item, project, q ? { q } : {});
  return (
    <>
      {path === "/admin/numbering" && (
        <>
          <button className="primary" onClick={() => toggle(!create)}>
            {create ? "Cancel" : "New number series"}
          </button>
          {create && (
            <form
              className="panel padBox fields"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const { title, meta, code } = Object.fromEntries(
                  new FormData(form),
                );
                const prefix = String(meta).trim().toUpperCase();
                if (
                  series
                    .concat(records(path, person))
                    .some((r) => r.project === code && r.meta === prefix)
                ) {
                  /** @type {HTMLInputElement} */ (
                    form.elements.namedItem("meta")
                  ).setCustomValidity("This series already exists.");
                  form.reportValidity();
                  return;
                }
                const row = {
                  title: String(title).trim(),
                  meta: prefix,
                  project: code,
                  label: "Draft",
                  status: "In progress",
                  id: crypto.randomUUID(),
                };
                const next = [row, ...series];
                try {
                  localStorage.setItem(key, JSON.stringify(next));
                  set(next);
                  toggle(false);
                  go(path, "All", row.id, code);
                } catch {
                  alert("Unable to save. Try again.");
                }
              }}
            >
              <label>
                Project
                <select name="code" defaultValue={project || projects[0].code}>
                  {projects.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Series name
                <input name="title" required pattern=".*\S.*" maxLength={80} />
              </label>
              <label>
                Prefix
                <input
                  required
                  name="meta"
                  pattern=".*\S.*"
                  maxLength={40}
                  onChange={(e) => e.target.setCustomValidity("")}
                  placeholder="RA/LKV/2026-27"
                />
              </label>
              <button className="primary">Save draft</button>
            </form>
          )}
        </>
      )}
      <input
        type="search"
        aria-label="Search this list"
        placeholder="Search this list"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      {!rows.length && <div className="panel padBox">No matching records</div>}
      {[{ code: "", name: "Company" }, ...projects].map((p) => {
        const items = rows.filter((r) => r.project === p.code);
        return (
          !!items.length && (
            <section className="panel" key={p.code}>
              <h2 className="groupTitle">{p.name}</h2>
              {items.map((r) => (
                <div key={r.id}>
                  <button
                    className="workRow"
                    aria-expanded={id === r.id}
                    onClick={() => select(r.id)}
                  >
                    <span>
                      <b>{r.title}</b>
                      <span className="muted">{r.meta}</span>
                    </span>
                    <Status row={r} />
                  </button>
                  {id === r.id && (
                    <div className="padBox">
                      {r.owner && (
                        <p>
                          Owner · {r.owner} · Due {r.date}
                        </p>
                      )}
                      {p.name} · {r.id} · {r.label}
                      {path === "/admin/users" && (
                        <div className="chips">
                          <button
                            onClick={() =>
                              go(
                                "/admin/effective-access",
                                "All",
                                "",
                                project,
                                { q: r.title },
                              )
                            }
                          >
                            Effective Permissions
                          </button>
                          <button onClick={() => go("/admin/assignments")}>
                            Assignments
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </section>
          )
        );
      })}
    </>
  );
}
export function AdminPage({
  active,
  admin,
  go,
  route,
  person,
  choose,
  language,
  authenticated,
  accountAction,
  signOut,
}) {
  const { path } = active;

  const group = core.includes(active) ? core : iam;
  const pages = group.filter((p) => admin.pages.includes(p));
  const Home = group === core ? core[0].Page : IamHomePage;
  const profileKey = "cls:profile:" + person[0];
  const links = (
    <select
      aria-label="Choose page"
      value={path}
      onChange={(e) => go(e.target.value)}
    >
      {pages.map((p) => (
        <option value={p.path} key={p.path}>
          {p.label}
        </option>
      ))}
    </select>
  );
  return (
    <div className="adminView">
      {active === group[0] ? (
        <>
          <Suspense
            fallback={
              <div className="panel setupLoading" role="status">
                Loading…
              </div>
            }
          >
            <Home
              {...{ route, go, pages, choose, language, authenticated }}
              access={admin.access}
            />
          </Suspense>
          <div className="chips">
            {pages.slice(1).map((p) => (
              <button key={p.path} onClick={() => go(p.path)}>
                {p.label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="register">
          <div className="heading">
            <h1>{active.label}</h1>
            {links}
          </div>
          <p>Demo · Sample data only · Changes stay in this browser</p>
          {active === core[1] ? (
            <CompanySettings {...{ route, go, person }} />
          ) : path === "/welcome" ? (
            <section className="panel padBox">
              <h2>Welcome, {person[0]}</h2>
              {person[1]}
              <div className="chips">
                {pages.slice(1).map((p) => (
                  <button key={p.path} onClick={() => go(p.path)}>
                    {p.label}
                  </button>
                ))}
                <button onClick={() => go("/home")}>Home</button>
              </div>
            </section>
          ) : path === "/account/profile" ? (
            <LocalForm
              initial={
                JSON.parse(localStorage.getItem(profileKey) || "null") || {
                  name: person[0],
                }
              }
              fields={{
                name: "Display name",
                phone: "Contact number",
                email: "Contact email",
              }}
              save={(data) =>
                localStorage.setItem(profileKey, JSON.stringify(data))
              }
            />
          ) : path === "/admin/organisation" ? (
            <>
              <div className="chips">
                {["Organisation", "Designations"].map((label) => (
                  <button
                    key={label}
                    aria-pressed={(route.tab || "Organisation") === label}
                    onClick={() =>
                      go(path, "All", "", route.project, { tab: label })
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              {route.tab === "Designations" ? (
                <HrPage
                  organisation
                  active={active}
                  route={route}
                  go={go}
                  access={admin.access}
                />
              ) : (
                <Register {...{ route, go, person }} />
              )}
            </>
          ) : (
            <Register {...{ route, go, person }} />
          )}
          {path === "/account/security" && accountAction && (
            <div className="chips">
              <button onClick={() => accountAction("enrol")}>
                Set up a new authenticator
              </button>
              <button onClick={() => accountAction("pin")}>Set PIN</button>
              <button onClick={() => accountAction("password")}>
                Choose a new password
              </button>
            </div>
          )}
          {path === "/account/sessions" && (
            <button onClick={signOut}>Sign out</button>
          )}
        </div>
      )}
    </div>
  );
}
