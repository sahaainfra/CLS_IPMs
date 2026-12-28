import { PageHeader } from "../../platform/workdesk/PageHeader";
import { useState, Suspense } from "react";
import { hr } from "./index";

import { roster } from "./people";
import { Designations } from "./Directory";
import { StaffPages } from "./StaffPages";
import { hrText } from "./home/labels";
import { PunchPage } from "./PunchPage";
import "./hr.css";
const initial = { people: [], docs: {}, punch: {}, drafts: [] };
export function HrPage({
  active,
  route,
  go,
  access,
  actor = undefined,
  authenticated = false,
  language = "en",
  choose = undefined,
  follow = undefined,
  pages = hr,
  organisation = false,
  personal = "",
  sites = undefined,
  storage = "cls:hr-demo",
}) {
  const [store, set] = useState(
    () => JSON.parse(localStorage.getItem(storage) || "null") || initial,
  );
  const [error, fail] = useState(false);
  function save(update) {
    try {
      const next = update(store);
      localStorage.setItem(storage, JSON.stringify(next));
      set(next);
      fail(false);
      return true;
    } catch {
      fail(true);
      return false;
    }
  }
  const t = hrText(language);
  if (personal)
    return (
      <div className="adminView hr">
        <div className="register">
          <PageHeader title={t("My Day")} />
          <p>
            {personal} ·{" "}
            {new Date().toLocaleDateString("en-IN", {
              dateStyle: "medium",
              timeZone: "Asia/Kolkata",
            })}
          </p>
          <p>{t("Attendance demo · Saved on this device")}</p>
          {error && (
            <p role="alert">{t("Browser storage full. Free space and try again.")}</p>
          )}
          <PunchPage
            key={route.project}
            {...{ route, go, store, save, sites }}
          />
        </div>
      </div>
    );
  const list = !organisation
    ? []
    : [...store.people, ...roster].map((p) => ({
        ...p,
        docs: {
          ...p.docs,
          ...Object.fromEntries(
            Object.keys(store.docs[p.id] || {}).map((type) => [
              type,
              "Pending",
            ]),
          ),
        },
      }));
  const people = list.filter(
    (p) => !route.project || p.project === route.project,
  );
  if (organisation) return <Designations t={t} list={people} />;
  const page = active.id;

  const picker = (
    <select
      aria-label={t("Staff and HR pages")}
      value={active.path}
      onChange={(e) => go(e.target.value)}
    >
      {pages.map((r) => (
        <option key={r.path} value={r.path}>
          {t(r.label)}
        </option>
      ))}
    </select>
  );
  const header = (icon) => (
    <PageHeader
      title={t(active.label)}
      parent={t(hr[0].label)}
      back={() => go(hr[0].path)}
      switcher={picker}
      t={t}
      icon={icon}
    />
  );
  return (
    <div className="adminView hr">
      {!page ? (
        <>
          <Suspense fallback={<p role="status">{t("Loading")}</p>}>
            <active.Page
              {...{
                route,
                go,
                access,
                authenticated,
                language,
                choose,
                follow,
              }}
            />
          </Suspense>
          <section className="panel padBox">
            <h2>{t("All HR pages")}</h2>
            {picker}
            <div className="chips">
              {[1, 2, 3, 19, 30, 37, 44, 49, 56, 63, 71, 74, 77]
                .filter((i) => pages.includes(hr[i]))
                .map((i) => (
                  <button key={i} onClick={() => go(hr[i].path)}>
                    {t(hr[i].label)}
                  </button>
                ))}
            </div>
          </section>
        </>
      ) : (
        <div className="register staffPages">
          {!authenticated && header(null)}
          {authenticated ? (
            <StaffPages
              key={page + ":" + route.project + ":" + route.id}
              {...{ page, route, go, actor, t, language, pages, header }}
            />
          ) : (
            <a href="/">{t("Sign in")}</a>
          )}
        </div>
      )}
    </div>
  );
}
