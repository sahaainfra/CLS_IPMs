import { useState, Suspense } from "react";
import { hr } from "./index";
import { projects } from "../ui/home/homeConfig";
import { roster } from "./people";
import { Directory, NewPerson, Designations } from "./Directory";
import { StaffPages } from "./StaffPages";
import { hrText } from "./home/labels";
import { PunchPage } from "./PunchPage";
import { forms, links, samples, records, settings, matrix } from "./catalog";
import { WorkList, Status } from "../../platform/workdesk/WorkList";
import { StepBar } from "../../platform/workdesk/StepBar";
import { filterRows } from "../../platform/workdesk/workFilters";
import "./hr.css";
function Draft({ page, route, go, save }) {
  const [destination, ...fields] = forms[page];
  const [error, set] = useState("");
  return (
    <form
      className="panel padBox"
      onSubmit={(e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.currentTarget));
        const { project, ...values } = data;
        if (Object.values(values).some((v) => !String(v).trim()))
          return set("Enter a value in each field.");
        if (values.From > values.Until)
          return set("End date must be on or after the start date.");
        const record = {
          id: crypto.randomUUID(),
          page: destination,
          title: hr[page].label,
          project,
          meta: Object.entries(values)
            .map(
              ([k, v]) =>
                k +
                " · " +
                (k.includes("₹") ? Number(v).toLocaleString("en-IN") : v),
            )
            .join(" / "),
          label: "Local draft",
          status: "In progress",
          date: "Draft",
        };
        if (save((s) => ({ ...s, drafts: [record, ...s.drafts] })))
          go(hr[destination].path, "All", record.id, record.project);
      }}
    >
      <h2>Details</h2>
      <div className="fields">
        <label>
          Project
          <select
            name="project"
            defaultValue={route.project || projects[0].code}
          >
            {projects.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {fields.map((field) => {
          const [key, type = "text"] = field.split(":");
          return (
            <label key={key}>
              {key}
              <input
                name={key}
                type={type}
                min={type === "number" ? 0 : undefined}
                required
                maxLength={150}
              />
            </label>
          );
        })}
      </div>
      <p role="alert">{error}</p>
      <div className="chips">
        <button type="submit" className="primary">
          Save draft
        </button>
        <button type="button" onClick={() => go(hr[destination].path)}>
          Cancel
        </button>
      </div>
      <p>For sample data only. This draft stays on this device.</p>
    </form>
  );
}
function Register({ route, page, store, go, authenticated, t }) {
  const { chip, path, q, id, project } = route;
  const rows = [
    ...store.drafts.filter((r) => r.page === page),
    ...samples[page].map((sample, i) => {
      const [title, meta, label] = sample.split("|");
      return {
        title,
        meta,
        label,
        project: projects[i].code,
        id: page + "-" + i,
        status: ["Done", "Active", "Valid", "Present"].includes(label)
          ? "Done"
          : ["Late", "Expired", "Urgent"].includes(label)
            ? "Late"
            : label === "Draft"
              ? "In progress"
              : "Waiting",
        date: projects[i].short,
      };
    }),
  ].filter(
    (r) =>
      (!project || project === r.project) &&
      [r.title, r.meta, r.label]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  if (route.tab === "az") rows.sort((a, b) => a.title.localeCompare(b.title));
  const filtered = filterRows(rows, chip);
  const row = filtered.find((r) => r.id === id) || filtered[0];

  function change(
    query = q,
    tab = route.tab,
    selected = "",
    status = chip,
    replace = false,
  ) {
    go(
      path,
      status,
      selected,
      project,
      { ...(query ? { q: query } : {}), ...(tab ? { tab } : {}) },
      replace,
    );
  }
  const detail = row && (
    <div className="panel padBox detail">
      <Status row={row} />
      <h2>{row.title}</h2>
      <dl className="facts">
        <div>
          <dt>Project</dt>
          <dd>{projects.find((p) => p.code === row.project)?.name}</dd>
        </div>
        <div>
          <dt>Reference</dt>
          <dd>{row.number ?? row.id.slice(0, 8)}</dd>
        </div>
      </dl>
      {row.meta}
      {[7, 10, 28, 32, 60, 67, 72, 76].includes(page) && (
        <StepBar
          steps={["Request", "Manager", "HR", "Done"]}
          current={
            row.step ??
            (row.status === "Done" ? 3 : row.label === "Local draft" ? 0 : 1)
          }
        />
      )}
      {links[page]?.map((i) => (
        <button key={i} onClick={() => go(hr[i].path, "All", "", row.project)}>
          {hr[i].label}
        </button>
      ))}
    </div>
  );
  return (
    <>
      <div className="hrGrid">
        <input
          type="search"
          aria-label="Search records"
          placeholder="Search records"
          value={q}
          onChange={(e) => change(e.target.value, route.tab, "", chip, true)}
        />
        <button
          aria-pressed={route.tab === "az"}
          onClick={() => change(q, route.tab === "az" ? "" : "az")}
        >
          Sort A–Z
        </button>
      </div>
      {!rows.length ? (
        <p>No matching records</p>
      ) : settings.includes(page) ? (
        rows.map((r) => (
          <section className="panel padBox" key={r.id}>
            <Status row={r} />
            <h2>{r.title}</h2>
            <p>
              {r.meta} · {r.date}
            </p>
          </section>
        ))
      ) : matrix.includes(page) ? (
        <div className="panel padBox matrix" data-no-cards>
          <table>
            <thead>
              <tr>
                <th>Team member</th>
                <th>Project</th>
                <th>Details</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.title}</td>
                  <td>{r.date}</td>
                  <td>{r.meta}</td>
                  <td>{r.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : records.includes(page) ? (
        <>
          <select
            aria-label="Choose record"
            value={row?.id || ""}
            onChange={(e) => change(q, route.tab, e.target.value)}
          >
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
          {detail}
        </>
      ) : (
        <div className="columns">
          <WorkList
            rows={rows}
            selected={row?.id}
            select={(key) => change(q, route.tab, key)}
            chip={chip}
            filter={(key) => change(q, route.tab, "", key)}
            detail={detail}
          />
          <div className="sideDetail">{detail}</div>
        </div>
      )}
    </>
  );
}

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
  if (personal)
    return (
      <div className="adminView hr">
        <div className="register">
          <h1>My Day</h1>
          <p>
            {personal} ·{" "}
            {new Date().toLocaleDateString("en-IN", {
              dateStyle: "medium",
              timeZone: "Asia/Kolkata",
            })}
          </p>
          <p>Attendance demo · Saved on this device</p>
          {error && (
            <p role="alert">Browser storage full. Free space and try again.</p>
          )}
          <PunchPage
            key={route.project}
            {...{ route, go, store, save, sites }}
          />
        </div>
      </div>
    );
  const live = !organisation && active.id >= 1 && active.id <= 18;
  const list =
    !organisation && (active.id === 0 || live)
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
  if (organisation) return <Designations list={people} />;
  const page = active.id;
  const props = { route, go, page, store, save, people };
  const t = hrText(language);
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
      ) : live ? (
        <div className="register staffPages">
          <div className="heading">
            <h1>{t(active.label)}</h1>
            {authenticated && picker}
          </div>
          {authenticated ? (
            <StaffPages
              key={page + ":" + route.project + ":" + route.id}
              {...{ page, route, go, actor, t, language, pages }}
            />
          ) : (
            <a href="/">Sign in</a>
          )}
          {authenticated && <div className="staffJump">{picker}</div>}
        </div>
      ) : (
        <div className="register">
          <div className="heading">
            <h1>{active.label}</h1>
            {picker}
          </div>
          <p>Demo · Sample data only · Changes stay on this device</p>
          {error && (
            <p role="alert">Browser storage full. Free space and try again.</p>
          )}
          {page === 19 ? (
            <PunchPage key={route.project} sites={sites} {...props} />
          ) : page === 38 ? (
            <NewPerson {...props} />
          ) : forms[page] ? (
            <Draft {...props} />
          ) : [23, 24, 25, 37, 39, 43].includes(page) ? (
            <Directory {...props} />
          ) : (
            <Register {...props} authenticated={authenticated} t={t} />
          )}
          <div className="chips">
            <button onClick={() => go("/hr/home")}>Staff and HR</button>
            {(!samples[page] ||
              matrix.includes(page) ||
              settings.includes(page)) &&
              links[page]?.map((i) => (
                <button key={i} onClick={() => go(hr[i].path)}>
                  {t(hr[i].label)}
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
