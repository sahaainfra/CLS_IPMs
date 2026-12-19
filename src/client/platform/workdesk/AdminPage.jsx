import { HrPage } from "../../modules/hr/HrPage";
import { LocalForm } from "./LocalForm";
import { lazy } from "react";
import { core } from "../../modules/core";
import { iam } from "../../modules/iam";
import { Suspense } from "react";
import { IamHomePage } from "../../modules/iam/home/IamHomePage";
import { records } from "../../modules/iam/records";
import { projects } from "../../modules/ui/home/homeConfig";
import { allowed } from "./workFilters";
import { Status } from "./WorkList";
import { setupText } from "../../modules/core/home/labels";
const SetupPage = lazy(() => import("../../modules/core/SetupPage"));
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
  const rows = records(path, person).filter(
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
  const t = group === core ? setupText(language) : (label) => label;
  const Home = group === core ? core[0].Page : IamHomePage;
  const profileKey = "cls:profile:" + person[0];
  const links = (
    <select
      aria-label={t("Choose page")}
      value={path}
      onChange={(e) => go(e.target.value)}
    >
      {pages.map((p) => (
        <option value={p.path} key={p.path}>
          {t(p.label)}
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
                {t(p.label)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="register">
          <div className="heading">
            <h1>{t(active.label)}</h1>
            {links}
          </div>
          {group !== core && (
            <p>Demo · Sample data only · Changes stay in this browser</p>
          )}
          {group === core ? (
            authenticated ? (
              <Suspense
                fallback={
                  <div className="panel padBox" role="status">
                    {t("Loading")}
                  </div>
                }
              >
                <SetupPage
                  key={path + ":" + route.project}
                  {...{ route, go, person, language, t }}
                />
              </Suspense>
            ) : (
              <a href="/">{t("Sign in")}</a>
            )
          ) : path === "/welcome" ? (
            <section className="panel padBox">
              <h2>Welcome, {person[0]}</h2>
              {person[1]}
              <div className="chips">
                {pages.slice(1).map((p) => (
                  <button key={p.path} onClick={() => go(p.path)}>
                    {t(p.label)}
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
