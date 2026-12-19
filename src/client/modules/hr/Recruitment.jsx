import { useState } from "react";
import { hr } from "./index";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { Status, WorkRow } from "../../platform/workdesk/WorkList";

const pay = (n) =>
  (n / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });
function summary(r, t) {
  const label = t(r.stage[0] + r.stage.slice(1).toLowerCase());
  return {
    title: r.name,
    meta: r.designation + " · " + r.projectName,
    label,
    status: ["APPROVED", "Selected"].includes(r.stage) ? "Done" : "Waiting",
    date: r.joining
      ? pay(r.payPaise) + " · " + r.joining
      : r.requisition || r.project,
  };
}
function Editor({ data, t, busy, save, offer, item, cancel, open }) {
  const sites = data.projects.filter((p) => data.editable.includes(p.code));
  const [project, setProject] = useState(item?.project || sites[0]?.code);
  const choices = data.choices.filter((r) => r.project === project);
  const selected = new URLSearchParams(location.hash.split("?")[1]).get(
    "candidate",
  );
  const [candidate, select] = useState(item?.candidateId || selected || "");
  const person = item || choices.find((r) => r.id === candidate);
  const resource = offer ? "offers" : "candidates";
  function submit(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    const body = offer
      ? {
          candidateId: candidate,
          joining: fields.joining,
          payPaise: Math.round(Number(fields.pay) * 100),
        }
      : {
          name: fields.name,
          designation: fields.designation,
          stage: fields.stage,
          requisition: fields.requisition,
          experienceMilli: Math.round(Number(fields.experience) * 1000),
        };
    save(
      resource + (item ? "/" + item.id : ""),
      item ? "PUT" : "POST",
      { ...body, projectId: project, version: item?.version },
      open,
    );
  }
  if (!sites.length) return <p>{t("No permission")}</p>;
  return (
    <form className="panel padBox fields recruitment" onSubmit={submit}>
      <label>
        {t("Project")}
        <select
          value={project}
          disabled={!!item}
          onChange={(e) => {
            setProject(e.target.value);
            select("");
          }}
        >
          {sites.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {offer ? (
        <>
          <label>
            {t("Candidate name")}
            <select
              name="candidate"
              required
              disabled={!!item}
              value={candidate}
              onChange={(e) => select(e.target.value)}
            >
              {item ? (
                <option value={candidate}>{item.name}</option>
              ) : (
                <>
                  <option value="">
                    {t(
                      choices.length
                        ? "Choose candidate"
                        : "No eligible candidates",
                    )}
                  </option>
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.designation}
                    </option>
                  ))}
                </>
              )}
            </select>
          </label>
          {person && (
            <label>
              {t("Designation")}
              <input readOnly value={person.designation} />
            </label>
          )}
          <label>
            {t("Annual pay (₹)")}
            <input
              type="number"
              name="pay"
              min="0.01"
              step="0.01"
              required
              defaultValue={item ? item.payPaise / 100 : ""}
            />
          </label>
          <label>
            {t("Joining date")}
            <input
              type="date"
              name="joining"
              required
              defaultValue={item?.joining}
            />
          </label>
        </>
      ) : (
        <>
          <label>
            {t("Candidate name")}
            <input
              name="name"
              required
              maxLength={80}
              pattern=".*\S.*"
              defaultValue={item?.name}
            />
          </label>
          <label>
            {t("Designation")}
            <input
              name="designation"
              required
              maxLength={80}
              pattern=".*\S.*"
              defaultValue={item?.designation}
            />
          </label>
          <label>
            {t("Experience (years)")}
            <input
              type="number"
              name="experience"
              required
              min="0"
              max="80"
              step="0.001"
              defaultValue={item ? item.experienceMilli / 1000 : 0}
            />
          </label>
          <label>
            {t("Requisition")}
            <select
              name="requisition"
              key={project}
              defaultValue={item?.requisition || ""}
            >
              <option value="">{t("No requisition")}</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.id}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Stage")}
            <select name="stage" defaultValue={item?.stage}>
              {data.stages.map((s) => (
                <option
                  key={s}
                  value={s}
                  disabled={!!item?.offerId && s === "Declined"}
                >
                  {t(s)}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <div className="chips">
        <button disabled={busy || (offer && !person)} className="primary">
          {t(item ? "Save changes" : offer ? "Save draft" : "Save candidate")}
        </button>
        <button type="button" onClick={cancel}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}
export function Recruitment(props) {
  const { page, data, route, t, go, language, busy, save, refresh } = props;
  const [editing, edit] = useState(false);
  const offer = page >= 11,
    list = offer ? 11 : 9;
  const back = () => go(hr[list].path);
  const open = (r) => go(hr[list + 1].path, "All", r.id, r.project);
  const add = () => go(hr[list + 1].path, "All", "new");
  const item = data.item;
  if (page === list)
    return (
      <>
        <div className="chips">
          {data.editable.length > 0 && (
            <button className="primary" onClick={add}>
              {t(offer ? "New offer" : "Add candidate")}
            </button>
          )}
          <button onClick={() => go(hr[offer ? 9 : 11].path)}>
            {t(hr[offer ? 9 : 11].label)}
          </button>
        </div>
        <div className="peopleGrid recruitList">
          {!data.total && <p>{t("No matching records")}</p>}
          {data.rows.map((r) => (
            <article className="panel" key={r.id}>
              <WorkRow row={summary(r, t)} onClick={() => open(r)} />
            </article>
          ))}
        </div>
      </>
    );
  if (editing || route.id === "new" || (offer && !item && data.editable.length))
    return (
      <Editor
        {...props}
        offer={offer}
        item={item}
        cancel={() => (item ? edit(false) : back())}
        open={(r) => {
          if (item) {
            edit(false);
            refresh();
          } else open(r);
        }}
      />
    );
  if (!item)
    return (
      <div className="chips">
        {t("No matching records")}
        <button onClick={back}>{t("Back to register")}</button>
      </div>
    );
  const facts = offer
    ? [
        ["Annual pay (₹)", pay(item.payPaise)],
        ["Joining date", item.joining],
      ]
    : [
        [
          "Experience (years)",
          (item.experienceMilli / 1000).toLocaleString("en-IN"),
        ],
        ["Requisition", item.requisition || t("No requisition")],
      ];
  return (
    <section className="panel padBox detail recruitment">
      <Status row={summary(item, t)} />
      <h2>{item.name}</h2>
      <p>
        {item.designation} · {item.projectName}
      </p>
      <dl className="facts">
        {facts.map(([key, value]) => (
          <div key={key}>
            <dt>{t(key)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="chips">
        {item.canEdit && (
          <button onClick={() => edit(true)}>{t("Edit")}</button>
        )}
        {offer && item.canEdit && (
          <button
            disabled={busy}
            className="primary"
            onClick={() =>
              save(
                "offers/" + item.id + "/submit",
                "POST",
                { projectId: item.project, version: item.version },
                refresh,
              )
            }
          >
            {t("Submit for approval")}
          </button>
        )}
        {offer ? (
          <button
            onClick={() =>
              go(hr[10].path, "All", item.candidateId, item.project)
            }
          >
            {t("View candidate")}
          </button>
        ) : item.offerId ? (
          <button
            onClick={() => go(hr[12].path, "All", item.offerId, item.project)}
          >
            {t("View offer")}
          </button>
        ) : (
          item.canEdit &&
          item.stage !== "Declined" && (
            <button
              className="primary"
              onClick={() =>
                go(hr[12].path, "All", "new", item.project, {
                  candidate: item.id,
                })
              }
            >
              {t("New offer")}
            </button>
          )
        )}
        <button onClick={back}>{t("Back to register")}</button>
      </div>
      {offer && item.instanceId && (
        <ApprovalProtocol
          docType="HR_OFFER"
          docId={item.id}
          language={language}
          onChange={refresh}
        />
      )}
    </section>
  );
}
