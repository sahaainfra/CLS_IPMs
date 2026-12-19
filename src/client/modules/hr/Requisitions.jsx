import { useState } from "react";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { WorkList, Status } from "../../platform/workdesk/WorkList";
import { hr } from "./index";

function HiringForm({
  data,
  route,
  t,
  go,
  busy,
  save,
  item = undefined,
  cancel = undefined,
}) {
  const sites = data.projects.filter((p) => data.editable.includes(p.code));
  const [project, setProject] = useState(
    item?.project || route.project || sites[0]?.code,
  );
  if (!sites.length) return <p>{t("No permission")}</p>;
  function submit(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    save(
      "requisitions" + (item ? "/" + item.id : ""),
      item ? "PUT" : "POST",
      {
        ...fields,
        projectId: project,
        positions: Number(fields.positions),
        urgent: fields.urgent === "1",
        version: item?.version,
      },
      (result) => {
        if (cancel) cancel(true);
        else go(hr[7].path, "All", result.id, result.project);
      },
    );
  }
  return (
    <form className="fields panel padBox vacancy" onSubmit={submit}>
      <label>
        {t("Project")}
        <select
          disabled={!!item}
          value={project}
          onChange={(e) => setProject(e.target.value)}
        >
          {sites.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Designation")}
        <input
          name="title"
          maxLength={80}
          required
          pattern=".*\S.*"
          defaultValue={item?.title}
        />
      </label>
      <label>
        {t("Positions")}
        <input
          name="positions"
          type="number"
          min={1}
          step={1}
          required
          defaultValue={item?.positions || 1}
        />
      </label>
      <label>
        {t("Priority")}
        <select name="urgent" defaultValue={item?.urgent || 0}>
          <option value="0">{t("Normal")}</option>
          <option value="1">{t("Urgent")}</option>
        </select>
      </label>
      <label>
        {t("Required by")}
        <input name="due" type="date" required defaultValue={item?.due} />
      </label>
      <label>
        {t("Owner")}
        <select
          key={project}
          name="owner"
          required
          defaultValue={item?.ownerCode || ""}
        >
          <option value="">{t("Choose owner")}</option>
          {data.owners
            .filter((o) => o.project === project)
            .map((o) => (
              <option key={o.code} value={o.code}>
                {o.name}
              </option>
            ))}
        </select>
      </label>
      <label>
        {t("Justification")}
        <input
          name="justification"
          maxLength={200}
          required
          pattern=".*\S.*"
          defaultValue={item?.justification}
        />
      </label>
      <div className="chips">
        <button className="primary" disabled={busy}>
          {t(item ? "Save changes" : "Save draft")}
        </button>
        <button
          type="button"
          onClick={() => (cancel ? cancel(false) : go(hr[6].path))}
        >
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}

export function Requisitions(props) {
  const {
    data,
    page,
    t,
    route,
    go,
    language,
    change,
    busy,
    save,
    refresh,
    pages,
  } = props;
  const [editing, edit] = useState(false);
  if (page === 8) return <HiringForm {...props} />;
  const rows = (data.item ? [data.item] : data.rows).map((r) => ({
    ...r,
    meta:
      r.justification +
      " · " +
      r.positions.toLocaleString("en-IN") +
      " " +
      t(r.positions === 1 ? "position" : "positions"),
    label: t(r.state),
    date: r.due,
  }));
  const row = rows.find((r) => r.id === route.id) || rows[0];
  if (editing)
    return (
      <HiringForm
        {...props}
        item={row}
        cancel={(saved) => {
          edit(false);
          if (saved) refresh();
        }}
      />
    );
  const detail = row && (
    <div className="panel padBox detail">
      <Status row={row} />
      <h2>{row.title}</h2>
      <p>
        {row.number} · {row.project}
      </p>
      <p>{row.justification}</p>
      <dl className="facts">
        {[
          ["Positions", row.positions.toLocaleString("en-IN")],
          ["Priority", t(row.urgent ? "Urgent" : "Normal")],
          ["Owner", row.owner],
          ["Required by", row.due],
          ["Candidates", row.candidates.toLocaleString("en-IN")],
          ["Current step", t(row.step)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="chips">
        {page === 6 ? (
          <button onClick={() => go(hr[7].path, "All", row.id, row.project)}>
            {t("Open")}
          </button>
        ) : (
          <>
            {row.canEdit && (
              <>
                <button disabled={busy} onClick={() => edit(true)}>
                  {t("Edit")}
                </button>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    save(
                      "requisitions/" + row.id + "/submit",
                      "POST",
                      { projectId: row.project, version: row.version },
                      refresh,
                    )
                  }
                >
                  {t("Submit for approval")}
                </button>
              </>
            )}
            {pages.includes(hr[9]) && (
              <button
                onClick={() =>
                  go(hr[9].path, "All", "", row.project, { q: row.id })
                }
              >
                {t(hr[9].label)}
              </button>
            )}
            <button onClick={() => go(hr[6].path)}>
              {t("Back to register")}
            </button>
          </>
        )}
      </div>
      {page === 7 && row.instanceId && (
        <ApprovalProtocol
          docType="HR_WORK"
          docId={row.docId}
          language={language}
          onChange={refresh}
        />
      )}
    </div>
  );
  if (page === 7)
    return (
      <>
        {!data.item && rows.length > 1 && (
          <select
            aria-label={t("Choose record")}
            value={row.id}
            onChange={(e) =>
              go(hr[7].path, "All", e.target.value, route.project)
            }
          >
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        )}
        {detail || <p>{t("No matching records")}</p>}
      </>
    );
  return (
    <>
      {data.editable.length > 0 && (
        <button className="primary" onClick={() => go(hr[8].path)}>
          {t(hr[8].label)}
        </button>
      )}
      <div className="columns">
        <WorkList
          dashboard={data}
          {...{ rows, t, detail }}
          chip={route.chip}
          filter={(chip) => change({ chip })}
          selected={row?.id}
          select={(id) =>
            go(
              route.path,
              route.chip,
              id,
              route.project,
              Object.fromEntries(
                Array.from(
                  new URLSearchParams(location.hash.split("?")[1]),
                ).filter(([key]) => !["project", "chip", "id"].includes(key)),
              ),
            )
          }
        />
        <div className="sideDetail">{detail}</div>
      </div>
    </>
  );
}
