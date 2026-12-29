import { PageHeader } from "../../platform/workdesk/PageHeader";
import { Pending } from "./Pending";
import { Tree, CategoryFacts } from "./Categories";
import { TaxTabs, TaxView } from "./Tax";
import { ItemPrint } from "./Reports";
import { RevisionHistory } from "../../platform/workdesk/RevisionHistory";
import { RevisionCompare } from "../../platform/workdesk/RevisionCompare";
import { words as revisionText } from "../revisions/labels";
import { FilePage } from "../files/FilePage";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import {
  categories,
  taxPages,
  itemTypes,
  filters,
  registers,
  pageFor,
  aliases,
  optionalField,
  partnerKinds,
} from "../../../shared/mdmPages";
import { api } from "../../platform/api/client";
import { ApiState } from "../../platform/workdesk/ApiState";
import { WorkRow } from "../../platform/workdesk/WorkList";
import { ApprovalProtocol } from "../../platform/workdesk/ApprovalProtocol";
import { StepBar } from "../../platform/workdesk/StepBar";
import { RecordFiles } from "../../platform/workdesk/RecordFiles";
import ItemForm from "./ItemForm";
import { PartnerTabs } from "./partners/parts";
import { statutoryPath } from "../../../shared/partners";
import { componentText } from "./labels";
import "./mdm.css";

const names = {
  allowedTypes: "Allowed item types",
  gl: "GL mapping",
  tds: "TDS section",
  site: "Place of supply",
  gstState: "GST state number",
  until: "Effective to",
  cess: "Cess (%)",
  hsnDefault: "Changed from the HSN rate",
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
  steward: "Category steward",
  template: "Attribute template",
  source: "Source",
  price: "Rate (₹)",
  kind: "Partner type",
  city: "City",
  gstin: "GSTIN",
  phone: "Phone",
  partner: "Partner",
  bank: "Bank",
  lastFour: "Account ending",
  itemType: "Item type",
  categoryName: "Category",
  brands: "Preferred brands",
  stock: "Stock",
  tracking: "Tracking",
  shelfLife: "Shelf life (days)",
  stockUnit: "Stock unit",
  otherUnits: "Other units",
  scrapItem: "Scrap item",
  reorderLevel: "Reorder level",
  reorderQuantity: "Reorder quantity",
  conversions: "Other units",
  attributes: "Attributes",
  acknowledgeDuplicates: "Duplicate reviewed",
  month: "Month",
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
// A unit that an item has already can stay, also when the list has it no more.
const withNow = (list, code) =>
  !code || list.some((x) => x.code === code)
    ? list
    : [{ code, name: "" }, ...list];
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
        const formData = new FormData(e.currentTarget);
        const raw = Object.fromEntries(formData);
        if (page.key === "categories")
          raw.allowedTypes = formData.getAll("allowedTypes").join(",");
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
      {page.key === "approvals" && (
        <p>
          {t("Enter only the last four digits. Two reviewers must approve.")}
        </p>
      )}
      <div className="mdmFields" key={projectId}>
        {page.fields.map((k) => {
          const optional = optionalField(page.key, k);
          const props = {
            name: k,
            required: !optional,
            defaultValue:
              k === "allowedTypes"
                ? row?.fields[k]?.split(",") || []
                : (row?.fields[k] ?? ""),
          };
          const source = {
            steward: "steward",
            partner: "partner",
            unit: "uom",
            stockUnit: "uom",
            hsn: "hsn-sac",
            gst: "gst-rates",
            tds: "tds",
          }[k];
          const choices =
            k === "allowedTypes"
              ? itemTypes.map((code) => ({ code, name: "" }))
              : k === "site"
                ? ["Yes", "No"].map((code) => ({ code, name: "" }))
                : k === "kind"
                  ? partnerKinds.map((code) => ({ code, name: "" }))
                  : k === "category"
                    ? categories.map((code) => ({ code, name: "" }))
                    : source
                      ? withNow(
                          options.filter((x) => x.page === source),
                          page.key === "items" && source === "uom"
                            ? row?.fields[k]
                            : "",
                        )
                      : null;
          return (
            <label key={k}>
              {t(
                k === "code" && page.key === "categories"
                  ? "Code prefix"
                  : k === "code" && page.key === "migration"
                    ? "Legacy code"
                    : k === "code" && page.key === "duplicates"
                      ? "Code to keep"
                      : names[k],
              )}
              {optional ? " · " + t("Optional") : ""}
              {k === "template" ? (
                <>
                  <textarea {...props} maxLength={200} />
                  <small>
                    {t(
                      "One per line · Name | unit | comma-separated choices | required or optional",
                    )}
                  </small>
                  <small>{t("Grade||33,43,53|required")}</small>
                </>
              ) : k === "otherUnits" ? (
                <>
                  <textarea {...props} rows={2} maxLength={200} />
                  <small>
                    {t(
                      "One unit on each line, with how many stock units it holds, like bag = 0.05",
                    )}
                  </small>
                </>
              ) : choices ? (
                <select {...props} multiple={k === "allowedTypes"}>
                  {k !== "allowedTypes" && (
                    <option value="">{t("Select")}</option>
                  )}
                  {choices.map((x) => (
                    <option key={x.code + x.name} value={x.code}>
                      {k === "steward" ? x.name : t(x.code)}
                      {x.name && k !== "steward" ? " · " + x.name : ""}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  {...props}
                  readOnly={
                    // Finance fills it from the item category mapping.
                    k === "gl" ||
                    // The GSTIN changes with the tax details of the partner.
                    (k === "gstin" && revising) ||
                    (!!row &&
                      ["code", "effective"].includes(k) &&
                      page.key !== "duplicates" &&
                      !(page.key === "categories" && !row.count))
                  }
                  type={
                    ["due", "effective", "until"].includes(k)
                      ? "date"
                      : ["rate", "price", "cess", "shelfLife"].includes(k)
                        ? "number"
                        : "text"
                  }
                  min={["rate", "shelfLife"].includes(k) ? 0 : undefined}
                  max={k === "rate" ? 100 : undefined}
                  step={k === "rate" ? 0.001 : k === "price" ? 0.01 : undefined}
                  maxLength={200}
                />
              )}
              {k === "scrapItem" && (
                <small>{t("The item code of its cut pieces")}</small>
              )}
            </label>
          );
        })}
      </div>
      {page.key === "categories" && (
        <p>
          {t(
            row?.count
              ? "Prefix locked because item codes have been issued."
              : "Use a unique prefix of 2 to 6 capital letters.",
          )}{" "}
          {t("Leave item types empty to allow all.")}
        </p>
      )}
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
function display(k, v, t) {
  if (k === "attributes")
    return Object.entries(v)
      .map(([name, x]) => [name, x.value, x.unit].join(" "))
      .join(" · ");
  if (k === "conversions")
    return v.map((x) => x.unit + " × " + x.factor).join(" · ");
  if (k === "price")
    return (
      "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2 })
    );
  if (k === "otherUnits") return v.split("\n").join(" · ");
  if (k === "scrapItem") return v;
  if (typeof v === "boolean") return t(v ? "Yes" : "No");
  return v ? t(v) : t("Missing");
}
function Record({
  go,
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
  const [copyState, setCopyState] = useState("");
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
      {row.fields?.kind && row.state === "APPROVED" && (
        <PartnerTabs
          code={row}
          tab="details"
          project={row.projectId}
          {...{ go, actor, t }}
        />
      )}
      <div className="heading">
        <b>
          {row.projectId} ·{" "}
          {t(
            row.requestId && row.state === "SUBMITTED"
              ? "Submitted"
              : labels[row.state],
          )}
        </b>
        <button onClick={close}>{t("Close")}</button>
      </div>
      <h2>{row.name}</h2>
      <div className="mdmActions">
        <strong>{row.code}</strong>
        {row.step === 4 && (
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(row.code);
                setCopyState("Copied");
              } catch {
                setCopyState("Select the code to copy");
              }
            }}
          >
            {t(copyState || "Copy code")}
          </button>
        )}
      </div>
      {row.type === "ITEM" && <ItemPrint {...{ actor, row, t }} />}
      {row.fields?.steward && <CategoryFacts {...{ actor, row, t }} />}
      {row.step != null && (
        <StepBar
          steps={["Requested", "Code given", "Checked", "Approved", "Live"].map(
            t,
          )}
          current={row.step}
        />
      )}
      {row.steward && (
        <p>
          {t("Category steward")} · {row.steward}
        </p>
      )}
      <dl>
        {Object.entries({ ...row.specification, ...row.fields })
          .filter(
            ([k, v]) =>
              // Codes of the source, kept only for the ERP, have no words here.
              names[k] &&
              !["name", "code", "categoryId", "allowedTypes", "gl"].includes(
                k,
              ) &&
              v !== undefined &&
              v !== "" &&
              !(Array.isArray(v) && v.length === 0),
          )
          .map(([k, v]) => (
            <div key={k}>
              <dt>{t(names[k])}</dt>
              <dd>
                {display(k, k === "steward" ? row.stewardName || v : v, t)}
              </dd>
            </div>
          ))}
      </dl>
      {row.requestId &&
        actor.flags.includes("ff.core.files") &&
        actor.permissions.includes("core.file.view") && (
          <RecordFiles
            actor={actor}
            projectId={row.projectId}
            language={language}
            entityType="mdm_change"
            entityId={row.requestId}
            canAttach={false}
          />
        )}
      {row.bankChanges && (
        <section className="stack">
          <h3>{t("Bank changes")}</h3>
          {row.bankChanges.length === 0 && <p>{t("No matching records")}</p>}
          {row.bankChanges.map((x) => (
            <button
              key={x.id}
              onClick={() =>
                go("/admin/partners/approvals", "All", x.id, row.projectId)
              }
            >
              {x.bank} · •••• {x.lastFour} · {t(labels[x.state])}
            </button>
          ))}
        </section>
      )}
      {row.editable && (
        <div className="mdmActions">
          <button onClick={edit}>
            {t(
              ["Live", "APPROVED"].includes(row.state)
                ? "Start revision"
                : "Edit",
            )}
          </button>
          {row.state === "DRAFT" && !row.requestId && (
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
      {(row.type !== "ITEM" || row.requestId) && row.state !== "DRAFT" && (
        <ApprovalProtocol
          docType={row.requestId ? "MDM_CHANGE" : row.type}
          docId={row.requestId || row.id}
          language={language}
          onChange={refresh}
        />
      )}
    </article>
  );
}
export default function MasterPage({
  route,
  go,
  actor,
  scope,
  rateTools = null,
  rateBar = null,
}) {
  const t = componentText(actor.language),
    alias = aliases.find(([, path]) => path === route.path),
    isNew = route.path.endsWith("/new"),
    standalone = !!alias && !isNew,
    page = alias
      ? pageFor(alias[0])
      : registers.find((p) => p.path === route.path);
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
  const selectedId = route.id || (standalone ? data?.rows[0]?.id : "");
  const record = useRead(
      selectedId ? base + "/record" : "",
      scope,
      { id: selectedId },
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
  // The purchase desk opens the partners and not the home of the masters.
  const home = actor.permissions.includes("mdm.record.view")
    ? ["/mdm/home", "Item Master home"]
    : [statutoryPath, "Partner tax and bank"];
  if (isNew && !data.canCreate)
    return (
      <section className="mdmBook stack">
        <PageHeader
          t={t}
          title={t(alias[2])}
          back={() => go(page.path, "All", "", route.project)}
          parent={t(page.label)}
        />
        <ApiState error={{ state: "forbidden" }} t={t} />
      </section>
    );
  if (
    page.key === "items" &&
    (creating ||
      (editing && row?.requestId && row.type !== "ITEM" && row.editable))
  )
    return (
      <ItemForm
        key={selectedId || "new"}
        {...{ data, actor, t, go }}
        row={editing ? row : null}
      />
    );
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
        {...{ actor, row, t, busy, refresh, go }}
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
  const detail = creating || selectedId;
  const createLabel = t(
    page.key === "items"
      ? "New item"
      : page.key === "partners"
        ? "Partner Registration"
        : "New",
  );
  const total = data.total.toLocaleString("en-IN");
  return (
    <section className="mdmBook stack">
      <PageHeader
        t={t}
        title={t(alias ? alias[2] : page.label)}
        back={() => go(home[0])}
        parent={t(home[1])}
        detail={rateBar}
        icon={
          data.canCreate &&
          !creating &&
          !standalone && (
            <button
              className="primary"
              aria-label={createLabel}
              onClick={() =>
                ["items", "partners"].includes(page.key)
                  ? go(page.path + "/new", "All", "", route.project)
                  : // A bank account changes on the page of its partner.
                    page.key === "approvals"
                    ? go(statutoryPath, "All", "", route.project)
                    : open("", "new")
              }
            >
              <Plus size={17} />
              <span className="nonphone">{createLabel}</span>
            </button>
          )
        }
        secondary={
          rateTools ||
          (taxPages.includes(page.key) ? (
            <TaxTabs {...{ active: page.key, t, go }} />
          ) : (
            page.key === "items" &&
            !standalone && (
              <button onClick={() => go("/admin/items/reports")}>
                {t("Item Master reports")}
              </button>
            )
          ))
        }
        more={
          filter && (
            <button onClick={() => open("", "", "")}>
              {t(filters[filter][1])} ×
            </button>
          )
        }
      />
      {[
        "hsn-sac",
        "gst-rates",
        "items",
        "partners",
        "categories",
        "migration",
      ].includes(page.key) &&
        (page.key !== "categories" || detail || search) && (
          <small className="taxNote">{t("Confirm with tax adviser")}</small>
        )}
      {failure && <p role="alert">{t(failure.message)}</p>}
      {page.key === "gst-rates" && !detail && (
        <TaxView {...{ actor, scope, t, open, go, revision }} />
      )}
      <div className={"mdmLayout" + (detail ? " showing" : "")}>
        {standalone && !detail && <p>{t("No matching records")}</p>}
        {detail && <div className="mdmDetail">{panel}</div>}
        {!creating && !standalone && (
          <div className="mdmList stack">
            <form
              className="mdmSearch kitToolbar"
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
            {page.key === "categories" && !search && (
              <Tree
                {...{ actor, scope, open, t, revision, selected: selectedId }}
              />
            )}
            {(page.key !== "categories" ||
              search ||
              data.rows.some((r) => r.state !== "APPROVED")) && (
              <div className="panel">
                <div className="groupTitle">
                  {t("Records")} · {total}
                </div>
                {!data.total && (
                  <p className="padBox">{t("No matching records")}</p>
                )}
                {data.rows
                  .filter(
                    (r) =>
                      page.key !== "categories" ||
                      search ||
                      r.state !== "APPROVED",
                  )
                  .map((r) => (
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
                          ? ["partners", "items"].includes(page.key)
                            ? go(
                                page.path +
                                  (page.key === "items" ? "/item" : "/partner"),
                                "All",
                                r.id,
                                route.project,
                                { ...route.listParams, q: filter },
                              )
                            : open(r.id)
                          : go(pageFor(r.page).path, "All", r.id, r.projectId)
                      }
                    />
                  ))}
              </div>
            )}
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
