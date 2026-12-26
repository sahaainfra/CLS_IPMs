import { PageHeader } from "./PageHeader";
import { lazy } from "react";
import { core } from "../../modules/core";
import { iam } from "../../modules/iam";
import { Suspense } from "react";
import { iamText } from "../../modules/iam/strings";
import { allowed } from "./workFilters";
import { setupText } from "../../modules/core/home/labels";
const AccountPage = lazy(() => import("../../modules/iam/pages/AccountPage"));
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
                {t("Loading…")}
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
          <PageHeader
            title={t(active.label)}
            parent={t(group[0].label)}
            back={() => go(group[0].path)}
            switcher={links}
            t={t}
          />
          {authenticated ? (
            <Suspense
              fallback={
                <div className="panel padBox" role="status">
                  {t("Loading")}
                </div>
              }
            >
              {group === core ? (
                <SetupPage
                  key={path + ":" + route.project}
                  {...{ route, go, person, language, t }}
                />
              ) : (
                <AccountPage
                  key={path + ":" + route.project}
                  {...{ route, go, t, pages, accountAction, signOut }}
                  access={admin.access}
                />
              )}
            </Suspense>
          ) : (
            <a href="/">{t("Sign in")}</a>
          )}
        </div>
      )}
    </div>
  );
}
