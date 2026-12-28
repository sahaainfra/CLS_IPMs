import { DeskTabs } from "../../../platform/workdesk/DeskParts";
import { adminRows } from "./adminRows";
import { StepBar } from "../../../platform/workdesk/StepBar";
import { useState } from "react";
import { api } from "../../../platform/api/client";
import { useServerData } from "../../../platform/shell/useNavigation";
import { ApiState } from "../../../platform/workdesk/ApiState";
import { Status, WorkRow } from "../../../platform/workdesk/WorkList";
import "./account.css";

const time = (value) =>
  new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " IST";
const badge = (label, status = "Waiting") => <Status row={{ label, status }} />;

function Profile({ data, t, project, reload }) {
  const [version, setVersion] = useState(data.version);
  const [state, set] = useState("");
  async function save(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    set("Saving");
    try {
      const result = await api("iam/profile", {
        method: "POST",
        project,
        key: crypto.randomUUID(),
        body: { ...fields, version },
      });
      setVersion(result.version);
      set("Saved");
    } catch (error) {
      set(
        error.status === 409
          ? "Profile changed"
          : error.status === 422
            ? "Check your contact details"
            : "Try again",
      );
    }
  }
  return (
    <form
      className="panel padBox iamStack"
      onSubmit={save}
      onChange={() => set("")}
    >
      <h2>{t("Contact details")}</h2>
      <p>{t("Changing these details does not change how you sign in.")}</p>
      <fieldset className="iamStack" disabled={state === "Saving"}>
        {["name", "phone", "email"].map((key, i) => (
          <label key={key}>
            {t(["Display name", "Contact number", "Contact email"][i])}
            <input
              name={key}
              type={["text", "tel", "email"][i]}
              maxLength={100}
              required={!i}
              autoComplete={["name", "tel", "email"][i]}
              defaultValue={data[key]}
            />
          </label>
        ))}
        <button className="primary">
          {t(state === "Try again" ? "Try again" : "Save changes")}
        </button>
      </fieldset>
      {state && <p role="status">{t(state)}</p>}
      {state === "Profile changed" && (
        <button type="button" onClick={reload}>
          {t("Reload")}
        </button>
      )}
    </form>
  );
}

function Security({ data, t, accountAction, access }) {
  const settings = [
    [
      "Authenticator",
      data.authenticator,
      "Set up a new authenticator",
      "enrol",
      "iam.factor.manage",
    ],
    ["PIN on this device", data.pin, "Set PIN", "pin", "iam.factor.manage"],
    [
      "Password",
      true,
      "Choose a new password",
      "password",
      "iam.password.change",
    ],
  ];
  return (
    <section className="panel padBox iamStack">
      {settings.map(([title, on, action, key, permission]) => (
        <div className="iamSetting" key={key}>
          <div>
            <h2>{t(title)}</h2>
            {key === "password" ? (
              <p>
                {t("Minimum characters")} · {data.minLength}
              </p>
            ) : (
              badge(t(on ? "On" : "Off"), on ? "Done" : "Waiting")
            )}
          </div>
          {accountAction &&
            access.includes(permission) &&
            !(key === "enrol" && on) && (
              <button onClick={() => accountAction(key)}>{t(action)}</button>
            )}
        </div>
      ))}
    </section>
  );
}

function Welcome({ data, pages, t, go }) {
  return (
    <div className="iamStack">
      <section className="panel padBox iamStack">
        <h2>
          {t("Welcome")}, {data.name}
        </h2>
        <p>{data.designation}</p>
        <div className="iamGrid welcomeLinks">
          {data.projects.map((p) => (
            <button key={p.code} onClick={() => go("/home", "All", "", p.code)}>
              {p.name}
            </button>
          ))}
        </div>
        <button className="primary" onClick={() => go("/home")}>
          {t("Home")}
        </button>
      </section>
      {["My account", "Administration"].map((title, i) => {
        const links = pages.filter(
          (p) =>
            p.path !== "/welcome" &&
            Number(!p.path.startsWith("/account/")) === i,
        );
        return (
          links.length > 0 && (
            <section className="panel padBox iamStack" key={title}>
              <h2>{t(title)}</h2>
              <div className="iamGrid welcomeLinks">
                {links.map((p) => (
                  <button key={p.path} onClick={() => go(p.path)}>
                    {t(p.label)}
                  </button>
                ))}
              </div>
            </section>
          )
        );
      })}
    </div>
  );
}

function Directory({ data, t, go, route, pages, navigation }) {
  const { path, project, q, id } = route;
  const users = !!data.accounts;
  const view = path.split("/").pop();
  const list =
    !users && view !== "roles"
      ? adminRows(view, data, t)
      : users
        ? data.accounts.map((a) => ({
            ...a,
            meta: a.code + " · " + t(a.twoStep ? "MFA on" : "MFA off"),
            label: t(a.unused ? "Unused · 60 days" : "Active"),
            status: a.unused ? "Late" : "Done",
            facts: [
              ["Account", a.code],
              ["Last sign-in", time(a.lastSignIn).split(",")[0]],
              ["Two-step sign-in", t(a.twoStep ? "On" : "Off")],
            ],
          }))
        : data.rows.map((r) => ({
            ...r,
            meta: r.code,
            label:
              r.members.toLocaleString("en-IN") +
              " " +
              t(r.members === 1 ? "person" : "people"),
            status: "Progress",
            facts: [
              ["Role", r.code],
              ["Scope", r.scope],
              ["Members", r.members.toLocaleString("en-IN")],
            ],
          }));
  const filtered = list.filter((r) =>
    data.work && q === "Requests"
      ? r.kind !== "removal"
      : users && q === "Unused"
        ? r.unused
        : users && q === "MFA on"
          ? r.twoStep
          : [r.title, r.meta, r.label, ...(r.permissions ?? [])]
              .join(" ")
              .toLowerCase()
              .includes(q.toLowerCase()),
  );
  const selected = filtered.find((r) => r.id === id) ?? filtered[0];
  const params = (value) => ({
    ...(route.tab ? { tab: route.tab } : {}),
    q: value,
  });
  const search = (value) => go(path, "All", "", project, params(value), true);
  const detail = selected && (
    <section className="panel padBox iamStack">
      <p>{data.projects.find((p) => p.code === selected.project)?.name}</p>
      <h2>{selected.title}</h2>
      <dl>
        {selected.facts.map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {selected.stepBar && (
        <StepBar
          steps={selected.stepBar.steps.map(t)}
          current={selected.step}
        />
      )}
      {selected.permissions && (
        <>
          <h2>{t("Effective Permissions")}</h2>
          <ul>
            {selected.permissions.map((key) => (
              <li key={key}>{key}</li>
            ))}
          </ul>
        </>
      )}
      {users && (
        <div className="chips">
          {pages
            .filter((p) =>
              ["/admin/assignments", "/admin/effective-access"].includes(
                p.path,
              ),
            )
            .map((p) => (
              <button
                key={p.path}
                onClick={() =>
                  go(
                    p.path,
                    "All",
                    "",
                    selected.project,
                    p.path.endsWith("effective-access")
                      ? { q: selected.title }
                      : {},
                  )
                }
              >
                {t(p.label)}
              </button>
            ))}
        </div>
      )}
    </section>
  );
  return (
    <div className="iamStack">
      <div className="kitToolbar">
        <input
          type="search"
          aria-label={t("Search this list")}
          placeholder={t("Search this list")}
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        {navigation}
      </div>
      {!filtered.length && (
        <p className="panel padBox">{t("No matching records")}</p>
      )}
      <div className="columns">
        <div className="iamStack">
          {data.projects.map((p) => {
            const rows = filtered.filter((r) => r.project === p.code);
            return (
              rows.length > 0 && (
                <section className="panel" key={p.code}>
                  <h2 className="groupTitle">{p.name}</h2>
                  {rows.map((r) => (
                    <div key={r.id}>
                      <WorkRow
                        row={r}
                        expanded={id === r.id}
                        selected={selected === r}
                        onClick={() =>
                          go(
                            path,
                            "All",
                            id === r.id ? "" : r.id,
                            project,
                            params(q),
                          )
                        }
                      />
                      {id === r.id && (
                        <div className="inlineDetail">{detail}</div>
                      )}
                    </div>
                  ))}
                </section>
              )
            );
          })}
        </div>
        <div className="sideDetail">{detail}</div>
      </div>
    </div>
  );
}

export default function AccountPage(props) {
  const { route, t, signOut, access } = props;
  const view = route.path.split("/").pop(),
    project = route.project || "all";
  const [attempt, set] = useState(0);
  const reload = () => set((n) => n + 1);
  const requests = view === "assignments" && route.tab !== "Roles";
  const personal =
    route.path === "/welcome" || route.path.startsWith("/account/");
  const path =
    requests || view === "users"
      ? "iam/home"
      : personal
        ? "iam/account"
        : "iam/" + view;
  const tabs =
    view === "assignments"
      ? ["Access requests", "Roles"]
      : view === "organisation"
        ? ["Organisation", "Designations"]
        : [];
  const { data, error } = useServerData(
    true,
    path,
    project,
    personal || view === "users" ? { view } : undefined,
    String(attempt),
  );
  if (error)
    return (
      <>
        <ApiState error={error} t={t} />
        <button onClick={reload}>{t("Try again")}</button>
      </>
    );
  if (!data)
    return (
      <div
        className="iamStack iamLoading"
        role="status"
        aria-label={t("Loading")}
      >
        <div className="panel" />
        <div className="panel" />
      </div>
    );
  const navigation = tabs.length > 0 && (
    <DeskTabs>
      {tabs.map((tab) => (
        <button
          key={tab}
          aria-pressed={(route.tab || tabs[0]) === tab}
          onClick={() =>
            props.go(route.path, "All", "", route.project, { tab })
          }
        >
          {t(tab)}
        </button>
      ))}
    </DeskTabs>
  );
  return (
    <div className="iamPage">
      {view === "organisation" && route.tab === "Designations" && navigation}
      {view === "policy" ? (
        <section className="panel padBox iamStack">
          <h2>{t("Password")}</h2>
          <dl>
            <div>
              <dt>{t("Minimum characters")}</dt>
              <dd>{data.policy.minLength}</dd>
            </div>
            <div>
              <dt>{t("Password history")}</dt>
              <dd>{data.policy.history}</dd>
            </div>
          </dl>
          <h2>{t("Two-step sign-in")}</h2>
          <p>
            {t(
              data.policy.requireMfa
                ? "Required for everyone"
                : "Required for these roles",
            )}
          </p>
          {!data.policy.requireMfa && (
            <strong>{data.policy.mandatoryRoles.join(", ")}</strong>
          )}
        </section>
      ) : view === "organisation" && route.tab === "Designations" ? (
        <div className="iamGrid">
          {data.designations.map((d) => (
            <section className="panel padBox" key={d.code}>
              <h2>{d.name}</h2>
              <p>
                {t("Staff")} · {d.staffCount.toLocaleString("en-IN")}
              </p>
              <p>
                {d.code} · {d.grade || "—"} · {t("Level")} {d.level}
              </p>
            </section>
          ))}
        </div>
      ) : view === "welcome" ? (
        <Welcome {...props} data={data} />
      ) : view === "profile" ? (
        <Profile {...{ data, project, t, reload }} />
      ) : view === "security" ? (
        <Security {...props} data={data} />
      ) : view === "sessions" ? (
        <div className="iamStack">
          {!data.sessions.length && <p>{t("No matching records")}</p>}
          {data.sessions.map((s, i) => (
            <section key={i} className="panel padBox iamStack">
              <div className="heading">
                <h2>{t(s.current ? "This browser" : "Other session")}</h2>
                {badge(t(s.trusted ? "Trusted" : "Active"), "Done")}
              </div>
              <dl>
                <div>
                  <dt>{t("Signed in")}</dt>
                  <dd>{time(s.started)}</dd>
                </div>
                <div>
                  <dt>{t("Expires")}</dt>
                  <dd>{time(s.expires)}</dd>
                </div>
              </dl>
            </section>
          ))}
          {access.includes("iam.session.end") && (
            <button onClick={signOut}>{t("Sign out")}</button>
          )}
        </div>
      ) : (
        <Directory {...props} data={data} navigation={navigation} />
      )}
    </div>
  );
}
