import { useState } from "react";
import { hr } from "./index";
import {
  marks,
  job,
  designation,
  designations,
  groupByDesignation,
  alerts,
  proofs,
} from "./people";
import { projects } from "../ui/home/homeConfig";
import { Overlay } from "../../platform/shell/ShellParts";
import { PhotoPicker } from "../../platform/workdesk/ScanPhotoSheet";
export function Designations({ list }) {
  const groups = groupByDesignation(list.filter((p) => p.kind === "Staff"));
  return (
    <div className="hrGrid">
      {designations.map((d) => (
        <section className="panel padBox" key={d.code}>
          <h2>{d.name}</h2>
          {d.code} · {d.grade} · Level {d.level}
          <p>Active · {groups.get(d.name)?.length || 0} staff</p>
        </section>
      ))}
    </div>
  );
}
export function NewPerson({ worker, save, route, go }) {
  const [code, set] = useState("");
  const d = designations.find((d) => d.code === code);
  return (
    <form
      className="panel padBox fields"
      onSubmit={(e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.currentTarget));
        const id = (worker ? "W-" : "E-") + crypto.randomUUID().slice(0, 8);
        const person = {
          ...data,
          project: String(data.project),
          id,
          name: String(data.name).trim(),
          kind: worker ? "Own workers" : "Staff",
          designationId: d?.code || "",
          docs: {},
          present: false,
        };
        if (save((store) => ({ ...store, people: [person, ...store.people] })))
          go(hr[worker ? 39 : 4].path, "All", id, person.project);
      }}
    >
      <label>
        Full name
        <input name="name" required maxLength={80} pattern=".*\S.*" />
      </label>
      {worker ? (
        <label>
          Trade
          <input name="trade" required />
        </label>
      ) : (
        <>
          <label>
            Designation
            <input
              list="jobs"
              value={code}
              onChange={(e) => set(e.target.value)}
              placeholder="Search name or code"
              pattern={designations.map((d) => d.code).join("|")}
              title="Select a designation code from the list"
            />
            <datalist id="jobs">
              {designations
                .filter((d) => d.active)
                .map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.name} · {d.grade} · Level {d.level}
                  </option>
                ))}
            </datalist>
            {!code ? (
              <small>
                No designation: work and access are given by designation later.
              </small>
            ) : d ? (
              <small>
                {d.name} · Level {d.level}
              </small>
            ) : (
              <small>Select a matching code</small>
            )}
          </label>
          <label>
            Grade
            <input readOnly value={d?.grade || ""} />
          </label>
        </>
      )}
      <label>
        Project
        <select name="project" defaultValue={route.project || projects[0].code}>
          {projects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Joining date
        <input name="joined" type="date" />
      </label>
      <button className="primary">Save locally</button>
    </form>
  );
}
function Checklist({ person, open }) {
  return (
    <div className="checks">
      {marks(person).map(({ type, state }) => (
        <button
          key={type}
          disabled={state !== "Missing"}
          className={state}
          onClick={() => open({ person, type })}
        >
          <span>{type}</span>
          <small>
            {state === "Verified" ? "✓ " : state === "Missing" ? "+ " : ""}
            {state}
          </small>
        </button>
      ))}
    </div>
  );
}
function DocumentSheet({ target, save, close }) {
  const [image, set] = useState(null);
  const { person, type } = target;
  return (
    <Overlay title="Scan · Photo" close={close}>
      <h2>
        {person.name} · {type}
      </h2>
      <p>
        Use a sample image only. A permitted location stamp is included. The
        photo stays in this browser.
      </p>
      <PhotoPicker label="Take photo" receive={set} />
      <PhotoPicker gallery label="From gallery" receive={set} />
      {image && (
        <img className="thumb" src={image.photo} alt="Document preview" />
      )}
      <button
        className="primary"
        disabled={!image}
        onClick={() => {
          if (
            save((store) => ({
              ...store,
              docs: {
                ...store.docs,
                [person.id]: { ...store.docs[person.id], [type]: image },
              },
            }))
          )
            close();
        }}
      >
        Add document
      </button>
    </Overlay>
  );
}
export function Directory({ page, route, go, people, store, save }) {
  const [target, open] = useState(null);
  const worker = [37, 39, 43].includes(page);
  const both =
    [2, 23, 24, 25].includes(page) || (page === 37 && route.tab === "all");
  const detail = [4, 39].includes(page);
  const attendance = [23, 24, 25].includes(page);
  const params = new URLSearchParams(location.hash.split("?")[1]);
  const group = params.get("group") === "job";
  const filter = params.get("designation") || "";
  const sort = params.get("sort") || "";
  const q = route.q;
  function change(values, replace = false) {
    const extra = {
      ...(route.tab ? { tab: route.tab } : {}),
      q,
      designation: filter,
      group: group ? "job" : "",
      sort,
      ...values,
    };
    for (const key in extra) if (!extra[key]) delete extra[key];
    go(route.path, "All", "", route.project, extra, replace);
  }
  const list = people
    .filter((p) => both || (p.kind !== "Staff") === worker)
    .filter(
      (p) =>
        !filter ||
        (filter === "none" ? !p.designationId : p.designationId === filter),
    )
    .filter((p) => {
      if (q === "Missing ID") return marks(p)[0].state === "Missing";
      if (q === "Without designation") return !p.designationId;
      if (q === "Present") return p.present;
      return [p.name, p.id, job(p), p.kind]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase());
    });
  if (sort) list.sort((a, b) => a.name.localeCompare(b.name));
  if (group) list.sort((a, b) => job(a).localeCompare(job(b)));
  const last = Math.max(1, Math.ceil(list.length / 8));
  const current = Math.min(
    last,
    Math.max(1, parseInt(params.get("page")) || 1),
  );
  const slice = list.slice((current - 1) * 8, current * 8);
  const groups = group ? groupByDesignation(slice) : new Map([["", slice]]);
  const person = route.id ? list.find((p) => p.id === route.id) : list[0];
  const project = (p) => projects.find((r) => r.code === p.project)?.name;
  const overview = (p) => (
    <div key={p.id} className="panel padBox">
      <h2>{p.name}</h2>
      <p>
        {p.id} · {project(p)}
      </p>
      <dl className="facts">
        {Object.entries({
          "Designation / trade": job(p),
          Grade: designation(p)?.grade || "—",
          Level: designation(p)?.level || "—",
          Category: p.kind,
          ...(p.joined ? { Joined: p.joined } : {}),
        }).map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{String(value)}</dd>
          </div>
        ))}
      </dl>
      <h2>Document checklist</h2>
      <Checklist person={p} open={open} />
      {proofs.map(
        (type) =>
          store.docs[p.id]?.[type] && (
            <details key={type}>
              <summary>{type} · Pending verification</summary>
              <img
                className="thumb"
                alt={type}
                src={store.docs[p.id][type].photo}
              />
            </details>
          ),
      )}
      {alerts
        .filter((a) => a.id === p.id)
        .map((a) => (
          <p key={a.what}>
            {a.what} · {a.date} · {a.state}
          </p>
        ))}
      <button onClick={() => go(hr[worker ? 37 : 3].path)}>
        Back to register
      </button>
    </div>
  );
  return (
    <>
      {detail ? (
        person ? (
          overview(person)
        ) : (
          <p>Record unavailable for this project.</p>
        )
      ) : (
        <>
          <div className="hrGrid">
            <input
              type="search"
              aria-label="Search people"
              placeholder="Name, code or role"
              value={q}
              onChange={(e) => change({ q: e.target.value }, true)}
            />
            {page === 3 && (
              <>
                <select
                  aria-label="Designation"
                  value={filter}
                  onChange={(e) =>
                    change({ designation: e.target.value, q: "" })
                  }
                >
                  <option value="">All designations</option>
                  <option value="none">Without designation</option>
                  {designations.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <button
                  aria-pressed={group}
                  onClick={() => change({ group: group ? "" : "job" })}
                >
                  Group by designation
                </button>
              </>
            )}
            <button
              aria-pressed={!!sort}
              onClick={() => change({ sort: sort ? "" : "name" })}
            >
              Sort by name
            </button>
            {[3, 37].includes(page) && (
              <button
                className="primary"
                onClick={() => go(hr[worker ? 38 : 5].path)}
              >
                {worker ? "Register worker" : "Add staff"}
              </button>
            )}
          </div>
          <p>
            {list.length} people · Page {current} of {last}
          </p>
          {!list.length && <p>No matching people</p>}
          {Array.from(groups, ([label, items]) => (
            <section key={label}>
              {label && <h2>{label}</h2>}
              <div className="peopleGrid">
                {items.map((p) => (
                  <article className="panel padBox" key={p.id}>
                    <button
                      className="workRow"
                      onClick={() =>
                        go(hr[p.kind === "Staff" ? 4 : 39].path, "All", p.id)
                      }
                    >
                      <span>
                        <b>{p.name}</b>
                        {job(p)} {designation(p)?.grade}
                        <small>
                          {p.id} · {project(p)}
                        </small>
                      </span>
                      <span
                        className={
                          "status " + (attendance && p.present ? "Done" : "")
                        }
                      >
                        {attendance
                          ? p.present
                            ? "Present"
                            : "Absent"
                          : p.kind}
                      </span>
                    </button>
                    {[3, 37].includes(page) && (
                      <Checklist person={p} open={open} />
                    )}
                    {page === 43 && <p>Labour ID · {p.id}</p>}
                    {page === 24 && (
                      <p>
                        December · {p.present ? 16 : 15} days present · 2 weekly
                        offs
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </section>
          ))}
          <div className="chips">
            <button
              disabled={current === 1}
              onClick={() => change({ page: current - 1 })}
            >
              Previous
            </button>
            <button
              disabled={current === last}
              onClick={() => change({ page: current + 1 })}
            >
              Next
            </button>
            {page === 43 && (
              <button onClick={() => window.print()}>Print cards</button>
            )}
          </div>
        </>
      )}
      {target && (
        <DocumentSheet {...{ target, save }} close={() => open(null)} />
      )}
    </>
  );
}
