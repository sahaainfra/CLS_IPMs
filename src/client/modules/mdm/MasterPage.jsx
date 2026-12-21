import { RevisionHistory } from "../../platform/workdesk/RevisionHistory";
import { RevisionCompare } from "../../platform/workdesk/RevisionCompare";
import { words as revisionText } from "../revisions/labels";
import { FilePage } from "../files/FilePage";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
} from "lucide-react";
import { categories, filters, pages, pageFor } from "../../../shared/mdmPages";
import { api } from "../../platform/api/client";
import { ApiState } from "../../platform/workdesk/ApiState";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { CodeCard } from "../../platform/workdesk/CodeCard";
import { componentText } from "./labels";
import "./mdm.css";

const names = {
  code: "Code",
  name: "Name",
  duplicate: "Duplicate code",
  due: "Due",
  reason: "Reason",
  rate: "GST rate (%)",
  effective: "Effective from",
  gst: "GST code",
  hsn: "HSN/SAC code",
  unit: "Unit",
  category: "Category",
  owner: "Owner",
};
const labels = {
  DRAFT: "Draft",
  SUPERSEDED: "Superseded",
  SUBMITTED: "In progress",
  APPROVED: "Approved",
  RETURNED: "Returned",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  Live: "Live",
};
function useRead(path, project, query, revision) {
  const [result, set] = useState(null);
  const key = JSON.stringify([path, project, query, revision]);
  useEffect(() => {
    if (!path) return;
    const c = new AbortController();
    const [url, p, q] = JSON.parse(key);
    api(url, { project: p, query: q, signal: c.signal })
      .then((data) => {
        if (!c.signal.aborted) set({ key, data });
      })
      .catch((error) => {
        if (!c.signal.aborted) set({ key, error });
      });
    return () => c.abort();
  }, [key, path]);
  return result?.key === key ? result : {};
}
function Pending({ error, retry, t }) {
  return error ? (
    <div className="panel padBox">
      <ApiState error={error} t={t} />
      <button onClick={retry}>{t("Try again")}</button>
    </div>
  ) : (
    <div className="setupLoading" role="status" aria-label={t("Loading")}>
      <div className="panel" />
    </div>
  );
}
function Editor({ page, data, row, save, cancel, t, language, busy }) {
  const [projectId, set] = useState(row?.projectId || data.projects[0].code);
  const rev = revisionText(language);
  const revising =
    row &&
    (["Live", "APPROVED"].includes(row.state) ||
      row.history?.some((r) => r.recordId === row.id && r.revNo > 0));
  const options = data.options.filter((x) => x.projectId === projectId);
  return (
    <form
      className="panel padBox stack"
      onSubmit={(e) => {
        e.preventDefault();
        const raw = Object.fromEntries(new FormData(e.currentTarget));
        const { reasonType, reason, ...values } = raw;
        save({
          projectId,
          fields: revising ? values : raw,
          ...(revising ? { reason, reasonType } : {}),
          id: row?.id,
          version: row?.version,
        });
      }}
    >
      <h2>
        {t(row ? "Edit" : "New")} · {t(page.label)}
      </h2>
      <label>
        {t("Project")}
        <select
          disabled={!!row}
          value={projectId}
          onChange={(e) => set(e.target.value)}
        >
          {data.projects.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {page.key === "items" && !row && (
        <CodeCard series="item:ITM" projectId={projectId} language={language} />
      )}
      <div className="mdmFields" key={projectId}>
        {page.fields.map((k) => {
          const optional = page.key === "items" && ["gst", "hsn"].includes(k);
          const props = {
            name: k,
            required: !optional,
            defaultValue: row?.fields[k] ?? "",
          };
          const source = { unit: "uom", hsn: "hsn-sac", gst: "gst-rates" }[k];
          const choices =
            k === "category"
              ? categories.map((code) => ({ code, name: "" }))
              : source
                ? options.filter((x) => x.page === source)
                : null;
          return (
            <label key={k}>
              {t(
                k === "code" && page.key === "duplicates"
                  ? "Code to keep"
                  : names[k],
              )}
              {optional ? " · " + t("Optional") : ""}
              {choices ? (
                <select {...props}>
                  <option value="">{t("Select")}</option>
                  {choices.map((x) => (
                    <option key={x.code + x.name} value={x.code}>
                      {t(x.code)}
                      {x.name ? " · " + x.name : ""}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  {...props}
                  readOnly={
                    !!row &&
                    ["code", "effective"].includes(k) &&
                    page.key !== "duplicates"
                  }
                  type={
                    ["due", "effective"].includes(k)
                      ? "date"
                      : k === "rate"
                        ? "number"
                        : "text"
                  }
                  min={k === "rate" ? 0 : undefined}
                  max={k === "rate" ? 100 : undefined}
                  step={k === "rate" ? 0.001 : undefined}
                  maxLength={200}
                />
              )}
            </label>
          );
        })}
      </div>
      {revising && (
        <>
          <label>
            {rev("reasonType")}
            <select
              name="reasonType"
              required
              defaultValue={
                ["DRAFT", "RETURNED"].includes(row.state) ? row.reasonType : ""
              }
            >
              <option value="">{rev("choose")}</option>
              {row.reasons?.map((r) => (
                <option key={r.code} value={r.code}>
                  {rev(r.code)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {rev("reason")}
            <textarea
              name="reason"
              minLength={10}
              maxLength={2000}
              required
              defaultValue={
                ["DRAFT", "RETURNED"].includes(row.state) ? row.reason : ""
              }
              placeholder={rev("hint")}
            />
          </label>
        </>
      )}
      <div className="mdmActions">
        <button type="submit" className="primary" disabled={busy}>
          {t("Save draft")}
        </button>
        <button type="button" onClick={cancel}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}
function Record({
  actor,
  row,
  language,
  t,
  close,
  edit,
  submit,
  refresh,
  busy,
}) {
  const [fileRow, setFiles] = useState(null);
  const historyProps = {
    entityType: "MDM_CHANGE",
    entityKey: row.history?.[0]?.entityKey,
    revisions: row.history,
    language,
  };
  if (fileRow)
    return (
      <FilePage
        actor={actor}
        project={row.projectId}
        revision={fileRow}
        back={() => setFiles(null)}
      />
    );
  return (
    <article className="panel padBox stack">
      <div className="heading">
        <b>
          {row.projectId} · {t(labels[row.state])}
        </b>
        <button onClick={close}>{t("Close")}</button>
      </div>
      <h2>{row.name}</h2>
      <dl>
        {Object.entries(row.fields)
          .filter(([k, v]) => k !== "name" && v !== undefined)
          .map(([k, v]) => (
            <div key={k}>
              <dt>{t(names[k])}</dt>
              <dd>{v ? t(v) : t("Missing")}</dd>
            </div>
          ))}
      </dl>
      {row.editable && (
        <div className="mdmActions">
          <button onClick={edit}>
            {t(
              ["Live", "APPROVED"].includes(row.state)
                ? "Start revision"
                : "Edit",
            )}
          </button>
          {row.state === "DRAFT" && (
            <button disabled={busy} className="primary" onClick={submit}>
              {t("Submit for approval")}
            </button>
          )}
        </div>
      )}
      {!!row.history?.length && (
        <details className="mdmHistory">
          <summary>
            {t("Revision history")} · {row.history.length}
          </summary>
          <RevisionHistory
            {...historyProps}
            onFiles={
              actor.permissions.includes("core.file.view") &&
              actor.flags.includes("ff.core.files")
                ? setFiles
                : undefined
            }
          />
          <RevisionCompare {...historyProps} />
        </details>
      )}
      {row.type !== "ITEM" && row.state !== "DRAFT" && (
        <ApprovalProtocol
          docType={row.type}
          docId={row.id}
          language={language}
          onChange={refresh}
        />
      )}
    </article>
  );
}
export default function MasterPage({ route, go, actor, scope }) {
  const t = componentText(actor.language),
    isNew = route.path === "/admin/items/new",
    page = isNew ? pageFor("items") : pages.find((p) => p.path === route.path);
  const base = "mdm/pages/" + page.key,
    filter = route.q || "";
  const { search = "", sort = "recent", page: number = "1" } = route.listParams;
  const pageNo = Number(number);
  const [revision, reload] = useState(0),
    [busy, wait] = useState(false),
    [failure, fail] = useState(null);
  const refresh = () => reload((x) => x + 1);
  const list = useRead(
      base,
      scope,
      { filter, search, sort, page: number },
      revision,
    ),
    { data } = list;
  const record = useRead(
      route.id ? base + "/record" : "",
      scope,
      { id: route.id },
      revision,
    ),
    row = record.data;
  const open = (id = "", tab = "", q = filter, params = route.listParams) => {
    fail(null);
    go(page.path, "All", id, route.project, {
      ...params,
      ...(q ? { q } : {}),
      ...(tab ? { tab } : {}),
    });
  };
  const creating = isNew || (route.tab === "new" && data?.canCreate),
    editing = route.tab === "edit";
  async function save(body, submit = false) {
    wait(true);
    fail(null);
    try {
      const result = await api(base + (submit ? "/submit" : ""), {
        method: submit || !body.id ? "POST" : "PUT",
        body,
      });
      refresh();
      open(submit ? body.id : result.id, "", "", {});
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  if (!data) return <Pending t={t} error={list.error} retry={refresh} />;
  const editProps = {
    page,
    data,
    save,
    t,
    language: actor.language,
    busy,
    cancel: () => open(route.id),
  };
  const panel =
    creating && data.canCreate ? (
      <Editor {...editProps} row={null} />
    ) : !row ? (
      <Pending t={t} error={record.error} retry={refresh} />
    ) : editing && row.editable ? (
      <Editor {...editProps} row={row} />
    ) : (
      <Record
        key={row.id}
        {...{ actor, row, t, busy, refresh }}
        language={actor.language}
        close={() => open()}
        edit={() => open(row.id, "edit")}
        submit={() =>
          save(
            { id: row.id, version: row.version, projectId: row.projectId },
            true,
          )
        }
      />
    );
  const detail = creating || route.id;
  const total = data.total.toLocaleString("en-IN");
  return (
    <section className="mdmBook stack">
      <div className="heading">
        <h1>{t(isNew ? "New item" : page.label)}</h1>
        {data.canCreate && !creating && (
          <button className="primary" onClick={() => open("", "new")}>
            <Plus size={17} />
            {t(page.key === "items" ? "New item" : "New")}
          </button>
        )}
      </div>
      <div className="mdmActions">
        <button onClick={() => go("/mdm/home")}>
          <ArrowLeft size={16} />
          {t("Item Master home")}
        </button>
        {filter && (
          <button onClick={() => open("", "", "")}>
            {t(filters[filter][1])} ×
          </button>
        )}
      </div>
      {["hsn-sac", "gst-rates", "items"].includes(page.key) && (
        <p>{t("Confirm with tax adviser")}</p>
      )}
      {failure && <p role="alert">{t(failure.message)}</p>}
      <div className={"mdmLayout" + (detail ? " showing" : "")}>
        {detail && <div className="mdmDetail">{panel}</div>}
        {!creating && (
          <div className="mdmList stack">
            <form
              className="mdmSearch"
              onSubmit={(e) => {
                e.preventDefault();
                const term = String(
                  new FormData(e.currentTarget).get("term"),
                ).trim();
                open("", "", filter, { search: term, sort });
              }}
            >
              <input
                name="term"
                type="search"
                defaultValue={search}
                maxLength={100}
                placeholder={t("Search")}
                aria-label={t("Search by code or name")}
              />
              <select
                aria-label={t("Sort")}
                value={sort}
                onChange={(e) =>
                  open("", "", filter, { search, sort: e.target.value })
                }
              >
                <option value="recent">{t("Recent")}</option>
                <option value="code">{t("Code")}</option>
                <option value="name">{t("Name")}</option>
              </select>
              <button aria-label={t("Search")}>
                <Search size={18} />
              </button>
            </form>
            <div className="panel">
              <div className="groupTitle">
                {t("Records")} · {total}
              </div>
              {!data.total && (
                <p className="padBox">{t("No matching records")}</p>
              )}
              {data.rows.map((r) => (
                <WorkRow
                  key={r.id}
                  row={{
                    title: r.name,
                    meta: [r.code, r.projectId].filter(Boolean).join(" · "),
                    label: t(labels[r.state]),
                    status: ["Live", "APPROVED"].includes(r.state)
                      ? "Done"
                      : r.state === "RETURNED"
                        ? "Late"
                        : "Progress",
                  }}
                  expanded={route.id === r.id}
                  selected={route.id === r.id}
                  onClick={() =>
                    r.page === page.key
                      ? open(r.id)
                      : go(pageFor(r.page).path, "All", r.id, r.projectId)
                  }
                />
              ))}
            </div>
            {data.total > 20 && (
              <div className="heading">
                <button
                  aria-label={t("Previous")}
                  disabled={pageNo === 1}
                  onClick={() => {
                    open("", "", filter, {
                      search,
                      sort,
                      page: String(pageNo - 1),
                    });
                  }}
                >
                  <ChevronLeft />
                </button>
                {pageNo} / {Math.ceil(data.total / 20).toLocaleString("en-IN")}
                <button
                  aria-label={t("Next")}
                  disabled={pageNo * 20 >= data.total}
                  onClick={() => {
                    open("", "", filter, {
                      search,
                      sort,
                      page: String(pageNo + 1),
                    });
                  }}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
