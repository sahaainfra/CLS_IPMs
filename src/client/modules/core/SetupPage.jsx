import { useState, useRef } from "react";
import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";
import { ApiState } from "../../platform/workdesk/ApiState";
import { Status } from "../../platform/workdesk/WorkList";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { CompanySettings } from "./CompanySettings";
import "./setup.css";

function recordTitle(r, t) {
  if (r.kind !== "parameter") return t(r.title);
  const title = r.title.replaceAll("_", " ");
  return t(title[0].toUpperCase() + title.slice(1));
}
const actions = {
  "financial-years": "New financial year",
  numbering: "New number series",
  parameters: "New parameter",
  holidays: "New holiday",
};
const tone = {
  Live: "Done",
  Open: "Done",
  "Needs approval": "Waiting",
  Draft: "Progress",
  Checked: "Progress",
  Returned: "Late",
  Rejected: "Late",
};

function Editor({ page, row, data, save, busy, cancel, t }) {
  const [project, setProject] = useState(
    row?.project || data.projects[0]?.code,
  );
  const [message, setMessage] = useState("");
  const years = data.years.filter((y) => y.project === project);
  const submit = (e) => {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    if (Object.values(form).some((v) => v && !String(v).trim()))
      return setMessage(t("Remove extra spaces"));
    const body =
      row?.kind === "gst"
        ? {
            items: row.items.map((i) => ({
              code: i.code,
              place: form[i.code],
            })),
          }
        : form;
    if (form.year) Object.assign(body, { year: Number(form.year) });
    save(row ? "PATCH" : "POST", {
      ...body,
      projectId: project,
      ...(row ? { id: row.id, version: row.version, kind: row.kind } : {}),
    });
  };
  return (
    <form className="fields panel padBox" onSubmit={submit}>
      {!row && (
        <label>
          {t("Project")}
          <select value={project} onChange={(e) => setProject(e.target.value)}>
            {data.projects.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {page === "financial-years" && (
        <>
          {!row && (
            <label>
              {t("Starting year")}
              <input type="number" name="year" min="1900" max="2199" required />
            </label>
          )}
          <label>
            {t("Status")}
            <select name="state" defaultValue={row?.label || "Open"}>
              {["Open", "Closed"].map((v) => (
                <option key={v} value={v}>
                  {t(v)}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {page === "numbering" && (
        <>
          <label>
            {t("Series name")}
            <input
              name="title"
              defaultValue={row?.title}
              required
              maxLength={100}
            />
          </label>
          {!row && (
            <>
              <label>
                {t("Prefix")}
                <input
                  name="prefix"
                  required
                  maxLength={32}
                  pattern="[A-Za-z][A-Za-z0-9_]+"
                  placeholder="SB"
                />
              </label>
              <label>
                {t("Financial year")}
                <select key={project} name="yearCode" required>
                  {!years.length && (
                    <option value="">
                      {t("No financial years available")}
                    </option>
                  )}
                  {years.map((y) => (
                    <option key={y.year}>{y.year}</option>
                  ))}
                </select>
              </label>
              <label>
                {t("Due")}
                <input type="date" name="due" required />
              </label>
            </>
          )}
        </>
      )}
      {page === "parameters" &&
        (row?.kind === "gst" ? (
          row.items.map((i) => (
            <label key={i.code}>
              {t("Place of supply")} · {i.code}
              <input
                name={i.code}
                defaultValue={i.place || ""}
                maxLength={100}
                placeholder={row.meta}
              />
            </label>
          ))
        ) : (
          <>
            {!row && (
              <label>
                {t("Parameter code")}
                <input
                  name="code"
                  required
                  pattern="[a-z][a-z0-9_]*|rmc[.]consumption[.]tolerance_pct|rmc[.]cost[.]power_rate_paise|rmc[.]cost[.]power_share_pct"
                  placeholder="working_week"
                  maxLength={50}
                />
              </label>
            )}
            <label>
              {t("Value")}
              <input
                name="value"
                defaultValue={row?.meta}
                required
                maxLength={100}
              />
            </label>
          </>
        ))}
      {page === "holidays" && (
        <>
          <label>
            {t("Holiday name")}
            <input
              name="title"
              defaultValue={row?.title}
              required
              maxLength={100}
            />
          </label>
          <label>
            {t("Date")} ·{" "}
            {data.rows
              .filter((r) => r.project === project && r.kind === "calendar")
              .map((r) => r.calendarYear)
              .join(", ")}
            <input name="date" type="date" defaultValue={row?.meta} required />
          </label>
        </>
      )}
      <button disabled={busy} className="primary">
        {t(row ? "Save changes" : page === "numbering" ? "Save draft" : "Save")}
      </button>
      <button type="button" disabled={busy} onClick={cancel}>
        {t("Cancel")}
      </button>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}

export default function SetupPage({ route, go, person, t, language }) {
  const { path, id, project, q } = route;
  const page = path.split("/").pop(),
    resource = "core/" + page;
  const [revision, refresh] = useState(0),
    [editing, edit] = useState(""),
    [busy, setBusy] = useState(false),
    [failure, fail] = useState(null),
    [notice, setNotice] = useState("");
  const pending = useRef(null);
  const { data, error } = useServerData(
    true,
    resource,
    project || "all",
    undefined,
    String(revision),
  );
  const reload = () => refresh((n) => n + 1);
  function select(next = "", query = q, replace = false) {
    edit("");
    fail(null);
    setNotice("");
    go(path, "All", next, project, query ? { q: query } : {}, replace);
  }
  async function save(method, body, submit = false) {
    if (busy) return;
    const signature = JSON.stringify([method, body, submit]);
    if (pending.current?.signature !== signature)
      pending.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    fail(null);
    setNotice("");
    try {
      const result = await api(resource + (submit ? "/submit" : ""), {
        method,
        body,
        key: pending.current.key,
      });
      pending.current = null;
      if (!data.company) select(result.id, "");
      setNotice(t(submit ? "Submitted" : "Saved"));
      reload();
    } catch (err) {
      fail({ err, retry: () => save(method, body, submit) });
    } finally {
      setBusy(false);
    }
  }
  if (error)
    return (
      <>
        <ApiState error={error} t={t} />
        <button onClick={reload}>{t("Try again")}</button>
      </>
    );
  if (!data)
    return (
      <div className="setupSkeleton" role="status" aria-label={t("Loading")}>
        <div />
        <div />
        <div />
      </div>
    );
  const shown = data.rows.filter((r) =>
    [recordTitle(r, t), r.title, r.meta, t(r.label)]
      .join(" ")
      .toLowerCase()
      .includes(q.toLowerCase()),
  );
  const newSeries = page === "numbering" && route.tab === "new";
  const creating =
    data.canEdit &&
    data.projects.length > 0 &&
    (newSeries || editing === "new");
  const editor = (row) => (
    <Editor
      {...{ page, row, data, save, busy, t }}
      cancel={() => {
        if (newSeries) return select("", "", true);
        edit("");
        fail(null);
      }}
    />
  );
  return (
    <div className="setupRegister">
      {notice && <div role="status">{notice}</div>}
      {failure && (
        <div className="panel padBox">
          <ApiState error={failure.err} t={t} />
          <button
            disabled={busy}
            onClick={() => {
              if (failure.err.status === 409) {
                fail(null);
                edit("");
                reload();
              } else failure.retry();
            }}
          >
            {t("Try again")}
          </button>
        </div>
      )}
      {data.company ? (
        <CompanySettings
          {...{ route, person, go, t, data, save, busy, language }}
        />
      ) : (
        <>
          <div className="setupTools">
            <input
              type="search"
              aria-label={t("Search this list")}
              placeholder={t("Search this list")}
              value={q}
              onChange={(e) => select("", e.target.value, true)}
            />
            {data.canEdit && data.projects.length > 0 && !creating && (
              <button
                className="primary"
                onClick={() => {
                  select();
                  edit("new");
                }}
              >
                {t(actions[page])}
              </button>
            )}
          </div>
          {creating && editor(null)}
          {!shown.length && (
            <p className="panel padBox">{t("No matching records")}</p>
          )}
          {data.projects.map((p) => {
            const rows = shown.filter((r) => r.project === p.code);
            if (!rows.length) return null;
            return (
              <section key={p.code} className="panel setupGroup">
                <h2 className="groupTitle">
                  {p.name}
                  <span>
                    {rows.length.toLocaleString("en-IN")}{" "}
                    {t(rows.length === 1 ? "record" : "records")}
                  </span>
                </h2>
                {rows.map((r) => {
                  const expanded = id === r.id;
                  const editable =
                    data.canEdit &&
                    (["year", "holiday", "parameter", "gst"].includes(r.kind) ||
                      r.draft);
                  return (
                    <div key={r.id}>
                      <button
                        className="workRow"
                        aria-expanded={expanded}
                        aria-current={expanded}
                        onClick={() => select(expanded ? "" : r.id)}
                      >
                        <span>
                          <b>{recordTitle(r, t)}</b>
                          <span className="muted">{r.meta}</span>
                        </span>
                        <Status
                          row={{
                            label: t(r.label),
                            status:
                              tone[r.label] ||
                              (r.kind === "gst" ? "Late" : "Waiting"),
                          }}
                        />
                      </button>
                      {expanded && (
                        <div className="padBox setupDetail">
                          <strong>
                            {recordTitle(r, t)} · {t(r.label)}
                          </strong>
                          <p>
                            {p.name} · {r.meta}
                          </p>
                          {r.owner && (
                            <p>
                              {t("Owner")} · {r.owner} · {t("Due")} {r.due}
                            </p>
                          )}
                          {r.format && (
                            <p>
                              {t("Format")} · {r.format}
                            </p>
                          )}
                          {r.items?.map((i) => (
                            <p key={i.code}>
                              {i.code} · {i.place || t("Missing")}
                            </p>
                          ))}
                          {editing === r.id
                            ? editor(r)
                            : editable && (
                                <div className="chips">
                                  <button
                                    disabled={busy}
                                    onClick={() => edit(r.id)}
                                  >
                                    {t("Edit")}
                                  </button>
                                  {r.draft && (
                                    <button
                                      className="primary"
                                      disabled={busy}
                                      onClick={() =>
                                        save(
                                          "POST",
                                          {
                                            id: r.id,
                                            projectId: p.code,
                                            version: r.version,
                                          },
                                          true,
                                        )
                                      }
                                    >
                                      {t("Submit for approval")}
                                    </button>
                                  )}
                                </div>
                              )}
                          {r.docId && (
                            <ApprovalProtocol
                              docType="CORE_SERIES"
                              docId={r.docId}
                              language={language}
                              onChange={reload}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
