import { HrPage } from "../../modules/hr/HrPage";
import { LocalForm } from "./LocalForm";
import { lazy } from "react";
import { core } from "../../modules/core";
import { iam } from "../../modules/iam";
import { Suspense } from "react";
import { iamText } from "../../modules/iam/strings";
import { rowToItem } from "../../modules/iam/home/homeConfig";
import { useModuleHome } from "./useModuleHome";
import { ApiState } from "./ApiState";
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
function AccessRegister({ route, go, person, t }) {
  const users = route.path === "/admin/users";
  const { data, error, offline, retry } = useModuleHome(
    "iam",
    route.project || "all",
    users ? "users" : "",
  );
  if (error || offline)
    return (
      <>
        <ApiState error={error || { state: "offline" }} t={t} />
        <button onClick={retry}>{t("Try again")}</button>
      </>
    );
  if (!data)
    return (
      <div className="setupLoading" role="status">
        <div className="panel">{t("Loading")}</div>
      </div>
    );
  const liveRows = users
    ? data.accounts.map((a) => ({
        ...a,
        meta: [a.code, a.lastSignIn, a.twoStep ? "MFA on" : "MFA off"].join(
          " · ",
        ),
        label: t(a.unused ? "Unused · 60 days" : "Active"),
        status: a.unused ? "Late" : "Done",
      }))
    : data.work.map((row) => ({
        ...rowToItem(row, t),
        meta: row.number + " · " + row.meta,
      }));
  return (
    <Register {...{ route, go, person, t, liveRows }} groups={data.projects} />
  );
}
function Register({
  route,
  person,
  go,
  liveRows = undefined,
  groups = projects,
  t = (s) => s,
}) {
  const { path, project, id, q } = route;
  const rows = (liveRows ?? records(path, person)).filter(
    (r) =>
      (!project || !r.project || r.project === project) &&
      (liveRows && path === "/admin/assignments" && q === "Requests"
        ? r.kind !== "removal"
        : liveRows && path === "/admin/users" && q === "Unused"
          ? r.unused
          : liveRows && path === "/admin/users" && q === "MFA on"
            ? r.twoStep
            : [r.title, r.meta, r.label]
                .join(" ")
                .toLowerCase()
                .includes(q.toLowerCase())),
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
        aria-label={t("Search this list")}
        placeholder={t("Search this list")}
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      {!rows.length && (
        <div className="panel padBox">{t("No matching records")}</div>
      )}
      {[{ code: "", name: "Company" }, ...groups].map((p) => {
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
                          {t("Owner")} · {r.owner} · {t("Due")} {r.date}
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
  const t = group === core ? setupText(language) : iamText(language);
  const Home = group[0].Page;
  const liveAccess =
    authenticated && ["/admin/users", "/admin/assignments"].includes(path);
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
          {group !== core && !liveAccess && (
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
          ) : liveAccess ? (
            <AccessRegister {...{ route, go, person, t }} />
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
